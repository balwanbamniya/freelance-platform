import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env";
import { InternalError } from "./errors";

export const sessionCookieName = "clientflow_session";
export const sessionLifetimeSeconds = 30 * 24 * 60 * 60;

export function sessionCookieOptions(env: Cloudflare.Env) {
  const secure = env.AUTH_COOKIE_SECURE === "true";
  const sameSite = String(env.AUTH_COOKIE_SAME_SITE);

  if (sameSite !== "Lax") {
    throw new InternalError();
  }

  return {
    httpOnly: true,
    maxAge: sessionLifetimeSeconds,
    path: "/",
    sameSite: "Lax",
    secure,
  } as const;
}

export function readSessionCookie(context: Context<AppEnv>) {
  return getCookie(context, sessionCookieName);
}

export function writeSessionCookie(context: Context<AppEnv>, token: string, expiresAt: number) {
  setCookie(context, sessionCookieName, token, {
    ...sessionCookieOptions(context.env),
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(context: Context<AppEnv>) {
  deleteCookie(context, sessionCookieName, sessionCookieOptions(context.env));
}
