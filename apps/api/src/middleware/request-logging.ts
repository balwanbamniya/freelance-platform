import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { logRequestCompleted } from "../lib/operational-log";

export const requestLogging: MiddlewareHandler<AppEnv> = async (context, next) => {
  await next();
  logRequestCompleted(context);
};
