import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { createConfiguredEmailService } from "../services/email.service";
import {
  acceptPublicProposal,
  deliverProposalAcceptanceOnboarding,
  getPublicProposal,
  hashProposalToken,
  reissueProposal,
  resendProposal,
  revokeProposal,
  sendProposal,
} from "../services/proposal.service";

const database = env.DB;
const now = 2_000_000_000_000;
const ids = {
  inquiry: "30000000-0000-4000-8000-000000000001",
  owner: "30000000-0000-4000-8000-000000000002",
  proposal: "30000000-0000-4000-8000-000000000003",
  workspace: "30000000-0000-4000-8000-000000000004",
};

async function reset() {
  await database.batch([
    database.prepare("DELETE FROM e2e_email_outbox"),
    database.prepare("DELETE FROM e2e_email_failures"),
    database.prepare("DELETE FROM proposal_acceptance_notifications"),
    database.prepare("DELETE FROM proposal_conversions"),
    database.prepare("DELETE FROM proposal_milestones"),
    database.prepare("DELETE FROM proposals WHERE revision_of_id IS NOT NULL"),
    database.prepare("DELETE FROM proposals"),
    database.prepare("DELETE FROM project_members"),
    database.prepare("DELETE FROM client_users"),
    database.prepare("DELETE FROM milestones"),
    database.prepare("DELETE FROM projects"),
    database.prepare("DELETE FROM clients"),
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM inquiries"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  await database.batch([
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind(ids.owner, "owner@example.test", "Owner"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
      .bind(ids.workspace, ids.owner, "Workspace", "workspace"),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?, 'OWNER')")
      .bind(ids.workspace, ids.owner),
    database
      .prepare(
        `INSERT INTO inquiries
         (id,workspace_id,contact_name,contact_email,project_type,project_summary,requirements_json,
          integrations_json,design_readiness,requires_authentication,requires_payments,budget_range,
          timeline,reference_urls_json,score_points,score_complexity,score_engagement,score_reasons_json,status)
         VALUES (?,?,?,?,'web-application',?, '[]','[]','ready',0,0,'5k-10k','one-to-two-months',
                 '[]',5,'MEDIUM','4-6 weeks','[]','QUALIFIED')`,
      )
      .bind(
        ids.inquiry,
        ids.workspace,
        "Prospect",
        "prospect@example.test",
        "A sufficiently detailed synthetic project summary.",
      ),
    database
      .prepare(
        `INSERT INTO proposals
         (id,workspace_id,inquiry_id,status,title,scope,deliverables_json,assumptions_json,timeline,
          amount_minor,currency,revision_terms,support_terms,valid_until,created_at,updated_at)
         VALUES (?,?,?,'DRAFT','Proposal','Detailed scope','["Portal"]','["Feedback"]','Four weeks',
                 250000,'USD','Two rounds','Thirty days',?,?,?)`,
      )
      .bind(ids.proposal, ids.workspace, ids.inquiry, now + 86_400_000, now, now),
    database
      .prepare("INSERT INTO proposal_milestones (id,proposal_id,title,position) VALUES (?,?,?,0)")
      .bind("30000000-0000-4000-8000-000000000005", ids.proposal, "Review"),
  ]);
}

beforeEach(reset);

