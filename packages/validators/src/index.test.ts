import { describe, expect, it } from "vitest";
import { normalizedEmail, normalizedHttpUrl, optionalText, requiredText } from "./index";

describe("shared text schemas", () => {
  it("trims bounded required text", () => {
    const schema = requiredText({ minLength: 2, maxLength: 5 });

    expect(schema.parse("  hello  ")).toBe("hello");
    expect(() => schema.parse(" a ")).toThrow();
    expect(() => schema.parse("toolong")).toThrow();
  });

  it("normalizes blank optional text to undefined", () => {
    const schema = optionalText({ maxLength: 5 });

    expect(schema.parse("  note  ")).toBe("note");
    expect(schema.parse("   ")).toBeUndefined();
    expect(() => schema.parse("toolong")).toThrow();
  });
});

describe("shared contact schemas", () => {
  it("trims and lowercases email addresses", () => {
    expect(normalizedEmail.parse("  CLIENT@Example.COM ")).toBe("client@example.com");
    expect(() => normalizedEmail.parse("not-an-email")).toThrow();
  });

  it("normalizes HTTP(S) URLs and rejects malformed or unsafe values", () => {
    expect(normalizedHttpUrl.parse(" HTTPS://Example.COM/Brief ")).toBe(
      "https://example.com/Brief",
    );
    expect(() => normalizedHttpUrl.parse("ftp://example.com/file")).toThrow();
    expect(() => normalizedHttpUrl.parse("https://user:password@example.com")).toThrow();
    expect(() => normalizedHttpUrl.parse("not a url")).toThrow();
  });
});
