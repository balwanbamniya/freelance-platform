import { describe, expect, it } from "vitest";
import { fileAcceptAttribute, fileContentTypeFor, normalizeFileContentType } from "./files";

describe("file type allowlist", () => {
  it("accepts newly supported text, archive and vector types", () => {
    expect(normalizeFileContentType("text/plain; charset=utf-8")).toBe("text/plain");
    expect(normalizeFileContentType("text/csv")).toBe("text/csv");
    expect(normalizeFileContentType("text/markdown")).toBe("text/markdown");
    expect(normalizeFileContentType("image/svg+xml")).toBe("image/svg+xml");
    expect(normalizeFileContentType("application/x-zip-compressed")).toBe("application/zip");
  });

  it("rejects executable and markup types", () => {
    expect(normalizeFileContentType("text/html")).toBeUndefined();
    expect(normalizeFileContentType("application/javascript")).toBeUndefined();
    expect(normalizeFileContentType("")).toBeUndefined();
  });

  it("falls back to the extension only when the browser gives no specific type", () => {
    expect(fileContentTypeFor({ name: "notes.md", type: "" })).toBe("text/markdown");
    expect(fileContentTypeFor({ name: "archive.ZIP", type: "application/octet-stream" })).toBe(
      "application/zip",
    );
    expect(fileContentTypeFor({ name: "page.md", type: "text/html" })).toBeUndefined();
    expect(fileContentTypeFor({ name: "run.exe", type: "" })).toBeUndefined();
  });

  it("lists extensions for the file picker", () => {
    expect(fileAcceptAttribute).toContain(".txt");
    expect(fileAcceptAttribute).toContain("image/svg+xml");
  });
});
