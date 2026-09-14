import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { clientUsers } from "./client-users";
import { timestampColumns } from "./columns";
import { projects } from "./projects";

export const projectMemberRoles = ["CLIENT"] as const;
export type ProjectMemberRole = (typeof projectMemberRoles)[number];

export const projectMembers = sqliteTable(
  "project_members",
  {
    projectId: text("project_id").notNull(),
    clientId: text("client_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role", { enum: projectMemberRoles }).notNull().default("CLIENT"),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    ...timestampColumns(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.userId], name: "project_members_pk" }),
    foreignKey({
      columns: [table.projectId, table.clientId],
      foreignColumns: [projects.id, projects.clientId],
      name: "project_members_project_client_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.clientId, table.userId],
      foreignColumns: [clientUsers.clientId, clientUsers.userId],
      name: "project_members_client_user_fk",
    }).onDelete("cascade"),
    index("project_members_user_active_idx").on(table.userId, table.revokedAt),
    check("project_members_role_check", sql`${table.role} = 'CLIENT'`),
  ],
);

export type ProjectMember = typeof projectMembers.$inferSelect;
export type NewProjectMember = typeof projectMembers.$inferInsert;
