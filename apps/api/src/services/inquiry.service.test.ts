import { describe, expect, it } from "vitest";
import { serializeActivityMetadata } from "./inquiry.service";
import { inquiryEmailRateLimitKey } from "./inquiry-rate-limit.service";

describe("inquiry service boundaries", () => {
  it("serializes bounded object metadata", () => {
    expect(serializeActivityMetadata({})).toBe("{}");
    expect(() => serializeActivityMetadata({ value: "x".repeat(2_049) })).toThrow();
  });

  it("uses stable non-plaintext email rate-limit keys", async () => {
    const first = await inquiryEmailRateLimitKey("ada@example.com");
    const second = await inquiryEmailRateLimitKey("ada@example.com");

    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toContain("ada@example.com");
  });
});
