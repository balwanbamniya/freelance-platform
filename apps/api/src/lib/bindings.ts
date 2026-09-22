import { InternalError } from "./errors";

export function databaseBinding(env: Cloudflare.Env) {
  if (!env.DB) {
    throw new InternalError();
  }

  return env.DB;
}

export function filesBinding(env: Cloudflare.Env) {
  if (!env.FILES) {
    throw new InternalError();
  }

  return env.FILES;
}
