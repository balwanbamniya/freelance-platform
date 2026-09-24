import { ServiceUnavailable, ValidationError } from "../lib/errors";

const siteverifyUrl = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const requestTimeoutMs = 5_000;
const alwaysPassTestSecret = "1x0000000000000000000000000000000AA";

type TurnstileResponse = {
  action?: string;
  "error-codes"?: string[];
  hostname?: string;
  success: boolean;
};

export type TurnstileVerificationInput = {
  expectedAction: string;
  expectedHostnames: string | undefined;
  fetcher?: typeof fetch;
  idempotencyKey: string;
  remoteIp?: string;
  secret: string | undefined;
  token: string;
};

export type TurnstileVerification = (input: TurnstileVerificationInput) => Promise<void>;

function allowedHostnames(value: string) {
  const hostnames = value
    .split(",")
    .map((hostname) => hostname.trim().toLowerCase())
    .filter(Boolean);

  if (
    hostnames.length === 0 ||
    hostnames.some((hostname) => hostname.includes("://") || hostname.includes("/"))
  ) {
    throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
  }

  return new Set(hostnames);
}

function isTurnstileResponse(value: unknown): value is TurnstileResponse {
  if (!value || typeof value !== "object" || !("success" in value)) {
    return false;
  }

  const candidate = value as { success?: unknown };
  return typeof candidate.success === "boolean";
}

function botVerificationFailed() {
  return new ValidationError({
    code: "BOT_VERIFICATION_FAILED",
    message: "Verification failed. Please complete the check and try again.",
  });
}

async function verifyAttempt(input: TurnstileVerificationInput): Promise<TurnstileResponse> {
  if (!input.secret) {
    throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    const body = new FormData();
    body.set("secret", input.secret);
    body.set("response", input.token);
    body.set("idempotency_key", input.idempotencyKey);
    if (input.remoteIp) {
      body.set("remoteip", input.remoteIp);
    }

    const response = await (input.fetcher ?? fetch)(siteverifyUrl, {
      body,
      method: "POST",
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
    }

    const result: unknown = await response.json();
    if (!isTurnstileResponse(result)) {
      throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
    }

    return result;
  } finally {
    clearTimeout(timeout);
  }
}

export const verifyTurnstile: TurnstileVerification = async (input) => {
  if (!input.secret || !input.expectedHostnames) {
    throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
  }
  const hostnames = allowedHostnames(input.expectedHostnames);
  let result: TurnstileResponse | undefined;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      result = await verifyAttempt(input);
    } catch (error) {
      if (attempt === 1) {
        throw error instanceof ServiceUnavailable
          ? error
          : new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE", cause: error });
      }
      continue;
    }

    if (!result.success && result["error-codes"]?.includes("internal-error")) {
      if (attempt === 1) {
        throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
      }
      continue;
    }
    break;
  }

  if (!result?.success) {
    throw botVerificationFailed();
  }

  // Cloudflare's public test secret deliberately returns a synthetic hostname and
  // may omit the configured action. Constrain this exception to that exact,
  // non-production credential so real environments retain both checks.
  if (input.secret === alwaysPassTestSecret) {
    return;
  }

  if (
    result.action !== input.expectedAction ||
    !result.hostname ||
    !hostnames.has(result.hostname.toLowerCase())
  ) {
    throw botVerificationFailed();
  }
};
