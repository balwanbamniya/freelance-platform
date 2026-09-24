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

async function resetDatabase() {
  await database.batch([
    database.prepare("DROP TRIGGER IF EXISTS fail_lead_activity"),
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM inquiries"),
    database.prepare("DELETE FROM auth_sessions"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  await database.batch([
    database.prepare(
      "INSERT INTO users (id,email,name) VALUES ('owner-a','owner-a@test.invalid','Owner A')",
    ),
    database.prepare(
      "INSERT INTO users (id,email,name) VALUES ('owner-b','owner-b@test.invalid','Owner B')",
    ),
    database.prepare(
      "INSERT INTO users (id,email,name) VALUES ('client-user','client@test.invalid','Client')",
    ),
    database.prepare(
      "INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES ('workspace-a','owner-a','A','a')",
    ),
    database.prepare(
      "INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES ('workspace-b','owner-b','B','b')",
    ),
    database.prepare(
      "INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ('workspace-a','owner-a','OWNER')",
    ),
    database.prepare(
      "INSERT INTO workspace_members (workspace_id,user_id,role) VALUES ('workspace-b','owner-b','OWNER')",
    ),
  ]);
  await insertInquiry("lead-a", "workspace-a", now);
  await insertInquiry("lead-b", "workspace-b", now);
}

async function insertInquiry(id: string, workspaceId: string, createdAt: number) {
  await database
    .prepare(`INSERT INTO inquiries
    (id,workspace_id,contact_name,contact_email,project_type,project_summary,requirements_json,integrations_json,
     design_readiness,requires_authentication,requires_payments,budget_range,timeline,reference_urls_json,
     score_points,score_complexity,score_engagement,score_reasons_json,status,created_at,updated_at)
    VALUES (?,?,?,'ada@example.test','web-application','A detailed synthetic project brief for testing.','["user-accounts"]','[]',
     'ready',1,0,'5k-10k','flexible','[]',4,'MEDIUM','4-6 weeks','["Authentication adds work."]','INQUIRY',?,?)`)
    .bind(id, workspaceId, `Ada ${id}`, createdAt, createdAt)
    .run();
  await database
    .prepare(`INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_type,event_type,metadata_json,created_at)
    VALUES (?,?,?,'PUBLIC','INQUIRY_CREATED','{}',?)`)
    .bind(`activity-${id}`, workspaceId, id, createdAt)
    .run();
}

async function cookie(userId: string, raw = `token-${userId}`) {
  const hash = await hashAuthToken(raw, env.AUTH_TOKEN_SECRET);
  await database
    .prepare(`INSERT INTO auth_sessions (id,user_id,token_hash,expires_at,created_at,updated_at)
    VALUES (?,?,?,?,?,?)`)
    .bind(`session-${userId}`, userId, hash, 4_000_000_000_000, now, now)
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

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await resetDatabase();
});
afterEach(() => vi.restoreAllMocks());

describe("owner lead workflow", () => {
  it("combines literal search, status, UTC date, and cursor filters without crossing workspaces", async () => {
    await insertInquiry("lead-percent", "workspace-a", now);
    await database
      .prepare(
        "UPDATE inquiries SET contact_name='Ada % Studio', status='QUALIFIED' WHERE id='lead-percent'",
      )
      .run();
    await database.prepare("UPDATE inquiries SET status='QUALIFIED' WHERE id='lead-a'").run();
    const app = createApp();
    const auth = await cookie("owner-a");
    const path =
      "/api/admin/leads?workspaceId=workspace-a&status=QUALIFIED&createdFrom=2026-01-01&createdTo=2026-01-02&limit=1";
    const first = await app.request(path, init("GET", auth), env);
    expect(first.status).toBe(200);
    const page = await first.json<{ items: { id: string }[]; nextCursor: string }>();
    expect(page.items).toHaveLength(1);
    const second = await app.request(
      `${path}&cursor=${encodeURIComponent(page.nextCursor)}`,
      init("GET", auth),
      env,
    );
    const next = await second.json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(new Set([page.items[0]?.id, next.items[0]?.id])).toEqual(
      new Set(["lead-a", "lead-percent"]),
    );
    expect(next.nextCursor).toBeNull();
    const exclusiveEnd = await app.request(
      "/api/admin/leads?workspaceId=workspace-a&createdFrom=2026-01-01&createdTo=2026-01-01",
      init("GET", auth),
      env,
    );
    expect((await exclusiveEnd.json<{ items: unknown[] }>()).items).toEqual([]);
    const literal = await app.request(`${path}&search=%25%25`, init("GET", auth), env);
    expect(
      (await literal.json<{ items: { id: string }[] }>()).items.map((item) => item.id),
    ).toEqual([]);
    const matching = await app.request(
      `${path}&search=${encodeURIComponent("% Studio")}`,
      init("GET", auth),
      env,
    );
    expect(
      (await matching.json<{ items: { id: string }[] }>()).items.map((item) => item.id),
    ).toEqual(["lead-percent"]);
    expect(
      (
        await app.request(
          "/api/admin/leads?workspaceId=workspace-a&limit=101",
          init("GET", auth),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          "/api/admin/leads?workspaceId=workspace-a&createdFrom=2026-01-01&createdTo=2025-12-31",
          init("GET", auth),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (await app.request("/api/admin/leads?workspaceId=workspace-b", init("GET", auth), env))
        .status,
    ).toBe(403);
  });

  it("pages lead events in tie order without exposing stored metadata", async () => {
    await database.batch([
      database
        .prepare(
          "INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_type,event_type,metadata_json,created_at) VALUES ('event-a','workspace-a','lead-a','PUBLIC','PROPOSAL_CHANGES_REQUESTED',?,?)",
        )
        .bind('{"note":"private synthetic note"}', now + 1),
      database
        .prepare(
          "INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_type,event_type,metadata_json,created_at) VALUES ('event-b','workspace-a','lead-a','PUBLIC','PROPOSAL_DECLINED','{}',?)",
        )
        .bind(now + 1),
    ]);
    const app = createApp();
    const auth = await cookie("owner-a");
    const path = "/api/admin/leads/lead-a/activity?workspaceId=workspace-a&limit=1";
    const first = await app.request(path, init("GET", auth), env);
    const firstBody = await first.text();
    expect(firstBody).not.toContain("private synthetic note");
    expect(firstBody).not.toContain("metadata");
    const page = JSON.parse(firstBody) as { items: { id: string }[]; nextCursor: string };
    expect(page.items[0]?.id).toBe("event-b");
    const second = await app.request(
      `${path}&cursor=${encodeURIComponent(page.nextCursor)}`,
      init("GET", auth),
      env,
    );
    expect((await second.json<{ items: { id: string }[] }>()).items[0]?.id).toBe("event-a");
    expect(
      (
        await app.request(
          "/api/admin/leads/lead-b/activity?workspaceId=workspace-a",
          init("GET", auth),
          env,
        )
      ).status,
    ).toBe(404);
  });
  it("lists with a stable cursor and returns the full scoped detail", async () => {
    await insertInquiry("lead-newer", "workspace-a", now + 1);
    const auth = await cookie("owner-a");
    const app = createApp({ adminLeads: { now: () => now + 10 } });
    const first = await app.request(
      "/api/admin/leads?workspaceId=workspace-a&limit=1",
      init("GET", auth),
      env,
    );
    expect(first.status).toBe(200);
    const page = await first.json<{ items: { id: string }[]; nextCursor: string }>();
    expect(page.items.map((item) => item.id)).toEqual(["lead-newer"]);
    expect(page.nextCursor).toBeTruthy();
    const second = await app.request(
      `/api/admin/leads?workspaceId=workspace-a&limit=1&cursor=${encodeURIComponent(page.nextCursor)}`,
      init("GET", auth),
      env,
    );
    expect((await second.json<{ items: { id: string }[] }>()).items.map((item) => item.id)).toEqual(
      ["lead-a"],
    );
    const detail = await app.request(
      "/api/admin/leads/lead-a?workspaceId=workspace-a",
      init("GET", auth),
      env,
    );
    await expect(detail.json()).resolves.toMatchObject({
      id: "lead-a",
      status: "INQUIRY",
      brief: { requiresAuthentication: true },
      score: { points: 4 },
      allowedNextStatuses: ["QUALIFIED", "DISQUALIFIED", "LOST"],
    });
  });

  it("qualifies atomically with the authenticated actor and rejects repeats", async () => {
    const auth = await cookie("owner-a");
    const app = createApp({
      adminLeads: { generateId: () => "qualified-event", now: () => now + 10 },
    });
    const mutate = () =>
      app.request(
        "/api/admin/leads/lead-a/status",
        init("PATCH", auth, { workspaceId: "workspace-a", status: "QUALIFIED" }),
        env,
      );
    const results = await Promise.all([mutate(), mutate()]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(
      await database.prepare("SELECT status FROM inquiries WHERE id='lead-a'").first(),
    ).toEqual({ status: "QUALIFIED" });
    expect(
      await database
        .prepare(
          "SELECT actor_user_id,event_type,metadata_json FROM activity_events WHERE id='qualified-event'",
        )
        .first(),
    ).toEqual({
      actor_user_id: "owner-a",
      event_type: "LEAD_QUALIFIED",
      metadata_json: '{"fromStatus":"INQUIRY","toStatus":"QUALIFIED"}',
    });
  });

  it("enforces the forward state machine and rolls back activity failures", async () => {
    const auth = await cookie("owner-a");
    const app = createApp({ adminLeads: { now: () => now + 10 } });
    const illegal = await app.request(
      "/api/admin/leads/lead-a/status",
      init("PATCH", auth, { workspaceId: "workspace-a", status: "DISCOVERY" }),
      env,
    );
    expect(illegal.status).toBe(409);
    await database
      .prepare(
        "CREATE TRIGGER fail_lead_activity BEFORE INSERT ON activity_events WHEN NEW.event_type='LEAD_QUALIFIED' BEGIN SELECT RAISE(FAIL, 'synthetic'); END",
      )
      .run();
    const failed = await app.request(
      "/api/admin/leads/lead-a/status",
      init("PATCH", auth, { workspaceId: "workspace-a", status: "QUALIFIED" }),
      env,
    );
    expect(failed.status).toBe(500);
    expect(
      await database.prepare("SELECT status FROM inquiries WHERE id='lead-a'").first(),
    ).toEqual({ status: "INQUIRY" });
  });

  it("rejects unauthenticated, client, revoked-membership, and foreign-workspace access", async () => {
    const app = createApp();
    expect(
      (await app.request("/api/admin/leads?workspaceId=workspace-a", init(), env)).status,
    ).toBe(401);
    expect(
      (
        await app.request(
          "/api/admin/leads?workspaceId=workspace-a",
          init("GET", await cookie("client-user")),
          env,
        )
      ).status,
    ).toBe(401);
    const owner = await cookie("owner-a");
    expect(
      (
        await app.request(
          "/api/admin/leads/lead-b?workspaceId=workspace-a",
          init("GET", owner),
          env,
        )
      ).status,
    ).toBe(404);
    expect(
      (await app.request("/api/admin/leads?workspaceId=workspace-b", init("GET", owner), env))
        .status,
    ).toBe(403);
    await database.prepare("DELETE FROM workspace_members WHERE workspace_id='workspace-a'").run();
    expect(
      (await app.request("/api/admin/leads?workspaceId=workspace-a", init("GET", owner), env))
        .status,
    ).toBe(401);
  });
});
