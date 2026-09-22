import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashAuthToken } from "../lib/auth-tokens";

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
