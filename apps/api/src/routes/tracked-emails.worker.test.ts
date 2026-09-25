import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashAuthToken } from "../lib/auth-tokens";
import { hashProposalToken } from "../services/proposal.service";

const database = env.DB;
const origin = "http://127.0.0.1:5174";
const failingRecipient = "capture-failure@example.test";
const ids = {
  client: "50000000-0000-4000-8000-000000000001",
  inquiry: "50000000-0000-4000-8000-000000000002",
  owner: "50000000-0000-4000-8000-000000000003",
  project: "50000000-0000-4000-8000-000000000004",
  proposal: "50000000-0000-4000-8000-000000000005",
  workspace: "50000000-0000-4000-8000-000000000006",
};

async function reset() {
  await database.batch([
    database.prepare("DELETE FROM notification_deliveries"),
    database.prepare("DELETE FROM e2e_email_outbox"),
    database.prepare("DELETE FROM e2e_email_failures"),
    database.prepare("DELETE FROM magic_link_tokens"),
    database.prepare("DELETE FROM proposal_milestones"),
    database.prepare("DELETE FROM proposals"),
    database.prepare("DELETE FROM project_members"),
    database.prepare("DELETE FROM client_users"),
    database.prepare("DELETE FROM milestones"),
    database.prepare("DELETE FROM projects"),
    database.prepare("DELETE FROM clients"),
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM inquiries"),
    database.prepare("DELETE FROM auth_sessions"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  const now = Date.now();
  await database.batch([
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind(ids.owner, "owner@example.test", "Owner"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
      .bind(ids.workspace, ids.owner, "Workspace", "workspace"),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,'OWNER')")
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
        failingRecipient,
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
      .bind(ids.proposal, ids.workspace, ids.inquiry, now + 7 * 86_400_000, now, now),
    database
      .prepare(
        "INSERT INTO clients (id,workspace_id,name,primary_email,status) VALUES (?,?,?,?,'ACTIVE')",
      )
      .bind(ids.client, ids.workspace, "Client", failingRecipient),
    database
      .prepare(
        "INSERT INTO projects (id,workspace_id,client_id,name,status) VALUES (?,?,?,?,'ACTIVE')",
      )
      .bind(ids.project, ids.workspace, ids.client, "Engagement"),
  ]);
}

async function ownerCookie() {
  const token = "token-tracked-owner";
  await database
    .prepare("INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,?)")
    .bind(
      crypto.randomUUID(),
      ids.owner,
      await hashAuthToken(token, env.AUTH_TOKEN_SECRET),
      4_000_000_000_000,
    )
    .run();
  return `clientflow_session=${token}`;
}

function post(cookie: string, body?: unknown): RequestInit {
  return {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
}

async function deliveryRows() {
  return (
    await database
      .prepare(
        "SELECT id,template,state,resource_path,idempotency_key,subject_id,recipient_email FROM notification_deliveries",
      )
      .all<{
        id: string;
        idempotency_key: string;
        recipient_email: string;
        resource_path: string;
        state: string;
        subject_id: string | null;
        template: string;
      }>()
  ).results;
}

beforeEach(reset);

describe("tracked client-facing emails", () => {
  it("logs a failed proposal email without its token and rotates the link on retry", async () => {
    const app = createApp();
    const owner = await ownerCookie();
    const sent = await app.request(
      `/api/admin/proposals/${ids.proposal}/send`,
      post(owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(sent.status, await sent.clone().text()).toBe(200);
    const body = await sent.json<{ deliveryFailed: boolean; publicUrl: string }>();
    expect(body.deliveryFailed).toBe(true);
    expect(body.publicUrl).toMatch(/\/proposal\/[A-Za-z0-9_-]{43}$/);
    const firstToken = body.publicUrl.split("/").at(-1) ?? "";

    const [row] = await deliveryRows();
    expect(row).toMatchObject({
      template: "PROPOSAL_READY",
      state: "FAILED",
      subject_id: ids.proposal,
      recipient_email: failingRecipient,
    });
    expect(row?.resource_path).toContain(`/admin/proposals/${ids.proposal}`);
    expect(JSON.stringify(await deliveryRows())).not.toContain(firstToken);

    const retried = await app.request(
      `/api/admin/notifications/${row?.id}/retry?workspaceId=${ids.workspace}`,
      post(owner),
      env,
    );
    expect(retried.status, await retried.clone().text()).toBe(200);
    expect(await retried.json()).toEqual({ state: "SENT" });
    const [after] = await deliveryRows();
    expect(after?.state).toBe("SENT");
    const proposal = await database
      .prepare("SELECT public_token_hash FROM proposals WHERE id=?")
      .bind(ids.proposal)
      .first<{ public_token_hash: string }>();
    expect(proposal?.public_token_hash).not.toBe(await hashProposalToken(firstToken));
    const captured = await database
      .prepare("SELECT delivery_url FROM e2e_email_outbox WHERE template='proposal-ready'")
      .first<{ delivery_url: string }>();
    expect(captured?.delivery_url).not.toContain(firstToken);
  });

  it("reports a closed proposal instead of silently resending it", async () => {
    const app = createApp();
    const owner = await ownerCookie();
    await app.request(
      `/api/admin/proposals/${ids.proposal}/send`,
      post(owner, { workspaceId: ids.workspace }),
      env,
    );
    await database
      .prepare("UPDATE proposals SET status='REVOKED', revoked_at=? WHERE id=?")
      .bind(Date.now(), ids.proposal)
      .run();
    const [row] = await deliveryRows();
    const retried = await app.request(
      `/api/admin/notifications/${row?.id}/retry?workspaceId=${ids.workspace}`,
      post(owner),
      env,
    );
    expect(await retried.json()).toEqual({
      state: "FAILED",
      failureCode: "ILLEGAL_PROPOSAL_TRANSITION",
      message: expect.any(String),
    });
  });

  it("tracks client invitations and reissues a fresh sign-in link on retry", async () => {
    const app = createApp();
    const owner = await ownerCookie();
    const provisioned = await app.request(
      "/api/admin/client-access",
      post(owner, {
        clientId: ids.client,
        email: failingRecipient,
        name: "Client",
        projectId: ids.project,
        workspaceId: ids.workspace,
      }),
      env,
    );
    expect(provisioned.status, await provisioned.clone().text()).toBe(201);
    expect(await provisioned.json()).toMatchObject({ deliveryFailed: true });
    const [row] = await deliveryRows();
    expect(row).toMatchObject({
      template: "CLIENT_ACCESS_INVITE",
      state: "FAILED",
      subject_id: ids.client,
    });
    expect(row?.resource_path).toContain(`/admin/projects/${ids.project}`);
    expect(
      await database
        .prepare(
          "SELECT count(*) count FROM magic_link_tokens WHERE revoked_at IS NULL AND consumed_at IS NULL",
        )
        .first<{ count: number }>(),
    ).toEqual({ count: 0 });

    const retried = await app.request(
      `/api/admin/notifications/${row?.id}/retry?workspaceId=${ids.workspace}`,
      post(owner),
      env,
    );
    expect(await retried.json()).toEqual({ state: "SENT" });
    expect(
      await database
        .prepare(
          "SELECT count(*) count FROM magic_link_tokens WHERE revoked_at IS NULL AND consumed_at IS NULL",
        )
        .first<{ count: number }>(),
    ).toEqual({ count: 1 });

    await database
      .prepare("UPDATE project_members SET revoked_at=? WHERE project_id=?")
      .bind(Date.now(), ids.project)
      .run();
    await database
      .prepare("UPDATE notification_deliveries SET state='FAILED' WHERE id=?")
      .bind(row?.id)
      .run();
    const revoked = await app.request(
      `/api/admin/notifications/${row?.id}/retry?workspaceId=${ids.workspace}`,
      post(owner),
      env,
    );
    expect(await revoked.json()).toMatchObject({
      state: "FAILED",
      failureCode: "CLIENT_ACCESS_REVOKED",
    });
  });
});
