import { describe, expect, it } from "vitest";
import { proposalCreateCommand, proposalUpdateCommand } from "./proposal";

const valid = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  inquiryId: "22222222-2222-4222-8222-222222222222",
  title: "Website redesign proposal",
  scope: "Design and build a modern marketing website.",
  deliverables: ["Discovery", "Design", "Implementation"],
  assumptions: ["Copy will be supplied on time."],
  timeline: "Six weeks from kickoff.",
  amountMinor: 500_000,
  currency: "INR",
  revisionTerms: "Two consolidated revision rounds are included.",
  supportTerms: "Thirty days of post-launch support are included.",
  validUntil: 1_800_000_000_000,
  milestones: [
    { title: "Discovery", position: 0, dueDate: 1_790_000_000_000 },
    { title: "Launch", position: 1, dueDate: 1_795_000_000_000 },
  ],
};

describe("proposal validation", () => {
  it("accepts a complete commercial draft", () => {
    expect(proposalCreateCommand.parse(valid)).toMatchObject(valid);
  });

  it("requires bounded structured terms, minor-unit money, ISO currency, and ordered milestones", () => {
    expect(proposalCreateCommand.safeParse({ ...valid, amountMinor: 0 }).success).toBe(false);
    expect(proposalCreateCommand.safeParse({ ...valid, currency: "inr" }).success).toBe(false);
    expect(proposalCreateCommand.safeParse({ ...valid, deliverables: [] }).success).toBe(false);
    expect(
      proposalCreateCommand.safeParse({
        ...valid,
        milestones: [
          { title: "One", position: 0 },
          { title: "Two", position: 0 },
        ],
      }).success,
    ).toBe(false);
  });

  it("does not permit a browser to replace a proposal's lead or lifecycle state", () => {
    const { inquiryId: _inquiryId, ...update } = valid;
    expect(proposalUpdateCommand.safeParse(update).success).toBe(true);
    expect(proposalUpdateCommand.safeParse({ ...update, status: "SENT" }).success).toBe(false);
    expect(proposalUpdateCommand.safeParse({ ...update, inquiryId: valid.inquiryId }).success).toBe(
      false,
    );
  });
});
