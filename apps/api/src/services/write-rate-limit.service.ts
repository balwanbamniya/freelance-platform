import type { Context } from "hono";
import type { AppEnv } from "../env";
import { RateLimited } from "../lib/errors";

export type WriteKind = "upload" | "comment";
export type WriteRateLimit = (
  context: Context<AppEnv>,
  kind: WriteKind,
  userId: string,
) => Promise<void>;

export async function checkWriteRateLimits(input: {
  kind: WriteKind;
  userId: string;
  ip: string;
  userBinding?: RateLimit | undefined;
  ipBinding?: RateLimit | undefined;
}) {
  const { kind, userId, ip, userBinding, ipBinding } = input;
  if (!userBinding || !ipBinding) throw new RateLimited();

  const [userAllowed, ipAllowed] = await Promise.all([
    userBinding.limit({ key: `${kind}:user:${userId}` }),
    ipBinding.limit({ key: `${kind}:ip:${ip}` }),
  ]);
  if (!userAllowed.success || !ipAllowed.success) throw new RateLimited();
}

export const enforceWriteRateLimit: WriteRateLimit = async (context, kind, userId) => {
  await checkWriteRateLimits({
    kind,
    userId,
    ip: context.req.header("CF-Connecting-IP") ?? "local-development",
    userBinding:
      kind === "upload" ? context.env.UPLOAD_USER_RATE_LIMIT : context.env.COMMENT_USER_RATE_LIMIT,
    ipBinding:
      kind === "upload" ? context.env.UPLOAD_IP_RATE_LIMIT : context.env.COMMENT_IP_RATE_LIMIT,
  });
};
