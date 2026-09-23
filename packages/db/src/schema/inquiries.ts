import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { idColumn, timestampColumns } from "./columns";
import { workspaces } from "./workspaces";

export const inquiryStatuses = [
  "INQUIRY",
  "QUALIFIED",
  "DISCOVERY",
  "PROPOSAL_SENT",
  "CLIENT_CREATED",
  "DECLINED",
  "DISQUALIFIED",
  "LOST",
] as const;
export type InquiryStatus = (typeof inquiryStatuses)[number];

export const inquiryComplexities = ["LOW", "MEDIUM", "HIGH"] as const;
export type InquiryComplexity = (typeof inquiryComplexities)[number];

export const inquiryEngagements = ["2-3 weeks", "4-6 weeks", "discovery required"] as const;
export type InquiryEngagement = (typeof inquiryEngagements)[number];

export const inquiries = sqliteTable(
  "inquiries",
  {
    id: idColumn("id"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    contactName: text("contact_name").notNull(),
    contactEmail: text("contact_email").notNull(),
    company: text("company"),
    projectType: text("project_type").notNull(),
    projectSummary: text("project_summary").notNull(),
    requirementsJson: text("requirements_json").notNull(),
    integrationsJson: text("integrations_json").notNull(),
    designReadiness: text("design_readiness").notNull(),
    requiresAuthentication: integer("requires_authentication", { mode: "boolean" }).notNull(),
    requiresPayments: integer("requires_payments", { mode: "boolean" }).notNull(),
    budgetRange: text("budget_range").notNull(),
    timeline: text("timeline").notNull(),
    existingUrl: text("existing_url"),
    referenceUrlsJson: text("reference_urls_json").notNull(),
    scorePoints: integer("score_points").notNull(),
    scoreComplexity: text("score_complexity", { enum: inquiryComplexities }).notNull(),
    scoreEngagement: text("score_engagement", { enum: inquiryEngagements }).notNull(),
    scoreReasonsJson: text("score_reasons_json").notNull(),
    status: text("status", { enum: inquiryStatuses }).notNull().default("INQUIRY"),
    ...timestampColumns(),
  },
  (table) => [
    uniqueIndex("inquiries_id_workspace_unique").on(table.id, table.workspaceId),
    index("inquiries_workspace_status_created_at_idx").on(
      table.workspaceId,
      table.status,
      table.createdAt,
    ),
    index("inquiries_workspace_email_created_at_idx").on(
      table.workspaceId,
      table.contactEmail,
      table.createdAt,
    ),
    index("inquiries_workspace_created_at_id_idx").on(table.workspaceId, table.createdAt, table.id),
    check(
      "inquiries_contact_name_length_check",
      sql`length(${table.contactName}) between 2 and 80`,
    ),
    check(
      "inquiries_contact_email_check",
      sql`${table.contactEmail} = lower(trim(${table.contactEmail})) and length(${table.contactEmail}) between 3 and 320`,
    ),
    check(
      "inquiries_company_length_check",
      sql`${table.company} is null or length(${table.company}) between 1 and 120`,
    ),
    check(
      "inquiries_project_type_check",
      sql`${table.projectType} in ('website', 'web-application', 'ecommerce', 'brand-refresh', 'other')`,
    ),
    check(
      "inquiries_project_summary_length_check",
      sql`length(${table.projectSummary}) between 20 and 4000`,
    ),
    check(
      "inquiries_requirements_json_check",
      sql`json_valid(${table.requirementsJson}) and json_type(${table.requirementsJson}) = 'array' and length(${table.requirementsJson}) <= 512`,
    ),
    check(
      "inquiries_integrations_json_check",
      sql`json_valid(${table.integrationsJson}) and json_type(${table.integrationsJson}) = 'array' and length(${table.integrationsJson}) <= 512`,
    ),
    check(
      "inquiries_design_readiness_check",
      sql`${table.designReadiness} in ('ready', 'partial', 'need-design')`,
    ),
    check(
      "inquiries_requires_authentication_check",
      sql`${table.requiresAuthentication} in (0, 1)`,
    ),
    check("inquiries_requires_payments_check", sql`${table.requiresPayments} in (0, 1)`),
    check(
      "inquiries_budget_range_check",
      sql`${table.budgetRange} in ('under-2k', '2k-5k', '5k-10k', '10k-plus', 'unsure')`,
    ),
    check(
      "inquiries_timeline_check",
      sql`${table.timeline} in ('flexible', 'one-to-two-months', 'two-to-four-weeks', 'under-two-weeks')`,
    ),
    check(
      "inquiries_existing_url_length_check",
      sql`${table.existingUrl} is null or length(${table.existingUrl}) <= 2048`,
    ),
    check(
      "inquiries_reference_urls_json_check",
      sql`json_valid(${table.referenceUrlsJson}) and json_type(${table.referenceUrlsJson}) = 'array' and length(${table.referenceUrlsJson}) <= 12288`,
    ),
    check("inquiries_score_points_check", sql`${table.scorePoints} between 0 and 10`),
    check(
      "inquiries_score_complexity_check",
      sql`${table.scoreComplexity} in ('LOW', 'MEDIUM', 'HIGH')`,
    ),
    check(
      "inquiries_score_engagement_check",
      sql`${table.scoreEngagement} in ('2-3 weeks', '4-6 weeks', 'discovery required')`,
    ),
    check(
      "inquiries_score_reasons_json_check",
      sql`json_valid(${table.scoreReasonsJson}) and json_type(${table.scoreReasonsJson}) = 'array' and length(${table.scoreReasonsJson}) <= 4096`,
    ),
    check(
      "inquiries_status_check",
      sql`${table.status} in ('INQUIRY', 'QUALIFIED', 'DISCOVERY', 'PROPOSAL_SENT', 'DECLINED', 'DISQUALIFIED', 'LOST')`,
    ),
  ],
);

export type Inquiry = typeof inquiries.$inferSelect;
export type NewInquiry = typeof inquiries.$inferInsert;
