import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { hashAuthToken } from "../lib/auth-tokens";

const database =
  env.DB ??
  (() => {
    throw new Error("Workers test environment is missing DB");
  })();
const now = 1_767_225_600_000;
const origin = "http://127.0.0.1:5174";
const ids = {
  ownerA: "11111111-1111-4111-8111-111111111111",
  ownerB: "22222222-2222-4222-8222-222222222222",
  client: "33333333-3333-4333-8333-333333333333",
  workspaceA: "44444444-4444-4444-8444-444444444444",
  workspaceB: "55555555-5555-4555-8555-555555555555",
  leadA: "66666666-6666-4666-8666-666666666666",
  leadB: "77777777-7777-4777-8777-777777777777",
};

async function resetDatabase() {
  await database.batch([
    database.prepare("DELETE FROM proposal_milestones"),
    database.prepare("DELETE FROM proposals"),
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM inquiries"),
    database.prepare("DELETE FROM auth_sessions"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  await database.batch([
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,'Owner A')")
      .bind(ids.ownerA, "owner-a@test.invalid"),
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,'Owner B')")
      .bind(ids.ownerB, "owner-b@test.invalid"),
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,'Client')")
      .bind(ids.client, "client@test.invalid"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,'A','a')")
      .bind(ids.workspaceA, ids.ownerA),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,'B','b')")
      .bind(ids.workspaceB, ids.ownerB),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,'OWNER')")
      .bind(ids.workspaceA, ids.ownerA),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,'OWNER')")
      .bind(ids.workspaceB, ids.ownerB),
  ]);
  await insertInquiry(ids.leadA, ids.workspaceA, "QUALIFIED");
  await insertInquiry(ids.leadB, ids.workspaceB, "DISCOVERY");
}

async function insertInquiry(
  id: string,
  workspaceId: string,
  status: "INQUIRY" | "QUALIFIED" | "DISCOVERY",
) {
  await database
    .prepare(`INSERT INTO inquiries
      (id,workspace_id,contact_name,contact_email,project_type,project_summary,requirements_json,integrations_json,
       design_readiness,requires_authentication,requires_payments,budget_range,timeline,reference_urls_json,
       score_points,score_complexity,score_engagement,score_reasons_json,status,created_at,updated_at)
      VALUES (?,?,'Ada','ada@example.test','website','A detailed synthetic project brief for testing.','["design"]','[]',
       'ready',0,0,'5k-10k','flexible','[]',3,'MEDIUM','4-6 weeks','["Synthetic."]',?,?,?)`)
    .bind(id, workspaceId, status, now, now)
    .run();
}

