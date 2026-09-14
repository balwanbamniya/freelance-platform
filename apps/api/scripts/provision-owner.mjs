import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const requiredVariables = ["OWNER_EMAIL", "OWNER_NAME", "WORKSPACE_NAME", "WORKSPACE_SLUG"];

function sqlString(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

export function generateProvisioningSql(input, userId, workspaceId) {
  return `PRAGMA foreign_keys = ON;
INSERT INTO users (id, email, name)
SELECT ${sqlString(userId)}, ${sqlString(input.email)}, ${sqlString(input.ownerName)}
WHERE NOT EXISTS (SELECT 1 FROM workspaces);
INSERT INTO workspaces (id, owner_user_id, name, slug)
VALUES (${sqlString(workspaceId)}, ${sqlString(userId)}, ${sqlString(input.workspaceName)}, ${sqlString(input.workspaceSlug)});
INSERT INTO workspace_members (workspace_id, user_id, role)
VALUES (${sqlString(workspaceId)}, ${sqlString(userId)}, 'OWNER');
`;
}

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

function loadInput() {
  for (const variable of requiredVariables) {
    if (!process.env[variable]?.trim()) {
      throw new Error(`${variable} is required`);
    }
  }

  const email = process.env.OWNER_EMAIL.trim().toLowerCase();
  const workspaceSlug = process.env.WORKSPACE_SLUG.trim();

  if (email.length > 320 || !email.includes("@") || /\s/.test(email)) {
    throw new Error("OWNER_EMAIL must be a normalized email address");
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(workspaceSlug)) {
    throw new Error("WORKSPACE_SLUG must contain lowercase words separated by hyphens");
  }

  return {
    email,
    ownerName: process.env.OWNER_NAME.trim(),
    workspaceName: process.env.WORKSPACE_NAME.trim(),
    workspaceSlug,
  };
}

function runWrangler(args, capture = false) {
  const result = spawnSync("pnpm", ["exec", "wrangler", ...args], {
    cwd: resolve(fileURLToPath(new URL("..", import.meta.url))),
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
  });

  if (result.status !== 0) {
    throw new Error("Owner provisioning failed without changing the trusted role policy");
  }

  return result.stdout;
}

export function main() {
  const environment = option("--env") ?? "local";

  if (environment !== "local" && environment !== "staging" && environment !== "production") {
    throw new Error("--env must be local, staging, or production");
  }

  const input = loadInput();
  const userId = randomUUID();
  const workspaceId = randomUUID();
  const temporaryDirectory = mkdtempSync(resolve(tmpdir(), "clientflow-owner-"));
  const sqlPath = resolve(temporaryDirectory, "provision.sql");
  const targetArgs = ["d1", "execute", "DB"];

  if (environment !== "production") {
    targetArgs.push("--env", environment);
  }

  if (environment === "local") {
    targetArgs.push("--local");
    const persistTo = option("--persist-to");
    if (persistTo) {
      targetArgs.push("--persist-to", resolve(persistTo));
    }
  } else {
    targetArgs.push("--remote");
  }

  try {
    writeFileSync(sqlPath, generateProvisioningSql(input, userId, workspaceId), {
      encoding: "utf8",
      mode: 0o600,
    });
    runWrangler([...targetArgs, "--file", sqlPath, "--yes"]);

    const verification = runWrangler(
      [
        ...targetArgs,
        "--command",
        `SELECT count(*) AS invariant_count FROM users INNER JOIN workspaces ON workspaces.owner_user_id = users.id INNER JOIN workspace_members ON workspace_members.workspace_id = workspaces.id AND workspace_members.user_id = users.id AND workspace_members.role = 'OWNER' WHERE users.id = '${userId}' AND workspaces.id = '${workspaceId}'`,
        "--json",
      ],
      true,
    );

    const verificationResult = JSON.parse(verification);
    if (verificationResult?.[0]?.results?.[0]?.invariant_count !== 1) {
      throw new Error("Owner provisioning could not verify the ownership invariant");
    }

    process.stdout.write("Trusted owner and workspace provisioned successfully.\n");
  } finally {
    rmSync(temporaryDirectory, { force: true, recursive: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