describe("P3-02 proposal capabilities", () => {
  it("rejects missing and foreign origins before proposal actions", async () => {
    const sent = await sendProposal({
      actorUserId: ids.owner,
      database,
      now,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    const app = createApp();
    for (const origin of [undefined, "http://127.0.0.1:5174", "https://foreign.example.test"]) {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (origin) headers.Origin = origin;
      const response = await app.request(
        `/api/public/proposals/${sent.token}/decline`,
        { method: "POST", headers, body: JSON.stringify({ turnstileToken: "synthetic" }) },
        env,
      );
      expect(response.status).toBe(403);
    }
    expect(
      await database.prepare("SELECT status FROM proposals WHERE id=?").bind(ids.proposal).first(),
    ).toEqual({ status: "SENT" });
  });

  it("sends with a stored hash, controlled lead transition, activity, and no raw token persistence", async () => {
    const sent = await sendProposal({
      actorUserId: ids.owner,
      database,
      now,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    expect(sent.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = await database
      .prepare("SELECT status,public_token_hash FROM proposals WHERE id=?")
      .bind(ids.proposal)
      .first<{ status: string; public_token_hash: string }>();
    expect(row).toEqual({ status: "SENT", public_token_hash: await hashProposalToken(sent.token) });
    expect(row?.public_token_hash).not.toBe(sent.token);
    expect(
      await database.prepare("SELECT status FROM inquiries WHERE id=?").bind(ids.inquiry).first(),
    ).toEqual({ status: "PROPOSAL_SENT" });
    expect(
      await database
        .prepare("SELECT event_type FROM activity_events WHERE inquiry_id=?")
        .bind(ids.inquiry)
        .first(),
    ).toEqual({ event_type: "PROPOSAL_SENT" });
  });

  it("conceals guessed, revoked, expired, and rotated capabilities", async () => {
    const sent = await sendProposal({
      actorUserId: ids.owner,
      database,
      now,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    expect(await getPublicProposal({ database, now, token: "x".repeat(43) })).toEqual({
      state: "UNAVAILABLE",
    });
    expect(await getPublicProposal({ database, now: now + 86_400_001, token: sent.token })).toEqual(
      {
        state: "EXPIRED",
      },
    );
    const resent = await resendProposal({
      actorUserId: ids.owner,
      database,
      now: now + 1,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    expect(await getPublicProposal({ database, now: now + 2, token: sent.token })).toEqual({
      state: "UNAVAILABLE",
    });
    expect((await getPublicProposal({ database, now: now + 2, token: resent.token })).state).toBe(
      "ACTIVE",
    );
    await revokeProposal({
      actorUserId: ids.owner,
      database,
      now: now + 3,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    expect(
      await database
        .prepare(
          "SELECT COUNT(*) AS total FROM activity_events WHERE event_type='PROPOSAL_REVOKED' AND inquiry_id=?",
        )
        .bind(ids.inquiry)
        .first(),
    ).toEqual({ total: 1 });
    expect(await getPublicProposal({ database, now: now + 4, token: resent.token })).toEqual({
      state: "UNAVAILABLE",
    });
  });

  it("reissues a change-requested proposal as a draft revision", async () => {
    await database
      .prepare("UPDATE proposals SET status='CHANGES_REQUESTED' WHERE id=?")
      .bind(ids.proposal)
      .run();
    const revision = await reissueProposal({
      actorUserId: ids.owner,
      database,
      now: now + 1,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    expect(
      await database
        .prepare(
          "SELECT COUNT(*) AS total FROM activity_events WHERE event_type='PROPOSAL_REISSUED' AND inquiry_id=?",
        )
        .bind(ids.inquiry)
        .first(),
    ).toEqual({ total: 1 });
    expect(revision).toMatchObject({
      revisionNumber: 2,
      revisionOfId: ids.proposal,
      status: "DRAFT",
    });
    expect(revision.milestones).toHaveLength(1);
  });

  it("validates, rate-limits, bot-checks, and records public decline without leaking cacheability", async () => {
    const sent = await sendProposal({
      actorUserId: ids.owner,
      database,
      now,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    const turnstileVerification = vi.fn().mockResolvedValue(undefined);
    const rateLimit = vi.fn().mockResolvedValue(true);
    const app = createApp({
      publicProposals: { now: () => now + 1, rateLimit, turnstileVerification },
    });
    const get = await app.request(`/api/public/proposals/${sent.token}`, {}, env);
    expect(get.status).toBe(200);
    expect(get.headers.get("Cache-Control")).toBe("private, no-store");
    expect(get.headers.get("Referrer-Policy")).toBe("no-referrer");
    const decline = await app.request(
      `/api/public/proposals/${sent.token}/decline`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:5173" },
        body: JSON.stringify({ turnstileToken: "synthetic-turnstile-token" }),
      },
      env,
    );
    expect(decline.status, await decline.text()).toBe(200);
    expect(turnstileVerification).toHaveBeenCalledWith(
      expect.objectContaining({ expectedAction: "proposal_decline" }),
    );
    expect(rateLimit).toHaveBeenCalledTimes(2);
    expect(
      await database.prepare("SELECT status FROM proposals WHERE id=?").bind(ids.proposal).first(),
    ).toEqual({
      status: "DECLINED",
    });
    expect(
      await database.prepare("SELECT status FROM inquiries WHERE id=?").bind(ids.inquiry).first(),
    ).toEqual({
      status: "DECLINED",
    });
  });
});

describe("single live proposal per lead", () => {
  const send = (proposalId: string, at: number) =>
    sendProposal({
      actorUserId: ids.owner,
      database,
      now: at,
      proposalId,
      workspaceId: ids.workspace,
    });
  const reissue = (at: number) =>
    reissueProposal({
      actorUserId: ids.owner,
      database,
      now: at,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });

  it("supersedes sibling revisions so one lead cannot convert into two projects", async () => {
    await send(ids.proposal, now);
    const second = await reissue(now + 1);
    const third = await reissue(now + 2);
    expect([second.revisionNumber, third.revisionNumber]).toEqual([2, 3]);
    const secondSent = await send(second.id, now + 3);
    const thirdSent = await send(third.id, now + 4);
    expect(
      (await database.prepare("SELECT id FROM proposals WHERE status='SENT'").all()).results,
    ).toEqual([{ id: third.id }]);
    await expect(
      acceptPublicProposal({ database, now: now + 5, token: secondSent.token }),
    ).rejects.toMatchObject({ status: 404 });
    await acceptPublicProposal({ database, now: now + 6, token: thirdSent.token });
    expect(
      await database.prepare("SELECT count(*) count FROM projects").first<{ count: number }>(),
    ).toEqual({ count: 1 });
  });

  it("refuses conversion when the lead is no longer awaiting a proposal", async () => {
    const { token } = await send(ids.proposal, now);
    await database
      .prepare("UPDATE inquiries SET status='CLIENT_CREATED' WHERE id=?")
      .bind(ids.inquiry)
      .run();
    await expect(acceptPublicProposal({ database, now: now + 1, token })).rejects.toMatchObject({
      status: 404,
    });
    expect(
      await database.prepare("SELECT count(*) count FROM projects").first<{ count: number }>(),
    ).toEqual({ count: 0 });
  });

  it("returns the lead to discovery after revoking its only sent proposal", async () => {
    await send(ids.proposal, now);
    await revokeProposal({
      actorUserId: ids.owner,
      database,
      now: now + 1,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
    expect(
      await database.prepare("SELECT status FROM inquiries WHERE id=?").bind(ids.inquiry).first(),
    ).toEqual({ status: "DISCOVERY" });
  });
});

describe("P3-03 atomic proposal conversion", () => {
  async function sentToken() {
    return (
      await sendProposal({
        actorUserId: ids.owner,
        database,
        now,
        proposalId: ids.proposal,
        workspaceId: ids.workspace,
      })
    ).token;
  }

  it("converts once, creates the scoped access graph, and recovers a lost response", async () => {
    const token = await sentToken();
    const first = await acceptPublicProposal({ database, now: now + 1, token });
    const retry = await acceptPublicProposal({ database, now: now + 2, token });
    expect(retry).toEqual(first);
    expect(
      await database
        .prepare("SELECT status,converted_project_id FROM proposals WHERE id=?")
        .bind(ids.proposal)
        .first(),
    ).toMatchObject({ status: "CONVERTED", converted_project_id: first.projectId });
    expect(
      await database.prepare("SELECT status FROM inquiries WHERE id=?").bind(ids.inquiry).first(),
    ).toEqual({ status: "CLIENT_CREATED" });
    expect(
      await database.prepare("SELECT count(*) count FROM projects").first<{ count: number }>(),
    ).toEqual({ count: 1 });
    expect(
      await database
        .prepare("SELECT count(*) count FROM milestones WHERE project_id=?")
        .bind(first.projectId)
        .first<{ count: number }>(),
    ).toEqual({ count: 1 });
    expect(
      await database
        .prepare("SELECT count(*) count FROM project_members WHERE project_id=?")
        .bind(first.projectId)
        .first<{ count: number }>(),
    ).toEqual({ count: 1 });
    expect(
      await database
        .prepare("SELECT count(*) count FROM activity_events WHERE inquiry_id=?")
        .bind(ids.inquiry)
        .first<{ count: number }>(),
    ).toEqual({ count: 4 });
  });

  it("allows only one concurrent conversion and rolls all writes back on an injected failure", async () => {
    const token = await sentToken();
    const attempts = await Promise.allSettled([
      acceptPublicProposal({ database, now: now + 1, token }),
      acceptPublicProposal({ database, now: now + 1, token }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(2);
    expect(
      await database.prepare("SELECT count(*) count FROM projects").first<{ count: number }>(),
    ).toEqual({ count: 1 });

    await reset();
    const failingToken = await sentToken();
    await expect(
      acceptPublicProposal({
        database,
        now: now + 1,
        token: failingToken,
        beforeCommitStatements: (db) => [
          db.prepare(
            "INSERT INTO projects (id,workspace_id,client_id,name,status) VALUES ('bad','missing','missing','bad','DRAFT')",
          ),
        ],
      }),
    ).rejects.toThrow();
    expect(
      await database
        .prepare("SELECT count(*) count FROM proposal_conversions")
        .first<{ count: number }>(),
    ).toEqual({ count: 0 });
    expect(
      await database.prepare("SELECT status FROM proposals WHERE id=?").bind(ids.proposal).first(),
    ).toEqual({ status: "SENT" });
  });

  it("rejects unavailable, revoked, expired, and non-sent acceptance attempts without conversion", async () => {
    await expect(acceptPublicProposal({ database, now, token: "x".repeat(43) })).rejects.toThrow();
    const token = await sentToken();
    await database
      .prepare("UPDATE proposals SET status='REVOKED' WHERE id=?")
      .bind(ids.proposal)
      .run();
    await expect(acceptPublicProposal({ database, now: now + 1, token })).rejects.toThrow();
    await database
      .prepare("UPDATE proposals SET status='SENT' WHERE id=?")
      .bind(ids.proposal)
      .run();
    await expect(
      acceptPublicProposal({ database, now: now + 86_400_001, token }),
    ).rejects.toThrow();
    expect(
      await database
        .prepare("SELECT count(*) count FROM proposal_conversions")
        .first<{ count: number }>(),
    ).toEqual({ count: 0 });
  });

  it("does not reuse a different workspace's client and preserves conversion when onboarding email fails", async () => {
    const otherWorkspace = "30000000-0000-4000-8000-000000000099";
    const otherClient = "30000000-0000-4000-8000-000000000098";
    await database.batch([
      database
        .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
        .bind(otherWorkspace, ids.owner, "Other", "other"),
      database
        .prepare(
          "INSERT INTO clients (id,workspace_id,name,primary_email,status) VALUES (?,?,?,?, 'ACTIVE')",
        )
        .bind(otherClient, otherWorkspace, "Prospect", "prospect@example.test"),
    ]);
    const token = await sentToken();
    const converted = await acceptPublicProposal({ database, now: now + 1, token });
    expect(
      (
        await database
          .prepare("SELECT client_id FROM proposal_conversions WHERE proposal_id=?")
          .bind(ids.proposal)
          .first<{ client_id: string }>()
      )?.client_id,
    ).not.toBe(otherClient);
    const failed = { sendMagicLink: vi.fn().mockRejectedValue(new Error("synthetic")) };
    await expect(
      deliverProposalAcceptanceOnboarding({
        clientOrigin: "http://127.0.0.1:5174",
        database,
        emailService: failed,
        now: now + 2,
        proposalId: converted.proposalId,
        secret: "synthetic-auth-secret-at-least-32-characters",
      }),
    ).resolves.toEqual({ state: "PENDING_RETRY" });
    expect(
      await database.prepare("SELECT count(*) count FROM projects").first<{ count: number }>(),
    ).toEqual({ count: 1 });
  });

  it("captures only synthetic local email and retries the configured one-shot failure", async () => {
    await database
      .prepare("UPDATE inquiries SET contact_email=? WHERE id=?")
      .bind("capture-failure@example.test", ids.inquiry)
      .run();
    const converted = await acceptPublicProposal({
      database,
      now: now + 1,
      token: await sentToken(),
    });
    const emailService = createConfiguredEmailService(env, database);
    await expect(
      deliverProposalAcceptanceOnboarding({
        clientOrigin: "http://127.0.0.1:5174",
        database,
        emailService,
        now: now + 2,
        proposalId: converted.proposalId,
        secret: "synthetic-auth-secret-at-least-32-characters",
      }),
    ).resolves.toEqual({ state: "PENDING_RETRY" });
    await expect(
      deliverProposalAcceptanceOnboarding({
        clientOrigin: "http://127.0.0.1:5174",
        database,
        emailService,
        now: now + 3,
        proposalId: converted.proposalId,
        secret: "synthetic-auth-secret-at-least-32-characters",
      }),
    ).resolves.toEqual({ state: "SENT" });
    expect(
      await database.prepare("SELECT count(*) count FROM projects").first<{ count: number }>(),
    ).toEqual({ count: 1 });
    expect(
      await database
        .prepare("SELECT count(*) count FROM e2e_email_outbox WHERE recipient_email=?")
        .bind("capture-failure@example.test")
        .first<{ count: number }>(),
    ).toEqual({ count: 1 });
  });

  it("reuses only the same-workspace client and still grants this project membership", async () => {
    const client = "30000000-0000-4000-8000-000000000097";
    await database
      .prepare(
        "INSERT INTO clients (id,workspace_id,name,primary_email,status) VALUES (?,?,?,?, 'ACTIVE')",
      )
      .bind(client, ids.workspace, "Prospect", "prospect@example.test")
      .run();
    const converted = await acceptPublicProposal({
      database,
      now: now + 1,
      token: await sentToken(),
    });
    expect(converted.clientCreated).toBe(false);
    expect(
      await database
        .prepare("SELECT client_id FROM projects WHERE id=?")
        .bind(converted.projectId)
        .first(),
    ).toEqual({ client_id: client });
    expect(
      await database
        .prepare("SELECT count(*) count FROM activity_events WHERE event_type='CLIENT_CREATED'")
        .first<{ count: number }>(),
    ).toEqual({ count: 0 });
  });
});
