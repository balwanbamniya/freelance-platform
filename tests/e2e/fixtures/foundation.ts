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

export const e2eTarget = process.env.E2E_TARGET === "staging" ? "staging" : "local";
export const targets = e2eTarget === "staging" ? stagingTargets : localTargets;
