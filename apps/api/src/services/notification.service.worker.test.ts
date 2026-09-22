import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmailService } from "./email.service";
import {
  deliverNotification,
  emitWorkflowNotifications,
  listNotificationDeliveries,
} from "./notification.service";

const database = env.DB;
const ids = {
  client: "71000000-0000-4000-8000-000000000001",
  clientUser: "71000000-0000-4000-8000-000000000002",
  owner: "71000000-0000-4000-8000-000000000003",
  project: "71000000-0000-4000-8000-000000000004",
  workspace: "71000000-0000-4000-8000-000000000005",
};

const service = (sendNotification = vi.fn().mockResolvedValue(undefined)) =>
  ({
    sendMagicLink: vi.fn(),
    sendNotification,
  }) satisfies EmailService;

beforeEach(async () => {
  await database.batch([
    database.prepare("DELETE FROM notification_deliveries"),
    database.prepare("DELETE FROM project_members"),
    database.prepare("DELETE FROM client_users"),
    database.prepare("DELETE FROM projects"),
    database.prepare("DELETE FROM clients"),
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
      .bind(ids.clientUser, "client@example.test", "Client"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
      .bind(ids.workspace, ids.owner, "Workspace", "notification-workspace"),
    database
      .prepare("INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (?,?, 'OWNER')")
      .bind(ids.workspace, ids.owner),
    database
      .prepare("INSERT INTO clients (id,workspace_id,name,primary_email) VALUES (?,?,?,?)")
      .bind(ids.client, ids.workspace, "Client", "client@example.test"),
    database
      .prepare("INSERT INTO projects (id,workspace_id,client_id,name) VALUES (?,?,?,?)")
      .bind(ids.project, ids.workspace, ids.client, "Project"),
    database
      .prepare("INSERT INTO client_users (client_id,user_id,role) VALUES (?,?, 'CLIENT')")
      .bind(ids.client, ids.clientUser),
    database
      .prepare(
        "INSERT INTO project_members (project_id,client_id,user_id,role) VALUES (?,?,?, 'CLIENT')",
      )
      .bind(ids.project, ids.client, ids.clientUser),
  ]);
});

describe("workflow notifications", () => {
  it("derives recipients, excludes the actor, masks owner output and deduplicates retries", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const input = {
      actorUserId: ids.owner,
      audience: "OPPOSITE_PARTY" as const,
      database,
      emailService: service(send),
      eventId: "file-event",
      projectId: ids.project,
      resourceUrl: "https://client.example.test/projects/project/files",
      template: "FILE_UPLOADED" as const,
      workspaceId: ids.workspace,
      now: 10_000,
    };
    await emitWorkflowNotifications(input);
    await emitWorkflowNotifications(input);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ recipient: "client@example.test" });
    const deliveries = await listNotificationDeliveries({ database, workspaceId: ids.workspace });
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ recipientEmail: "c*****@example.test", state: "SENT" });
  });

  it("records provider failure and safely reclaims a stale sending attempt", async () => {
    const failing = service(
      vi.fn().mockRejectedValue(new Error("provider detail must not persist")),
    );
    await emitWorkflowNotifications({
      audience: "OWNER",
      database,
      emailService: failing,
      eventId: "inquiry-event",
      resourceUrl: "https://client.example.test/admin/leads/lead",
      template: "INQUIRY_CREATED",
      workspaceId: ids.workspace,
      now: 1_000,
    });
    const row = await database
      .prepare("SELECT id,state,failure_code FROM notification_deliveries")
      .first<{ failure_code: string; id: string; state: string }>();
    expect(row).toMatchObject({ failure_code: "EMAIL_DELIVERY_FAILED", state: "FAILED" });
    if (!row) throw new Error("notification missing");

    await database
      .prepare("UPDATE notification_deliveries SET state='SENDING',last_attempt_at=? WHERE id=?")
      .bind(1_000, row.id)
      .run();
    const recovered = await deliverNotification({
      database,
      emailService: service(),
      id: row.id,
      workspaceId: ids.workspace,
      now: 1_000 + 5 * 60 * 1_000,
    });
    expect(recovered).toEqual({ state: "SENT" });
  });

  it("allows only one concurrent sender to claim a delivery", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    await database
      .prepare(
        `INSERT INTO notification_deliveries
         (id,workspace_id,recipient_email,template,resource_path,idempotency_key,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .bind(
        "delivery",
        ids.workspace,
        "owner@example.test",
        "INQUIRY_CREATED",
        "https://client.example.test/admin/leads/lead",
        "delivery-key",
        1_000,
        1_000,
      )
      .run();
    const results = await Promise.all([
      deliverNotification({
        database,
        emailService: service(send),
        id: "delivery",
        workspaceId: ids.workspace,
        now: 2_000,
      }),
      deliverNotification({
        database,
        emailService: service(send),
        id: "delivery",
        workspaceId: ids.workspace,
        now: 2_000,
      }),
    ]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(results.map((item) => item.state).sort()).toEqual(["PENDING_RETRY", "SENT"]);
  });
});
