import { InternalError } from "./errors";

export function databaseBinding(env: Cloudflare.Env) {
  if (!env.DB) {
    throw new InternalError();
  }

  return env.DB;
}
