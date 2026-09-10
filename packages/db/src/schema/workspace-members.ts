import { sql } from "drizzle-orm";
import { check, index, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { timestampColumns } from "./columns";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const workspaceMemberRoles = ["OWNER", "FREELANCER"] as const;
export type WorkspaceMemberRole = (typeof workspaceMemberRoles)[number];

export const workspaceMembers = sqliteTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: workspaceMemberRoles }).notNull(),
    ...timestampColumns(),
  },
  (table) => [
    primaryKey({
      columns: [table.workspaceId, table.userId],
      name: "workspace_members_pk",
    }),
    index("workspace_members_user_role_idx").on(table.userId, table.role),
    check("workspace_members_role_check", sql`${table.role} in ('OWNER', 'FREELANCER')`),
  ],
);

export type WorkspaceMember = typeof workspaceMembers.$inferSelect;
export type NewWorkspaceMember = typeof workspaceMembers.$inferInsert;
