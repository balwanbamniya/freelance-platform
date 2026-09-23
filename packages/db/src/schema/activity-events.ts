import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { idColumn } from "./columns";
import { inquiries } from "./inquiries";
import { projects } from "./projects";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const activityActorTypes = ["PUBLIC", "AUTHENTICATED", "SYSTEM"] as const;
export type ActivityActorType = (typeof activityActorTypes)[number];

export const activityEventTypes = [
  "INQUIRY_CREATED",
  "LEAD_QUALIFIED",
  "LEAD_DISCOVERY_STARTED",
  "LEAD_DISQUALIFIED",
  "LEAD_LOST",
  "PROPOSAL_SENT",
  "PROPOSAL_CHANGES_REQUESTED",
  "PROPOSAL_DECLINED",
  "PROPOSAL_ACCEPTED",
  "PROPOSAL_REVOKED",
  "PROPOSAL_REISSUED",
  "CLIENT_CREATED",
  "PROJECT_CREATED",
  "PROJECT_ACTIVATED",
  "PROJECT_DELIVERED",
  "MILESTONE_CREATED",
  "MILESTONE_STARTED",
  "MILESTONE_READY_FOR_REVIEW",
  "MILESTONE_CHANGES_REQUESTED",
  "MILESTONE_APPROVED",
  "FILE_UPLOADED",
  "COMMENT_CREATED",
  "PROJECT_COMPLETED",
] as const;
export type ActivityEventType = (typeof activityEventTypes)[number];

export const activityEvents = sqliteTable(
  "activity_events",
  {
    id: idColumn("id"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    inquiryId: text("inquiry_id").references(() => inquiries.id, { onDelete: "cascade" }),
    projectId: text("project_id"),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "restrict" }),
    actorType: text("actor_type", { enum: activityActorTypes }).notNull(),
    eventType: text("event_type", { enum: activityEventTypes }).notNull(),
    metadataJson: text("metadata_json").notNull().default("{}"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsecond') * 1000)`),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "activity_events_project_workspace_fk",
    }).onDelete("cascade"),
    index("activity_events_workspace_created_at_id_idx").on(
      table.workspaceId,
      table.createdAt,
      table.id,
    ),
    index("activity_events_inquiry_created_at_id_idx").on(
      table.inquiryId,
      table.createdAt,
      table.id,
    ),
    index("activity_events_project_created_at_id_idx").on(
      table.projectId,
      table.createdAt,
      table.id,
    ),
    check(
      "activity_events_actor_type_check",
      sql`${table.actorType} in ('PUBLIC', 'AUTHENTICATED', 'SYSTEM')`,
    ),
    check(
      "activity_events_actor_user_check",
      sql`(${table.actorType} = 'AUTHENTICATED' and ${table.actorUserId} is not null) or (${table.actorType} in ('PUBLIC', 'SYSTEM') and ${table.actorUserId} is null)`,
    ),
    check(
      "activity_events_event_type_check",
      sql`${table.eventType} in ('INQUIRY_CREATED', 'LEAD_QUALIFIED', 'LEAD_DISCOVERY_STARTED', 'LEAD_DISQUALIFIED', 'LEAD_LOST', 'PROPOSAL_SENT', 'PROPOSAL_CHANGES_REQUESTED', 'PROPOSAL_DECLINED', 'PROPOSAL_ACCEPTED', 'PROPOSAL_REVOKED', 'PROPOSAL_REISSUED', 'CLIENT_CREATED', 'PROJECT_CREATED', 'PROJECT_ACTIVATED', 'PROJECT_DELIVERED', 'MILESTONE_CREATED', 'MILESTONE_STARTED', 'MILESTONE_READY_FOR_REVIEW', 'MILESTONE_CHANGES_REQUESTED', 'MILESTONE_APPROVED', 'FILE_UPLOADED', 'COMMENT_CREATED', 'PROJECT_COMPLETED')`,
    ),
    check(
      "activity_events_metadata_json_check",
      sql`json_valid(${table.metadataJson}) and json_type(${table.metadataJson}) = 'object' and length(cast(${table.metadataJson} as blob)) <= 2048`,
    ),
  ],
);

export type ActivityEvent = typeof activityEvents.$inferSelect;
export type NewActivityEvent = typeof activityEvents.$inferInsert;
