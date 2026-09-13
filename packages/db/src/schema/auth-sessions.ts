import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { idColumn, timestampColumns } from "./columns";
import { users } from "./users";

export const authSessions = sqliteTable(
  "auth_sessions",
  {
    id: idColumn("id"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at").notNull(),
    revokedAt: integer("revoked_at"),
    ...timestampColumns(),
  },
  (table) => [
    uniqueIndex("auth_sessions_token_hash_unique").on(table.tokenHash),
    index("auth_sessions_user_expires_at_idx").on(table.userId, table.expiresAt),
    check("auth_sessions_token_hash_length_check", sql`length(${table.tokenHash}) = 64`),
    check("auth_sessions_expiry_check", sql`${table.expiresAt} > ${table.createdAt}`),
    check(
      "auth_sessions_revocation_check",
      sql`${table.revokedAt} is null or ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
);

export type AuthSession = typeof authSessions.$inferSelect;
export type NewAuthSession = typeof authSessions.$inferInsert;
