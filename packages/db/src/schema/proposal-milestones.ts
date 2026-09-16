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
import { proposals } from "./proposals";

export const proposalMilestones = sqliteTable(
  "proposal_milestones",
  {
    id: idColumn("id"),
    proposalId: text("proposal_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    position: integer("position").notNull(),
    dueDate: integer("due_date", { mode: "timestamp_ms" }),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.proposalId],
      foreignColumns: [proposals.id],
      name: "proposal_milestones_proposal_fk",
    }).onDelete("cascade"),
    uniqueIndex("proposal_milestones_id_proposal_unique").on(table.id, table.proposalId),
    uniqueIndex("proposal_milestones_proposal_position_unique").on(
      table.proposalId,
      table.position,
    ),
    index("proposal_milestones_proposal_position_idx").on(table.proposalId, table.position),
    check("proposal_milestones_title_length_check", sql`length(${table.title}) between 1 and 160`),
    check("proposal_milestones_position_check", sql`${table.position} >= 0`),
  ],
);

export type ProposalMilestone = typeof proposalMilestones.$inferSelect;
export type NewProposalMilestone = typeof proposalMilestones.$inferInsert;
