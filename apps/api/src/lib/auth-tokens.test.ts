import { describe, expect, it } from "vitest";
import { generateOpaqueToken, hashAuthToken } from "./auth-tokens";

describe("authentication tokens", () => {
  it("generates 256-bit base64url values without padding", () => {
    const first = generateOpaqueToken();
    const second = generateOpaqueToken();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
  });

  it("creates deterministic, secret-dependent HMAC-SHA-256 hashes", async () => {
    const first = await hashAuthToken("synthetic-token", "first-secret");

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    await expect(hashAuthToken("synthetic-token", "first-secret")).resolves.toBe(first);
    await expect(hashAuthToken("synthetic-token", "second-secret")).resolves.not.toBe(first);
  });
});
