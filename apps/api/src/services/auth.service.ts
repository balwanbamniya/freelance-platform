import { canAccessWorkspace, type Principal } from "@clientflow/auth";
import { hashAuthToken } from "../lib/auth-tokens";
import { Forbidden, ValidationError } from "../lib/errors";
import { sessionLifetimeSeconds } from "../lib/session-cookie";
import type { EmailService } from "./email.service";

const magicLinkLifetimeMs = 15 * 60 * 1_000;
const sessionLifetimeMs = sessionLifetimeSeconds * 1_000;

type EligibleOwner = { email: string; id: string };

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

export async function issueOwnerMagicLink(input: IssueMagicLinkInput) {
  const owner = await input.database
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
    .bind(input.email)
    .first<EligibleOwner>();

  if (!owner) {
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
         WHERE user_id = ? AND purpose = 'OWNER_LOGIN'
           AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
      )
      .bind(input.now, input.now, owner.id, input.now),
    input.database
      .prepare(
        `INSERT INTO magic_link_tokens
          (id, user_id, token_hash, purpose, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, 'OWNER_LOGIN', ?, ?, ?)`,
      )
      .bind(tokenId, owner.id, tokenHash, expiresAt, input.now, input.now),
  ]);

  const callback = new URL("/auth/verify", input.clientOrigin);
  callback.hash = `token=${rawToken}`;

  try {
    await input.emailService.sendOwnerMagicLink({
      idempotencyKey: `owner-magic-link/${tokenId}`,
      loginUrl: callback.toString(),
      recipient: owner.email,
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

export async function verifyOwnerMagicLink(input: VerifyMagicLinkInput) {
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
         WHERE token_hash = ? AND purpose = 'OWNER_LOGIN'
           AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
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
              workspaces.slug AS workspace_slug, workspace_members.role
       FROM auth_sessions
       INNER JOIN users ON users.id = auth_sessions.user_id
       LEFT JOIN workspace_members
         ON workspace_members.user_id = users.id AND workspace_members.role = 'OWNER'
       LEFT JOIN workspaces
         ON workspaces.id = workspace_members.workspace_id
        AND workspaces.owner_user_id = users.id
       WHERE auth_sessions.token_hash = ?
         AND auth_sessions.revoked_at IS NULL AND auth_sessions.expires_at > ?`,
    )
    .bind(sessionTokenHash, now)
    .all<SessionRow>();

  const first = result.results[0];

  if (!first) {
    return { authenticated: false };
  }

  const workspaces = result.results.flatMap((row): OwnerWorkspaceDto[] => {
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

  return {
    authenticated: true,
    expiresAt: first.expires_at,
    kind: workspaces.length > 0 ? "OWNER" : "CLIENT",
    user: { email: first.email, id: first.user_id, name: first.name },
    workspaces,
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
  };
}
