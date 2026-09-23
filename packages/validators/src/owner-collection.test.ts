import { describe, expect, it } from "vitest";
import { leadListQuery } from "./lead";
import { clientListQuery, projectListQuery } from "./project";
import { proposalListQuery } from "./proposal";

const workspaceId = "10000000-0000-4000-8000-000000000001";

describe("owner collection queries", () => {
  for (const [name, schema] of [
    ["leads", leadListQuery],
    ["proposals", proposalListQuery],
    ["clients", clientListQuery],
    ["projects", projectListQuery],
  ] as const) {
    it(`bounds ${name} search, dates, and page size`, () => {
      expect(
        schema.safeParse({
          workspaceId,
          search: " Ada ",
          createdFrom: "2026-01-01",
          createdTo: "2026-01-31",
        }).success,
      ).toBe(true);
      expect(schema.safeParse({ workspaceId, search: "a" }).success).toBe(false);
      expect(schema.safeParse({ workspaceId, search: "a".repeat(81) }).success).toBe(false);
      expect(schema.safeParse({ workspaceId, createdFrom: "2026-02-30" }).success).toBe(false);
      expect(
        schema.safeParse({ workspaceId, createdFrom: "2026-02-01", createdTo: "2026-01-31" })
          .success,
      ).toBe(false);
      expect(schema.safeParse({ workspaceId, limit: 101 }).success).toBe(false);
    });
  }
  it("permits converted lead status only for collection discovery", () => {
    expect(leadListQuery.safeParse({ workspaceId, status: "CLIENT_CREATED" }).success).toBe(true);
    expect(proposalListQuery.safeParse({ workspaceId, status: "CLIENT_CREATED" }).success).toBe(
      false,
    );
  });
});
