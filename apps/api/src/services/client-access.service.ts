import { hashAuthToken } from "../lib/auth-tokens";
import { NotFound } from "../lib/errors";
import type { EmailService } from "./email.service";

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

  const rawToken = input.generateToken();
  const tokenHash = await hashAuthToken(rawToken, input.secret);
  const tokenId = input.generateId();
  const candidateUserId = input.generateId();
  const expiresAt = input.now + magicLinkLifetimeMs;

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
  ]);

  const callback = new URL("/auth/verify", input.clientOrigin);
  callback.hash = `token=${rawToken}`;

  let deliveryFailed = false;
  try {
    await input.emailService.sendMagicLink({
      idempotencyKey: `client-access/${tokenId}`,
      loginUrl: callback.toString(),
      recipient: input.email,
    });
  } catch {
    await input.database
      .prepare(
        `UPDATE magic_link_tokens SET revoked_at = ?, updated_at = ?
         WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL`,
      )
      .bind(input.now, input.now, tokenId)
      .run();
    // Access is already granted; report the failed invitation so the owner can resend it.
    deliveryFailed = true;
  }

  const user = await input.database
    .prepare("SELECT id FROM users WHERE email = ?")
    .bind(input.email)
    .first<{ id: string }>();

  if (!user) throw new NotFound();

  return {
    clientId: input.clientId,
    deliveryFailed,
    projectId: input.projectId,
    user: { email: input.email, id: user.id },
  };
}
