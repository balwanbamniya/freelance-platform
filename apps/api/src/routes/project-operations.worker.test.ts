import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashAuthToken } from "../lib/auth-tokens";
import { RateLimited } from "../lib/errors";
import { listProjects } from "../services/project.service";

const database =
  env.DB ??
  (() => {
    throw new Error("Workers test environment is missing DB");
  })();
const ids = {
  client: "10000000-0000-4000-8000-000000000001",
  milestone: "10000000-0000-4000-8000-000000000003",
  owner: "10000000-0000-4000-8000-000000000004",
  project: "10000000-0000-4000-8000-000000000002",
  user: "10000000-0000-4000-8000-000000000005",
  workspace: "10000000-0000-4000-8000-000000000006",
};
const origin = "http://127.0.0.1:5174";

async function reset() {
  await database.prepare("DROP TRIGGER IF EXISTS fail_project_activity").run();
  await database.batch([
    database.prepare("DELETE FROM comments"),
    database.prepare("DELETE FROM milestones"),
    database.prepare("DELETE FROM project_members"),
    database.prepare("DELETE FROM client_users"),
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM projects"),
    database.prepare("DELETE FROM clients"),
    database.prepare("DELETE FROM auth_sessions"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  await database.batch([
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind(ids.owner, "owner@example.test", "Owner"),
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind(ids.user, "client@example.test", "Client"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
      .bind(ids.workspace, ids.owner, "Workspace", "workspace"),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,'OWNER')")
      .bind(ids.workspace, ids.owner),
    database
      .prepare(
        "INSERT INTO clients (id,workspace_id,name,primary_email,status) VALUES (?,?,?,?,'ACTIVE')",
      )
      .bind(ids.client, ids.workspace, "Client", "client@example.test"),
    database
      .prepare(
        "INSERT INTO projects (id,workspace_id,client_id,name,delivery_url,status) VALUES (?,?,?,?,?,'DRAFT')",
      )
      .bind(
        ids.project,
        ids.workspace,
        ids.client,
        "Engagement",
        "https://delivery.example.test/final",
      ),
    database
      .prepare("INSERT INTO client_users (client_id,user_id,role) VALUES (?,?,'CLIENT')")
      .bind(ids.client, ids.user),
    database
      .prepare(
        "INSERT INTO project_members (project_id,client_id,user_id,role) VALUES (?,?,?,'CLIENT')",
      )
      .bind(ids.project, ids.client, ids.user),
  ]);
}

async function prepareReview(app: ReturnType<typeof createApp>, owner: string) {
  await app.request(
    `/api/admin/projects/${ids.project}/activate`,
    request("POST", owner, { workspaceId: ids.workspace }),
    env,
  );
  await app.request(
    `/api/admin/projects/${ids.project}/milestones`,
    request("POST", owner, {
      workspaceId: ids.workspace,
      title: "Review",
      position: 0,
      previewUrl: "https://preview.example.test/v1",
    }),
    env,
  );
  const milestone = await database
    .prepare("SELECT id FROM milestones WHERE project_id=?")
    .bind(ids.project)
    .first<{ id: string }>();
  if (!milestone) throw new Error("milestone was not created");
  for (const action of ["start", "ready"] as const) {
    const response = await app.request(
      `/api/admin/projects/${ids.project}/milestones/${milestone.id}/${action}`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(response.status, await response.text()).toBe(200);
  }
  return milestone.id;
}

async function cookie(userId: string) {
  const token = `token-${userId}`;
  await database
    .prepare("INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,?)")
    .bind(
      crypto.randomUUID(),
      userId,
      await hashAuthToken(token, env.AUTH_TOKEN_SECRET),
      4_000_000_000_000,
    )
    .run();
  return `clientflow_session=${token}`;
}

function request(method: string, auth: string, body?: unknown): RequestInit {
  return {
    method,
    headers: {
      Origin: origin,
      Cookie: auth,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
}

beforeEach(reset);

describe("project operations", () => {
  it("conceals wrong-origin comments and leaves no comment, activity, or delivery after throttling", async () => {
    const client = await cookie(ids.user);
    const path = `/api/projects/${ids.project}/comments`;
    const command = { content: "Synthetic review note." };
    const app = createApp({
      writeRateLimit: async () => {
        throw new RateLimited();
      },
    });
    expect(
      (
        await app.request(
          path,
          {
            method: "POST",
            headers: { Cookie: client, "Content-Type": "application/json" },
            body: JSON.stringify(command),
          },
          env,
        )
      ).status,
    ).toBe(403);
    expect((await app.request(path, request("POST", client, command), env)).status).toBe(429);
    const rows = await Promise.all([
      database.prepare("SELECT count(*) AS count FROM comments").first<{ count: number }>(),
      database.prepare("SELECT count(*) AS count FROM activity_events").first<{ count: number }>(),
      database
        .prepare("SELECT count(*) AS count FROM notification_deliveries")
        .first<{ count: number }>(),
    ]);
    expect(rows.map((row) => row?.count)).toEqual([0, 0, 0]);
  });

  it("scopes owner summaries and filtered collections to the requested workspace", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    await database.batch([
      database
        .prepare(
          "INSERT INTO inquiries (id,workspace_id,contact_name,contact_email,project_type,project_summary,requirements_json,integrations_json,design_readiness,requires_authentication,requires_payments,budget_range,timeline,reference_urls_json,score_points,score_complexity,score_engagement,score_reasons_json,status,created_at,updated_at) VALUES (?,?,?,'ada@example.test','website','A synthetic project summary for owner metrics.','[]','[]','ready',0,0,'5k-10k','flexible','[]',3,'MEDIUM','4-6 weeks','[]','CLIENT_CREATED',?,?)",
        )
        .bind(
          crypto.randomUUID(),
          ids.workspace,
          "Ada Studio",
          Date.parse("2026-01-01T00:00:00Z"),
          Date.parse("2026-01-01T00:00:00Z"),
        ),
      database
        .prepare(
          "INSERT INTO inquiries (id,workspace_id,contact_name,contact_email,project_type,project_summary,requirements_json,integrations_json,design_readiness,requires_authentication,requires_payments,budget_range,timeline,reference_urls_json,score_points,score_complexity,score_engagement,score_reasons_json,status,created_at,updated_at) VALUES (?,?,?,'ben@example.test','website','A synthetic project summary for owner metrics.','[]','[]','ready',0,0,'5k-10k','flexible','[]',3,'MEDIUM','4-6 weeks','[]','INQUIRY',?,?)",
        )
        .bind(
          crypto.randomUUID(),
          ids.workspace,
          "Ben Studio",
          Date.parse("2026-01-02T00:00:00Z"),
          Date.parse("2026-01-02T00:00:00Z"),
        ),
      database.prepare("UPDATE projects SET status='ACTIVE' WHERE id=?").bind(ids.project),
      database
        .prepare(
          "INSERT INTO milestones (id,project_id,title,position,status) VALUES (?,?,?,0,'READY_FOR_REVIEW')",
        )
        .bind(ids.milestone, ids.project, "Review"),
    ]);
    const summary = await app.request(
      `/api/admin/summary?workspaceId=${ids.workspace}`,
      request("GET", owner),
      env,
    );
    expect(summary.status).toBe(200);
    expect(await summary.json()).toMatchObject({
      conversion: { total: 2, converted: 1, percent: 50 },
      activeProjects: 1,
      pendingMilestoneReviews: 1,
      leadStatuses: { INQUIRY: 1, CLIENT_CREATED: 1 },
    });
    const clients = await app.request(
      `/api/admin/clients?workspaceId=${ids.workspace}&status=ACTIVE&search=Client&createdFrom=2026-01-01&limit=1`,
      request("GET", owner),
      env,
    );
    expect(clients.status).toBe(200);
    expect(
      (await clients.json<{ items: { id: string }[] }>()).items.map((item) => item.id),
    ).toEqual([ids.client]);
    const projects = await app.request(
      `/api/admin/projects?workspaceId=${ids.workspace}&status=ACTIVE&search=Engagement&limit=1`,
      request("GET", owner),
      env,
    );
    expect(projects.status).toBe(200);
    expect(
      (await projects.json<{ items: { id: string }[] }>()).items.map((item) => item.id),
    ).toEqual([ids.project]);
    expect(
      (
        await app.request(
          `/api/admin/summary?workspaceId=${crypto.randomUUID()}`,
          request("GET", owner),
          env,
        )
      ).status,
    ).toBe(403);
  });

  it("lists project aggregates with one D1 query independent of page size", async () => {
    const another = crypto.randomUUID();
    await database
      .prepare(
        "INSERT INTO projects (id,workspace_id,client_id,name,status) VALUES (?,?,?,'Second engagement','DRAFT')",
      )
      .bind(another, ids.workspace, ids.client)
      .run();
    let count = 0;
    const counted = {
      prepare: (query: string) => {
        count += 1;
        return database.prepare(query);
      },
    } as D1Database;
    const first = await listProjects({ database: counted, workspaceId: ids.workspace, limit: 1 });
    expect(count).toBe(1);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).toBeTruthy();
    count = 0;
    const all = await listProjects({ database: counted, workspaceId: ids.workspace, limit: 100 });
    expect(count).toBe(1);
    expect(all.items).toHaveLength(2);
  });

  it("pages client ties without duplicate rows and enforces the collection bound", async () => {
    const newer = crypto.randomUUID();
    await database
      .prepare(
        "INSERT INTO clients (id,workspace_id,name,primary_email,status,created_at,updated_at) VALUES (?,?,?,'newer@example.test','ACTIVE',?,?)",
      )
      .bind(newer, ids.workspace, "Newer Client", 2_000_000_000_000, 2_000_000_000_000)
      .run();
    const app = createApp();
    const owner = await cookie(ids.owner);
    const path = `/api/admin/clients?workspaceId=${ids.workspace}&limit=1`;
    const first = await app.request(path, request("GET", owner), env);
    const page = await first.json<{ items: { id: string }[]; nextCursor: string }>();
    expect(page.items.map((item) => item.id)).toEqual([newer]);
    const second = await app.request(
      `${path}&cursor=${encodeURIComponent(page.nextCursor)}`,
      request("GET", owner),
      env,
    );
    expect((await second.json<{ items: { id: string }[] }>()).items.map((item) => item.id)).toEqual(
      [ids.client],
    );
    expect(
      (
        await app.request(
          `/api/admin/clients?workspaceId=${ids.workspace}&limit=101`,
          request("GET", owner),
          env,
        )
      ).status,
    ).toBe(400);
  });

  it("returns zero conversion for an empty inquiry cohort", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const response = await app.request(
      `/api/admin/summary?workspaceId=${ids.workspace}`,
      request("GET", owner),
      env,
    );
    expect(await response.json()).toMatchObject({
      conversion: { total: 0, converted: 0, percent: 0 },
      activeProjects: 0,
      pendingMilestoneReviews: 0,
    });
  });

  it("keeps collections and aggregates separate even for an owner of two workspaces", async () => {
    const secondWorkspace = crypto.randomUUID();
    const secondClient = crypto.randomUUID();
    const secondProject = crypto.randomUUID();
    await database.batch([
      database
        .prepare(
          "INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,'Second Studio','second-studio')",
        )
        .bind(secondWorkspace, ids.owner),
      database
        .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,'OWNER')")
        .bind(secondWorkspace, ids.owner),
      database
        .prepare(
          "INSERT INTO clients (id,workspace_id,name,primary_email,status) VALUES (?,?,?,'other@example.test','ACTIVE')",
        )
        .bind(secondClient, secondWorkspace, "Other Client"),
      database
        .prepare(
          "INSERT INTO projects (id,workspace_id,client_id,name,status) VALUES (?,?,?,'Other Project','ACTIVE')",
        )
        .bind(secondProject, secondWorkspace, secondClient),
    ]);
    const app = createApp();
    const owner = await cookie(ids.owner);
    const first = await app.request(
      `/api/admin/summary?workspaceId=${ids.workspace}`,
      request("GET", owner),
      env,
    );
    const second = await app.request(
      `/api/admin/summary?workspaceId=${secondWorkspace}`,
      request("GET", owner),
      env,
    );
    expect(await first.json()).toMatchObject({ activeProjects: 0 });
    expect(await second.json()).toMatchObject({ activeProjects: 1 });
    const projects = await app.request(
      `/api/admin/projects?workspaceId=${ids.workspace}&search=Other`,
      request("GET", owner),
      env,
    );
    expect((await projects.json<{ items: unknown[] }>()).items).toEqual([]);
    const clients = await app.request(
      `/api/admin/clients?workspaceId=${ids.workspace}&search=Other`,
      request("GET", owner),
      env,
    );
    expect((await clients.json<{ items: unknown[] }>()).items).toEqual([]);
  });

  it("records standalone client and milestone creation without duplicate or failed-operation events", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await app.request(
      "/api/admin/clients",
      request("POST", owner, {
        workspaceId: ids.workspace,
        name: "New Synthetic Client",
        primaryEmail: "new@example.test",
      }),
      env,
    );
    expect(client.status).toBe(201);
    const milestone = await app.request(
      `/api/admin/projects/${ids.project}/milestones`,
      request("POST", owner, {
        workspaceId: ids.workspace,
        title: "Plan",
        position: 0,
      }),
      env,
    );
    expect(milestone.status).toBe(201);
    const duplicate = await app.request(
      `/api/admin/projects/${ids.project}/milestones`,
      request("POST", owner, {
        workspaceId: ids.workspace,
        title: "Duplicate",
        position: 0,
      }),
      env,
    );
    expect(duplicate.status).not.toBe(201);
    const events = await database
      .prepare(
        "SELECT event_type, COUNT(*) AS total FROM activity_events WHERE workspace_id=? AND event_type IN ('CLIENT_CREATED','MILESTONE_CREATED') GROUP BY event_type ORDER BY event_type",
      )
      .bind(ids.workspace)
      .all<{ event_type: string; total: number }>();
    expect(events.results).toEqual([
      { event_type: "CLIENT_CREATED", total: 1 },
      { event_type: "MILESTONE_CREATED", total: 1 },
    ]);
  });
  it("enforces delivery gates and writes completion activity atomically", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const activate = await app.request(
      `/api/admin/projects/${ids.project}/activate`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(activate.status, await activate.text()).toBe(200);
    expect(
      await database
        .prepare("SELECT start_date FROM projects WHERE id=?")
        .bind(ids.project)
        .first(),
    ).toMatchObject({ start_date: expect.any(Number) });
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/deliver`,
          request("POST", owner, { workspaceId: ids.workspace }),
          env,
        )
      ).status,
    ).toBe(409);
    await database
      .prepare(
        "INSERT INTO milestones (id,project_id,title,position,status,approved_at) VALUES (?,?,?,0,'APPROVED',?)",
      )
      .bind(ids.milestone, ids.project, "Approved", Date.now())
      .run();
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/deliver`,
          request("POST", owner, { workspaceId: ids.workspace }),
          env,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/complete`,
          request("POST", owner, { workspaceId: ids.workspace }),
          env,
        )
      ).status,
    ).toBe(200);
    expect(
      await database
        .prepare("SELECT status, completed_at FROM projects WHERE id=?")
        .bind(ids.project)
        .first(),
    ).toMatchObject({ status: "COMPLETED" });
    expect(
      await database
        .prepare(
          "SELECT event_type FROM activity_events WHERE project_id=? AND event_type='PROJECT_COMPLETED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ event_type: "PROJECT_COMPLETED" });
    const events = await database
      .prepare(
        "SELECT event_type FROM activity_events WHERE project_id=? AND event_type IN ('PROJECT_ACTIVATED','PROJECT_DELIVERED','PROJECT_COMPLETED') ORDER BY created_at, id",
      )
      .bind(ids.project)
      .all<{ event_type: string }>();
    expect(events.results.map((event) => event.event_type).sort()).toEqual([
      "PROJECT_ACTIVATED",
      "PROJECT_COMPLETED",
      "PROJECT_DELIVERED",
    ]);
  });

  it("permits the revision loop only for an assigned client and conceals foreign projects", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    await app.request(
      `/api/admin/projects/${ids.project}/activate`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    const create = await app.request(
      `/api/admin/projects/${ids.project}/milestones`,
      request("POST", owner, {
        workspaceId: ids.workspace,
        title: "Review",
        position: 0,
        previewUrl: "https://preview.example.test/v1",
      }),
      env,
    );
    expect(create.status, await create.text()).toBe(201);
    const milestone = await database
      .prepare("SELECT id FROM milestones WHERE project_id=?")
      .bind(ids.project)
      .first<{ id: string }>();
    if (!milestone) throw new Error("milestone was not created");
    await app.request(
      `/api/admin/projects/${ids.project}/milestones/${milestone.id}/start`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    await app.request(
      `/api/admin/projects/${ids.project}/milestones/${milestone.id}/ready`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}/milestones/${milestone.id}/request-changes`,
          request("POST", client, { content: "Please adjust the hero spacing." }),
          env,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}/milestones/${milestone.id}/approve`,
          request("POST", client),
          env,
        )
      ).status,
    ).toBe(409);
    await app.request(
      `/api/admin/projects/${ids.project}/milestones/${milestone.id}/ready`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}/milestones/${milestone.id}/approve`,
          request("POST", client),
          env,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request(
          "/api/projects/20000000-0000-4000-8000-000000000001",
          request("GET", client),
          env,
        )
      ).status,
    ).toBe(404);
  });

  it("uses transition fences so simultaneous review and completion actions have one winner", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const milestoneId = await prepareReview(app, owner);
    const approvals = await Promise.all(
      [0, 1].map(() =>
        app.request(
          `/api/projects/${ids.project}/milestones/${milestoneId}/approve`,
          request("POST", client),
          env,
        ),
      ),
    );
    expect(approvals.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM activity_events WHERE project_id=? AND event_type='MILESTONE_APPROVED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 1 });

    await database
      .prepare("UPDATE projects SET status='DELIVERED' WHERE id=?")
      .bind(ids.project)
      .run();
    const completions = await Promise.all(
      [0, 1].map(() =>
        app.request(
          `/api/admin/projects/${ids.project}/complete`,
          request("POST", owner, { workspaceId: ids.workspace }),
          env,
        ),
      ),
    );
    expect(completions.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM activity_events WHERE project_id=? AND event_type='PROJECT_COMPLETED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 1 });
  });

  it("rolls a guarded milestone state back when activity persistence fails", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const milestoneId = await prepareReview(app, owner);
    await database
      .prepare(
        "CREATE TRIGGER fail_project_activity BEFORE INSERT ON activity_events WHEN NEW.event_type='MILESTONE_APPROVED' BEGIN SELECT RAISE(FAIL, 'synthetic'); END",
      )
      .run();
    const response = await app.request(
      `/api/projects/${ids.project}/milestones/${milestoneId}/approve`,
      request("POST", client),
      env,
    );
    expect(response.status).toBe(500);
    expect(
      await database.prepare("SELECT status FROM milestones WHERE id=?").bind(milestoneId).first(),
    ).toEqual({ status: "READY_FOR_REVIEW" });
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM activity_events WHERE project_id=? AND event_type='MILESTONE_APPROVED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 0 });
  });

  it("allows one simultaneous change request and rejects client schedule edits and invalid cursors", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const milestoneId = await prepareReview(app, owner);
    const changes = await Promise.all(
      [0, 1].map(() =>
        app.request(
          `/api/projects/${ids.project}/milestones/${milestoneId}/request-changes`,
          request("POST", client, { content: "Please revise this checkpoint." }),
          env,
        ),
      ),
    );
    expect(changes.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM comments WHERE project_id=? AND milestone_id=? AND kind='CHANGE_REQUEST'",
        )
        .bind(ids.project, milestoneId)
        .first(),
    ).toEqual({ count: 1 });
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM activity_events WHERE project_id=? AND event_type='MILESTONE_CHANGES_REQUESTED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 1 });
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}`,
          request("PATCH", client, { name: "Attacker edit" }),
          env,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}/activity?limit=20&cursor=invalid`,
          request("GET", client),
          env,
        )
      ).status,
    ).toBe(400);
  });

  it("returns only live assigned projects and client-safe paginated activity", async () => {
    const app = createApp();
    const client = await cookie(ids.user);
    const listed = await app.request("/api/projects?limit=20", request("GET", client), env);
    expect(listed.status).toBe(200);
    expect((await listed.json<{ items: { id: string }[] }>()).items).toEqual([
      expect.objectContaining({ id: ids.project }),
    ]);
    await database
      .prepare("UPDATE project_members SET revoked_at=? WHERE project_id=? AND user_id=?")
      .bind(Date.now(), ids.project, ids.user)
      .run();
    const revoked = await app.request("/api/projects?limit=20", request("GET", client), env);
    expect(revoked.status).toBe(401);
    await database
      .prepare("UPDATE project_members SET revoked_at=NULL WHERE project_id=? AND user_id=?")
      .bind(ids.project, ids.user)
      .run();

    const statements = Array.from({ length: 22 }, (_, index) =>
      database
        .prepare(
          "INSERT INTO activity_events (id,workspace_id,project_id,actor_user_id,actor_type,event_type,metadata_json,created_at) VALUES (?,?,?,?, 'AUTHENTICATED', ?, '{}', ?)",
        )
        .bind(
          `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
          ids.workspace,
          ids.project,
          ids.owner,
          index === 0 ? "FILE_UPLOADED" : "COMMENT_CREATED",
          2_000_000_000_000,
        ),
    );
    await database.batch(statements);
    const first = await app.request(
      `/api/projects/${ids.project}/activity?limit=20`,
      request("GET", client),
      env,
    );
    const firstBody = await first.json<{
      items: Record<string, unknown>[];
      nextCursor: string | null;
    }>();
    expect(firstBody.items).toHaveLength(20);
    expect(firstBody.nextCursor).toEqual(expect.any(String));
    expect(Object.keys(firstBody.items[0] ?? {}).sort()).toEqual([
      "createdAt",
      "eventType",
      "file",
      "id",
      "milestone",
    ]);
    const second = await app.request(
      `/api/projects/${ids.project}/activity?limit=20&cursor=${encodeURIComponent(firstBody.nextCursor ?? "")}`,
      request("GET", client),
      env,
    );
    const secondBody = await second.json<{
      items: { eventType: string; id: string }[];
      nextCursor: null;
    }>();
    expect(secondBody.items).toHaveLength(2);
    expect(
      [...firstBody.items, ...secondBody.items].some((item) => item.eventType === "FILE_UPLOADED"),
    ).toBe(true);
    expect(new Set([...firstBody.items, ...secondBody.items].map((item) => item.id)).size).toBe(22);
  });

  it("allows owner feedback and rejects a milestone from another project without an orphan event", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const foreignProject = "20000000-0000-4000-8000-000000000001";
    const foreignMilestone = "20000000-0000-4000-8000-000000000002";
    await database.batch([
      database
        .prepare("INSERT INTO projects (id,workspace_id,client_id,name) VALUES (?,?,?,?)")
        .bind(foreignProject, ids.workspace, ids.client, "Foreign"),
      database
        .prepare("INSERT INTO milestones (id,project_id,title,position) VALUES (?,?,?,0)")
        .bind(foreignMilestone, foreignProject, "Foreign milestone"),
    ]);
    const invalid = await app.request(
      `/api/admin/projects/${ids.project}/comments`,
      request("POST", owner, {
        workspaceId: ids.workspace,
        content: "Wrong link",
        kind: "GENERAL",
        milestoneId: foreignMilestone,
      }),
      env,
    );
    expect(invalid.status).toBe(404);
    expect(
      await database
        .prepare("SELECT count(*) AS count FROM activity_events WHERE project_id=?")
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 0 });
    const valid = await app.request(
      `/api/admin/projects/${ids.project}/comments`,
      request("POST", owner, {
        workspaceId: ids.workspace,
        content: "Owner update",
        kind: "GENERAL",
      }),
      env,
    );
    expect(valid.status, await valid.text()).toBe(201);
  });
});

describe("project operation regressions", () => {
  it("notifies the client on every review round, not only the first", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    await database.prepare("DELETE FROM notification_deliveries").run();
    const milestone = await prepareReview(app, owner);
    const changes = await app.request(
      `/api/projects/${ids.project}/milestones/${milestone}/request-changes`,
      request("POST", client, { content: "Please adjust the hero spacing." }),
      env,
    );
    expect(changes.status, await changes.text()).toBe(200);
    const ready = await app.request(
      `/api/admin/projects/${ids.project}/milestones/${milestone}/ready`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(ready.status, await ready.text()).toBe(200);
    expect(
      await database
        .prepare(
          "SELECT count(*) count FROM notification_deliveries WHERE template='MILESTONE_READY'",
        )
        .first<{ count: number }>(),
    ).toEqual({ count: 2 });
  });

  it("returns the newest 100 comments in chronological order", async () => {
    const app = createApp();
    const client = await cookie(ids.user);
    await database.batch(
      Array.from({ length: 105 }, (_, index) =>
        database
          .prepare(
            "INSERT INTO comments (id,project_id,author_user_id,kind,content,created_at,updated_at) VALUES (?,?,?,'GENERAL',?,?,?)",
          )
          .bind(crypto.randomUUID(), ids.project, ids.user, `Comment ${index}`, index, index),
      ),
    );
    const response = await app.request(
      `/api/projects/${ids.project}/comments`,
      request("GET", client),
      env,
    );
    const comments = await response.json<{ content: string }[]>();
    expect(comments).toHaveLength(100);
    expect(comments[0]?.content).toBe("Comment 5");
    expect(comments.at(-1)?.content).toBe("Comment 104");
  });

  it("rejects malformed change requests, duplicate client emails, and draft-project milestone moves", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const malformed = await app.request(
      `/api/projects/${ids.project}/milestones/${ids.milestone}/request-changes`,
      {
        method: "POST",
        headers: { Origin: origin, Cookie: client, "Content-Type": "application/json" },
        body: "{not json",
      },
      env,
    );
    expect(malformed.status).toBe(400);
    const duplicate = await app.request(
      "/api/admin/clients",
      request("POST", owner, {
        workspaceId: ids.workspace,
        name: "Duplicate",
        primaryEmail: "client@example.test",
      }),
      env,
    );
    expect(duplicate.status).toBe(409);
    await database
      .prepare(
        "INSERT INTO milestones (id,project_id,title,position,status) VALUES (?,?,'Draft',0,'PLANNED')",
      )
      .bind(ids.milestone, ids.project)
      .run();
    const start = await app.request(
      `/api/admin/projects/${ids.project}/milestones/${ids.milestone}/start`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(start.status).toBe(409);
  });
});

describe("live-test fixes", () => {
  it("moves a milestone without a preview URL through review and approval", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    await app.request(
      `/api/admin/projects/${ids.project}/activate`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    await app.request(
      `/api/admin/projects/${ids.project}/milestones`,
      request("POST", owner, { workspaceId: ids.workspace, title: "Design", position: 0 }),
      env,
    );
    const milestone = await database
      .prepare("SELECT id FROM milestones WHERE project_id=?")
      .bind(ids.project)
      .first<{ id: string }>();
    for (const action of ["start", "ready"] as const) {
      const response = await app.request(
        `/api/admin/projects/${ids.project}/milestones/${milestone?.id}/${action}`,
        request("POST", owner, { workspaceId: ids.workspace }),
        env,
      );
      expect(response.status, await response.text()).toBe(200);
    }
    const illegal = await app.request(
      `/api/admin/projects/${ids.project}/milestones/${milestone?.id}/start`,
      request("POST", owner, { workspaceId: ids.workspace }),
      env,
    );
    expect(illegal.status).toBe(409);
    expect(await illegal.json()).toEqual({
      error: expect.objectContaining({
        code: "ILLEGAL_MILESTONE_TRANSITION",
        message: expect.stringContaining("ready for review"),
      }),
    });
    const listed = await app.request("/api/projects?limit=20", request("GET", client), env);
    const [summary] = (
      await listed.json<{
        items: Array<{
          awaitingReview: number;
          nextAction: string;
          nextMilestone: { title: string; status: string } | null;
        }>;
      }>()
    ).items;
    expect(summary).toMatchObject({
      awaitingReview: 1,
      nextAction: "REVIEW_MILESTONE",
      nextMilestone: { title: "Design", status: "READY_FOR_REVIEW" },
    });
    const approved = await app.request(
      `/api/projects/${ids.project}/milestones/${milestone?.id}/approve`,
      request("POST", client),
      env,
    );
    expect(approved.status, await approved.text()).toBe(200);
  });

  it("threads replies one level deep, keeps edits and deletes to the author, and exposes roles", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    await database.prepare("DELETE FROM notification_deliveries").run();
    type Comment = {
      authorRole: string;
      authorUserId: string;
      content: string;
      deletedAt: number | null;
      editedAt: number | null;
      id: string;
      parentId: string | null;
    };
    const posted = await app.request(
      `/api/projects/${ids.project}/comments`,
      request("POST", client, { content: "**Top** level", kind: "GENERAL" }),
      env,
    );
    expect(posted.status).toBe(201);
    const [top] = await posted.json<Comment[]>();
    expect(top).toMatchObject({ authorRole: "CLIENT", authorUserId: ids.user, parentId: null });
    expect(
      await database
        .prepare("SELECT count(*) count FROM notification_deliveries WHERE idempotency_key LIKE ?")
        .bind(`%/${top?.id}/%`)
        .first<{ count: number }>(),
    ).toEqual({ count: 1 });

    const reply = await app.request(
      `/api/admin/projects/${ids.project}/comments`,
      request("POST", owner, {
        workspaceId: ids.workspace,
        content: "Owner reply",
        kind: "GENERAL",
        parentId: top?.id,
      }),
      env,
    );
    expect(reply.status, await reply.clone().text()).toBe(201);
    const replyRow = (await reply.json<Comment[]>()).find((item) => item.parentId === top?.id);
    expect(replyRow).toMatchObject({ authorRole: "OWNER", authorUserId: ids.owner });

    const nested = await app.request(
      `/api/projects/${ids.project}/comments`,
      request("POST", client, { content: "Too deep", kind: "GENERAL", parentId: replyRow?.id }),
      env,
    );
    expect(nested.status).toBe(400);
    expect(await nested.json()).toEqual({
      error: expect.objectContaining({ code: "INVALID_PARENT" }),
    });

    const foreignEdit = await app.request(
      `/api/admin/projects/${ids.project}/comments/${top?.id}`,
      request("PATCH", owner, { workspaceId: ids.workspace, content: "Hijacked" }),
      env,
    );
    expect(foreignEdit.status).toBe(404);
    const edited = await app.request(
      `/api/projects/${ids.project}/comments/${top?.id}`,
      request("PATCH", client, { content: "Edited text" }),
      env,
    );
    expect(edited.status).toBe(200);
    const editedRow = (await edited.json<Comment[]>()).find((item) => item.id === top?.id);
    expect(editedRow?.content).toBe("Edited text");
    expect(editedRow?.editedAt).toEqual(expect.any(Number));

    const foreignDelete = await app.request(
      `/api/admin/projects/${ids.project}/comments/${top?.id}?workspaceId=${ids.workspace}`,
      request("DELETE", owner),
      env,
    );
    expect(foreignDelete.status).toBe(404);
    const deleted = await app.request(
      `/api/projects/${ids.project}/comments/${top?.id}`,
      request("DELETE", client),
      env,
    );
    expect(deleted.status).toBe(200);
    const afterDelete = await deleted.json<Comment[]>();
    const deletedRow = afterDelete.find((item) => item.id === top?.id);
    expect(deletedRow).toMatchObject({ content: "", deletedAt: expect.any(Number) });
    expect(JSON.stringify(afterDelete)).not.toContain("Edited text");
    expect(afterDelete.some((item) => item.id === replyRow?.id)).toBe(true);

    const replyToDeleted = await app.request(
      `/api/projects/${ids.project}/comments`,
      request("POST", client, { content: "Late reply", kind: "GENERAL", parentId: top?.id }),
      env,
    );
    expect(replyToDeleted.status).toBe(400);
  });

  it("updates only the signed-in user's display name", async () => {
    const app = createApp();
    const client = await cookie(ids.user);
    const invalid = await app.request(
      "/api/auth/me",
      request("PATCH", client, { name: "  " }),
      env,
    );
    expect(invalid.status).toBe(400);
    const anonymous = await app.request(
      "/api/auth/me",
      {
        method: "PATCH",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: "{}",
      },
      env,
    );
    expect(anonymous.status).toBe(401);
    const updated = await app.request(
      "/api/auth/me",
      request("PATCH", client, { name: "  Jordan Reyes  " }),
      env,
    );
    expect(updated.status, await updated.clone().text()).toBe(200);
    expect(await updated.json()).toEqual({
      user: { id: ids.user, email: "client@example.test", name: "Jordan Reyes" },
    });
    expect(
      await database
        .prepare("SELECT name FROM users WHERE id=?")
        .bind(ids.owner)
        .first<{ name: string }>(),
    ).toEqual({ name: "Owner" });
  });
});
