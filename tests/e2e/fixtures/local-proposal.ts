import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

export const proposalFixture = {
  contactName: "Phase 3 Client",
  email: "phase3-client@example.test",
  failureEmail: "capture-failure@example.test",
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
      "--local",
      "--env",
      "local",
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
