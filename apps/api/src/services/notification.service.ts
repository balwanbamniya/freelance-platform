import { AppError, NotFound } from "../lib/errors";
import type { EmailService } from "./email.service";

const staleSendingAfterMs = 5 * 60 * 1_000;

export type NotificationTemplate =
  | "INQUIRY_CREATED"
  | "PROPOSAL_READY"
  | "PROPOSAL_ACCEPTED"
  | "MILESTONE_READY"
  | "FILE_UPLOADED"
  | "COMMENT_CREATED"
  | "PROJECT_COMPLETED"
  | "CLIENT_ACCESS_INVITE";

/**
 * Templates whose email carries a single-use secret link. Their rows never store the link, so a
 * retry must go through a resender that mints a fresh token at send time.
 */
export type RegeneratingTemplate = "PROPOSAL_READY" | "CLIENT_ACCESS_INVITE";

export type DeliveryRow = {
  id: string;
  idempotency_key: string;
  project_id: string | null;
  recipient_email: string;
  resource_path: string;
  subject_id: string | null;
  template: NotificationTemplate;
};

export type NotificationResenders = Partial<
  Record<RegeneratingTemplate, (row: DeliveryRow) => Promise<void>>
>;

export type DeliveryResult =
  | { state: "SENT" }
  | { state: "FAILED"; failureCode: string; message?: string }
  | { state: "PENDING_RETRY" };

const regeneratingTemplates = new Set<NotificationTemplate>([
  "PROPOSAL_READY",
  "CLIENT_ACCESS_INVITE",
]);

export async function queueNotification(input: {
  database: D1Database;
  workspaceId: string;
  projectId?: string;
  recipientUserId?: string;
  recipientEmail: string;
  template: NotificationTemplate;
  resourcePath: string;
  subjectId?: string;
  idempotencyKey: string;
  now?: number;
}) {
  const now = input.now ?? Date.now();
  await input.database
    .prepare(
      `INSERT INTO notification_deliveries (id,workspace_id,project_id,recipient_user_id,recipient_email,template,resource_path,subject_id,idempotency_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(idempotency_key) DO NOTHING`,
    )
    .bind(
      crypto.randomUUID(),
      input.workspaceId,
      input.projectId ?? null,
      input.recipientUserId ?? null,
      input.recipientEmail.trim().toLowerCase(),
      input.template,
      input.resourcePath,
      input.subjectId ?? null,
      input.idempotencyKey,
      now,
      now,
    )
    .run();
  const queued = await input.database
    .prepare("SELECT id FROM notification_deliveries WHERE idempotency_key=? AND workspace_id=?")
    .bind(input.idempotencyKey, input.workspaceId)
    .first<{ id: string }>();
  return queued?.id;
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
    .all<{
      attempt_count: number;
      created_at: number;
      failure_code: string | null;
      id: string;
      last_attempt_at: number | null;
      recipient_email: string;
      resource_path: string;
      sent_at: number | null;
      state: "PENDING" | "SENDING" | "SENT" | "FAILED";
      template: NotificationTemplate;
    }>();
  return result.results.map((row) => ({
    id: row.id,
    recipientEmail: maskEmail(row.recipient_email),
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

async function claimDelivery(database: D1Database, id: string, workspaceId: string, now: number) {
  const claim = await database
    .prepare(
      `UPDATE notification_deliveries
       SET state='SENDING',attempt_count=attempt_count+1,last_attempt_at=?,failure_code=NULL,updated_at=?
       WHERE id=? AND workspace_id=?
         AND (state IN ('PENDING','FAILED') OR (state='SENDING' AND last_attempt_at <= ?))`,
    )
    .bind(now, now, id, workspaceId, now - staleSendingAfterMs)
    .run();
  return claim.meta.changes === 1;
}

async function settleDelivery(
  database: D1Database,
  id: string,
  send: () => Promise<void>,
  now: number,
): Promise<DeliveryResult> {
  try {
    await send();
    await database
      .prepare(`UPDATE notification_deliveries SET state='SENT',sent_at=?,updated_at=? WHERE id=?`)
      .bind(now, now, id)
      .run();
    return { state: "SENT" };
  } catch (error) {
    // Business rejections (e.g. a proposal that is no longer open) keep their public code.
    const failureCode =
      error instanceof AppError && error.isPublic ? error.code : "EMAIL_DELIVERY_FAILED";
    await database
      .prepare(
        `UPDATE notification_deliveries SET state='FAILED',failure_code=?,updated_at=? WHERE id=?`,
      )
      .bind(failureCode, now, id)
      .run();
    return {
      state: "FAILED",
      failureCode,
      ...(error instanceof AppError && error.isPublic ? { message: error.message } : {}),
    };
  }
}

/** Records a client-facing email that carries a secret link, then sends it with the link held in memory only. */
export async function sendTrackedEmail(input: {
  database: D1Database;
  idempotencyKey: string;
  now?: number;
  projectId?: string;
  recipientEmail: string;
  recipientUserId?: string;
  resourcePath: string;
  send: () => Promise<void>;
  subjectId: string;
  template: RegeneratingTemplate;
  workspaceId: string;
}): Promise<DeliveryResult> {
  const now = input.now ?? Date.now();
  const id = await queueNotification({
    database: input.database,
    idempotencyKey: input.idempotencyKey,
    now,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    recipientEmail: input.recipientEmail,
    ...(input.recipientUserId ? { recipientUserId: input.recipientUserId } : {}),
    resourcePath: input.resourcePath,
    subjectId: input.subjectId,
    template: input.template,
    workspaceId: input.workspaceId,
  });
  if (!id || !(await claimDelivery(input.database, id, input.workspaceId, now))) {
    return { state: "PENDING_RETRY" };
  }
  return settleDelivery(input.database, id, input.send, now);
}

export async function deliverNotification(input: {
  database: D1Database;
  emailService: EmailService;
  id: string;
  resenders?: NotificationResenders;
  workspaceId: string;
  now?: number;
}): Promise<DeliveryResult> {
  const now = input.now ?? Date.now();
  const row = await input.database
    .prepare(
      `SELECT id,recipient_email,template,resource_path,subject_id,project_id,idempotency_key FROM notification_deliveries WHERE id=? AND workspace_id=?`,
    )
    .bind(input.id, input.workspaceId)
    .first<DeliveryRow>();
  if (!row) throw new NotFound();
  if (!(await claimDelivery(input.database, input.id, input.workspaceId, now))) {
    return { state: "PENDING_RETRY" };
  }
  if (regeneratingTemplates.has(row.template)) {
    const resend = input.resenders?.[row.template as RegeneratingTemplate];
    return settleDelivery(
      input.database,
      input.id,
      async () => {
        if (!resend || !row.subject_id) throw new Error("EMAIL_DELIVERY_FAILED");
        await resend(row);
      },
      now,
    );
  }
  return settleDelivery(
    input.database,
    input.id,
    async () => {
      if (!input.emailService.sendNotification) throw new Error("EMAIL_DELIVERY_FAILED");
      await input.emailService.sendNotification({
        recipient: row.recipient_email,
        template: row.template,
        resourcePath: row.resource_path,
        idempotencyKey: row.idempotency_key,
      });
    },
    now,
  );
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
    const deliveries: DeliveryResult[] = [];
    for (const recipient of recipients) {
      const queued = await queueNotification({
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
      if (!queued) continue;
      deliveries.push(
        await deliverNotification({
          database: input.database,
          emailService: input.emailService,
          id: queued,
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
