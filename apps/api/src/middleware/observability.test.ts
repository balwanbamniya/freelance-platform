import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../env";
import { apiCors } from "./cors";
import { errorHandler, notFoundHandler } from "./error-handler";
import { requestContext } from "./request-context";
import { requestLogging } from "./request-logging";
import { securityHeaders } from "./security-headers";

const allowedOrigins =
  "http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:5173,http://localhost:5174";
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createTestApp() {
  const testApp = new Hono<AppEnv>();

  testApp.use("*", requestContext);
  testApp.use("*", securityHeaders);
  testApp.use("*", requestLogging);
  testApp.use("*", apiCors);
  testApp.onError(errorHandler);
  testApp.get("/proposals/:token", (context) => context.json({ status: "ok" }));
  testApp.get("/boom", () => {
    throw new Error("secret diagnostic detail");
  });
  testApp.notFound(notFoundHandler);

  return testApp;
}

function request(input: string, init?: RequestInit, appOrigins = allowedOrigins) {
  return createTestApp().request(input, init, { APP_ORIGINS: appOrigins });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("request context and security headers", () => {
  it("generates server-owned request IDs for success, not-found, and handled errors", async () => {
    const inboundRequestId = "caller-controlled-request-id";
    const normal = await request("/proposals/expected-token", {
      headers: { "X-Request-ID": inboundRequestId },
    });
    const missing = await request("/missing");
    const failed = await request("/boom");

    for (const response of [normal, missing, failed]) {
      expect(response.headers.get("X-Request-ID")).toMatch(requestIdPattern);
    }

    expect(normal.headers.get("X-Request-ID")).not.toBe(inboundRequestId);
    expect(missing.status).toBe(404);
    expect(failed.status).toBe(500);
  });

  it("adds API security headers to normal, not-found, and error responses", async () => {
    const expectedHeaders = {
      "Content-Security-Policy":
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=()",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    };

    for (const response of [
      await request("/proposals/token"),
      await request("/missing"),
      await request("/boom"),
    ]) {
      for (const [header, value] of Object.entries(expectedHeaders)) {
        expect(response.headers.get(header)).toBe(value);
      }
    }
  });

  it("uses HSTS only for HTTPS requests", async () => {
    const secure = await request("https://api.example.test/proposals/token");
    const local = await request("http://127.0.0.1:8787/proposals/token");

    expect(secure.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
    expect(local.headers.get("Strict-Transport-Security")).toBeNull();
  });
});

describe("exact-origin CORS", () => {
  it.each([
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://localhost:5173",
    "http://localhost:5174",
  ])(
    "allows the configured frontend origin %s",
    async (origin) => {
      const response = await request("/proposals/token", { headers: { Origin: origin } });

      expect(response.status).toBe(200);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBe(origin);
      expect(response.headers.get("Access-Control-Allow-Credentials")).toBe("true");
      expect(response.headers.get("Access-Control-Expose-Headers")).toBe("X-Request-ID");
      expect(response.headers.get("Vary")).toContain("Origin");
    },
  );

  it("handles a credentialed Content-Type preflight", async () => {
    const response = await request("/proposals/token", {
      headers: {
        "Access-Control-Request-Headers": "Content-Type",
        "Access-Control-Request-Method": "POST",
        Origin: "http://127.0.0.1:5173",
      },
      method: "OPTIONS",
    });

    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(response.headers.get("Access-Control-Max-Age")).toBe("600");
  });

  it("rejects unlisted origins and malformed allowlist configuration", async () => {
    const denied = await request("/proposals/token", {
      headers: { Origin: "https://foreign.example" },
    });
    const invalidConfig = await request(
      "/proposals/token",
      { headers: { Origin: "https://foreign.example" } },
      "*",
    );

    expect(denied.status).toBe(403);
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(invalidConfig.status).toBe(500);
    expect(await invalidConfig.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
    });
  });
});

describe("structured operational diagnostics", () => {
  it("logs only safe request fields without raw request material", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const token = "proposal-token-that-must-not-be-logged";

    await request(`/proposals/${token}?access_token=query-secret`, {
      headers: {
        Authorization: "Bearer authorization-secret",
        Cookie: "session=cookie-secret",
      },
    });

    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "api.request.completed",
        method: "GET",
        route: "/proposals/:token",
        status: 200,
      }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    expect(JSON.stringify(log.mock.calls)).not.toContain("query-secret");
    expect(JSON.stringify(log.mock.calls)).not.toContain("authorization-secret");
    expect(JSON.stringify(log.mock.calls)).not.toContain("cookie-secret");
  });

  it("classifies unexpected exceptions without exposing their details", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await request("/boom?provider_secret=leak-me", {
      headers: { Authorization: "Bearer credential-that-must-not-be-logged" },
    });

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        durationMs: expect.any(Number),
        errorCode: "INTERNAL_ERROR",
        event: "api.request.failed",
        method: "GET",
        requestId: expect.stringMatching(requestIdPattern),
        route: "/boom",
        status: 500,
      }),
    );
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret diagnostic detail");
    expect(JSON.stringify(error.mock.calls)).not.toContain("leak-me");
    expect(JSON.stringify(error.mock.calls)).not.toContain("credential-that-must-not-be-logged");
  });
});
