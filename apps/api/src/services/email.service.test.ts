import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfiguredEmailService, createResendEmailService } from "./email.service";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Resend email adapter", () => {
  it("uses the in-memory adapter only when explicitly configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await createConfiguredEmailService({
      EMAIL_DELIVERY_MODE: "test",
    }).sendMagicLink({
      idempotencyKey: "local/token-id",
      loginUrl: "http://127.0.0.1:5174/auth/verify#token=synthetic",
      recipient: "client@example.test",
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the semantic magic-link message with bounded provider inputs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    const env = {
      EMAIL_FROM: "ClientFlow <auth@example.test>",
      RESEND_API_KEY: "re_synthetic",
    } as unknown as Cloudflare.Env;

    await createResendEmailService(env).sendMagicLink({
      idempotencyKey: "owner-magic-link/token-id",
      loginUrl: 'https://client.example.test/auth/verify?next=a&b="unsafe"#token=opaque',
      recipient: "owner@example.test",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer re_synthetic",
      "Idempotency-Key": "owner-magic-link/token-id",
      "User-Agent": "clientflow-api/1.0",
    });
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      from: env.EMAIL_FROM,
      subject: "Sign in to ClientFlow",
      to: ["owner@example.test"],
    });
    expect(body.html).toContain("next=a&amp;b=&quot;unsafe&quot;");
    expect(body.text).toContain('next=a&b="unsafe"');
  });

  it("classifies a failed provider response without reading its body", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 503 })));

    await expect(
      createResendEmailService({
        EMAIL_FROM: "ClientFlow <auth@example.test>",
        RESEND_API_KEY: "re_synthetic",
      } as unknown as Cloudflare.Env).sendMagicLink({
        idempotencyKey: "owner-magic-link/token-id",
        loginUrl: "https://client.example.test/auth/verify#token=opaque",
        recipient: "owner@example.test",
      }),
    ).rejects.toThrow("EMAIL_DELIVERY_FAILED");
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("renders a minimal semantic notification without private content", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    const service = createResendEmailService({
      EMAIL_FROM: "ClientFlow <auth@example.test>",
      RESEND_API_KEY: "re_synthetic",
    } as unknown as Cloudflare.Env);

    await service.sendNotification?.({
      idempotencyKey: "notification/FILE_UPLOADED/event/user",
      recipient: "client@example.test",
      resourcePath: "https://client.example.test/projects/project/files",
      template: "FILE_UPLOADED",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      subject: "New project file",
      to: ["client@example.test"],
    });
    expect(body.text).toBe(
      "A project file is ready.\n\nhttps://client.example.test/projects/project/files",
    );
    expect(body.text).not.toContain("filename");
  });
});
