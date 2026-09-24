import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

export const seedIds = {
  clientUser: "71000000-0000-4000-8000-000000000005",
  foreignClient: "71000000-0000-4000-8000-000000000006",
  foreignProject: "71000000-0000-4000-8000-000000000007",
  owner: "71000000-0000-4000-8000-000000000001",
  holdingClient: "71000000-0000-4000-8000-000000000003",
  holdingProject: "71000000-0000-4000-8000-000000000004",
  workspace: "71000000-0000-4000-8000-000000000002",
} as const;
export const seedTokens = {
  client: "phase2-client-e2e-session",
  owner: "phase2-owner-e2e-session",
} as const;

const repository = resolve(import.meta.dirname, "../../..");
const apiDirectory = resolve(repository, "apps/api");

function runPnpm(args: string[], options: { cwd: string; stdio: "ignore" }) {
  execFileSync("pnpm", args, options);
}

function sqlString(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

function executeSql(sql: string) {
  const temporaryDirectory = mkdtempSync(resolve(tmpdir(), "clientflow-phase2-e2e-"));
  const sqlPath = resolve(temporaryDirectory, "fixture.sql");
  try {
    writeFileSync(sqlPath, sql, { encoding: "utf8", mode: 0o600 });
    runPnpm(
      [
        "exec",
        "wrangler",
        "d1",
        "execute",
        "DB",
        "--local",
        "--env",
        "local",
        "--file",
        sqlPath,
        "--yes",
      ],
      { cwd: apiDirectory, stdio: "ignore" },
    );
  } finally {
    rmSync(temporaryDirectory, { force: true, recursive: true });
  }
}

function authSecret() {
  const contents = readFileSync(resolve(apiDirectory, ".dev.vars"), "utf8");
  const raw = contents
    .split(/\r?\n/)
    .find((line) => /^AUTH_TOKEN_SECRET\s*=/.test(line))
    ?.split("=")
    .slice(1)
    .join("=")
    .trim();
  if (!raw) throw new Error("AUTH_TOKEN_SECRET is required in apps/api/.dev.vars for local E2E");
  return raw.replace(/^(['"])(.*)\1$/, "$2");
}

function tokenHash(token: string) {
  return createHmac("sha256", authSecret()).update(token).digest("hex");
}

export function seedLocal() {
  runPnpm(["run", "db:migrate:local"], { cwd: apiDirectory, stdio: "ignore" });
  const expiresAt = 4_000_000_000_000;
  executeSql(`PRAGMA foreign_keys = ON;
DELETE FROM auth_sessions WHERE user_id IN (${sqlString(seedIds.owner)}, ${sqlString(seedIds.clientUser)});
DELETE FROM workspaces WHERE id = '00000000-0000-4000-8000-000000000101';
DELETE FROM workspaces WHERE id = ${sqlString(seedIds.workspace)};
DELETE FROM users WHERE id IN (${sqlString(seedIds.owner)}, ${sqlString(seedIds.clientUser)});
INSERT INTO users (id,email,name) VALUES (${sqlString(seedIds.owner)},'phase2-owner@example.test','Phase 2 Owner');
INSERT INTO users (id,email,name) VALUES (${sqlString(seedIds.clientUser)},'phase2-client@example.test','Phase 2 Client');
INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (${sqlString(seedIds.workspace)},${sqlString(seedIds.owner)},'Phase 2 E2E','phase2-e2e');
INSERT INTO workspace_members (workspace_id,user_id,role) VALUES (${sqlString(seedIds.workspace)},${sqlString(seedIds.owner)},'OWNER');
INSERT INTO clients (id,workspace_id,name,primary_email) VALUES (${sqlString(seedIds.holdingClient)},${sqlString(seedIds.workspace)},'Existing Access','phase2-existing@example.test');
INSERT INTO projects (id,workspace_id,client_id,name,status) VALUES (${sqlString(seedIds.holdingProject)},${sqlString(seedIds.workspace)},${sqlString(seedIds.holdingClient)},'Existing Project','ACTIVE');
INSERT INTO clients (id,workspace_id,name,primary_email) VALUES (${sqlString(seedIds.foreignClient)},${sqlString(seedIds.workspace)},'Unassigned Client','foreign@example.test');
INSERT INTO projects (id,workspace_id,client_id,name,status) VALUES (${sqlString(seedIds.foreignProject)},${sqlString(seedIds.workspace)},${sqlString(seedIds.foreignClient)},'Unassigned Project','ACTIVE');
INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES ('71000000-0000-4000-8000-000000000010',${sqlString(seedIds.owner)},${sqlString(tokenHash(seedTokens.owner))},${expiresAt});
INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES ('71000000-0000-4000-8000-000000000011',${sqlString(seedIds.clientUser)},${sqlString(tokenHash(seedTokens.client))},${expiresAt});`);
}
