import { sql } from "drizzle-orm";
import { check, foreignKey, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { proposals } from "./proposals";

export const proposalAcceptanceNotificationStates = [
  "PENDING",
  "SENDING",
  "SENT",
  "FAILED",
] as const;
export type ProposalAcceptanceNotificationState =
  (typeof proposalAcceptanceNotificationStates)[number];

export const proposalAcceptanceNotifications = sqliteTable(
  "proposal_acceptance_notifications",
  {
    proposalId: text("proposal_id").primaryKey(),
    recipientEmail: text("recipient_email").notNull(),
    state: text("state", { enum: proposalAcceptanceNotificationStates })
      .notNull()
      .default("PENDING"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.proposalId],
      foreignColumns: [proposals.id],
      name: "proposal_acceptance_notifications_proposal_fk",
    }).onDelete("cascade"),
    check(
      "proposal_acceptance_notifications_state_check",
      sql`state in ('PENDING','SENDING','SENT','FAILED')`,
    ),
    check(
      "proposal_acceptance_notifications_recipient_email_check",
      sql`recipient_email = lower(trim(recipient_email))`,
    ),
  ],
);

export type ProposalAcceptanceNotification = typeof proposalAcceptanceNotifications.$inferSelect;
export type NewProposalAcceptanceNotification = typeof proposalAcceptanceNotifications.$inferInsert;
