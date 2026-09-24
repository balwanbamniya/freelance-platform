export type PrincipalKind = "OWNER" | "CLIENT";
export type InternalWorkspaceRole = "OWNER" | "FREELANCER";
export type WorkspaceAction = "READ" | "MANAGE";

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
