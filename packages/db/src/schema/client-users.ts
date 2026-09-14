import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { clients } from "./clients";
import { timestampColumns } from "./columns";
import { users } from "./users";

export const clientUserRoles = ["CLIENT"] as const;
export type ClientUserRole = (typeof clientUserRoles)[number];

export const clientUsers = sqliteTable(
  "client_users",
  {
    clientId: text("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: clientUserRoles }).notNull().default("CLIENT"),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    ...timestampColumns(),
  },
  (table) => [
    primaryKey({ columns: [table.clientId, table.userId], name: "client_users_pk" }),
    index("client_users_user_active_idx").on(table.userId, table.revokedAt),
    check("client_users_role_check", sql`${table.role} = 'CLIENT'`),
  ],
);

export type ClientUser = typeof clientUsers.$inferSelect;
export type NewClientUser = typeof clientUsers.$inferInsert;
