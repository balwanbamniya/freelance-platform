import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { workspaces } from "./workspaces";

export const notificationDeliveryStates = ["PENDING", "SENDING", "SENT", "FAILED"] as const;
export const notificationTemplates = [
  "INQUIRY_CREATED",
  "PROPOSAL_READY",
  "PROPOSAL_ACCEPTED",
  "MILESTONE_READY",
  "FILE_UPLOADED",
  "COMMENT_CREATED",
  "PROJECT_COMPLETED",
  "CLIENT_ACCESS_INVITE",
] as const;
export const notificationDeliveries = sqliteTable(
  "notification_deliveries",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: text("project_id"),
    recipientUserId: text("recipient_user_id"),
    recipientEmail: text("recipient_email").notNull(),
    template: text("template", { enum: notificationTemplates }).notNull(),
    resourcePath: text("resource_path").notNull(),
    subjectId: text("subject_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    state: text("state", { enum: notificationDeliveryStates }).notNull().default("PENDING"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    failureCode: text("failure_code"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("notification_deliveries_idempotency_unique").on(table.idempotencyKey),
    index("notification_deliveries_workspace_state_created_idx").on(
      table.workspaceId,
      table.state,
      table.createdAt,
    ),
    index("notification_deliveries_workspace_created_idx").on(table.workspaceId, table.createdAt),
    check(
      "notification_deliveries_state_check",
      sql`state in ('PENDING','SENDING','SENT','FAILED')`,
    ),
    check(
      "notification_deliveries_recipient_email_check",
      sql`recipient_email = lower(trim(recipient_email))`,
    ),
  ],
);
export type NotificationDelivery = typeof notificationDeliveries.$inferSelect;
