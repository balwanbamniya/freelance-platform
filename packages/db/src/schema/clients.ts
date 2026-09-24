import { sql } from "drizzle-orm";
import { check, index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { idColumn, timestampColumns } from "./columns";
import { workspaces } from "./workspaces";

export const clientStatuses = ["ACTIVE", "ARCHIVED"] as const;
export type ClientStatus = (typeof clientStatuses)[number];

export const clients = sqliteTable(
  "clients",
  {
    id: idColumn("id"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    primaryEmail: text("primary_email").notNull(),
    company: text("company"),
    status: text("status", { enum: clientStatuses }).notNull().default("ACTIVE"),
    ...timestampColumns(),
  },
  (table) => [
    uniqueIndex("clients_id_workspace_unique").on(table.id, table.workspaceId),
    uniqueIndex("clients_workspace_primary_email_unique").on(table.workspaceId, table.primaryEmail),
    index("clients_workspace_created_at_idx").on(table.workspaceId, table.createdAt),
    index("clients_workspace_status_created_at_id_idx").on(
      table.workspaceId,
      table.status,
      table.createdAt,
      table.id,
    ),
    index("clients_workspace_created_at_id_idx").on(table.workspaceId, table.createdAt, table.id),
    check(
      "clients_primary_email_normalized_check",
      sql`${table.primaryEmail} = lower(trim(${table.primaryEmail}))`,
    ),
    check("clients_name_length_check", sql`length(${table.name}) between 1 and 120`),
    check("clients_status_check", sql`${table.status} in ('ACTIVE', 'ARCHIVED')`),
  ],
);

export type Client = typeof clients.$inferSelect;
export type NewClient = typeof clients.$inferInsert;
