import { clientAccessProvision } from "@clientflow/validators";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { generateOpaqueToken } from "../lib/auth-tokens";
import { databaseBinding } from "../lib/bindings";
import { AuthenticationRequired } from "../lib/errors";
import { parseJson } from "../lib/request-validation";
import { clientOrigin } from "../middleware/auth-origin";
import {
  authSecret,
  requireAuthenticated,
  sessionAuthentication,
} from "../middleware/session-auth";
import { requireOwnerWorkspace } from "../services/auth.service";
import { provisionClientAccess } from "../services/client-access.service";
import { createConfiguredEmailService, type EmailService } from "../services/email.service";

export type AdminClientAccessRouteDependencies = {
  emailService?: EmailService;
  generateId?: () => string;
  generateToken?: () => string;
  now?: () => number;
};

export function createAdminClientAccessRoutes(
  dependencies: AdminClientAccessRouteDependencies = {},
) {
  const now = dependencies.now ?? Date.now;
  const generateId = dependencies.generateId ?? (() => crypto.randomUUID());
  const generateToken = dependencies.generateToken ?? generateOpaqueToken;

  return new Hono<AppEnv>()
    .use("*", sessionAuthentication, requireAuthenticated)
    .post("/", async (context) => {
      const command = await parseJson(context.req.raw, clientAccessProvision);
      const principal = context.get("principal");
      if (!principal) throw new AuthenticationRequired();
      await requireOwnerWorkspace(databaseBinding(context.env), principal, command.workspaceId);
      return context.json(
        await provisionClientAccess({
          ...command,
          clientOrigin: clientOrigin(context.env),
          database: databaseBinding(context.env),
          emailService:
            dependencies.emailService ??
            createConfiguredEmailService(context.env, databaseBinding(context.env)),
          generateId,
          generateToken,
          now: now(),
          secret: authSecret(context.env),
        }),
        201,
      );
    });
}
