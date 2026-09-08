import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AppEnv } from "../env";
import {
  AuthenticationRequired,
  Conflict,
  Forbidden,
  InternalError,
  NotFound,
  RateLimited,
  ValidationError,
} from "../lib/errors";
import { errorHandler, notFoundHandler } from "./error-handler";

const errorCases = [
  { error: new ValidationError(), status: 400, code: "VALIDATION_ERROR" },
  { error: new AuthenticationRequired(), status: 401, code: "AUTHENTICATION_REQUIRED" },
  { error: new Forbidden(), status: 403, code: "FORBIDDEN" },
  { error: new NotFound(), status: 404, code: "NOT_FOUND" },
  { error: new Conflict(), status: 409, code: "CONFLICT" },
  { error: new RateLimited(), status: 429, code: "RATE_LIMITED" },
  { error: new InternalError(), status: 500, code: "INTERNAL_ERROR" },
] as const;

function createThrowingApp(error: Error) {
  const testApp = new Hono<AppEnv>();

  testApp.onError(errorHandler);
  testApp.get("/", () => {
    throw error;
  });

  return testApp;
}

describe("errorHandler", () => {
  it.each(errorCases)("maps $code to HTTP $status", async ({ error, status, code }) => {
    const response = await createThrowingApp(error).request("/");
    const body = await response.json();

    expect(response.status).toBe(status);
    expect(body).toEqual({
      error: {
        code,
        message: error.message,
      },
    });
  });

  it("preserves safe domain codes and messages", async () => {
    const error = new Conflict({
      code: "PROPOSAL_ALREADY_ACCEPTED",
      message: "This proposal has already been accepted.",
    });
    const response = await createThrowingApp(error).request("/");

    expect(await response.json()).toEqual({
      error: {
        code: "PROPOSAL_ALREADY_ACCEPTED",
        message: "This proposal has already been accepted.",
      },
    });
  });

  it("redacts unexpected error details", async () => {
    const response = await createThrowingApp(
      new Error("D1 query failed with secret-token and private SQL"),
    ).request("/");
    const responseText = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(responseText)).toEqual({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });
    expect(responseText).not.toContain("secret-token");
    expect(responseText).not.toContain("private SQL");
    expect(responseText).not.toContain("stack");
  });
});

describe("notFoundHandler", () => {
  it("returns the canonical safe 404 response", async () => {
    const testApp = new Hono<AppEnv>();
    testApp.notFound(notFoundHandler);

    const response = await testApp.request("/missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found.",
      },
    });
  });
});
