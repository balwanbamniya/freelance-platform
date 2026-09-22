import { NotFound } from "../lib/errors";
import type { EmailService } from "./email.service";

const staleSendingAfterMs = 5 * 60 * 1_000;

export type NotificationTemplate =
  | "INQUIRY_CREATED"
  | "PROPOSAL_READY"
  | "PROPOSAL_ACCEPTED"
  | "MILESTONE_READY"
  | "FILE_UPLOADED"
  | "COMMENT_CREATED"
  | "PROJECT_COMPLETED";

export async function queueNotification(input: {
  database: D1Database;
  workspaceId: string;
  projectId?: string;
  recipientUserId?: string;
  recipientEmail: string;
  template: NotificationTemplate;
  resourcePath: string;
  idempotencyKey: string;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  await input.database
    .prepare(
      `INSERT INTO notification_deliveries (id,workspace_id,project_id,recipient_user_id,recipient_email,template,resource_path,idempotency_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING`,
    )
    .bind(
      crypto.randomUUID(),
      input.workspaceId,
      input.projectId ?? null,
      input.recipientUserId ?? null,
      input.recipientEmail,
      input.template,
      input.resourcePath,
      input.idempotencyKey,
      now,
      now,
    )
    .run();
}

export async function listNotificationDeliveries(input: {
  database: D1Database;
  workspaceId: string;
}) {
  const result = await input.database
    .prepare(
      `SELECT id,recipient_email,template,resource_path,state,attempt_count,last_attempt_at,sent_at,failure_code,created_at FROM notification_deliveries WHERE workspace_id=? ORDER BY created_at DESC LIMIT 100`,
    )
    .bind(input.workspaceId)
    .all();
  return result.results.map((row) => ({
    id: row.id,
    recipientEmail: maskEmail(String(row.recipient_email)),
    template: row.template,
    resourcePath: row.resource_path,
    state: row.state,
    attemptCount: row.attempt_count,
    lastAttemptAt: row.last_attempt_at,
    sentAt: row.sent_at,
    failureCode: row.failure_code,
    createdAt: row.created_at,
  }));
}

export async function deliverNotification(input: {
  database: D1Database;
  emailService: EmailService;
  id: string;
  workspaceId: string;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  const claim = await input.database
    .prepare(
      `UPDATE notification_deliveries
       SET state='SENDING',attempt_count=attempt_count+1,last_attempt_at=?,failure_code=NULL,updated_at=?
       WHERE id=? AND workspace_id=?
         AND (state IN ('PENDING','FAILED') OR (state='SENDING' AND last_attempt_at <= ?))`,
    )
    .bind(now, now, input.id, input.workspaceId, now - staleSendingAfterMs)
    .run();
  if (claim.meta.changes !== 1) return { state: "PENDING_RETRY" as const };
  const row = await input.database
    .prepare(
      `SELECT recipient_email,template,resource_path,idempotency_key FROM notification_deliveries WHERE id=? AND workspace_id=?`,
    )
    .bind(input.id, input.workspaceId)
    .first<{
      recipient_email: string;
      template: NotificationTemplate;
      resource_path: string;
      idempotency_key: string;
    }>();
  if (!row) throw new NotFound();
  try {
    if (!input.emailService.sendNotification) throw new Error("EMAIL_DELIVERY_FAILED");
    await input.emailService.sendNotification({
      recipient: row.recipient_email,
      template: row.template,
      resourcePath: row.resource_path,
      idempotencyKey: row.idempotency_key,
    });
    await input.database
      .prepare(`UPDATE notification_deliveries SET state='SENT',sent_at=?,updated_at=? WHERE id=?`)
      .bind(now, now, input.id)
      .run();
    return { state: "SENT" as const };
  } catch {
    await input.database
      .prepare(
        `UPDATE notification_deliveries SET state='FAILED',failure_code='EMAIL_DELIVERY_FAILED',updated_at=? WHERE id=?`,
      )
      .bind(now, input.id)
      .run();
    return { state: "FAILED" as const };
  }
}

function maskEmail(email: string) {
  const [local = "", domain = ""] = email.split("@");
  const visible = local.slice(0, 1);
  return `${visible}${"*".repeat(Math.max(3, local.length - 1))}@${domain}`;
}

type NotificationAudience = "OWNER" | "CLIENTS" | "OPPOSITE_PARTY";

type RecipientRow = { email: string; user_id: string };

async function notificationRecipients(input: {
  actorUserId?: string;
  audience: NotificationAudience;
  database: D1Database;
  projectId?: string;
  workspaceId: string;
}) {
  if (input.audience === "OWNER") {
    const owner = await input.database
      .prepare(
        `SELECT users.id AS user_id,users.email
         FROM workspaces INNER JOIN users ON users.id=workspaces.owner_user_id
         WHERE workspaces.id=?`,
      )
      .bind(input.workspaceId)
      .first<RecipientRow>();
    return owner && owner.user_id !== input.actorUserId ? [owner] : [];
  }
  if (!input.projectId) return [];
  const clients = await input.database
    .prepare(
      `SELECT users.id AS user_id,users.email
       FROM project_members
       INNER JOIN projects ON projects.id=project_members.project_id
       INNER JOIN client_users ON client_users.client_id=project_members.client_id
         AND client_users.user_id=project_members.user_id
       INNER JOIN users ON users.id=project_members.user_id
       WHERE project_members.project_id=? AND projects.workspace_id=?
         AND project_members.revoked_at IS NULL AND client_users.revoked_at IS NULL
       ORDER BY users.id LIMIT 100`,
    )
    .bind(input.projectId, input.workspaceId)
    .all<RecipientRow>();
  if (input.audience === "CLIENTS")
    return clients.results.filter((row) => row.user_id !== input.actorUserId);

  const actorIsClient = clients.results.some((row) => row.user_id === input.actorUserId);
  if (actorIsClient)
    return notificationRecipients({
      ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
      audience: "OWNER",
      database: input.database,
      workspaceId: input.workspaceId,
    });
  return clients.results.filter((row) => row.user_id !== input.actorUserId);
}

export async function emitWorkflowNotifications(input: {
  actorUserId?: string;
  audience: NotificationAudience;
  database: D1Database;
  emailService: EmailService;
  eventId: string;
  projectId?: string;
  resourceUrl: string;
  template: NotificationTemplate;
  workspaceId: string;
  now?: number;
}) {
  try {
    const recipients = await notificationRecipients(input);
    const deliveries: Array<{ state: "SENT" | "FAILED" | "PENDING_RETRY" }> = [];
    for (const recipient of recipients) {
      await queueNotification({
        database: input.database,
        workspaceId: input.workspaceId,
        ...(input.projectId ? { projectId: input.projectId } : {}),
        recipientUserId: recipient.user_id,
        recipientEmail: recipient.email,
        template: input.template,
        resourcePath: input.resourceUrl,
        idempotencyKey: `notification/${input.template}/${input.eventId}/${recipient.user_id}`,
        ...(input.now ? { now: input.now } : {}),
      });
      const queued = await input.database
        .prepare(
          "SELECT id FROM notification_deliveries WHERE idempotency_key=? AND workspace_id=?",
        )
        .bind(
          `notification/${input.template}/${input.eventId}/${recipient.user_id}`,
          input.workspaceId,
        )
        .first<{ id: string }>();
      if (!queued) continue;
      deliveries.push(
        await deliverNotification({
          database: input.database,
          emailService: input.emailService,
          id: queued.id,
          workspaceId: input.workspaceId,
          ...(input.now ? { now: input.now } : {}),
        }),
      );
    }
    return deliveries;
  } catch {
    return [];
  }
}
