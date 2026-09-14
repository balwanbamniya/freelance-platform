import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { idColumn, timestampColumns } from "./columns";
import { users } from "./users";

export const magicLinkPurposes = ["OWNER_LOGIN", "CLIENT_LOGIN"] as const;
export type MagicLinkPurpose = (typeof magicLinkPurposes)[number];

export const magicLinkTokens = sqliteTable(
  "magic_link_tokens",
  {
    id: idColumn("id"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    purpose: text("purpose", { enum: magicLinkPurposes }).notNull(),
    expiresAt: integer("expires_at").notNull(),
    consumedAt: integer("consumed_at"),
    consumedSessionId: text("consumed_session_id"),
    revokedAt: integer("revoked_at"),
    ...timestampColumns(),
  },
  (table) => [
    uniqueIndex("magic_link_tokens_token_hash_unique").on(table.tokenHash),
    uniqueIndex("magic_link_tokens_consumed_session_id_unique").on(table.consumedSessionId),
    index("magic_link_tokens_user_purpose_created_at_idx").on(
      table.userId,
      table.purpose,
      table.createdAt,
    ),
    check("magic_link_tokens_token_hash_length_check", sql`length(${table.tokenHash}) = 64`),
    check(
      "magic_link_tokens_purpose_check",
      sql`${table.purpose} in ('OWNER_LOGIN', 'CLIENT_LOGIN')`,
    ),
    check("magic_link_tokens_expiry_check", sql`${table.expiresAt} > ${table.createdAt}`),
    check(
      "magic_link_tokens_consumption_check",
      sql`(${table.consumedAt} is null and ${table.consumedSessionId} is null) or (${table.consumedAt} is not null and ${table.consumedSessionId} is not null)`,
    ),
    check(
      "magic_link_tokens_revocation_check",
      sql`${table.revokedAt} is null or ${table.revokedAt} >= ${table.createdAt}`,
    ),
  ],
);

export type MagicLinkToken = typeof magicLinkTokens.$inferSelect;
export type NewMagicLinkToken = typeof magicLinkTokens.$inferInsert;
