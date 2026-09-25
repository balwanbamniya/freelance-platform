import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hashAuthToken } from "../lib/auth-tokens";
import { NotFound, RateLimited } from "../lib/errors";
import { listProjectFiles, uploadProjectFile } from "../services/file.service";
import { listActivity } from "../services/project.service";

const database = env.DB;
const files = env.FILES;
const ids = {
  client: "40000000-0000-4000-8000-000000000001",
  foreignMilestone: "40000000-0000-4000-8000-000000000002",
  foreignProject: "40000000-0000-4000-8000-000000000003",
  owner: "40000000-0000-4000-8000-000000000004",
  project: "40000000-0000-4000-8000-000000000005",
  user: "40000000-0000-4000-8000-000000000006",
  workspace: "40000000-0000-4000-8000-000000000007",
};
const origin = "http://127.0.0.1:5174";

async function reset() {
  await database.prepare("DROP TRIGGER IF EXISTS fail_file_activity").run();
  await database.batch([
    database.prepare("DELETE FROM files"),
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
      .bind(ids.owner, "owner-files@example.test", "Owner"),
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind(ids.user, "client-files@example.test", "Client"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
      .bind(ids.workspace, ids.owner, "Workspace", "file-workspace"),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?,'OWNER')")
      .bind(ids.workspace, ids.owner),
    database
      .prepare(
        "INSERT INTO clients (id,workspace_id,name,primary_email,status) VALUES (?,?,?,?,'ACTIVE')",
      )
      .bind(ids.client, ids.workspace, "Client", "client-files@example.test"),
    database
      .prepare("INSERT INTO projects (id,workspace_id,client_id,name) VALUES (?,?,?,?)")
      .bind(ids.project, ids.workspace, ids.client, "Engagement"),
    database
      .prepare("INSERT INTO projects (id,workspace_id,client_id,name) VALUES (?,?,?,?)")
      .bind(ids.foreignProject, ids.workspace, ids.client, "Foreign"),
    database
      .prepare("INSERT INTO milestones (id,project_id,title,position) VALUES (?,?,?,0)")
      .bind(ids.foreignMilestone, ids.foreignProject, "Foreign milestone"),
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
  const token = `file-token-${userId}`;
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

function uploadRequest(cookieValue: string, bytes: Uint8Array, type = "application/pdf") {
  return {
    method: "POST",
    headers: {
      "Content-Length": String(bytes.byteLength),
      "Content-Type": type,
      Cookie: cookieValue,
      Origin: origin,
    },
    body: bytes.buffer as ArrayBuffer,
  } satisfies RequestInit;
}

beforeEach(reset);

describe("project files", () => {
  it("keeps file and timeline statements constant across page sizes with indexed plans", async () => {
    for (const number of [1, 2, 3]) {
      await database
        .prepare(
          "INSERT INTO files (id,workspace_id,project_id,uploaded_by_user_id,r2_key,original_name,content_type,size,availability_state,created_at) VALUES (?,?,?,?,?,?,?,?,'AVAILABLE',?)",
        )
        .bind(
          `measured-file-${number}`,
          ids.workspace,
          ids.project,
          ids.owner,
          `measured-key-${number}`,
          `synthetic-${number}.pdf`,
          "application/pdf",
          8,
          number,
        )
        .run();
      await database
        .prepare(
          "INSERT INTO activity_events (id,workspace_id,project_id,actor_user_id,actor_type,event_type,metadata_json,created_at) VALUES (?,?,?,?,'AUTHENTICATED','FILE_UPLOADED','{}',?)",
        )
        .bind(`measured-event-${number}`, ids.workspace, ids.project, ids.owner, number)
        .run();
    }
    for (const limit of [1, 100]) {
      let statements = 0;
      const tracked = {
        prepare(query: string) {
          statements += 1;
          return database.prepare(query);
        },
      } as D1Database;
      const page = await listProjectFiles({
        database: tracked,
        projectId: ids.project,
        workspaceId: ids.workspace,
        limit,
      });
      expect(page.items).toHaveLength(Math.min(limit, 3));
      expect(statements).toBe(1);
      statements = 0;
      const activity = await listActivity({
        database: tracked,
        projectId: ids.project,
        workspaceId: ids.workspace,
        limit,
      });
      expect(activity.items).toHaveLength(Math.min(limit, 3));
      expect(statements).toBe(2);
    }
    const filePlan = await database
      .prepare(
        "EXPLAIN QUERY PLAN SELECT id FROM files WHERE workspace_id=? AND project_id=? AND availability_state='AVAILABLE' ORDER BY created_at DESC,id DESC LIMIT 20",
      )
      .bind(ids.workspace, ids.project)
      .all<{ detail: string }>();
    const activityPlan = await database
      .prepare(
        "EXPLAIN QUERY PLAN SELECT id FROM activity_events WHERE project_id=? ORDER BY created_at DESC,id DESC LIMIT 20",
      )
      .bind(ids.project)
      .all<{ detail: string }>();
    expect(filePlan.results.map((row) => row.detail).join(" ")).toContain(
      "files_project_availability_created_at_idx",
    );
    expect(activityPlan.results.map((row) => row.detail).join(" ")).toContain(
      "activity_events_project_created_at_id_idx",
    );
  });

  it("rejects absent or foreign write origins before R2 or D1 changes", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const payload = uploadRequest(owner, new TextEncoder().encode("synthetic"));
    const path = `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=safe.pdf`;
    const before = await files.list({
      prefix: `workspaces/${ids.workspace}/projects/${ids.project}/`,
    });
    for (const forbiddenOrigin of [
      undefined,
      "https://foreign.example.test",
      "http://127.0.0.1:5173",
    ]) {
      const headers = { ...payload.headers };
      if (forbiddenOrigin) headers.Origin = forbiddenOrigin;
      else delete (headers as { Origin?: string }).Origin;
      const response = await app.request(path, { ...payload, headers }, env);
      expect(response.status).toBe(403);
    }
    const stored = await database
      .prepare("SELECT count(*) AS count FROM files")
      .first<{ count: number }>();
    const after = await files.list({
      prefix: `workspaces/${ids.workspace}/projects/${ids.project}/`,
    });
    expect(stored?.count).toBe(0);
    expect(after.objects.length).toBe(before.objects.length);
  });

  it("rejects throttled uploads before R2, activity, or notification work", async () => {
    const owner = await cookie(ids.owner);
    const before = await files.list({
      prefix: `workspaces/${ids.workspace}/projects/${ids.project}/`,
    });
    const app = createApp({
      writeRateLimit: async () => {
        throw new RateLimited();
      },
    });
    const response = await app.request(
      `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=safe.pdf`,
      uploadRequest(owner, new TextEncoder().encode("synthetic")),
      env,
    );
    expect(response.status).toBe(429);
    const rows = await Promise.all([
      database.prepare("SELECT count(*) AS count FROM files").first<{ count: number }>(),
      database.prepare("SELECT count(*) AS count FROM activity_events").first<{ count: number }>(),
      database
        .prepare("SELECT count(*) AS count FROM notification_deliveries")
        .first<{ count: number }>(),
    ]);
    expect(rows.map((row) => row?.count)).toEqual([0, 0, 0]);
    const after = await files.list({
      prefix: `workspaces/${ids.workspace}/projects/${ids.project}/`,
    });
    expect(after.objects.length).toBe(before.objects.length);
  });

  it("lists only available, safe file metadata for the authorized project", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const bytes = new TextEncoder().encode("listed file");
    const created = await app.request(
      `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=deliverable.pdf`,
      uploadRequest(owner, bytes),
      env,
    );
    expect(created.status).toBe(201);
    await database
      .prepare(
        "INSERT INTO files (id,workspace_id,project_id,uploaded_by_user_id,r2_key,original_name,content_type,size) VALUES (?,?,?,?,?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        ids.workspace,
        ids.project,
        ids.owner,
        "pending-key",
        "pending.pdf",
        "application/pdf",
        3,
      )
      .run();
    const listed = await app.request(
      `/api/projects/${ids.project}/files?limit=20`,
      { headers: { Cookie: client, Origin: origin } },
      env,
    );
    expect(listed.status).toBe(200);
    const body = await listed.json<{
      items: Array<Record<string, unknown>>;
      nextCursor: string | null;
    }>();
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      originalName: "deliverable.pdf",
      contentType: "application/pdf",
      uploader: { id: ids.owner },
    });
    expect(body.items[0]).not.toHaveProperty("r2Key");
    expect(body.nextCursor).toBeNull();
    const activity = await app.request(
      `/api/projects/${ids.project}/activity?limit=20`,
      { headers: { Cookie: client, Origin: origin } },
      env,
    );
    expect(
      (await activity.json<{ items: Array<{ file: { originalName: string } | null }> }>()).items[0]
        ?.file,
    ).toEqual(expect.objectContaining({ originalName: "deliverable.pdf" }));
    expect(
      (
        await app.request(
          `/api/projects/${ids.foreignProject}/files?limit=20`,
          { headers: { Cookie: client, Origin: origin } },
          env,
        )
      ).status,
    ).toBe(404);
  });

  it("creates matching owner metadata, object, activity, and a client-safe download", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const bytes = new TextEncoder().encode("synthetic pdf");
    const uploaded = await app.request(
      `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=proposal.pdf`,
      uploadRequest(owner, bytes),
      env,
    );
    expect(uploaded.status).toBe(201);
    const file = await uploaded.json<{ id: string; size: number; originalName: string }>();
    expect(file).toMatchObject({ originalName: "proposal.pdf", size: bytes.byteLength });
    const row = await database
      .prepare("SELECT r2_key, availability_state FROM files WHERE id=?")
      .bind(file.id)
      .first<{ r2_key: string; availability_state: string }>();
    expect(row).toEqual(expect.objectContaining({ availability_state: "AVAILABLE" }));
    expect(await files.get(row?.r2_key ?? "missing")).not.toBeNull();
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM activity_events WHERE project_id=? AND event_type='FILE_UPLOADED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 1 });

    const download = await app.request(
      `/api/projects/${ids.project}/files/${file.id}/download`,
      { headers: { Cookie: client, Origin: origin } },
      env,
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("Cache-Control")).toBe("private, no-store");
    expect(download.headers.get("Content-Disposition")).toContain("attachment");
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes);

    const clientUpload = await app.request(
      `/api/projects/${ids.project}/files?filename=client-note.pdf`,
      uploadRequest(client, new Uint8Array([7, 8])),
      env,
    );
    expect(clientUpload.status).toBe(201);
    expect(
      await database
        .prepare(
          "SELECT count(*) AS count FROM activity_events WHERE project_id=? AND event_type='FILE_UPLOADED'",
        )
        .bind(ids.project)
        .first(),
    ).toEqual({ count: 2 });
  });

  it("accepts text, markdown, csv, zip and svg uploads and always serves them as attachments", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const uploads = [
      ["notes.txt", "text/plain"],
      ["brief.md", "text/markdown"],
      ["data.csv", "text/csv"],
      ["assets.zip", "application/x-zip-compressed"],
      ["logo.svg", "image/svg+xml"],
    ] as const;
    const ids_: Record<string, string> = {};
    for (const [name, type] of uploads) {
      const response = await app.request(
        `/api/projects/${ids.project}/files?filename=${name}`,
        uploadRequest(
          client,
          new TextEncoder().encode(`<svg onload="alert(1)">${name}</svg>`),
          type,
        ),
        env,
      );
      expect(response.status, name).toBe(201);
      const body = await response.json<{ contentType: string; id: string }>();
      ids_[name] = body.id;
      if (name === "assets.zip") expect(body.contentType).toBe("application/zip");
    }
    const download = await app.request(
      `/api/admin/projects/${ids.project}/files/${ids_["logo.svg"]}/download?workspaceId=${ids.workspace}`,
      { headers: { Cookie: owner, Origin: origin } },
      env,
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("Content-Disposition")).toContain("attachment");
    expect(download.headers.get("X-Content-Type-Options")).toBe("nosniff");
    await download.arrayBuffer();
    const listed = await app.request(
      `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&limit=20`,
      { headers: { Cookie: owner, Origin: origin } },
      env,
    );
    const items = (
      await listed.json<{ items: Array<{ uploader: { id: string; role: string } }> }>()
    ).items;
    expect(
      items.every((item) => item.uploader.id === ids.user && item.uploader.role === "CLIENT"),
    ).toBe(true);
    const rejected = await app.request(
      `/api/projects/${ids.project}/files?filename=page.html`,
      uploadRequest(client, new Uint8Array([1]), "text/html"),
      env,
    );
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toEqual({
      error: expect.objectContaining({
        code: "UNSUPPORTED_FILE_TYPE",
        message: expect.stringContaining("Allowed:"),
      }),
    });
  });

  it("rejects invalid inputs and foreign milestone/file access without writing an available file", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const bytes = new Uint8Array([1]);
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=bad.html`,
          uploadRequest(owner, bytes, "text/html"),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=../../unsafe.pdf`,
          uploadRequest(owner, bytes),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=large.pdf`,
          {
            ...uploadRequest(owner, bytes),
            headers: {
              "Content-Length": String(25 * 1024 * 1024 + 1),
              "Content-Type": "application/pdf",
              Cookie: owner,
              Origin: origin,
            },
          },
          env,
        )
      ).status,
    ).toBe(413);
    expect(
      (
        await app.request(
          `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=foreign.pdf&milestoneId=${ids.foreignMilestone}`,
          uploadRequest(owner, bytes),
          env,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await app.request(
          `/api/projects/${ids.foreignProject}/files/40000000-0000-4000-8000-000000000010/download`,
          { headers: { Cookie: client, Origin: origin } },
          env,
        )
      ).status,
    ).toBe(404);
    expect(
      await database
        .prepare("SELECT count(*) AS count FROM files WHERE availability_state='AVAILABLE'")
        .first(),
    ).toEqual({ count: 0 });
  });

  it("removes an object and pending metadata if atomic activity finalization fails", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    await database
      .prepare(
        "CREATE TRIGGER fail_file_activity BEFORE INSERT ON activity_events WHEN NEW.event_type='FILE_UPLOADED' BEGIN SELECT RAISE(FAIL, 'synthetic'); END",
      )
      .run();
    const response = await app.request(
      `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=broken.pdf`,
      uploadRequest(owner, new Uint8Array([1, 2])),
      env,
    );
    expect(response.status).toBe(500);
    expect(await database.prepare("SELECT count(*) AS count FROM files").first()).toEqual({
      count: 0,
    });
    expect(
      await database
        .prepare("SELECT count(*) AS count FROM activity_events WHERE event_type='FILE_UPLOADED'")
        .first(),
    ).toEqual({ count: 0 });
  });

  it("cleans up when live authorization is lost after the R2 write", async () => {
    const writes: string[] = [];
    const deletes: string[] = [];
    const wrappedBucket = {
      ...files,
      async put(key: string, value: ReadableStream<Uint8Array>, options?: R2PutOptions) {
        writes.push(key);
        void value;
        void options;
        return { key, size: 1 } as R2Object;
      },
      async delete(key: string | string[]) {
        deletes.push(...(Array.isArray(key) ? key : [key]));
      },
    } as R2Bucket;
    await expect(
      uploadProjectFile({
        actorUserId: ids.user,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([1]));
            controller.close();
          },
        }),
        contentLength: "1",
        contentType: "application/pdf",
        database,
        files: wrappedBucket,
        originalName: "revoked.pdf",
        projectId: ids.project,
        reauthorize: async () => {
          await database
            .prepare("UPDATE project_members SET revoked_at=? WHERE project_id=? AND user_id=?")
            .bind(Date.now(), ids.project, ids.user)
            .run();
          throw new NotFound();
        },
        workspaceId: ids.workspace,
      }),
    ).rejects.toBeInstanceOf(NotFound);
    expect(writes).toHaveLength(1);
    expect(deletes).toEqual(writes);
    expect(await database.prepare("SELECT count(*) AS count FROM files").first()).toEqual({
      count: 0,
    });
  });

  it("conceals a missing object and revoked download access", async () => {
    const app = createApp();
    const owner = await cookie(ids.owner);
    const client = await cookie(ids.user);
    const uploaded = await app.request(
      `/api/admin/projects/${ids.project}/files?workspaceId=${ids.workspace}&filename=missing.pdf`,
      uploadRequest(owner, new Uint8Array([1])),
      env,
    );
    const file = await uploaded.json<{ id: string }>();
    const row = await database
      .prepare("SELECT r2_key FROM files WHERE id=?")
      .bind(file.id)
      .first<{ r2_key: string }>();
    await files.delete(row?.r2_key ?? "missing");
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}/files/${file.id}/download`,
          { headers: { Cookie: client, Origin: origin } },
          env,
        )
      ).status,
    ).toBe(404);
    await database
      .prepare("UPDATE project_members SET revoked_at=? WHERE project_id=? AND user_id=?")
      .bind(Date.now(), ids.project, ids.user)
      .run();
    expect(
      (
        await app.request(
          `/api/projects/${ids.project}/files/${file.id}/download`,
          { headers: { Cookie: client, Origin: origin } },
          env,
        )
      ).status,
    ).toBe(401);
  });
});
