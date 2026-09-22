import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { e2eTarget } from "./foundation";

export const phase3 = {
  contactName: "Phase 3 Client",
  email: "phase3-client@example.test",
  failureEmail: "phase3-failure@example.test",
  proposalTitle: "Phase 3 Flagship Engagement",
} as const;

const apiDirectory = resolve(import.meta.dirname, "../../../apps/api");

type WranglerResult = Array<{ results?: Array<{ delivery_url?: string }> }>;

export function readCapturedUrl(recipient: string, template: "magic-link" | "proposal-ready") {
  const safeRecipient = recipient.replaceAll("'", "''");
  const sql = `SELECT delivery_url FROM e2e_email_outbox WHERE recipient_email='${safeRecipient}' AND template='${template}' ORDER BY created_at DESC LIMIT 1`;
  const output = execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      e2eTarget === "staging" ? "--remote" : "--local",
      "--env",
      e2eTarget,
      "--command",
      sql,
      "--json",
    ],
    { cwd: apiDirectory, encoding: "utf8" },
  );
  const parsed = JSON.parse(output) as WranglerResult;
  const url = parsed[0]?.results?.[0]?.delivery_url;
  if (!url) throw new Error(`No captured ${template} message exists for ${recipient}`);
  return url;
}

export function readStagingOwnerEmail() {
  if (e2eTarget !== "staging") throw new Error("Staging owner lookup is staging-only");
  const output = execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--remote",
      "--env",
      "staging",
      "--command",
      "SELECT users.email FROM workspaces INNER JOIN users ON users.id=workspaces.owner_user_id ORDER BY workspaces.created_at LIMIT 1",
      "--json",
    ],
    { cwd: apiDirectory, encoding: "utf8" },
  );
  const parsed = JSON.parse(output) as Array<{ results?: Array<{ email?: string }> }>;
  const email = parsed[0]?.results?.[0]?.email;
  if (!email) throw new Error("No staging owner exists");
  return email;
}

export function readStagingProposalId(title: string) {
  if (e2eTarget !== "staging") throw new Error("Staging proposal lookup is staging-only");
  const safeTitle = title.replaceAll("'", "''");
  const output = execFileSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "DB",
      "--remote",
      "--env",
      "staging",
      "--command",
      `SELECT id FROM proposals WHERE title='${safeTitle}' ORDER BY created_at DESC LIMIT 1`,
      "--json",
    ],
    { cwd: apiDirectory, encoding: "utf8" },
  );
  const parsed = JSON.parse(output) as Array<{ results?: Array<{ id?: string }> }>;
  const id = parsed[0]?.results?.[0]?.id;
  if (!id) throw new Error("No staging proposal exists for the guarded journey");
  return id;
}
