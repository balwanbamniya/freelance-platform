import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { ServiceUnavailable, ValidationError } from "../lib/errors";

const database =
  env.DB ??
  (() => {
    throw new Error("Workers test environment is missing the DB binding");
  })();
const origin = "http://127.0.0.1:5173";
const now = 1_767_225_600_000;
let errorLog: ReturnType<typeof vi.spyOn>;
let requestLog: ReturnType<typeof vi.spyOn>;

const brief = {
  budgetRange: "5k-10k" as const,
  company: "  Analytical Engines  ",
  contactName: "  Ada Lovelace  ",
  designReadiness: "need-design" as const,
  email: " ADA@EXAMPLE.COM ",
  existingUrl: " HTTPS://EXAMPLE.COM ",
  integrations: ["analytics", "crm"] as const,
  projectSummary: "  A focused dashboard that makes the team workflow substantially faster.  ",
  projectType: "web-application" as const,
  referenceUrls: ["https://example.com/inspiration"],
  requirements: [
    "user-accounts",
    "client-dashboard",
    "workflow-automation",
    "data-migration",
  ] as const,
  requiresAuthentication: true,
  requiresPayments: false,
  timeline: "under-two-weeks" as const,
};

async function resetDatabase() {
  await database.batch([
    database.prepare("DROP TRIGGER IF EXISTS fail_inquiry_activity"),
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM inquiries"),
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
  ]);
}

function request(body: unknown, headers: Record<string, string> = {}) {
  return {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Origin: origin, ...headers },
    method: "POST",
  } satisfies RequestInit;
}

function createTestApp(
  options: {
    rateLimit?: (scope: "email" | "ip") => boolean;
    turnstileError?: "invalid" | "unavailable";
  } = {},
) {
  let id = 0;
  return createApp({
    inquiry: {
      generateId: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
      now: () => now,
      rateLimit: async (_context, scope) => options.rateLimit?.(scope) ?? true,
      turnstileVerification: async () => {
        if (options.turnstileError === "invalid") {
          throw new ValidationError({ code: "BOT_VERIFICATION_FAILED" });
        }
        if (options.turnstileError === "unavailable") {
          throw new ServiceUnavailable({ code: "VERIFICATION_UNAVAILABLE" });
        }
      },
    },
  });
}

async function counts() {
  const [inquiries, activities] = await Promise.all([
    database.prepare("SELECT count(*) AS count FROM inquiries").first<{ count: number }>(),
    database.prepare("SELECT count(*) AS count FROM activity_events").first<{ count: number }>(),
  ]);
  return { activities: activities?.count ?? 0, inquiries: inquiries?.count ?? 0 };
}

