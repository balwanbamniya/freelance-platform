import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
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

export const commentKinds = ["GENERAL", "REVIEW_FEEDBACK", "CHANGE_REQUEST"] as const;
export type CommentKind = (typeof commentKinds)[number];

export const comments = sqliteTable(
  "comments",
  {
    id: idColumn("id"),
    projectId: text("project_id").notNull(),
    milestoneId: text("milestone_id"),
    authorUserId: text("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: text("kind", { enum: commentKinds }).notNull().default("GENERAL"),
    content: text("content").notNull(),
    parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, {
      onDelete: "cascade",
    }),
    editedAt: integer("edited_at", { mode: "timestamp_ms" }),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    ...timestampColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "comments_project_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.milestoneId, table.projectId],
      foreignColumns: [milestones.id, milestones.projectId],
      name: "comments_milestone_project_fk",
    }).onDelete("cascade"),
    uniqueIndex("comments_id_project_unique").on(table.id, table.projectId),
    index("comments_project_created_at_id_idx").on(table.projectId, table.createdAt, table.id),
    index("comments_parent_idx").on(table.parentId),
    check(
      "comments_kind_check",
      sql`${table.kind} in ('GENERAL', 'REVIEW_FEEDBACK', 'CHANGE_REQUEST')`,
    ),
    check("comments_content_length_check", sql`length(${table.content}) between 1 and 4000`),
  ],
);

export type Comment = typeof comments.$inferSelect;
export type NewComment = typeof comments.$inferInsert;
