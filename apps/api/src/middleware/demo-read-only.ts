import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { NotFound } from "../lib/errors";

const allowedDemoRequests = new Set(["GET /"]);

export function isReadOnlyDemo(env: Cloudflare.Env) {
  return env.DEMO_MODE === "read-only";
}

/**
 * The public demo is an isolated, read-only Worker. Keep this allowlist at the
 * composition root so a newly added business route is closed by default.
 */
export const demoReadOnly: MiddlewareHandler<AppEnv> = async (context, next) => {
  if (!isReadOnlyDemo(context.env)) {
    await next();
    return;
  }

  const request = `${context.req.method} ${context.req.path}`;
  if (
    allowedDemoRequests.has(request) ||
    (context.req.method === "GET" &&
      (context.req.path === "/health" || context.req.path === "/api/demo/overview"))
  ) {
    await next();
    return;
  }

  throw new NotFound();
};
