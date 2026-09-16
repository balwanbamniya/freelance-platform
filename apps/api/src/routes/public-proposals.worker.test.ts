import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import {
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
    database.prepare("DELETE FROM proposal_milestones"),
    database.prepare("DELETE FROM proposals WHERE revision_of_id IS NOT NULL"),
    database.prepare("DELETE FROM proposals"),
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
      database,
      now: now + 3,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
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
      database,
      now: now + 1,
      proposalId: ids.proposal,
      workspaceId: ids.workspace,
    });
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
