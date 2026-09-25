import { canAccessClientProject, canAccessWorkspace, type Principal } from "@clientflow/auth";
import { hashAuthToken } from "../lib/auth-tokens";
import { Forbidden, NotFound, ValidationError } from "../lib/errors";
import { sessionLifetimeSeconds } from "../lib/session-cookie";
import type { EmailService } from "./email.service";

const magicLinkLifetimeMs = 15 * 60 * 1_000;
const sessionLifetimeMs = sessionLifetimeSeconds * 1_000;

type EligibleUser = { email: string; id: string; purpose: MagicLinkPurpose };
type MagicLinkPurpose = "OWNER_LOGIN" | "CLIENT_LOGIN";

export type OwnerWorkspaceDto = {
  id: string;
  name: string;
  role: "OWNER";
  slug: string;
};

export type AuthenticatedSessionDto = {
  authenticated: true;
  expiresAt: number;
  kind: "OWNER" | "CLIENT";
  user: { email: string; id: string; name: string };
  workspaces: OwnerWorkspaceDto[];
  clientProjects: ClientProjectAccessDto[];
};

export type SessionDto = AuthenticatedSessionDto | { authenticated: false };

type SessionRow = {
  email: string;
  expires_at: number;
  name: string;
  role: "OWNER" | "FREELANCER" | null;
  session_id: string;
  user_id: string;
  workspace_id: string | null;
  workspace_name: string | null;
  workspace_slug: string | null;
  client_id: string | null;
  project_id: string | null;
  client_workspace_id: string | null;
  client_role: "CLIENT" | null;
  active_client_id: string | null;
};

export type ClientProjectAccessDto = {
  clientId: string;
  projectId: string;
  role: "CLIENT";
  workspaceId: string;
};

export type IssueMagicLinkInput = {
  clientOrigin: string;
  database: D1Database;
  email: string;
  emailService: EmailService;
  generateToken: () => string;
  now: number;
  secret: string;
};

export async function findEligibleUser(
  database: D1Database,
  email: string,
): Promise<EligibleUser | null> {
  const owner = await database
    .prepare(
      `SELECT users.id, users.email
       FROM users
       INNER JOIN workspaces ON workspaces.owner_user_id = users.id
       INNER JOIN workspace_members
         ON workspace_members.workspace_id = workspaces.id
        AND workspace_members.user_id = users.id
        AND workspace_members.role = 'OWNER'
       WHERE users.email = ?
       LIMIT 1`,
    )
    .bind(email)
    .first<{ email: string; id: string }>();

  if (owner) return { ...owner, purpose: "OWNER_LOGIN" };

  const client = await database
    .prepare(
      `SELECT users.id, users.email
       FROM users
       INNER JOIN client_users
         ON client_users.user_id = users.id AND client_users.revoked_at IS NULL
       INNER JOIN project_members
         ON project_members.user_id = users.id
        AND project_members.client_id = client_users.client_id
        AND project_members.revoked_at IS NULL
       INNER JOIN projects ON projects.id = project_members.project_id
       INNER JOIN clients ON clients.id = projects.client_id
       WHERE users.email = ? AND clients.status = 'ACTIVE'
       LIMIT 1`,
    )
    .bind(email)
    .first<{ email: string; id: string }>();

  return client ? { ...client, purpose: "CLIENT_LOGIN" } : null;
}

