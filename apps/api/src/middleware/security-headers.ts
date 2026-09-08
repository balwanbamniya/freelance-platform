import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";

const contentSecurityPolicy =
  "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Applies the API response policy before downstream routes can return. */
export const securityHeaders: MiddlewareHandler<AppEnv> = async (context, next) => {
  context.header("Content-Security-Policy", contentSecurityPolicy);
  context.header("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=()");
  context.header("Referrer-Policy", "no-referrer");
  context.header("X-Content-Type-Options", "nosniff");
  context.header("X-Frame-Options", "DENY");

  if (new URL(context.req.url).protocol === "https:") {
    context.header("Strict-Transport-Security", "max-age=31536000");
  }

  await next();
};
