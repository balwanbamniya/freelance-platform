import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const files = [
  "packages/db/seeds/demo.sql",
  "packages/db/seeds/demo-deliverable.txt",
  "docs/PORTFOLIO-DEMO.md",
  "apps/api/wrangler.jsonc",
  "apps/start/package.json",
];
const contents = new Map(
  files.map((path) => [path, readFileSync(resolve(repositoryRoot, path), "utf8")]),
);
const seed = contents.get("packages/db/seeds/demo.sql") ?? "";
const documentation = contents.get("docs/PORTFOLIO-DEMO.md") ?? "";
const apiConfig = contents.get("apps/api/wrangler.jsonc") ?? "";
const startPackage = contents.get("apps/start/package.json") ?? "";

for (const email of seed.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+/gi)) {
  if (!email[0].endsWith("@example.test")) {
    throw new Error(`Demo fixture contains a non-synthetic email: ${email[0]}`);
  }
}

for (const [name, value] of [
  ["demo seed", seed],
  ["portfolio documentation", documentation],
]) {
  if (
    /sk-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{12,}|https:\/\/api\.balwanbamniya\.xyz/i.test(
      value,
    )
  ) {
    throw new Error(`${name} contains a secret-like value or production API origin`);
  }
}

const demoConfig = apiConfig.match(/"demo"\s*:\s*\{[\s\S]*?\n\s*}\n\s*}/)?.[0] ?? "";
if (
  !demoConfig.includes('"DEMO_MODE": "read-only"') ||
  demoConfig.includes("balwanbamniya.xyz") ||
  /AUTH_TOKEN_SECRET|RESEND_API_KEY|TURNSTILE_SECRET_KEY/.test(demoConfig)
) {
  throw new Error("Demo API configuration is not isolated from production credentials/origins");
}

const demoBuild = JSON.parse(startPackage).scripts["build:demo"];
if (
  typeof demoBuild !== "string" ||
  !demoBuild.includes("clientflow-api-demo.balwanbstudio.workers.dev") ||
  demoBuild.includes("balwanbamniya.xyz")
) {
  throw new Error("Demo frontend build is not pinned to the isolated demo API");
}

console.log("Public demo artifacts are synthetic and isolated.");