export async function issueMagicLink(input: IssueMagicLinkInput) {
  const eligible = await findEligibleUser(input.database, input.email);

  if (!eligible) {
    return { deliveryFailed: false };
  }

  const rawToken = input.generateToken();
  const tokenHash = await hashAuthToken(rawToken, input.secret);
  const tokenId = crypto.randomUUID();
  const expiresAt = input.now + magicLinkLifetimeMs;

  await input.database.batch([
    input.database
      .prepare(
        `UPDATE magic_link_tokens
         SET revoked_at = ?, updated_at = ?
         WHERE user_id = ? AND purpose = ?
           AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
      )
      .bind(input.now, input.now, eligible.id, eligible.purpose, input.now),
    input.database
      .prepare(
        `INSERT INTO magic_link_tokens
          (id, user_id, token_hash, purpose, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(tokenId, eligible.id, tokenHash, eligible.purpose, expiresAt, input.now, input.now),
  ]);

  const callback = new URL("/auth/verify", input.clientOrigin);
  callback.hash = `token=${rawToken}`;

  try {
    await input.emailService.sendMagicLink({
      idempotencyKey: `magic-link/${tokenId}`,
      loginUrl: callback.toString(),
      recipient: eligible.email,
    });
    return { deliveryFailed: false };
  } catch {
    await input.database
      .prepare(
        `UPDATE magic_link_tokens
         SET revoked_at = ?, updated_at = ?
         WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
      )
      .bind(input.now, input.now, tokenId)
      .run();
    return { deliveryFailed: true };
  }
}

export type VerifyMagicLinkInput = {
  database: D1Database;
  generateToken: () => string;
  now: number;
  rawToken: string;
  secret: string;
};

function eligibilitySqlForTokenPurpose() {
  return `(
    (purpose = 'OWNER_LOGIN' AND EXISTS (
      SELECT 1 FROM workspaces
      INNER JOIN workspace_members
        ON workspace_members.workspace_id = workspaces.id
       AND workspace_members.user_id = magic_link_tokens.user_id
       AND workspace_members.role = 'OWNER'
      WHERE workspaces.owner_user_id = magic_link_tokens.user_id
    ))
    OR
    (purpose = 'CLIENT_LOGIN' AND EXISTS (
      SELECT 1 FROM client_users
      INNER JOIN project_members
        ON project_members.user_id = client_users.user_id
       AND project_members.client_id = client_users.client_id
       AND project_members.revoked_at IS NULL
      INNER JOIN projects ON projects.id = project_members.project_id
      INNER JOIN clients ON clients.id = projects.client_id
      WHERE client_users.user_id = magic_link_tokens.user_id
        AND client_users.revoked_at IS NULL
        AND clients.status = 'ACTIVE'
    ))
  )`;
}

export async function verifyMagicLink(input: VerifyMagicLinkInput) {
  const tokenHash = await hashAuthToken(input.rawToken, input.secret);
  const rawSessionToken = input.generateToken();
  const sessionTokenHash = await hashAuthToken(rawSessionToken, input.secret);
  const sessionId = crypto.randomUUID();
  const expiresAt = input.now + sessionLifetimeMs;

  const results = await input.database.batch([
    input.database
      .prepare(
        `UPDATE magic_link_tokens
         SET consumed_at = ?, consumed_session_id = ?, updated_at = ?
         WHERE token_hash = ? AND purpose IN ('OWNER_LOGIN', 'CLIENT_LOGIN')
           AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?
           AND ${eligibilitySqlForTokenPurpose()}`,
      )
      .bind(input.now, sessionId, input.now, tokenHash, input.now),
    input.database
      .prepare(
        `INSERT INTO auth_sessions
          (id, user_id, token_hash, expires_at, created_at, updated_at)
         SELECT ?, user_id, ?, ?, ?, ?
         FROM magic_link_tokens
         WHERE token_hash = ? AND consumed_session_id = ? AND consumed_at = ?`,
      )
      .bind(
        sessionId,
        sessionTokenHash,
        expiresAt,
        input.now,
        input.now,
        tokenHash,
        sessionId,
        input.now,
      ),
  ]);

  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
    throw new ValidationError({
      code: "INVALID_MAGIC_LINK",
      message: "This sign-in link is invalid or has expired.",
    });
  }

  const session = await loadSessionByHash(input.database, sessionTokenHash, input.now);

  if (!session.authenticated) {
    throw new ValidationError({
      code: "INVALID_MAGIC_LINK",
      message: "This sign-in link is invalid or has expired.",
    });
  }

  return { expiresAt, rawSessionToken, session };
}

export async function loadSessionByHash(
  database: D1Database,
  sessionTokenHash: string,
  now: number,
): Promise<SessionDto> {
  const result = await database
    .prepare(
      `SELECT auth_sessions.id AS session_id, auth_sessions.expires_at,
              users.id AS user_id, users.email, users.name,
              workspaces.id AS workspace_id, workspaces.name AS workspace_name,
              workspaces.slug AS workspace_slug, workspace_members.role,
              project_members.client_id, project_members.project_id,
              projects.workspace_id AS client_workspace_id, project_members.role AS client_role,
              clients.id AS active_client_id
       FROM auth_sessions
       INNER JOIN users ON users.id = auth_sessions.user_id
       LEFT JOIN workspace_members
         ON workspace_members.user_id = users.id AND workspace_members.role = 'OWNER'
       LEFT JOIN workspaces
         ON workspaces.id = workspace_members.workspace_id
        AND workspaces.owner_user_id = users.id
       LEFT JOIN client_users
         ON client_users.user_id = users.id AND client_users.revoked_at IS NULL
       LEFT JOIN project_members
         ON project_members.user_id = users.id
        AND project_members.client_id = client_users.client_id
        AND project_members.revoked_at IS NULL
       LEFT JOIN projects
         ON projects.id = project_members.project_id
       LEFT JOIN clients
         ON clients.id = projects.client_id AND clients.status = 'ACTIVE'
       WHERE auth_sessions.token_hash = ?
         AND auth_sessions.revoked_at IS NULL AND auth_sessions.expires_at > ?`,
    )
    .bind(sessionTokenHash, now)
    .all<SessionRow>();

  const first = result.results[0];

  if (!first) {
    return { authenticated: false };
  }

  // The owner and client joins multiply rows; collapse them to one entry per id.
  const unique = <T>(items: T[], key: (item: T) => string) => [
    ...new Map(items.map((item) => [key(item), item])).values(),
  ];
  const ownerWorkspaces = result.results.flatMap((row): OwnerWorkspaceDto[] => {
    if (row.role !== "OWNER" || !row.workspace_id || !row.workspace_name || !row.workspace_slug) {
      return [];
    }

    return [
      {
        id: row.workspace_id,
        name: row.workspace_name,
        role: "OWNER",
        slug: row.workspace_slug,
      },
    ];
  });
  const clientProjectRows = result.results.flatMap((row): ClientProjectAccessDto[] => {
    if (
      row.client_role !== "CLIENT" ||
      !row.client_id ||
      !row.project_id ||
      !row.client_workspace_id ||
      !row.active_client_id
    ) {
      return [];
    }
    return [
      {
        clientId: row.client_id,
        projectId: row.project_id,
        role: "CLIENT",
        workspaceId: row.client_workspace_id,
      },
    ];
  });

  const workspaces = unique(ownerWorkspaces, (workspace) => workspace.id);
  const clientProjects = unique(clientProjectRows, (access) => access.projectId);

  if (workspaces.length === 0 && clientProjects.length === 0) return { authenticated: false };

  return {
    authenticated: true,
    expiresAt: first.expires_at,
    kind: workspaces.length > 0 ? "OWNER" : "CLIENT",
    user: { email: first.email, id: first.user_id, name: first.name },
    workspaces,
    clientProjects,
  };
}

export async function loadSessionFromToken(
  database: D1Database,
  rawToken: string,
  secret: string,
  now: number,
) {
  return loadSessionByHash(database, await hashAuthToken(rawToken, secret), now);
}

export async function revokeSession(
  database: D1Database,
  rawToken: string,
  secret: string,
  now: number,
) {
  const tokenHash = await hashAuthToken(rawToken, secret);

  await database
    .prepare(
      `UPDATE auth_sessions SET revoked_at = ?, updated_at = ?
       WHERE token_hash = ? AND revoked_at IS NULL`,
    )
    .bind(now, now, tokenHash)
    .run();
}

export async function updateUserName(input: {
  database: D1Database;
  name: string;
  now: number;
  userId: string;
}) {
  const user = await input.database
    .prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ? RETURNING id, email, name")
    .bind(input.name, input.now, input.userId)
    .first<{ email: string; id: string; name: string }>();
  if (!user) throw new NotFound();
  return { user };
}

export async function requireOwnerWorkspace(
  database: D1Database,
  principal: Principal,
  workspaceId: string,
) {
  if (!canAccessWorkspace(principal, workspaceId, "MANAGE")) {
    throw new Forbidden();
  }

  const currentAccess = await database
    .prepare(
      `SELECT workspaces.id, workspaces.name, workspaces.slug
       FROM workspaces
       INNER JOIN workspace_members
         ON workspace_members.workspace_id = workspaces.id
        AND workspace_members.user_id = ?
        AND workspace_members.role = 'OWNER'
       WHERE workspaces.id = ? AND workspaces.owner_user_id = ?`,
    )
    .bind(principal.userId, workspaceId, principal.userId)
    .first<{ id: string; name: string; slug: string }>();

  if (!currentAccess) {
    throw new Forbidden();
  }

  return currentAccess;
}

export function principalFromSession(session: AuthenticatedSessionDto): Principal {
  return {
    kind: session.kind,
    userId: session.user.id,
    workspaceAccess: session.workspaces.map((workspace) => ({
      role: workspace.role,
      workspaceId: workspace.id,
    })),
    clientProjectAccess: session.clientProjects,
  };
}

export async function requireClientProject(
  database: D1Database,
  principal: Principal,
  input: { clientId: string; projectId: string; workspaceId: string },
) {
  if (!canAccessClientProject(principal, input)) throw new Forbidden();
  const project = await database
    .prepare(
      `SELECT projects.id FROM projects
       INNER JOIN clients ON clients.id = projects.client_id
       INNER JOIN client_users ON client_users.client_id = clients.id
       INNER JOIN project_members
         ON project_members.project_id = projects.id
        AND project_members.client_id = clients.id
        AND project_members.user_id = client_users.user_id
       WHERE projects.id = ? AND projects.client_id = ? AND projects.workspace_id = ?
         AND client_users.user_id = ? AND client_users.revoked_at IS NULL
         AND project_members.revoked_at IS NULL AND clients.status = 'ACTIVE'`,
    )
    .bind(input.projectId, input.clientId, input.workspaceId, principal.userId)
    .first();
  if (!project) throw new Forbidden();
  return project;
}
