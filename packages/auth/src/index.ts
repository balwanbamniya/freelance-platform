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

export type ClientProjectAccess = {
  clientId: string;
  projectId: string;
  workspaceId: string;
  role: "CLIENT";
};

export type Principal = {
  userId: string;
  workspaceAccess: readonly WorkspaceAccess[];
  clientProjectAccess: readonly ClientProjectAccess[];
  kind: PrincipalKind;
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

export function canAccessClientProject(
  principal: Principal,
  input: Pick<ClientProjectAccess, "clientId" | "projectId" | "workspaceId">,
) {
  return principal.clientProjectAccess.some(
    (access) =>
      access.clientId === input.clientId &&
      access.projectId === input.projectId &&
      access.workspaceId === input.workspaceId,
  );
}
