import type { Context } from "hono";
import type { AppEnv } from "../env";

export type InquiryRateLimitScope = "email" | "ip";
export type InquiryRateLimit = (
  context: Context<AppEnv>,
  scope: InquiryRateLimitScope,
  key: string,
) => Promise<boolean>;

export const cloudflareInquiryRateLimit: InquiryRateLimit = async (context, scope, key) => {
  const binding =
    scope === "email" ? context.env.INQUIRY_EMAIL_RATE_LIMIT : context.env.INQUIRY_IP_RATE_LIMIT;
  if (!binding) return false;
  return (await binding.limit({ key: `inquiry:${scope}:${key}` })).success;
};

export async function inquiryEmailRateLimitKey(email: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function inquiryRequestIp(context: Context<AppEnv>) {
  return context.req.header("CF-Connecting-IP") ?? "local-development";
}
