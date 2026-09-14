import { describe, expect, it } from "vitest";
import { canAccessWorkspace, type Principal } from "./index";

const owner: Principal = {
  clientProjectAccess: [],
  kind: "OWNER",
  userId: "owner-user",
  workspaceAccess: [{ role: "OWNER", workspaceId: "workspace-a" }],
};

describe("workspace permissions", () => {
  it("allows an owner only inside the explicitly assigned workspace", () => {
    expect(canAccessWorkspace(owner, "workspace-a", "READ")).toBe(true);
    expect(canAccessWorkspace(owner, "workspace-a", "MANAGE")).toBe(true);
    expect(canAccessWorkspace(owner, "workspace-b", "READ")).toBe(false);
  });

  it("does not elevate client or freelancer relationships to owner management", () => {
    expect(canAccessWorkspace({ ...owner, kind: "CLIENT" }, "workspace-a", "READ")).toBe(false);
    expect(
      canAccessWorkspace(
        { ...owner, workspaceAccess: [{ role: "FREELANCER", workspaceId: "workspace-a" }] },
        "workspace-a",
        "MANAGE",
      ),
    ).toBe(false);
  });
});
