export const principalKinds = ["OWNER", "CLIENT"] as const;
export type PrincipalKind = (typeof principalKinds)[number];

export const internalWorkspaceRoles = ["OWNER", "FREELANCER"] as const;
export type InternalWorkspaceRole = (typeof internalWorkspaceRoles)[number];

export const workspaceActions = ["READ", "MANAGE"] as const;
export type WorkspaceAction = (typeof workspaceActions)[number];

export type WorkspaceAccess = {
  workspaceId: string;
  role: InternalWorkspaceRole;
};

export type Principal = {
  kind: PrincipalKind;
  userId: string;
  workspaceAccess: readonly WorkspaceAccess[];
};

export type AuthenticatedSession = {
  expiresAt: number;
  id: string;
  principal: Principal;
};

export function canAccessWorkspace(
  principal: Principal,
  workspaceId: string,
  action: WorkspaceAction,
) {
  if (principal.kind !== "OWNER") {
    return false;
  }

  const access = principal.workspaceAccess.find((entry) => entry.workspaceId === workspaceId);

  if (!access) {
    return false;
  }

  return action === "READ" || access.role === "OWNER";
}
