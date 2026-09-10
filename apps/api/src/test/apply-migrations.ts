import type { D1Migration } from "cloudflare:test";
import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

const db = env.DB;
const { TEST_MIGRATIONS: migrations } = env as Cloudflare.Env & {
  TEST_MIGRATIONS: D1Migration[];
};

if (!db) {
  throw new Error("Workers test environment is missing the DB binding");
}

await applyD1Migrations(db, migrations);
