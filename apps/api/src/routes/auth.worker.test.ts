import { env } from "cloudflare:workers";
import type { Principal } from "@clientflow/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { hashAuthToken } from "../lib/auth-tokens";
import { requireOwnerWorkspace } from "../services/auth.service";
import { createTestEmailService } from "../services/email.service";

const database =
  env.DB ??
  (() => {
    throw new Error("Workers test environment is missing the DB binding");
  })();
const now = 1_767_225_600_000;
const origin = "http://127.0.0.1:5174";
const accepted = {
  message: "If an eligible account exists, a sign-in link has been sent.",
};
let errorLog: ReturnType<typeof vi.spyOn>;

async function resetDatabase() {
  await database.batch([
    database.prepare("DELETE FROM auth_sessions"),
    database.prepare("DELETE FROM magic_link_tokens"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  await database.batch([
    database
      .prepare("INSERT INTO users (id, email, name) VALUES (?, ?, ?)")
      .bind("owner-user", "owner@clientflow.test", "Synthetic Owner"),
    database
      .prepare("INSERT INTO workspaces (id, owner_user_id, name, slug) VALUES (?, ?, ?, ?)")
      .bind("workspace-a", "owner-user", "Workspace A", "workspace-a"),
    database
      .prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'OWNER')")
      .bind("workspace-a", "owner-user"),
    database
      .prepare("INSERT INTO users (id, email, name) VALUES (?, ?, ?)")
      .bind("client-user", "client@clientflow.test", "Synthetic Client"),
  ]);
}

function request(_path: string, body?: unknown, headers: Record<string, string> = {}): RequestInit {
  if (body === undefined) {
    return { headers: { Origin: origin, ...headers }, method: "GET" };
  }

  return {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Origin: origin, ...headers },
    method: "POST",
  };
}

function tokenFromMessage(loginUrl: string) {
  return new URLSearchParams(new URL(loginUrl).hash.slice(1)).get("token") ?? "";
}

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("owner magic-link authentication", () => {
  it("returns the same response for eligible and unknown emails but only mails an owner", async () => {
    const email = createTestEmailService();
    const app = createApp({
      emailService: email.service,
      now: () => now,
      rateLimit: async () => true,
    });

    const ownerResponse = await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: " OWNER@CLIENTFLOW.TEST " }),
      env,
    );
    const unknownResponse = await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "unknown@clientflow.test" }),
      env,
    );

    expect(ownerResponse.status).toBe(202);
    expect(unknownResponse.status).toBe(202);
    await expect(ownerResponse.json()).resolves.toEqual(accepted);
    await expect(unknownResponse.json()).resolves.toEqual(accepted);
    expect(email.messages).toHaveLength(1);
    expect(email.messages[0]?.recipient).toBe("owner@clientflow.test");

    const rawToken = tokenFromMessage(email.messages[0]?.loginUrl ?? "");
    const stored = await database
      .prepare("SELECT token_hash FROM magic_link_tokens")
      .first<{ token_hash: string }>();
    expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(stored?.token_hash).not.toBe(rawToken);
    await expect(hashAuthToken(rawToken, env.AUTH_TOKEN_SECRET)).resolves.toBe(stored?.token_hash);
  });

  it("verifies once, bootstraps the owner session, and revokes it on logout", async () => {
    const email = createTestEmailService();
    const app = createApp({
      emailService: email.service,
      now: () => now,
      rateLimit: async () => true,
    });
    await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );
    const token = tokenFromMessage(email.messages[0]?.loginUrl ?? "");

    const verified = await app.request(
      "/api/auth/magic-link/verify",
      request("/api/auth/magic-link/verify", { token }),
      env,
    );
    const cookie = verified.headers.get("Set-Cookie") ?? "";

    expect(verified.status).toBe(200);
    expect(cookie).toContain("clientflow_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("Domain=");
    expect(await verified.json()).toMatchObject({ authenticated: true, kind: "OWNER" });

    const session = await app.request(
      "/api/auth/session",
      request("/api/auth/session", undefined, { Cookie: cookie.split(";")[0] ?? "" }),
      env,
    );
    expect(await session.json()).toMatchObject({
      authenticated: true,
      kind: "OWNER",
      user: { email: "owner@clientflow.test" },
      workspaces: [{ id: "workspace-a", role: "OWNER" }],
    });

    const logout = await app.request(
      "/api/auth/logout",
      request("/api/auth/logout", {}, { Cookie: cookie.split(";")[0] ?? "" }),
      env,
    );
    expect(logout.status).toBe(204);
    expect(logout.headers.get("Set-Cookie")).toContain("Max-Age=0");
    const storedSession = await database
      .prepare("SELECT revoked_at FROM auth_sessions")
      .first<{ revoked_at: number | null }>();
    expect(storedSession?.revoked_at).toBe(now);

    const repeatedLogout = await app.request(
      "/api/auth/logout",
      request("/api/auth/logout", {}, { Cookie: cookie.split(";")[0] ?? "" }),
      env,
    );
    expect(repeatedLogout.status).toBe(204);
  });

  it("revokes only the presented session and preserves another device session", async () => {
    const email = createTestEmailService();
    const app = createApp({
      emailService: email.service,
      now: () => now,
      rateLimit: async () => true,
    });

    const signIn = async () => {
      await app.request(
        "/api/auth/magic-link",
        request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
        env,
      );
      const token = tokenFromMessage(email.messages.at(-1)?.loginUrl ?? "");
      const verified = await app.request(
        "/api/auth/magic-link/verify",
        request("/api/auth/magic-link/verify", { token }),
        env,
      );
      return verified.headers.get("Set-Cookie")?.split(";")[0] ?? "";
    };

    const firstCookie = await signIn();
    const secondCookie = await signIn();
    await app.request(
      "/api/auth/logout",
      request("/api/auth/logout", {}, { Cookie: firstCookie }),
      env,
    );

    const secondSession = await app.request(
      "/api/auth/session",
      request("/api/auth/session", undefined, { Cookie: secondCookie }),
      env,
    );
    expect(await secondSession.json()).toMatchObject({ authenticated: true, kind: "OWNER" });
    expect(
      await database
        .prepare("SELECT count(*) AS count FROM auth_sessions WHERE revoked_at IS NOT NULL")
        .first(),
    ).toEqual({ count: 1 });
  });

  it("allows only one concurrent verification and rejects replay", async () => {
    const email = createTestEmailService();
    const app = createApp({
      emailService: email.service,
      now: () => now,
      rateLimit: async () => true,
    });
    await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );
    const token = tokenFromMessage(email.messages[0]?.loginUrl ?? "");
    const verify = () =>
      app.request(
        "/api/auth/magic-link/verify",
        request("/api/auth/magic-link/verify", { token }),
        env,
      );

    const concurrent = await Promise.all([verify(), verify()]);
    expect(concurrent.map((response) => response.status).sort()).toEqual([200, 400]);
    expect(await database.prepare("SELECT count(*) AS count FROM auth_sessions").first()).toEqual({
      count: 1,
    });
    expect((await verify()).status).toBe(400);
  });

  it("revokes older unused links when a replacement is requested", async () => {
    const email = createTestEmailService();
    const app = createApp({
      emailService: email.service,
      now: () => now,
      rateLimit: async () => true,
    });

    await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );
    await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );

    const firstToken = tokenFromMessage(email.messages[0]?.loginUrl ?? "");
    const secondToken = tokenFromMessage(email.messages[1]?.loginUrl ?? "");
    expect(
      (
        await app.request(
          "/api/auth/magic-link/verify",
          request("/api/auth/magic-link/verify", { token: firstToken }),
          env,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          "/api/auth/magic-link/verify",
          request("/api/auth/magic-link/verify", { token: secondToken }),
          env,
        )
      ).status,
    ).toBe(200);
  });

  it.each(["expired", "revoked"])("clears an %s session during bootstrap", async (state) => {
    const email = createTestEmailService();
    let currentNow = now;
    const app = createApp({
      emailService: email.service,
      now: () => currentNow,
      rateLimit: async () => true,
    });
    await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );
    const verified = await app.request(
      "/api/auth/magic-link/verify",
      request("/api/auth/magic-link/verify", {
        token: tokenFromMessage(email.messages[0]?.loginUrl ?? ""),
      }),
      env,
    );
    const cookie = verified.headers.get("Set-Cookie")?.split(";")[0] ?? "";

    if (state === "expired") {
      currentNow = now + 31 * 24 * 60 * 60 * 1_000;
    } else {
      await database.prepare("UPDATE auth_sessions SET revoked_at = ?").bind(now).run();
    }

    const session = await app.request(
      "/api/auth/session",
      request("/api/auth/session", undefined, { Cookie: cookie }),
      env,
    );
    expect(await session.json()).toEqual({ authenticated: false });
    expect(session.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it.each(["expired", "revoked"])(
    "rejects an %s token without creating a session",
    async (state) => {
      const email = createTestEmailService();
      let currentNow = now;
      const app = createApp({
        emailService: email.service,
        now: () => currentNow,
        rateLimit: async () => true,
      });
      await app.request(
        "/api/auth/magic-link",
        request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
        env,
      );
      const token = tokenFromMessage(email.messages[0]?.loginUrl ?? "");
      if (state === "expired") {
        currentNow = now + 16 * 60 * 1_000;
      } else {
        await database.prepare("UPDATE magic_link_tokens SET revoked_at = ?").bind(now).run();
      }

      const response = await app.request(
        "/api/auth/magic-link/verify",
        request("/api/auth/magic-link/verify", { token }),
        env,
      );
      expect(response.status).toBe(400);
      expect(await database.prepare("SELECT count(*) AS count FROM auth_sessions").first()).toEqual(
        {
          count: 0,
        },
      );
    },
  );

  it("revokes an undelivered link and logs no recipient or token", async () => {
    const failedEmail = {
      async sendOwnerMagicLink() {
        throw new Error("provider response with sensitive detail");
      },
    };
    const app = createApp({
      emailService: failedEmail,
      now: () => now,
      rateLimit: async () => true,
    });
    const response = await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );

    expect(response.status).toBe(202);
    const token = await database
      .prepare("SELECT revoked_at FROM magic_link_tokens")
      .first<{ revoked_at: number | null }>();
    expect(token?.revoked_at).toBe(now);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("owner@clientflow.test");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("sensitive detail");
  });
});

