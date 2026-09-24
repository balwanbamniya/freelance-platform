import type { Context } from "hono";
import type { AppEnv } from "../env";

type RequestCompletedLog = {
  durationMs: number;
  event: "api.request.completed";
  method: string;
  requestId: string;
  route: string;
  status: number;
};

type RequestFailedLog = {
  durationMs: number;
  errorCode: string;
  errorName?: string;
  event: "api.request.failed";
  method: string;
  requestId: string;
  route: string;
  status: number;
};

type EmailDeliveryFailedLog = {
  event: "email.delivery.failed";
  provider: "resend";
  requestId: string;
  template: "magic-link" | "proposal-ready";
};

function matchedRoute(context: Context<AppEnv>) {
  try {
    const route = context.req.routePath;

    return route === "*" || route === "/*" ? "unmatched" : route;
  } catch {
    return "unmatched";
  }
}

function requestId(context: Context<AppEnv>) {
  return context.get("requestId") as string | undefined;
}

function duration(context: Context<AppEnv>) {
  const startedAt = context.get("requestStartedAt");

  return typeof startedAt === "number" ? Math.max(0, Date.now() - startedAt) : 0;
}

/**
 * Emits operational diagnostics only. Never add user-controlled request data,
 * configuration, or raw errors to these payloads.
 */
export function logRequestCompleted(context: Context<AppEnv>) {
  const currentRequestId = requestId(context);

  if (!currentRequestId) {
    return;
  }

  const event: RequestCompletedLog = {
    event: "api.request.completed",
    method: context.req.method,
    requestId: currentRequestId,
    route: matchedRoute(context),
    status: context.res.status,
    durationMs: duration(context),
  };

  console.log(event);
}

/**
 * Error diagnostics intentionally use the already-safe error classification.
 */
export function logRequestFailed(
  context: Context<AppEnv>,
  errorCode: string,
  status: number,
  errorName?: string,
) {
  const currentRequestId = requestId(context);

  if (!currentRequestId) {
    return;
  }

  const event: RequestFailedLog = {
    errorCode,
    ...(errorName ? { errorName } : {}),
    event: "api.request.failed",
    method: context.req.method,
    requestId: currentRequestId,
    route: matchedRoute(context),
    status,
    durationMs: duration(context),
  };

  console.error(event);
}

/** Provider errors and recipient/token material are deliberately excluded. */
export function logEmailDeliveryFailed(
  context: Context<AppEnv>,
  template: EmailDeliveryFailedLog["template"] = "magic-link",
) {
  const currentRequestId = requestId(context);

  if (!currentRequestId) {
    return;
  }

  const event: EmailDeliveryFailedLog = {
    event: "email.delivery.failed",
    provider: "resend",
    requestId: currentRequestId,
    template,
  };

  console.error(event);
}
