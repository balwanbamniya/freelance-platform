import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "./session-cookie";

function env(secure: "false" | "true", sameSite: "Lax" | "None") {
  return { AUTH_COOKIE_SAME_SITE: sameSite, AUTH_COOKIE_SECURE: secure } as Cloudflare.Env;
}

describe("session cookie policy", () => {
  it("uses host-only Lax cookies for local and production same-site traffic", () => {
    expect(sessionCookieOptions(env("false", "Lax"))).toMatchObject({
      httpOnly: true,
      path: "/",
      sameSite: "Lax",
      secure: false,
    });
    expect(sessionCookieOptions(env("true", "Lax"))).toMatchObject({
      sameSite: "Lax",
      secure: true,
    });
    expect(sessionCookieOptions(env("true", "Lax"))).not.toHaveProperty("domain");
  });

  it("requires Secure whenever staging uses SameSite=None", () => {
    expect(sessionCookieOptions(env("true", "None"))).toMatchObject({
      sameSite: "None",
      secure: true,
    });
    expect(() => sessionCookieOptions(env("false", "None"))).toThrow();
  });
});
