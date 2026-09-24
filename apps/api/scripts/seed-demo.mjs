import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const apiDirectory = resolve(scriptDirectory, "..");
const repositoryRoot = resolve(apiDirectory, "../..");
const seedPath = resolve(repositoryRoot, "packages/db/seeds/demo.sql");
const artifactPath = resolve(repositoryRoot, "packages/db/seeds/demo-deliverable.txt");
const bucket = "clientflow-files-demo";
const objectKey =
  "projects/50000000-0000-4000-8000-000000000301/files/50000000-0000-4000-8000-000000000801/object";

function runWrangler(arguments_) {
  execFileSync("pnpm", ["exec", "wrangler", ...arguments_], {
    cwd: apiDirectory,
    stdio: "inherit",
  });
}

runWrangler(["d1", "execute", "DB", "--remote", "--env", "demo", "--file", seedPath]);
runWrangler(["r2", "object", "put", `${bucket}/${objectKey}`, "--file", artifactPath]);
