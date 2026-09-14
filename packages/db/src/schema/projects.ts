import { sql } from "drizzle-orm";
import { check, foreignKey, index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { clients } from "./clients";
import { idColumn, timestampColumns } from "./columns";
import { workspaces } from "./workspaces";

export const projectStatuses = ["ACTIVE", "COMPLETED", "ARCHIVED"] as const;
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
    status: text("status", { enum: projectStatuses }).notNull().default("ACTIVE"),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.clientId, table.workspaceId],
      foreignColumns: [clients.id, clients.workspaceId],
      name: "projects_client_workspace_fk",
    }).onDelete("cascade"),
    uniqueIndex("projects_id_client_unique").on(table.id, table.clientId),
    index("projects_workspace_client_created_at_idx").on(
      table.workspaceId,
      table.clientId,
      table.createdAt,
    ),
    check("projects_name_length_check", sql`length(${table.name}) between 1 and 160`),
    check("projects_status_check", sql`${table.status} in ('ACTIVE', 'COMPLETED', 'ARCHIVED')`),
  ],
);

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