beforeEach(async () => {
  requestLog = vi.spyOn(console, "log").mockImplementation(() => undefined);
  errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("public inquiry submission", () => {
  it("requires the exact prospect origin before verification or persistence", async () => {
    const turnstileVerification = vi.fn();
    const app = createApp({
      inquiry: {
        turnstileVerification,
      },
    });
    for (const rejected of [undefined, "http://127.0.0.1:5174", "https://foreign.example.test"]) {
      const input = request({ brief, turnstileToken: "verified-token" });
      if (rejected) (input.headers as Record<string, string>).Origin = rejected;
      else delete (input.headers as Record<string, string>).Origin;
      const response = await app.request("/api/inquiries", input, env);
      expect(response.status).toBe(403);
    }
    expect(turnstileVerification).not.toHaveBeenCalled();
    expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
  });

  it("creates one normalized inquiry and its public activity atomically", async () => {
    const response = await createTestApp().request(
      "/api/inquiries",
      request({ brief, turnstileToken: "verified-token" }),
      env,
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ accepted: true });
    expect(await counts()).toEqual({ activities: 1, inquiries: 1 });

    const stored = await database
      .prepare(
        `SELECT contact_name, contact_email, company, existing_url, status,
                score_points, score_complexity, score_engagement, score_reasons_json
         FROM inquiries`,
      )
      .first<Record<string, string | number>>();
    expect(stored).toMatchObject({
      company: "Analytical Engines",
      contact_email: "ada@example.com",
      contact_name: "Ada Lovelace",
      existing_url: "https://example.com/",
      score_complexity: "HIGH",
      score_engagement: "discovery required",
      score_points: 8,
      status: "INQUIRY",
    });
    expect(JSON.parse(String(stored?.score_reasons_json))).toContain(
      "Data migration needs discovery and careful validation.",
    );

    const activity = await database
      .prepare(
        `SELECT actor_type, actor_user_id, event_type, metadata_json, inquiry_id, workspace_id
         FROM activity_events`,
      )
      .first<Record<string, string | null>>();
    expect(activity).toMatchObject({
      actor_type: "PUBLIC",
      actor_user_id: null,
      event_type: "INQUIRY_CREATED",
      metadata_json: "{}",
      workspace_id: "workspace-a",
    });
    expect(activity?.inquiry_id).toBeTruthy();
  });

  it.each([
    ["client status", { brief: { ...brief, status: "QUALIFIED" }, turnstileToken: "token" }],
    [
      "client workspace",
      { brief: { ...brief, workspaceId: "workspace-b" }, turnstileToken: "token" },
    ],
    ["missing token", { brief }],
    [
      "invalid branch",
      { brief: { ...brief, requirements: ["shopping-cart"] }, turnstileToken: "token" },
    ],
  ])("rejects %s without writing", async (_label, body) => {
    const response = await createTestApp().request("/api/inquiries", request(body), env);

    expect(response.status).toBe(400);
    expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
  });

  it("rejects malformed, incorrectly typed, and oversized request bodies", async () => {
    const app = createTestApp();
    const malformed = await app.request(
      "/api/inquiries",
      {
        body: "{",
        headers: { "Content-Type": "application/json", Origin: origin },
        method: "POST",
      },
      env,
    );
    const wrongType = await app.request(
      "/api/inquiries",
      {
        body: JSON.stringify({ brief, turnstileToken: "token" }),
        headers: { "Content-Type": "text/plain", Origin: origin },
        method: "POST",
      },
      env,
    );
    const oversized = await app.request(
      "/api/inquiries",
      {
        body: JSON.stringify({ padding: "x".repeat(33 * 1_024) }),
        headers: { "Content-Type": "application/json", Origin: origin },
        method: "POST",
      },
      env,
    );

    expect(malformed.status).toBe(400);
    expect(wrongType.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
  });

  it.each([
    ["IP", (scope: "email" | "ip") => scope !== "ip"],
    ["email", (scope: "email" | "ip") => scope !== "email"],
  ])("rate limits by %s before writing", async (_label, allowed) => {
    const response = await createTestApp({ rateLimit: allowed }).request(
      "/api/inquiries",
      request({ brief, turnstileToken: "token" }),
      env,
    );

    expect(response.status).toBe(429);
    expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
  });

  it.each([
    ["invalid", 400],
    ["unavailable", 503],
  ] as const)(
    "rejects %s Turnstile verification without writing",
    async (turnstileError, status) => {
      const response = await createTestApp({ turnstileError }).request(
        "/api/inquiries",
        request({ brief, turnstileToken: "private-turnstile-token" }),
        env,
      );

      expect(response.status).toBe(status);
      expect(JSON.stringify(await response.json())).not.toContain("private-turnstile-token");
      expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
    },
  );

  it("fails closed when the owner workspace invariant is absent or ambiguous", async () => {
    await database.prepare("DELETE FROM workspace_members").run();
    const absent = await createTestApp().request(
      "/api/inquiries",
      request({ brief, turnstileToken: "token" }),
      env,
    );
    expect(absent.status).toBe(500);

    await resetDatabase();
    await database.batch([
      database
        .prepare("INSERT INTO workspaces (id, owner_user_id, name, slug) VALUES (?, ?, ?, ?)")
        .bind("workspace-b", "owner-user", "Workspace B", "workspace-b"),
      database
        .prepare(
          "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'OWNER')",
        )
        .bind("workspace-b", "owner-user"),
    ]);
    const ambiguous = await createTestApp().request(
      "/api/inquiries",
      request({ brief, turnstileToken: "token" }),
      env,
    );
    expect(ambiguous.status).toBe(500);
    expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
  });

  it("rolls back the inquiry when its activity insert fails", async () => {
    await database
      .prepare(
        `CREATE TRIGGER fail_inquiry_activity BEFORE INSERT ON activity_events
         BEGIN SELECT RAISE(ABORT, 'synthetic activity failure'); END`,
      )
      .run();

    const response = await createTestApp().request(
      "/api/inquiries",
      request({ brief, turnstileToken: "token" }),
      env,
    );

    expect(response.status).toBe(500);
    expect(await counts()).toEqual({ activities: 0, inquiries: 0 });
  });

  it("does not expose private lead fields or tokens in responses and operational logs", async () => {
    const response = await createTestApp({ turnstileError: "unavailable" }).request(
      "/api/inquiries",
      request({ brief, turnstileToken: "private-token-value" }),
      env,
    );
    const output = JSON.stringify([
      await response.json(),
      requestLog.mock.calls,
      errorLog.mock.calls,
    ]);

    expect(output).not.toContain("ada@example.com");
    expect(output).not.toContain("private-token-value");
    expect(output).not.toContain(brief.projectSummary.trim());
    expect(output).not.toContain("workspace-a");
  });
});
