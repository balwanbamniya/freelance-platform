import { describe, expect, it } from "vitest";
import { app } from "./app";

describe("API composition root", () => {
  it("mounts the service status route", async () => {
    const response = await app.request("/");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      service: "clientflow-api",
      status: "scaffold-ready",
    });
  });

  it("mounts the health route", async () => {
    const response = await app.request("/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("uses the central not-found response", async () => {
    const response = await app.request("/missing");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found.",
      },
    });
  });
});
