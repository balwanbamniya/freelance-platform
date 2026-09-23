import type { Context } from "hono";
import type { AppEnv } from "../env";

export type AuthRateLimitScope = "email" | "ip" | "verification";
export type AuthRateLimit = (
  context: Context<AppEnv>,
  scope: AuthRateLimitScope,
  key: string,
) => Promise<boolean>;

export const cloudflareAuthRateLimit: AuthRateLimit = async (context, scope, key) => {
  const binding =
    scope === "email"
      ? context.env.AUTH_EMAIL_RATE_LIMIT
      : scope === "ip"
        ? context.env.AUTH_IP_RATE_LIMIT
        : context.env.AUTH_VERIFY_RATE_LIMIT;

  if (!binding) return false;
  return (await binding.limit({ key: `${scope}:${key}` })).success;
};

export function requestIp(context: Context<AppEnv>) {
  return context.req.header("CF-Connecting-IP") ?? "local-development";
}