describe("owner access boundaries", () => {
  it("rejects the start origin, absent origins, and throttled requests", async () => {
    const email = createTestEmailService();
    const allowedApp = createApp({ emailService: email.service, rateLimit: async () => false });
    const startOrigin = await allowedApp.request(
      "/api/auth/magic-link",
      request(
        "/api/auth/magic-link",
        { email: "owner@clientflow.test" },
        { Origin: "http://127.0.0.1:5173" },
      ),
      env,
    );
    const absentOrigin = await allowedApp.request(
      "/api/auth/magic-link",
      {
        body: JSON.stringify({ email: "owner@clientflow.test" }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
      },
      env,
    );
    const limited = await allowedApp.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );
    const startBootstrap = await allowedApp.request(
      "/api/auth/session",
      request("/api/auth/session", undefined, { Origin: "http://127.0.0.1:5173" }),
      env,
    );

    expect(startOrigin.status).toBe(403);
    expect(absentOrigin.status).toBe(403);
    expect(limited.status).toBe(429);
    expect(startBootstrap.status).toBe(403);
    expect(email.messages).toHaveLength(0);
  });

  it("recovers after an injected rate limiter permits the next request", async () => {
    const email = createTestEmailService();
    let allowed = false;
    const app = createApp({
      emailService: email.service,
      rateLimit: async () => allowed,
    });

    const limited = await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );
    allowed = true;
    const recovered = await app.request(
      "/api/auth/magic-link",
      request("/api/auth/magic-link", { email: "owner@clientflow.test" }),
      env,
    );

    expect(limited.status).toBe(429);
    expect(recovered.status).toBe(202);
    expect(email.messages).toHaveLength(1);
  });

  it("rechecks owner membership and denies client or foreign-workspace principals", async () => {
    const owner: Principal = {
      kind: "OWNER",
      userId: "owner-user",
      workspaceAccess: [{ role: "OWNER", workspaceId: "workspace-a" }],
    };
    await expect(requireOwnerWorkspace(database, owner, "workspace-a")).resolves.toMatchObject({
      id: "workspace-a",
    });
    await expect(requireOwnerWorkspace(database, owner, "workspace-b")).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      requireOwnerWorkspace(database, { ...owner, kind: "CLIENT" }, "workspace-a"),
    ).rejects.toMatchObject({ status: 403 });

    await database
      .prepare("UPDATE workspace_members SET role = 'FREELANCER' WHERE user_id = ?")
      .bind("owner-user")
      .run();
    await expect(requireOwnerWorkspace(database, owner, "workspace-a")).rejects.toMatchObject({
      status: 403,
    });
  });
});