async function cookie(userId: string, raw = `token-${userId}`) {
  const hash = await hashAuthToken(raw, env.AUTH_TOKEN_SECRET);
  await database
    .prepare(`INSERT INTO auth_sessions (id,user_id,token_hash,expires_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(), userId, hash, 4_000_000_000_000, now, now)
    .run();
  return `clientflow_session=${raw}`;
}

function init(method = "GET", auth?: string, body?: unknown): RequestInit {
  return {
    method,
    headers: {
      Origin: origin,
      ...(auth ? { Cookie: auth } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
}

function draft(overrides: Record<string, unknown> = {}) {
  return {
    workspaceId: ids.workspaceA,
    inquiryId: ids.leadA,
    title: "Website redesign",
    scope: "Design and implement a marketing website.",
    deliverables: ["Design", "Implementation"],
    assumptions: ["Copy arrives on schedule."],
    timeline: "Six weeks",
    amountMinor: 500_000,
    currency: "INR",
    revisionTerms: "Two revision rounds.",
    supportTerms: "Thirty days support.",
    validUntil: now + 86_400_000,
    milestones: [
      { title: "Design", position: 0, dueDate: now + 10_000 },
      { title: "Launch", position: 1, dueDate: now + 20_000 },
    ],
    ...overrides,
  };
}

function updateDraft(overrides: Record<string, unknown> = {}) {
  const { inquiryId: _inquiryId, ...command } = draft(overrides);
  return command;
}

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await resetDatabase();
});
afterEach(() => vi.restoreAllMocks());

describe("owner proposal authoring", () => {
  it("creates, lists, reads, and edits a qualified-lead draft with proposed milestones", async () => {
    const auth = await cookie(ids.ownerA);
    const app = createApp({ adminProposals: { now: () => now } });
    const created = await app.request("/api/admin/proposals", init("POST", auth, draft()), env);
    expect(created.status).toBe(201);
    const proposal = await created.json<{
      id: string;
      milestones: { position: number }[];
      status: string;
    }>();
    expect(proposal.status).toBe("DRAFT");
    expect(proposal.milestones.map((milestone) => milestone.position)).toEqual([0, 1]);
    const list = await app.request(
      `/api/admin/proposals?workspaceId=${ids.workspaceA}`,
      init("GET", auth),
      env,
    );
    expect((await list.json<{ items: { id: string }[] }>()).items).toEqual([
      expect.objectContaining({ id: proposal.id }),
    ]);
    const filtered = await app.request(
      `/api/admin/proposals?workspaceId=${ids.workspaceA}&status=DRAFT&search=Website&createdFrom=2026-01-01&createdTo=2026-01-02&limit=1`,
      init("GET", auth),
      env,
    );
    expect(filtered.status).toBe(200);
    expect(
      (await filtered.json<{ items: { id: string }[] }>()).items.map((item) => item.id),
    ).toEqual([proposal.id]);
    expect(
      (
        await app.request(
          `/api/admin/proposals?workspaceId=${ids.workspaceA}&status=SENT`,
          init("GET", auth),
          env,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          `/api/admin/proposals?workspaceId=${ids.workspaceA}&limit=101`,
          init("GET", auth),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/api/admin/proposals?workspaceId=${ids.workspaceB}`,
          init("GET", auth),
          env,
        )
      ).status,
    ).toBe(403);
    const updated = await app.request(
      `/api/admin/proposals/${proposal.id}`,
      init(
        "PATCH",
        auth,
        updateDraft({
          title: "Updated website redesign",
          milestones: [{ title: "Launch", position: 0 }],
        }),
      ),
      env,
    );
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({
      title: "Updated website redesign",
      milestones: [{ title: "Launch", position: 0 }],
    });
  });

  it("only permits eligible leads in the owner's current workspace", async () => {
    const auth = await cookie(ids.ownerA);
    const app = createApp({ adminProposals: { now: () => now } });
    expect(
      (
        await app.request(
          "/api/admin/proposals",
          init("POST", auth, draft({ inquiryId: ids.leadB })),
          env,
        )
      ).status,
    ).toBe(409);
    await database
      .prepare("UPDATE inquiries SET status='INQUIRY' WHERE id=?")
      .bind(ids.leadA)
      .run();
    expect(
      (await app.request("/api/admin/proposals", init("POST", auth, draft()), env)).status,
    ).toBe(409);
  });

  it("rejects client, foreign-workspace, malformed, expired, and immutable writes", async () => {
    const app = createApp({ adminProposals: { now: () => now } });
    expect(
      (await app.request(`/api/admin/proposals?workspaceId=${ids.workspaceA}`, init(), env)).status,
    ).toBe(401);
    expect(
      (
        await app.request(
          `/api/admin/proposals?workspaceId=${ids.workspaceA}`,
          init("GET", await cookie(ids.client)),
          env,
        )
      ).status,
    ).toBe(401);
    const auth = await cookie(ids.ownerA);
    expect(
      (
        await app.request(
          "/api/admin/proposals",
          init("POST", auth, draft({ workspaceId: ids.workspaceB })),
          env,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          "/api/admin/proposals",
          init("POST", auth, draft({ validUntil: now })),
          env,
        )
      ).status,
    ).toBe(400);
    const created = await app.request("/api/admin/proposals", init("POST", auth, draft()), env);
    const { id } = await created.json<{ id: string }>();
    await database.prepare("UPDATE proposals SET status='ACCEPTED' WHERE id=?").bind(id).run();
    const update = await app.request(
      `/api/admin/proposals/${id}`,
      init("PATCH", auth, updateDraft({ title: "Changed" })),
      env,
    );
    expect(update.status).toBe(409);
    expect(
      await database.prepare("SELECT title,status FROM proposals WHERE id=?").bind(id).first(),
    ).toEqual({ title: "Website redesign", status: "ACCEPTED" });
    expect(
      await database
        .prepare("SELECT count(*) AS count FROM proposal_milestones WHERE proposal_id=?")
        .bind(id)
        .first(),
    ).toEqual({ count: 2 });
  });
});
