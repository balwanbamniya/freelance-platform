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
import { inquiries } from "./inquiries";
import { projects } from "./projects";
import { workspaces } from "./workspaces";

export const proposalStatuses = [
  "DRAFT",
  "SENT",
  "CHANGES_REQUESTED",
  "DECLINED",
  "EXPIRED",
  "REVOKED",
  "ACCEPTED",
  "CONVERTED",
] as const;
export type ProposalStatus = (typeof proposalStatuses)[number];

export const proposals = sqliteTable(
  "proposals",
  {
    id: idColumn("id"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    inquiryId: text("inquiry_id").notNull(),
    revisionOfId: text("revision_of_id"),
    revisionNumber: integer("revision_number").notNull().default(1),
    status: text("status", { enum: proposalStatuses }).notNull().default("DRAFT"),
    title: text("title").notNull(),
    scope: text("scope").notNull(),
    deliverablesJson: text("deliverables_json").notNull(),
    assumptionsJson: text("assumptions_json").notNull(),
    timeline: text("timeline").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    revisionTerms: text("revision_terms").notNull(),
    supportTerms: text("support_terms").notNull(),
    validUntil: integer("valid_until", { mode: "timestamp_ms" }).notNull(),
    publicTokenHash: text("public_token_hash"),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    convertedProjectId: text("converted_project_id"),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.inquiryId, table.workspaceId],
      foreignColumns: [inquiries.id, inquiries.workspaceId],
      name: "proposals_inquiry_workspace_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.revisionOfId, table.workspaceId],
      foreignColumns: [table.id, table.workspaceId],
      name: "proposals_revision_workspace_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.convertedProjectId, table.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "proposals_project_workspace_fk",
    }).onDelete("restrict"),
    uniqueIndex("proposals_id_workspace_unique").on(table.id, table.workspaceId),
    uniqueIndex("proposals_workspace_inquiry_revision_unique").on(
      table.workspaceId,
      table.inquiryId,
      table.revisionNumber,
    ),
    uniqueIndex("proposals_public_token_hash_unique").on(table.publicTokenHash),
    uniqueIndex("proposals_converted_project_unique").on(table.convertedProjectId),
    index("proposals_workspace_status_created_at_idx").on(
      table.workspaceId,
      table.status,
      table.createdAt,
    ),
    index("proposals_workspace_inquiry_created_at_idx").on(
      table.workspaceId,
      table.inquiryId,
      table.createdAt,
    ),
    index("proposals_workspace_created_at_id_idx").on(table.workspaceId, table.createdAt, table.id),
    check("proposals_revision_number_check", sql`${table.revisionNumber} >= 1`),
    check("proposals_title_length_check", sql`length(${table.title}) between 1 and 160`),
    check("proposals_scope_length_check", sql`length(${table.scope}) between 1 and 12000`),
    check(
      "proposals_deliverables_json_check",
      sql`json_valid(${table.deliverablesJson}) and json_type(${table.deliverablesJson}) = 'array' and length(cast(${table.deliverablesJson} as blob)) <= 32768`,
    ),
    check(
      "proposals_assumptions_json_check",
      sql`json_valid(${table.assumptionsJson}) and json_type(${table.assumptionsJson}) = 'array' and length(cast(${table.assumptionsJson} as blob)) <= 32768`,
    ),
    check("proposals_timeline_length_check", sql`length(${table.timeline}) between 1 and 1000`),
    check("proposals_amount_minor_check", sql`${table.amountMinor} > 0`),
    check("proposals_currency_check", sql`${table.currency} glob '[A-Z][A-Z][A-Z]'`),
    check(
      "proposals_revision_terms_length_check",
      sql`length(${table.revisionTerms}) between 1 and 4000`,
    ),
    check(
      "proposals_support_terms_length_check",
      sql`length(${table.supportTerms}) between 1 and 4000`,
    ),
    check("proposals_valid_until_check", sql`${table.validUntil} > 0`),
    check(
      "proposals_status_check",
      sql`${table.status} in ('DRAFT', 'SENT', 'CHANGES_REQUESTED', 'DECLINED', 'EXPIRED', 'REVOKED', 'ACCEPTED', 'CONVERTED')`,
    ),
  ],
);

export type Proposal = typeof proposals.$inferSelect;
export type NewProposal = typeof proposals.$inferInsert;
