import { describe, expect, it } from "vitest";
import {
  changeRequestCommand,
  fileUploadMetadataQuery,
  milestoneCommand,
  projectCommand,
} from "./project";

const workspaceId = "10000000-0000-4000-8000-000000000001";
const clientId = "10000000-0000-4000-8000-000000000002";

describe("project workflow validation", () => {
  it("normalizes valid project URLs and accepts millisecond target dates", () => {
    expect(
      projectCommand.parse({
        workspaceId,
        clientId,
        name: " Launch ",
        targetDate: 1_800_000_000_000,
        previewUrl: "https://preview.example.test/path",
      }),
    ).toMatchObject({ name: "Launch", targetDate: 1_800_000_000_000 });
    expect(
      projectCommand.safeParse({
        workspaceId,
        clientId,
        name: "Launch",
        previewUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);
    expect(
      projectCommand.safeParse({ workspaceId, clientId, name: "Launch", targetDate: -1 }).success,
    ).toBe(false);
  });

  it("requires non-negative integer milestone ordering and safe preview URLs", () => {
    const base = { workspaceId, title: "Design", position: 0 };
    expect(milestoneCommand.safeParse(base).success).toBe(true);
    expect(milestoneCommand.safeParse({ ...base, position: -1 }).success).toBe(false);
    expect(milestoneCommand.safeParse({ ...base, position: 1.5 }).success).toBe(false);
    expect(
      milestoneCommand.safeParse({ ...base, previewUrl: "ftp://example.test/file" }).success,
    ).toBe(false);
  });

  it("requires bounded review feedback for a change request", () => {
    expect(changeRequestCommand.safeParse({ content: "Please revise the header." }).success).toBe(
      true,
    );
    expect(changeRequestCommand.safeParse({ content: "   " }).success).toBe(false);
    expect(changeRequestCommand.safeParse({ content: "x".repeat(4_001) }).success).toBe(false);
  });

  it("accepts safe file metadata and rejects path-like names", () => {
    expect(fileUploadMetadataQuery.parse({ filename: " brief.pdf " })).toEqual({
      filename: "brief.pdf",
    });
    expect(fileUploadMetadataQuery.safeParse({ filename: "../../brief.pdf" }).success).toBe(false);
    expect(fileUploadMetadataQuery.safeParse({ filename: "brief\n.pdf" }).success).toBe(false);
  });
});
