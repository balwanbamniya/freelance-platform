import {
  type PublicInquiryConfirmation,
  type PublicInquiryRequest,
  publicInquiryRequest,
} from "@clientflow/validators";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { runAfterResponse } from "../lib/background";
import { databaseBinding } from "../lib/bindings";
import { PayloadTooLarge, RateLimited, ValidationError } from "../lib/errors";
import { createConfiguredEmailService } from "../services/email.service";
import { createInquiry } from "../services/inquiry.service";
import {
  cloudflareInquiryRateLimit,
  type InquiryRateLimit,
  inquiryEmailRateLimitKey,
  inquiryRequestIp,
} from "../services/inquiry-rate-limit.service";
import { emitWorkflowNotifications } from "../services/notification.service";
import { type TurnstileVerification, verifyTurnstile } from "../services/turnstile.service";

const acceptedResponse: PublicInquiryConfirmation = { accepted: true };
const inquiryBodyMaxBytes = 32 * 1_024;

export type InquiryRouteDependencies = {
  generateId?: () => string;
  now?: () => number;
  rateLimit?: InquiryRateLimit;
  turnstileVerification?: TurnstileVerification;
};

export function createInquiryRoutes(dependencies: InquiryRouteDependencies = {}) {
  const rateLimit = dependencies.rateLimit ?? cloudflareInquiryRateLimit;
  const turnstileVerification = dependencies.turnstileVerification ?? verifyTurnstile;

  return new Hono<AppEnv>().post(
    "/",
    bodyLimit({
      maxSize: inquiryBodyMaxBytes,
      onError() {
        throw new PayloadTooLarge();
      },
    }),
    async (context, next) => {
      const contentType = context.req
        .header("Content-Type")
        ?.split(";", 1)[0]
        ?.trim()
        .toLowerCase();
      if (contentType !== "application/json") {
        throw new ValidationError();
      }

      if (!(await rateLimit(context, "ip", inquiryRequestIp(context)))) {
        throw new RateLimited();
      }

      await next();
    },
    validator("json", (value) => {
      const result = publicInquiryRequest.safeParse(value);
      if (!result.success) {
        throw new ValidationError({ cause: result.error });
      }
      return result.data;
    }),
    async (context) => {
      const input: PublicInquiryRequest = context.req.valid("json");
      const emailKey = await inquiryEmailRateLimitKey(input.brief.email);

      if (!(await rateLimit(context, "email", emailKey))) {
        throw new RateLimited();
      }

      const requestIp = context.req.header("CF-Connecting-IP");
      if (context.env.TURNSTILE_TEST_BYPASS !== "true" || dependencies.turnstileVerification)
        await turnstileVerification({
          expectedAction: "inquiry_submit",
          expectedHostnames: context.env.TURNSTILE_HOSTNAMES,
          idempotencyKey: crypto.randomUUID(),
          ...(requestIp ? { remoteIp: requestIp } : {}),
          secret: context.env.TURNSTILE_SECRET_KEY,
          token: input.turnstileToken,
        });

      const database = databaseBinding(context.env);
      const created = await createInquiry({
        brief: input.brief,
        database,
        ...(dependencies.generateId ? { generateId: dependencies.generateId } : {}),
        ...(dependencies.now ? { now: dependencies.now() } : {}),
      });

      await runAfterResponse(context, () =>
        emitWorkflowNotifications({
          audience: "OWNER",
          database,
          emailService: createConfiguredEmailService(context.env, database),
          eventId: created.inquiryId,
          resourceUrl: new URL(
            `/admin/leads/${created.inquiryId}`,
            context.env.CLIENT_APP_ORIGIN,
          ).toString(),
          template: "INQUIRY_CREATED",
          workspaceId: created.workspaceId,
          ...(dependencies.now ? { now: dependencies.now() } : {}),
        }),
      );

      return context.json(acceptedResponse, 201);
    },
  );
}
