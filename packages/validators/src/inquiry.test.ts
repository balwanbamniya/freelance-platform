import { describe, expect, it } from "vitest";
import { inquirySubmission, publicInquiryRequest, scoreInquiry } from "./inquiry";

const focusedBrief = {
  projectType: "website" as const,
  requirements: ["marketing-site"] as const,
  integrations: [] as const,
  designReadiness: "ready" as const,
  requiresAuthentication: false,
  requiresPayments: false,
  budgetRange: "2k-5k" as const,
  timeline: "flexible" as const,
  contactName: "  Ada Lovelace ",
  email: " ADA@EXAMPLE.COM ",
  company: "  Analytical Engines  ",
  projectSummary: "  A focused project brief with enough useful project context.  ",
  existingUrl: " HTTPS://EXAMPLE.COM ",
  referenceUrls: ["https://example.com/inspiration"],
};

describe("inquiry submission schema", () => {
  it("normalizes bounded contact fields and URLs", () => {
    expect(inquirySubmission.parse(focusedBrief)).toMatchObject({
      contactName: "Ada Lovelace",
      email: "ada@example.com",
      company: "Analytical Engines",
      existingUrl: "https://example.com/",
    });
  });

  it("rejects requirements that do not belong to the project branch", () => {
    expect(() =>
      inquirySubmission.parse({ ...focusedBrief, requirements: ["shopping-cart"] }),
    ).toThrow("Choose requirements that match the selected project type.");
  });

  it.each([
    ["website", "marketing-site", "user-accounts"],
    ["web-application", "user-accounts", "shopping-cart"],
    ["ecommerce", "shopping-cart", "visual-identity"],
    ["brand-refresh", "visual-identity", "discovery-workshop"],
    ["other", "discovery-workshop", "cms"],
  ] as const)(
    "validates the %s requirement branch",
    (projectType, validRequirement, invalidRequirement) => {
      expect(
        inquirySubmission.safeParse({
          ...focusedBrief,
          projectType,
          requirements: [validRequirement],
        }).success,
      ).toBe(true);
      expect(
        inquirySubmission.safeParse({
          ...focusedBrief,
          projectType,
          requirements: [invalidRequirement],
        }).success,
      ).toBe(false);
    },
  );

  it("rejects excessive text, URLs, and requirement selections", () => {
    expect(() =>
      inquirySubmission.parse({ ...focusedBrief, projectSummary: "x".repeat(4_001) }),
    ).toThrow();
    expect(() =>
      inquirySubmission.parse({
        ...focusedBrief,
        referenceUrls: Array(6).fill("https://example.com"),
      }),
    ).toThrow();
    expect(() =>
      inquirySubmission.parse({
        ...focusedBrief,
        requirements: [
          "marketing-site",
          "cms",
          "seo-foundations",
          "user-accounts",
          "client-dashboard",
          "workflow-automation",
          "data-migration",
        ],
      }),
    ).toThrow();
  });

  it("strictly rejects workflow fields and bounds the Turnstile token", () => {
    const brief = inquirySubmission.parse(focusedBrief);

    expect(
      publicInquiryRequest.safeParse({ brief, turnstileToken: "verified-token" }).success,
    ).toBe(true);
    expect(
      publicInquiryRequest.safeParse({ brief, status: "QUALIFIED", turnstileToken: "token" })
        .success,
    ).toBe(false);
    expect(
      publicInquiryRequest.safeParse({
        brief: { ...brief, workspaceId: "attacker-workspace" },
        turnstileToken: "token",
      }).success,
    ).toBe(false);
    expect(
      publicInquiryRequest.safeParse({ brief, turnstileToken: "x".repeat(2_049) }).success,
    ).toBe(false);
  });

  it("accepts an omitted optional website after a browser JSON round trip", () => {
    const brief = inquirySubmission.parse({ ...focusedBrief, existingUrl: "" });
    const browserRequest = JSON.parse(
      JSON.stringify({ brief, turnstileToken: "verified-token" }),
    ) as unknown;

    expect(publicInquiryRequest.safeParse(browserRequest)).toMatchObject({ success: true });
  });
});

describe("rule-based inquiry scoring", () => {
  it("has stable low, medium, and high complexity boundaries", () => {
    const low = scoreInquiry(inquirySubmission.parse(focusedBrief));
    const medium = scoreInquiry(
      inquirySubmission.parse({
        ...focusedBrief,
        projectType: "web-application",
        requirements: ["user-accounts"],
        requiresAuthentication: true,
        timeline: "two-to-four-weeks",
      }),
    );
    const high = scoreInquiry(
      inquirySubmission.parse({
        ...focusedBrief,
        projectType: "ecommerce",
        requirements: ["product-catalog", "shopping-cart", "subscriptions", "data-migration"],
        integrations: ["analytics", "crm"],
        designReadiness: "need-design",
        requiresAuthentication: true,
        requiresPayments: true,
        timeline: "under-two-weeks",
      }),
    );

    expect(low).toMatchObject({ complexity: "LOW", suggestedEngagement: "2-3 weeks", points: 0 });
    expect(medium).toMatchObject({
      complexity: "MEDIUM",
      suggestedEngagement: "4-6 weeks",
      points: 3,
    });
    expect(high).toMatchObject({
      complexity: "HIGH",
      suggestedEngagement: "discovery required",
      points: 9,
    });
    expect(high.reasons).toContain(
      "Payments require provider integration and secure purchase flows.",
    );
  });

  it("returns the same result for the same normalized brief", () => {
    const brief = inquirySubmission.parse(focusedBrief);

    expect(scoreInquiry(brief)).toEqual(scoreInquiry(brief));
  });
});
