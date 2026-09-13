import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { databaseBinding } from "../lib/bindings";
import { AuthenticationRequired, InternalError } from "../lib/errors";
import { clearSessionCookie, readSessionCookie } from "../lib/session-cookie";
import { loadSessionFromToken, principalFromSession } from "../services/auth.service";

export function authSecret(env: Cloudflare.Env) {
  if (typeof env.AUTH_TOKEN_SECRET !== "string" || env.AUTH_TOKEN_SECRET.length < 32) {
    throw new InternalError();
  }

  return env.AUTH_TOKEN_SECRET;
}

export function createSessionAuthentication(
  now: () => number = Date.now,
): MiddlewareHandler<AppEnv> {
  return async (context, next) => {
    const rawToken = readSessionCookie(context);

    if (!rawToken) {
      context.set("session", { authenticated: false });
      await next();
      return;
    }

    const session = await loadSessionFromToken(
      databaseBinding(context.env),
      rawToken,
      authSecret(context.env),
      now(),
    );
    context.set("session", session);

    if (session.authenticated) {
      context.set("principal", principalFromSession(session));
    } else {
      clearSessionCookie(context);
    }

    await next();
  };
}

export const sessionAuthentication = createSessionAuthentication();

export const requireAuthenticated: MiddlewareHandler<AppEnv> = async (context, next) => {
  if (!context.get("principal")) {
    throw new AuthenticationRequired();
  }

  await next();
};
