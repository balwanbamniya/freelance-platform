import { describe, expect, it } from "vitest";
import { app } from "./app";

const testEnv: Cloudflare.Env = {
  APP_ORIGINS:
    "http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:5173,http://localhost:5174",
} as Cloudflare.Env;

describe("API composition root", () => {
  it("mounts the service status route", async () => {
    const response = await app.request("/", undefined, testEnv);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      service: "clientflow-api",
      status: "scaffold-ready",
    });
  });

  it("mounts the health route", async () => {
    const response = await app.request("/health", undefined, testEnv);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("uses the central not-found response", async () => {
    const response = await app.request("/missing", undefined, testEnv);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found.",
      },
    });
  });
});
