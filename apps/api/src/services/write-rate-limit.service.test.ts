import { describe, expect, it } from "vitest";
import { RateLimited } from "../lib/errors";
import { checkWriteRateLimits } from "./write-rate-limit.service";

function counter(max: number, clock: () => number) {
  const windows = new Map<string, { count: number; startsAt: number }>();
  const seen: string[] = [];
  const binding: RateLimit = {
    async limit({ key }) {
      seen.push(key);
      const current = windows.get(key);
      const window =
        current && clock() - current.startsAt < 60_000 ? current : { count: 0, startsAt: clock() };
      window.count += 1;
      windows.set(key, window);
      return { success: window.count <= max };
    },
  };
  return { binding, seen };
}

describe("authenticated write limits", () => {
  it("uses independent route, user, and IP keys and recovers after the window", async () => {
    let now = 0;
    const user = counter(2, () => now);
    const ip = counter(3, () => now);
    const check = (kind: "upload" | "comment", userId: string, address: string) =>
      checkWriteRateLimits({
        kind,
        userId,
        ip: address,
        userBinding: user.binding,
        ipBinding: ip.binding,
      });

    await check("upload", "owner-a", "192.0.2.10");
    await check("upload", "owner-a", "192.0.2.10");
    await expect(check("upload", "owner-a", "192.0.2.10")).rejects.toBeInstanceOf(RateLimited);
    await check("comment", "owner-a", "192.0.2.10");
    await check("upload", "owner-b", "192.0.2.11");
    expect(user.seen).toContain("upload:user:owner-a");
    expect(user.seen).toContain("comment:user:owner-a");
    expect(ip.seen).toContain("upload:ip:192.0.2.11");

    now = 60_000;
    await check("upload", "owner-a", "192.0.2.10");
  });

  it("denies a saturated IP and fails closed when either binding is absent", async () => {
    const user = counter(10, () => 0);
    const ip = counter(1, () => 0);
    const input = {
      kind: "comment" as const,
      userId: "client-a",
      ip: "192.0.2.20",
      userBinding: user.binding,
      ipBinding: ip.binding,
    };
    await checkWriteRateLimits(input);
    await expect(checkWriteRateLimits({ ...input, userId: "client-b" })).rejects.toBeInstanceOf(
      RateLimited,
    );
    await expect(checkWriteRateLimits({ ...input, userBinding: undefined })).rejects.toBeInstanceOf(
      RateLimited,
    );
    await expect(checkWriteRateLimits({ ...input, ipBinding: undefined })).rejects.toBeInstanceOf(
      RateLimited,
    );
  });
});
