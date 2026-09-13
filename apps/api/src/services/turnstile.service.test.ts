import { describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "./turnstile.service";

const baseInput = {
  expectedAction: "inquiry_submit",
  expectedHostnames: "127.0.0.1,localhost",
  idempotencyKey: "00000000-0000-4000-8000-000000000001",
  remoteIp: "192.0.2.1",
  secret: "synthetic-secret",
  token: "synthetic-token",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
    status,
  });
}

describe("Turnstile verification", () => {
  it("accepts only the expected action and hostname and sends bounded verification fields", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse({ action: "inquiry_submit", hostname: "127.0.0.1", success: true }),
      );

    await expect(verifyTurnstile({ ...baseInput, fetcher })).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const request = fetcher.mock.calls[0]?.[1];
    expect(request?.method).toBe("POST");
    expect(request?.body).toBeInstanceOf(FormData);
    const body = request?.body as FormData;
    expect(body.get("response")).toBe("synthetic-token");
    expect(body.get("remoteip")).toBe("192.0.2.1");
    expect(body.get("idempotency_key")).toBe(baseInput.idempotencyKey);
  });

  it("accepts Cloudflare's synthetic result only with the documented always-pass secret", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse({ hostname: "example.com", success: true }));

    await expect(
      verifyTurnstile({
        ...baseInput,
        fetcher,
        secret: "1x0000000000000000000000000000000AA",
      }),
    ).resolves.toBeUndefined();
    await expect(verifyTurnstile({ ...baseInput, fetcher })).rejects.toMatchObject({
      code: "BOT_VERIFICATION_FAILED",
    });
  });

  it.each([
    [{ action: "other", hostname: "127.0.0.1", success: true }],
    [{ action: "inquiry_submit", hostname: "attacker.example", success: true }],
    [{ "error-codes": ["invalid-input-response"], success: false }],
  ])("rejects invalid challenge results", async (result) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(result));

    await expect(verifyTurnstile({ ...baseInput, fetcher })).rejects.toMatchObject({
      code: "BOT_VERIFICATION_FAILED",
      status: 400,
    });
  });

  it("retries transient verification once with the same idempotency key", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ "error-codes": ["internal-error"], success: false }))
      .mockResolvedValueOnce(
        jsonResponse({ action: "inquiry_submit", hostname: "localhost", success: true }),
      );

    await expect(verifyTurnstile({ ...baseInput, fetcher })).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
    const keys = fetcher.mock.calls.map((call) => {
      const body = call[1]?.body;
      expect(body).toBeInstanceOf(FormData);
      return (body as FormData).get("idempotency_key");
    });
    expect(keys).toEqual([baseInput.idempotencyKey, baseInput.idempotencyKey]);
  });

  it("returns a safe unavailable error after repeated provider failures", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("private provider detail"));

    await expect(verifyTurnstile({ ...baseInput, fetcher })).rejects.toMatchObject({
      code: "VERIFICATION_UNAVAILABLE",
      status: 503,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
