import type { Context } from "hono";
import type { AppEnv } from "../env";

/**
 * Runs side effects (email delivery) after the response when the Workers runtime
 * provides an execution context; otherwise (unit/Workers tests) awaits them inline.
 */
export async function runAfterResponse(context: Context<AppEnv>, task: () => Promise<unknown>) {
  let executionContext: { waitUntil(promise: Promise<unknown>): void } | undefined;
  try {
    executionContext = context.executionCtx;
  } catch {
    executionContext = undefined;
  }
  const settled = task().catch(() => undefined);
  if (executionContext) executionContext.waitUntil(settled);
  else await settled;
}
