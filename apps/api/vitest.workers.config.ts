import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const migrationsPath = fileURLToPath(new URL("../../migrations", import.meta.url));

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: {
        configPath: "./wrangler.jsonc",
        environment: "local",
      },
      miniflare: {
        bindings: {
          AUTH_TOKEN_SECRET: "synthetic-auth-secret-at-least-32-characters",
          RESEND_API_KEY: "re_synthetic_test_key",
          TEST_MIGRATIONS: await readD1Migrations(migrationsPath),
          TURNSTILE_SECRET_KEY: "synthetic-turnstile-secret",
        },
      },
    })),
  ],
  test: {
    include: ["src/**/*.worker.test.ts"],
    setupFiles: ["./src/test/apply-migrations.ts"],
  },
});
