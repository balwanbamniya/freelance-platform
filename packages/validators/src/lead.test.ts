import { describe, expect, it } from "vitest";
import { leadListQuery, leadStatusCommand } from "./lead";

describe("owner lead validation", () => {
  it("defaults and bounds collection pagination", () => {
    expect(leadListQuery.parse({ workspaceId: "workspace-a" })).toEqual({
      workspaceId: "workspace-a",
      limit: 20,
    });
    expect(leadListQuery.safeParse({ workspaceId: "workspace-a", limit: 101 }).success).toBe(false);
    expect(
      leadListQuery.safeParse({ workspaceId: "workspace-a", cursor: "x".repeat(513) }).success,
    ).toBe(false);
  });

  it("accepts proposal-driven lifecycle vocabulary but rejects arbitrary fields", () => {
    expect(leadStatusCommand.parse({ workspaceId: "workspace-a", status: "DISCOVERY" })).toEqual({
      workspaceId: "workspace-a",
      status: "DISCOVERY",
    });
    expect(
      leadStatusCommand.safeParse({ workspaceId: "workspace-a", status: "PROPOSAL_SENT" }).success,
    ).toBe(true);
    expect(
      leadStatusCommand.safeParse({
        workspaceId: "workspace-a",
        status: "QUALIFIED",
        actorUserId: "owner",
      }).success,
    ).toBe(false);
  });
});
