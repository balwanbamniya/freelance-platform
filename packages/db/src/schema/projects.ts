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
import { clients } from "./clients";
import { idColumn, timestampColumns } from "./columns";
import { workspaces } from "./workspaces";

export const projectStatuses = ["DRAFT", "ACTIVE", "DELIVERED", "COMPLETED", "ARCHIVED"] as const;
export type ProjectStatus = (typeof projectStatuses)[number];

export const projects = sqliteTable(
  "projects",
  {
    id: idColumn("id"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    status: text("status", { enum: projectStatuses }).notNull().default("DRAFT"),
    startDate: integer("start_date", { mode: "timestamp_ms" }),
    targetDate: integer("target_date", { mode: "timestamp_ms" }),
    previewUrl: text("preview_url"),
    deliveryUrl: text("delivery_url"),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    lastTransitionId: text("last_transition_id"),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.clientId, table.workspaceId],
      foreignColumns: [clients.id, clients.workspaceId],
      name: "projects_client_workspace_fk",
    }).onDelete("cascade"),
    uniqueIndex("projects_id_client_unique").on(table.id, table.clientId),
    uniqueIndex("projects_id_workspace_unique").on(table.id, table.workspaceId),
    index("projects_workspace_client_created_at_idx").on(
      table.workspaceId,
      table.clientId,
      table.createdAt,
    ),
    index("projects_workspace_status_created_at_id_idx").on(
      table.workspaceId,
      table.status,
      table.createdAt,
      table.id,
    ),
    index("projects_workspace_created_at_id_idx").on(table.workspaceId, table.createdAt, table.id),
    check("projects_name_length_check", sql`length(${table.name}) between 1 and 160`),
    check(
      "projects_status_check",
      sql`${table.status} in ('DRAFT', 'ACTIVE', 'DELIVERED', 'COMPLETED', 'ARCHIVED')`,
    ),
    check(
      "projects_completed_at_check",
      sql`(${table.status} = 'COMPLETED') = (${table.completedAt} is not null)`,
    ),
  ],
);

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
