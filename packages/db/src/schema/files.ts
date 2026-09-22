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
import { milestones } from "./milestones";
import { projects } from "./projects";
import { users } from "./users";
import { workspaces } from "./workspaces";

export const fileAvailabilityStates = ["PENDING_UPLOAD", "AVAILABLE"] as const;
export type FileAvailabilityState = (typeof fileAvailabilityStates)[number];

export const files = sqliteTable(
  "files",
  {
    id: idColumn("id"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: text("project_id").notNull(),
    milestoneId: text("milestone_id"),
    uploadedByUserId: text("uploaded_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    r2Key: text("r2_key").notNull(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    availabilityState: text("availability_state", { enum: fileAvailabilityStates })
      .notNull()
      .default("PENDING_UPLOAD"),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId, table.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
      name: "files_project_workspace_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.milestoneId, table.projectId],
      foreignColumns: [milestones.id, milestones.projectId],
      name: "files_milestone_project_fk",
    }).onDelete("set null"),
    uniqueIndex("files_r2_key_unique").on(table.r2Key),
    index("files_project_availability_created_at_idx").on(
      table.projectId,
      table.availabilityState,
      table.createdAt,
      table.id,
    ),
    check("files_original_name_length_check", sql`length(${table.originalName}) between 1 and 255`),
    check("files_content_type_length_check", sql`length(${table.contentType}) between 1 and 127`),
    check("files_size_check", sql`${table.size} > 0 and ${table.size} <= 26214400`),
    check("files_r2_key_length_check", sql`length(${table.r2Key}) between 1 and 1024`),
  ],
);

export type File = typeof files.$inferSelect;
export type NewFile = typeof files.$inferInsert;
