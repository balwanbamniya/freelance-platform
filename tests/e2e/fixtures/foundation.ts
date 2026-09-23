const localTargets = {
  api: "http://127.0.0.1:8787",
  client: "http://127.0.0.1:5174",
  start: "http://127.0.0.1:5173",
} as const;

const stagingTargets = {
  api: "https://clientflow-api-staging.balwanbstudio.workers.dev",
  client: "https://clientflow-client-staging.balwanbstudio.workers.dev",
  start: "https://clientflow-start-staging.balwanbstudio.workers.dev",
} as const;

const demoTargets = {
  api: "https://clientflow-api-demo.balwanbstudio.workers.dev",
  // The public demo deliberately has no authenticated client Worker. Keeping a
  // complete target shape lets shared test helpers typecheck while demo tests
  // exercise only the start/API pair.
  client: "https://clientflow-start-demo.balwanbstudio.workers.dev",
  start: "https://clientflow-start-demo.balwanbstudio.workers.dev",
} as const;

export const e2eTarget =
  process.env.E2E_TARGET === "staging"
    ? "staging"
    : process.env.E2E_TARGET === "demo"
      ? "demo"
      : "local";
export const targets =
  e2eTarget === "staging" ? stagingTargets : e2eTarget === "demo" ? demoTargets : localTargets;
