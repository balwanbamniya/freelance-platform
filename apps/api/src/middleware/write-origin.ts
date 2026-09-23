import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../env";
import { Forbidden, InternalError } from "../lib/errors";

function expectedOrigin(value: string) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== value) {
      throw new InternalError();
    }
    return url.origin;
  } catch {
    throw new InternalError();
  }
}

/** A browser Origin is required for every business write, including streamed uploads. */
export const requireWriteOrigin: MiddlewareHandler<AppEnv> = async (context, next) => {
  if (!["POST", "PATCH", "PUT", "DELETE"].includes(context.req.method)) {
    await next();
    return;
  }

  const path = context.req.path;
  const publicWrite = path === "/api/inquiries" || path.startsWith("/api/public/proposals/");
  const allowed = expectedOrigin(
    publicWrite ? context.env.START_APP_ORIGIN : context.env.CLIENT_APP_ORIGIN,
  );
  if (context.req.header("Origin") !== allowed) throw new Forbidden();
  await next();
};
