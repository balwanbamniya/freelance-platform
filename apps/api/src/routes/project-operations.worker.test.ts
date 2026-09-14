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
});
