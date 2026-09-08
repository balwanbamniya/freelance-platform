import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { Forbidden, InternalError } from "../lib/errors";

const allowedHeaders = "Content-Type";
const allowedMethods = "GET, HEAD, POST, PATCH, DELETE, OPTIONS";
const exposedHeaders = "X-Request-ID";
const preflightMaxAge = "600";

function allowedOrigins(value: string) {
  const origins = value.split(",").map((origin) => origin.trim());

  if (origins.length === 0 || origins.some((origin) => origin.length === 0)) {
    throw new InternalError();
  }

  for (const origin of origins) {
    if (origin.includes("*")) {
      throw new InternalError();
    }

    try {
      const parsed = new URL(origin);

      if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin) {
        throw new InternalError();
      }
    } catch {
      throw new InternalError();
    }
  }

  return new Set(origins);
}

function appendVary(context: Parameters<MiddlewareHandler<AppEnv>>[0]) {
  const values =
    context.res.headers
      .get("Vary")
      ?.split(",")
      .map((value) => value.trim())
      .filter(Boolean) ?? [];

  if (!values.some((value) => value.toLowerCase() === "origin")) {
    values.push("Origin");
  }

  context.header("Vary", values.join(", "));
}

function applyCorsHeaders(context: Parameters<MiddlewareHandler<AppEnv>>[0], origin: string) {
  context.header("Access-Control-Allow-Credentials", "true");
  context.header("Access-Control-Allow-Headers", allowedHeaders);
  context.header("Access-Control-Allow-Methods", allowedMethods);
  context.header("Access-Control-Allow-Origin", origin);
  context.header("Access-Control-Expose-Headers", exposedHeaders);
  context.header("Access-Control-Max-Age", preflightMaxAge);
  appendVary(context);
}

/** Exact-origin CORS policy for browser clients; absent Origin is non-browser. */
export const apiCors: MiddlewareHandler<AppEnv> = async (context, next) => {
  const origin = context.req.header("Origin");

  if (!origin) {
    await next();
    return;
  }

  if (!allowedOrigins(context.env.APP_ORIGINS).has(origin)) {
    throw new Forbidden();
  }

  applyCorsHeaders(context, origin);

  if (context.req.method === "OPTIONS") {
    return context.body(null, 204);
  }

  await next();
};
