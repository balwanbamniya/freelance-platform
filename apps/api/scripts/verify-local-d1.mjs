import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const apiDirectory = resolve(scriptDirectory, "..");
const wranglerBinary = resolve(apiDirectory, "node_modules/.bin/wrangler");
const seedPath = resolve(apiDirectory, "../../packages/db/seeds/baseline.sql");
const persistenceDirectory = await mkdtemp(join(tmpdir(), "clientflow-d1-smoke-"));

function runWrangler(arguments_, { json = false } = {}) {
  const result = spawnSync(wranglerBinary, arguments_, {
    cwd: apiDirectory,
    encoding: "utf8",
    env: { ...process.env, CI: "true" },
  });

  if (result.status !== 0) {
    throw new Error(
      [`wrangler ${arguments_.join(" ")} failed`, result.stdout, result.stderr]
        .filter(Boolean)
        .join("\n"),
    );
  }

  if (!json) {
    return undefined;
  }

  return JSON.parse(result.stdout);
}

try {
  const localArguments = ["DB", "--local", "--env", "local", "--persist-to", persistenceDirectory];

  runWrangler(["d1", "migrations", "apply", ...localArguments]);
  runWrangler(["d1", "execute", ...localArguments, "--yes", "--file", seedPath]);
  runWrangler(["d1", "execute", ...localArguments, "--yes", "--file", seedPath]);

  const verification = runWrangler(
    [
      "d1",
      "execute",
      ...localArguments,
      "--json",
      "--command",
      `SELECT
        (SELECT count(*) FROM users) AS users,
        (SELECT count(*) FROM workspaces) AS workspaces,
        (SELECT count(*) FROM workspace_members) AS memberships,
        (SELECT count(*) FROM auth_sessions) AS auth_sessions,
        (SELECT count(*) FROM magic_link_tokens) AS magic_link_tokens,
        (SELECT count(*) FROM pragma_foreign_key_check) AS foreign_key_violations,
        (SELECT count(*) FROM sqlite_master WHERE type = 'index' AND name IN (
          'users_email_unique',
          'workspaces_slug_unique',
          'workspaces_owner_user_id_idx',
          'workspace_members_user_role_idx'
          ,'auth_sessions_token_hash_unique'
          ,'auth_sessions_user_expires_at_idx'
          ,'magic_link_tokens_token_hash_unique'
          ,'magic_link_tokens_consumed_session_id_unique'
          ,'magic_link_tokens_user_purpose_created_at_idx'
        )) AS expected_indexes,
        (SELECT count(*) FROM d1_migrations WHERE name IN ('0000_baseline_identity.sql', '0001_auth_access.sql')) AS migrations;`,
    ],
    { json: true },
  );

  const row = verification?.[0]?.results?.[0];
  const expected = {
    users: 2,
    workspaces: 1,
    memberships: 2,
    auth_sessions: 0,
    magic_link_tokens: 0,
    foreign_key_violations: 0,
    expected_indexes: 9,
    migrations: 2,
  };

  for (const [column, value] of Object.entries(expected)) {
    if (row?.[column] !== value) {
      throw new Error(`Local D1 smoke expected ${column}=${value}, received ${row?.[column]}`);
    }
  }

  console.log(
    "Local D1 smoke passed: migration, repeatable seed, indexes, and foreign keys verified.",
  );
} finally {
  await rm(persistenceDirectory, { recursive: true, force: true });
}
