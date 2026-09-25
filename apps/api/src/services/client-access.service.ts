import { hashAuthToken } from "../lib/auth-tokens";
import { Conflict, NotFound } from "../lib/errors";
import type { EmailService } from "./email.service";
import { sendTrackedEmail } from "./notification.service";

const magicLinkLifetimeMs = 15 * 60 * 1_000;

export type ProvisionClientAccessInput = {
  clientId: string;
  clientOrigin: string;
  database: D1Database;
  email: string;
  emailService: EmailService;
  generateId: () => string;
  generateToken: () => string;
  name: string;
  now: number;
  projectId: string;
  secret: string;
  workspaceId: string;
};

type InviteTokenInput = {
  database: D1Database;
  email: string;
  generateId: () => string;
  generateToken: () => string;
  now: number;
  secret: string;
};

/** Revokes the user's open client sign-in links and prepares a fresh one; the raw token is never stored. */
async function inviteTokenStatements(input: InviteTokenInput) {
  const rawToken = input.generateToken();
  const tokenHash = await hashAuthToken(rawToken, input.secret);
  const tokenId = input.generateId();
  const expiresAt = input.now + magicLinkLifetimeMs;
  return {
    rawToken,
    tokenId,
    statements: [
      input.database
        .prepare(
          `UPDATE magic_link_tokens SET revoked_at = ?, updated_at = ?
           WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'CLIENT_LOGIN'
             AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > ?`,
        )
        .bind(input.now, input.now, input.email, input.now),
      input.database
        .prepare(
          `INSERT INTO magic_link_tokens
            (id, user_id, token_hash, purpose, expires_at, created_at, updated_at)
           SELECT ?, id, ?, 'CLIENT_LOGIN', ?, ?, ? FROM users WHERE email = ?`,
        )
        .bind(tokenId, tokenHash, expiresAt, input.now, input.now, input.email),
    ],
  };
}

async function sendInvite(input: {
  clientOrigin: string;
  database: D1Database;
  email: string;
  emailService: EmailService;
  now: number;
  rawToken: string;
  tokenId: string;
}) {
  const callback = new URL("/auth/verify", input.clientOrigin);
  callback.hash = `token=${input.rawToken}`;
  try {
    await input.emailService.sendMagicLink({
      idempotencyKey: `client-access/${input.tokenId}`,
      loginUrl: callback.toString(),
      recipient: input.email,
    });
  } catch (error) {
    await input.database
      .prepare(
        `UPDATE magic_link_tokens SET revoked_at = ?, updated_at = ?
         WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
      )
      .bind(input.now, input.now, input.tokenId)
      .run();
    throw error;
  }
}

function inviteResourcePath(clientOrigin: string, projectId: string) {
  return new URL(`/admin/projects/${projectId}`, clientOrigin).toString();
}

export async function provisionClientAccess(input: ProvisionClientAccessInput) {
  const project = await input.database
    .prepare(
      `SELECT projects.id
       FROM projects
       INNER JOIN clients ON clients.id = projects.client_id
       WHERE projects.id = ? AND projects.client_id = ? AND projects.workspace_id = ?
         AND clients.workspace_id = ? AND clients.status = 'ACTIVE'`,
    )
    .bind(input.projectId, input.clientId, input.workspaceId, input.workspaceId)
    .first();

  if (!project) throw new NotFound();

  const candidateUserId = input.generateId();
  const invite = await inviteTokenStatements(input);

  await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO users (id, email, name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(email) DO NOTHING`,
      )
      .bind(candidateUserId, input.email, input.name, input.now, input.now),
    input.database
      .prepare(
        `INSERT INTO client_users (client_id, user_id, role, revoked_at, created_at, updated_at)
         SELECT ?, users.id, 'CLIENT', NULL, ?, ? FROM users WHERE users.email = ?
         ON CONFLICT(client_id, user_id) DO UPDATE SET revoked_at = NULL, updated_at = excluded.updated_at`,
      )
      .bind(input.clientId, input.now, input.now, input.email),
    input.database
      .prepare(
        `INSERT INTO project_members (project_id, client_id, user_id, role, revoked_at, created_at, updated_at)
         SELECT ?, ?, users.id, 'CLIENT', NULL, ?, ? FROM users WHERE users.email = ?
         ON CONFLICT(project_id, user_id) DO UPDATE SET revoked_at = NULL, client_id = excluded.client_id, updated_at = excluded.updated_at`,
      )
      .bind(input.projectId, input.clientId, input.now, input.now, input.email),
    ...invite.statements,
  ]);

  const user = await input.database
    .prepare("SELECT id FROM users WHERE email = ?")
    .bind(input.email)
    .first<{ id: string }>();

  if (!user) throw new NotFound();

  // Access is granted either way; a failed invitation is logged for the owner to retry.
  const delivery = await sendTrackedEmail({
    database: input.database,
    idempotencyKey: `notification/CLIENT_ACCESS_INVITE/${invite.tokenId}`,
    now: input.now,
    projectId: input.projectId,
    recipientEmail: input.email,
    recipientUserId: user.id,
    resourcePath: inviteResourcePath(input.clientOrigin, input.projectId),
    send: () =>
      sendInvite({
        clientOrigin: input.clientOrigin,
        database: input.database,
        email: input.email,
        emailService: input.emailService,
        now: input.now,
        rawToken: invite.rawToken,
        tokenId: invite.tokenId,
      }),
    subjectId: input.clientId,
    template: "CLIENT_ACCESS_INVITE",
    workspaceId: input.workspaceId,
  });

  return {
    clientId: input.clientId,
    deliveryFailed: delivery.state !== "SENT",
    projectId: input.projectId,
    user: { email: input.email, id: user.id },
  };
}

/** Sends a fresh invitation for an existing, still-active client project membership. */
export async function reissueClientInvite(
  input: Omit<InviteTokenInput, "email"> & {
    clientId: string;
    clientOrigin: string;
    email: string;
    emailService: EmailService;
    projectId: string;
    workspaceId: string;
  },
) {
  const member = await input.database
    .prepare(
      `SELECT 1 AS found FROM project_members
       INNER JOIN users ON users.id = project_members.user_id
       INNER JOIN client_users ON client_users.client_id = project_members.client_id
         AND client_users.user_id = project_members.user_id
       INNER JOIN clients ON clients.id = project_members.client_id
       WHERE project_members.project_id = ? AND project_members.client_id = ? AND users.email = ?
         AND clients.workspace_id = ? AND clients.status = 'ACTIVE'
         AND project_members.revoked_at IS NULL AND client_users.revoked_at IS NULL`,
    )
    .bind(input.projectId, input.clientId, input.email, input.workspaceId)
    .first();
  if (!member) {
    throw new Conflict({
      code: "CLIENT_ACCESS_REVOKED",
      message: "This client no longer has access to the project, so no invitation was sent.",
    });
  }
  const invite = await inviteTokenStatements(input);
  await input.database.batch(invite.statements);
  await sendInvite({
    clientOrigin: input.clientOrigin,
    database: input.database,
    email: input.email,
    emailService: input.emailService,
    now: input.now,
    rawToken: invite.rawToken,
    tokenId: invite.tokenId,
  });
}
