import { magicLinkRequest, magicLinkVerification, profileUpdate } from "@clientflow/validators";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { generateOpaqueToken, hashAuthToken } from "../lib/auth-tokens";
import { runAfterResponse } from "../lib/background";
import { databaseBinding } from "../lib/bindings";
import { AuthenticationRequired, RateLimited } from "../lib/errors";
import { logEmailDeliveryFailed } from "../lib/operational-log";
import { parseJson } from "../lib/request-validation";
import { clearSessionCookie, readSessionCookie, writeSessionCookie } from "../lib/session-cookie";
import { clientOrigin, requireClientAppOrigin } from "../middleware/auth-origin";
import { authSecret, createSessionAuthentication } from "../middleware/session-auth";
import {
  issueMagicLink,
  revokeSession,
  updateUserName,
  verifyMagicLink,
} from "../services/auth.service";
import {
  type AuthRateLimit,
  cloudflareAuthRateLimit,
  requestIp,
} from "../services/auth-rate-limit.service";
import { createConfiguredEmailService, type EmailService } from "../services/email.service";

const acceptedResponse = {
  message: "If an eligible account exists, a sign-in link has been sent.",
} as const;

export type AuthRouteDependencies = {
  emailService?: EmailService;
  generateToken?: () => string;
  now?: () => number;
  rateLimit?: AuthRateLimit;
};

export function createAuthRoutes(dependencies: AuthRouteDependencies = {}) {
  const generateToken = dependencies.generateToken ?? generateOpaqueToken;
  const now = dependencies.now ?? Date.now;
  const rateLimit = dependencies.rateLimit ?? cloudflareAuthRateLimit;

  return new Hono<AppEnv>()
    .use("*", createSessionAuthentication(now))
    .post("/magic-link", async (context) => {
      requireClientAppOrigin(context);
      const input = await parseJson(context.req.raw, magicLinkRequest);
      const secret = authSecret(context.env);
      const [emailAllowed, ipAllowed] = await Promise.all([
        rateLimit(context, "email", await hashAuthToken(input.email, secret)),
        rateLimit(context, "ip", requestIp(context)),
      ]);

      if (!emailAllowed || !ipAllowed) {
        throw new RateLimited();
      }

      const database = databaseBinding(context.env);
      const issuedAt = now();
      // Issuing after the response keeps eligible and ineligible emails indistinguishable by timing.
      await runAfterResponse(context, async () => {
        const result = await issueMagicLink({
          clientOrigin: clientOrigin(context.env),
          database,
          email: input.email,
          emailService:
            dependencies.emailService ?? createConfiguredEmailService(context.env, database),
          generateToken,
          now: issuedAt,
          secret,
        });

        if (result.deliveryFailed) {
          logEmailDeliveryFailed(context);
        }
      });

      return context.json(acceptedResponse, 202);
    })
    .post("/magic-link/verify", async (context) => {
      requireClientAppOrigin(context);

      if (!(await rateLimit(context, "verification", requestIp(context)))) {
        throw new RateLimited();
      }

      const input = await parseJson(context.req.raw, magicLinkVerification);
      const result = await verifyMagicLink({
        database: databaseBinding(context.env),
        generateToken,
        now: now(),
        rawToken: input.token,
        secret: authSecret(context.env),
      });

      writeSessionCookie(context, result.rawSessionToken, result.expiresAt);
      return context.json(result.session);
    })
    .get("/session", (context) => {
      requireClientAppOrigin(context);
      return context.json(context.get("session") ?? { authenticated: false });
    })
    .patch("/me", async (context) => {
      requireClientAppOrigin(context);
      const principal = context.get("principal");
      if (!principal) throw new AuthenticationRequired();
      if (!(await rateLimit(context, "ip", requestIp(context)))) {
        throw new RateLimited();
      }
      const input = await parseJson(context.req.raw, profileUpdate);
      return context.json(
        await updateUserName({
          database: databaseBinding(context.env),
          name: input.name,
          now: now(),
          userId: principal.userId,
        }),
      );
    })
    .post("/logout", async (context) => {
      requireClientAppOrigin(context);
      const rawToken = readSessionCookie(context);

      if (rawToken) {
        await revokeSession(databaseBinding(context.env), rawToken, authSecret(context.env), now());
      }

      clearSessionCookie(context);
      return context.body(null, 204);
    });
}
