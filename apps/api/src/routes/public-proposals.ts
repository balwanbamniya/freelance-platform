import {
  proposalAcceptCommand,
  proposalChangeRequestCommand,
  proposalDeclineCommand,
  publicProposalTokenParam,
} from "@clientflow/validators";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { runAfterResponse } from "../lib/background";
import { databaseBinding } from "../lib/bindings";
import { PayloadTooLarge, RateLimited, ValidationError } from "../lib/errors";
import { authSecret } from "../middleware/session-auth";
import { createConfiguredEmailService, type EmailService } from "../services/email.service";
import { emitWorkflowNotifications } from "../services/notification.service";
import {
  acceptPublicProposal,
  declinePublicProposal,
  deliverProposalAcceptanceOnboarding,
  getPublicProposal,
  hashProposalToken,
  requestPublicProposalChanges,
} from "../services/proposal.service";
import {
  cloudflareProposalRateLimit,
  type ProposalRateLimit,
  proposalRequestIp,
} from "../services/proposal-rate-limit.service";
import { type TurnstileVerification, verifyTurnstile } from "../services/turnstile.service";

const parse =
  <T>(schema: {
    safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
  }) =>
  (value: unknown) => {
    const result = schema.safeParse(value);
    if (!result.success) throw new ValidationError({ cause: result.error });
    return result.data;
  };
const publicWriteLimit = bodyLimit({
  maxSize: 8 * 1024,
  onError: () => {
    throw new PayloadTooLarge();
  },
});
export type PublicProposalRouteDependencies = {
  emailService?: EmailService;
  now?: () => number;
  rateLimit?: ProposalRateLimit;
  turnstileVerification?: TurnstileVerification;
};

export function createPublicProposalRoutes(dependencies: PublicProposalRouteDependencies = {}) {
  const rateLimit = dependencies.rateLimit ?? cloudflareProposalRateLimit;
  const turnstile = dependencies.turnstileVerification ?? verifyTurnstile;
  const now = dependencies.now ?? Date.now;
  async function permit(context: Context<AppEnv>, token: string) {
    const [ipAllowed, tokenAllowed] = await Promise.all([
      rateLimit(context, "ip", proposalRequestIp(context)),
      rateLimit(context, "token", await hashProposalToken(token)),
    ]);
    if (!ipAllowed || !tokenAllowed) throw new RateLimited();
  }
  async function verify(context: Context<AppEnv>, token: string, expectedAction: string) {
    if (context.env.TURNSTILE_TEST_BYPASS === "true" && !dependencies.turnstileVerification) return;
    await turnstile({
      expectedAction,
      expectedHostnames: context.env.TURNSTILE_HOSTNAMES,
      idempotencyKey: crypto.randomUUID(),
      ...(context.req.header("CF-Connecting-IP")
        ? { remoteIp: context.req.header("CF-Connecting-IP") as string }
        : {}),
      secret: context.env.TURNSTILE_SECRET_KEY,
      token,
    });
  }
  return new Hono<AppEnv>()
    .get("/:token", validator("param", parse(publicProposalTokenParam)), async (context) => {
      context.header("Cache-Control", "private, no-store");
      return context.json(
        await getPublicProposal({
          database: databaseBinding(context.env),
          now: now(),
          token: context.req.valid("param").token,
        }),
      );
    })
    .post(
      "/:token/accept",
      publicWriteLimit,
      validator("param", parse(publicProposalTokenParam)),
      validator("json", parse(proposalAcceptCommand)),
      async (context) => {
        const input = context.req.valid("json");
        const token = context.req.valid("param").token;
        await permit(context, token);
        await verify(context, input.turnstileToken, "proposal_accept");
        const database = databaseBinding(context.env);
        const result = await acceptPublicProposal({
          database,
          now: now(),
          token,
        });
        // The conversion is committed; an onboarding failure must not turn it into a 500.
        const onboarding = await deliverProposalAcceptanceOnboarding({
          clientOrigin: context.env.CLIENT_APP_ORIGIN,
          database,
          emailService:
            dependencies.emailService ?? createConfiguredEmailService(context.env, database),
          now: now(),
          proposalId: result.proposalId,
          secret: authSecret(context.env),
        }).catch(() => ({ state: "PENDING_RETRY" as const }));
        const project = await database
          .prepare("SELECT workspace_id FROM projects WHERE id=?")
          .bind(result.projectId)
          .first<{ workspace_id: string }>();
        if (project)
          await runAfterResponse(context, () =>
            emitWorkflowNotifications({
              audience: "OWNER",
              database,
              emailService:
                dependencies.emailService ?? createConfiguredEmailService(context.env, database),
              eventId: result.proposalId,
              projectId: result.projectId,
              resourceUrl: new URL(
                `/admin/projects/${result.projectId}`,
                context.env.CLIENT_APP_ORIGIN,
              ).toString(),
              template: "PROPOSAL_ACCEPTED",
              workspaceId: project.workspace_id,
            }),
          );
        context.header("Cache-Control", "private, no-store");
        return context.json({ ...result, onboarding });
      },
    )
    .post(
      "/:token/request-changes",
      publicWriteLimit,
      validator("param", parse(publicProposalTokenParam)),
      validator("json", parse(proposalChangeRequestCommand)),
      async (context) => {
        const input = context.req.valid("json");
        const token = context.req.valid("param").token;
        await permit(context, token);
        await verify(context, input.turnstileToken, "proposal_request_changes");
        context.header("Cache-Control", "private, no-store");
        return context.json(
          await requestPublicProposalChanges({
            database: databaseBinding(context.env),
            note: input.note,
            now: now(),
            token,
          }),
        );
      },
    )
    .post(
      "/:token/decline",
      publicWriteLimit,
      validator("param", parse(publicProposalTokenParam)),
      validator("json", parse(proposalDeclineCommand)),
      async (context) => {
        const input = context.req.valid("json");
        const token = context.req.valid("param").token;
        await permit(context, token);
        await verify(context, input.turnstileToken, "proposal_decline");
        context.header("Cache-Control", "private, no-store");
        return context.json(
          await declinePublicProposal({
            database: databaseBinding(context.env),
            now: now(),
            token,
          }),
        );
      },
    );
}
