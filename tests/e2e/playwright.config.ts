import { defineConfig } from "@playwright/test";
import { e2eTarget, targets } from "./fixtures/foundation";

const usesLocalServers = e2eTarget === "local";

export default defineConfig({
  testDir: "./specs",
  // Stateful journeys share one isolated D1 database and must not race.
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    screenshot: "only-on-failure",
    trace: "on-first-retry",
  },
  ...(usesLocalServers
    ? {
        webServer: [
          {
            command: "pnpm --dir ../../apps/api dev",
            reuseExistingServer: !process.env.CI,
            stderr: "pipe",
            stdout: "ignore",
            timeout: 120_000,
            url: `${targets.api}/health`,
          },
          {
            command:
              "VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA pnpm --dir ../../apps/start dev",
            reuseExistingServer: !process.env.CI,
            stderr: "pipe",
            stdout: "ignore",
            timeout: 120_000,
            url: targets.start,
          },
          {
            command: "pnpm --dir ../../apps/client dev",
            reuseExistingServer: !process.env.CI,
            stderr: "pipe",
            stdout: "ignore",
            timeout: 120_000,
            url: targets.client,
          },
        ],
      }
    : {}),
});
