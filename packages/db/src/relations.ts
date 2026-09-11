import { relations } from "drizzle-orm";
import { authSessions } from "./schema/auth-sessions";
import { magicLinkTokens } from "./schema/magic-link-tokens";
import { users } from "./schema/users";
import { workspaceMembers } from "./schema/workspace-members";
import { workspaces } from "./schema/workspaces";

export const usersRelations = relations(users, ({ many }) => ({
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
  owner: one(users, {
    fields: [workspaces.ownerUserId],
    references: [users.id],
  }),
  memberships: many(workspaceMembers),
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
