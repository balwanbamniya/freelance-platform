import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";

/**
 * Establishes server-owned correlation metadata. Incoming request IDs are
 * deliberately ignored so callers cannot spoof a diagnostic trail.
 */
export const requestContext: MiddlewareHandler<AppEnv> = async (context, next) => {
  const requestId = crypto.randomUUID();

  context.set("requestId", requestId);
  context.set("requestStartedAt", Date.now());
  context.header("X-Request-ID", requestId);

  await next();
};
