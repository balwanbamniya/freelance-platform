import { relations } from "drizzle-orm";
import { activityEvents } from "./schema/activity-events";
import { authSessions } from "./schema/auth-sessions";
import { inquiries } from "./schema/inquiries";
import { magicLinkTokens } from "./schema/magic-link-tokens";
import { users } from "./schema/users";
import { workspaceMembers } from "./schema/workspace-members";
import { workspaces } from "./schema/workspaces";

export const usersRelations = relations(users, ({ many }) => ({
  activityEvents: many(activityEvents),
  authSessions: many(authSessions),
  magicLinkTokens: many(magicLinkTokens),
  ownedWorkspaces: many(workspaces),
  workspaceMemberships: many(workspaceMembers),
}));

export const authSessionsRelations = relations(authSessions, ({ one }) => ({
  user: one(users, {
    fields: [authSessions.userId],
    references: [users.id],
  }),
}));

export const magicLinkTokensRelations = relations(magicLinkTokens, ({ one }) => ({
  user: one(users, {
    fields: [magicLinkTokens.userId],
    references: [users.id],
  }),
}));

export const workspacesRelations = relations(workspaces, ({ many, one }) => ({
  activityEvents: many(activityEvents),
  inquiries: many(inquiries),
  owner: one(users, {
    fields: [workspaces.ownerUserId],
    references: [users.id],
  }),
  memberships: many(workspaceMembers),
}));

export const inquiriesRelations = relations(inquiries, ({ many, one }) => ({
  activityEvents: many(activityEvents),
  workspace: one(workspaces, {
    fields: [inquiries.workspaceId],
    references: [workspaces.id],
  }),
}));

export const activityEventsRelations = relations(activityEvents, ({ one }) => ({
  actorUser: one(users, {
    fields: [activityEvents.actorUserId],
    references: [users.id],
  }),
  inquiry: one(inquiries, {
    fields: [activityEvents.inquiryId],
    references: [inquiries.id],
  }),
  workspace: one(workspaces, {
    fields: [activityEvents.workspaceId],
    references: [workspaces.id],
  }),
}));

export const workspaceMembersRelations = relations(workspaceMembers, ({ one }) => ({
  user: one(users, {
    fields: [workspaceMembers.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [workspaceMembers.workspaceId],
    references: [workspaces.id],
  }),
}));
