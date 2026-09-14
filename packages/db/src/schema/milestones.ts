import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { idColumn, timestampColumns } from "./columns";
import { projects } from "./projects";

export const milestoneStatuses = [
  "PLANNED",
  "IN_PROGRESS",
  "READY_FOR_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
] as const;
export type MilestoneStatus = (typeof milestoneStatuses)[number];

export const milestones = sqliteTable(
  "milestones",
  {
    id: idColumn("id"),
    projectId: text("project_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status", { enum: milestoneStatuses }).notNull().default("PLANNED"),
    position: integer("position").notNull(),
    dueDate: integer("due_date", { mode: "timestamp_ms" }),
    previewUrl: text("preview_url"),
    readyForReviewAt: integer("ready_for_review_at", { mode: "timestamp_ms" }),
    approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
    lastTransitionId: text("last_transition_id"),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "milestones_project_fk",
    }).onDelete("cascade"),
    uniqueIndex("milestones_id_project_unique").on(table.id, table.projectId),
    uniqueIndex("milestones_project_position_unique").on(table.projectId, table.position),
    index("milestones_project_status_position_idx").on(
      table.projectId,
      table.status,
      table.position,
    ),
    check("milestones_title_length_check", sql`length(${table.title}) between 1 and 160`),
    check("milestones_position_check", sql`${table.position} >= 0`),
    check(
      "milestones_approved_at_check",
      sql`(${table.status} = 'APPROVED') = (${table.approvedAt} is not null)`,
    ),
  ],
);

export type Milestone = typeof milestones.$inferSelect;
export type NewMilestone = typeof milestones.$inferInsert;
