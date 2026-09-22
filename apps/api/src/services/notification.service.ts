import { NotFound } from "../lib/errors";
import type { EmailService } from "./email.service";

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
    recipientEmail: row.recipient_email,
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
      `UPDATE notification_deliveries SET state='SENDING',attempt_count=attempt_count+1,last_attempt_at=?,failure_code=NULL,updated_at=? WHERE id=? AND workspace_id=? AND state IN ('PENDING','FAILED')`,
    )
    .bind(now, now, input.id, input.workspaceId)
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
