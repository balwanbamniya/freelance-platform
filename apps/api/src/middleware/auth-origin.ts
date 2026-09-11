import type { Context } from "hono";
import type { AppEnv } from "../env";
import { Forbidden, InternalError } from "../lib/errors";

export function clientOrigin(env: Cloudflare.Env) {
  try {
    const parsed = new URL(env.CLIENT_APP_ORIGIN);

    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== env.CLIENT_APP_ORIGIN) {
      throw new InternalError();
    }

    return parsed.origin;
  } catch (error) {
    if (error instanceof InternalError) {
      throw error;
    }
    throw new InternalError({ cause: error });
  }
}

export function requireClientAppOrigin(context: Context<AppEnv>) {
  if (context.req.header("Origin") !== clientOrigin(context.env)) {
    throw new Forbidden();
  }
}
