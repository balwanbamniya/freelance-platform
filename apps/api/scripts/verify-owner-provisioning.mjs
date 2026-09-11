import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const apiDirectory = resolve(scriptDirectory, "..");
const wranglerBinary = resolve(apiDirectory, "node_modules/.bin/wrangler");
const provisionScript = resolve(scriptDirectory, "provision-owner.mjs");
const persistenceDirectory = await mkdtemp(join(tmpdir(), "clientflow-owner-smoke-"));
const ownerEnvironment = {
  ...process.env,
  OWNER_EMAIL: "owner@provision.test",
  OWNER_NAME: "Synthetic Owner",
  WORKSPACE_NAME: "Synthetic Workspace",
  WORKSPACE_SLUG: "synthetic-workspace",
};

function run(command, arguments_, options = {}) {
  const result = spawnSync(command, arguments_, {
    cwd: apiDirectory,
    encoding: "utf8",
    env: options.env ?? process.env,
    stdio: options.capture ? "pipe" : "inherit",
  });

  if (result.status !== (options.expectedStatus ?? 0)) {
    throw new Error(`${command} failed the owner-provisioning smoke invariant`);
  }

  return result.stdout;
}

try {
  run(wranglerBinary, [
    "d1",
    "migrations",
    "apply",
    "DB",
    "--local",
    "--env",
    "local",
    "--persist-to",
    persistenceDirectory,
  ]);

  const provisioningArguments = [
    provisionScript,
    "--env",
    "local",
    "--persist-to",
    persistenceDirectory,
  ];
  run(process.execPath, provisioningArguments, { env: ownerEnvironment });
  run(process.execPath, provisioningArguments, {
    capture: true,
    env: ownerEnvironment,
    expectedStatus: 1,
  });

  const verification = run(
    wranglerBinary,
    [
      "d1",
      "execute",
      "DB",
      "--local",
      "--env",
      "local",
      "--persist-to",
      persistenceDirectory,
      "--command",
      `SELECT count(*) AS owner_invariant
       FROM users
       INNER JOIN workspaces ON workspaces.owner_user_id = users.id
       INNER JOIN workspace_members
         ON workspace_members.workspace_id = workspaces.id
        AND workspace_members.user_id = users.id
        AND workspace_members.role = 'OWNER'`,
      "--json",
    ],
    { capture: true },
  );
  const result = JSON.parse(verification);

  if (result?.[0]?.results?.[0]?.owner_invariant !== 1) {
    throw new Error("Owner provisioning smoke did not preserve exactly one ownership invariant");
  }

  console.log(
    "Owner provisioning smoke passed: atomic creation and repeated-run refusal verified.",
  );
} finally {
  await rm(persistenceDirectory, { force: true, recursive: true });
}
