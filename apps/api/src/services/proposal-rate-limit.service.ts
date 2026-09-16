import type { Context } from "hono";
import type { AppEnv } from "../env";

export type ProposalRateLimitScope = "ip" | "token";
export type ProposalRateLimit = (
  context: Context<AppEnv>,
  scope: ProposalRateLimitScope,
  key: string,
) => Promise<boolean>;

export const cloudflareProposalRateLimit: ProposalRateLimit = async (context, scope, key) =>
  (
    await (scope === "ip"
      ? context.env.PROPOSAL_ACTION_IP_RATE_LIMIT
      : context.env.PROPOSAL_ACTION_TOKEN_RATE_LIMIT
    ).limit({ key: `proposal:${scope}:${key}` })
  ).success;

export function proposalRequestIp(context: Context<AppEnv>) {
  return context.req.header("CF-Connecting-IP") ?? "local-development";
}
