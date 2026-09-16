import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { proposals } from "./proposals";

export const proposalConversions = sqliteTable(
  "proposal_conversions",
  {
    proposalId: text("proposal_id").primaryKey(),
    clientId: text("client_id").notNull(),
    projectId: text("project_id").notNull(),
    clientCreated: integer("client_created", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.proposalId],
      foreignColumns: [proposals.id],
      name: "proposal_conversions_proposal_fk",
    }).onDelete("cascade"),
    uniqueIndex("proposal_conversions_project_unique").on(table.projectId),
    check("proposal_conversions_client_created_check", sql`client_created in (0,1)`),
  ],
);

export type ProposalConversion = typeof proposalConversions.$inferSelect;
export type NewProposalConversion = typeof proposalConversions.$inferInsert;
