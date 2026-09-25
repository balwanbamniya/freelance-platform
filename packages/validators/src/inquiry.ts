import { z } from "zod";
import { normalizedEmail, normalizedHttpUrl } from "./contact";
import { optionalText, requiredText } from "./text";

export const projectTypes = [
  "website",
  "web-application",
  "ecommerce",
  "brand-refresh",
  "other",
] as const;

export const inquiryRequirements = [
  "marketing-site",
  "cms",
  "seo-foundations",
  "user-accounts",
  "client-dashboard",
  "workflow-automation",
  "data-migration",
  "product-catalog",
  "shopping-cart",
  "subscriptions",
  "brand-strategy",
  "visual-identity",
  "design-system",
  "discovery-workshop",
  "technical-consulting",
] as const;

export const integrationOptions = [
  "analytics",
  "cms",
  "crm",
  "calendar",
  "email-marketing",
  "payments-provider",
  "third-party-api",
] as const;

export const designReadinessOptions = ["ready", "partial", "need-design"] as const;
export const budgetRanges = ["under-2k", "2k-5k", "5k-10k", "10k-plus", "unsure"] as const;
export const timelines = [
  "flexible",
  "one-to-two-months",
  "two-to-four-weeks",
  "under-two-weeks",
] as const;

export type ProjectType = (typeof projectTypes)[number];
export type InquiryRequirement = (typeof inquiryRequirements)[number];

const requirementsByProjectType: Record<ProjectType, readonly InquiryRequirement[]> = {
  website: ["marketing-site", "cms", "seo-foundations"],
  "web-application": ["user-accounts", "client-dashboard", "workflow-automation", "data-migration"],
  ecommerce: ["product-catalog", "shopping-cart", "subscriptions", "data-migration"],
  "brand-refresh": ["brand-strategy", "visual-identity", "design-system"],
  other: ["discovery-workshop", "technical-consulting"],
};

export function requirementsForProjectType(projectType: ProjectType) {
  return requirementsByProjectType[projectType];
}

const unique = (items: readonly string[]) => new Set(items).size === items.length;

export const inquirySubmission = z
  .object({
    projectType: z.enum(projectTypes),
    requirements: z
      .array(z.enum(inquiryRequirements))
      .min(1, "Choose at least one requirement.")
      .max(6, "Choose no more than six requirements.")
      .refine(unique, "Choose each requirement once."),
    integrations: z
      .array(z.enum(integrationOptions))
      .max(6)
      .refine(unique, "Choose each integration once."),
    designReadiness: z.enum(designReadinessOptions),
    requiresAuthentication: z.boolean(),
    requiresPayments: z.boolean(),
    budgetRange: z.enum(budgetRanges),
    timeline: z.enum(timelines),
    contactName: requiredText({ minLength: 2, maxLength: 80 }),
    email: normalizedEmail,
    company: optionalText({ maxLength: 120 }),
    projectSummary: requiredText({ minLength: 20, maxLength: 4_000 }),
    existingUrl: normalizedHttpUrl
      .optional()
      .or(z.literal(""))
      .transform((value) => value || undefined),
    referenceUrls: z.array(normalizedHttpUrl).max(5),
  })
  .strict()
  .superRefine(({ projectType, requirements }, context) => {
    const allowedRequirements = requirementsForProjectType(projectType);

    requirements.forEach((requirement, index) => {
      if (!allowedRequirements.includes(requirement)) {
        context.addIssue({
          code: "custom",
          path: ["requirements", index],
          message: "Choose requirements that match the selected project type.",
        });
      }
    });
  });

export type InquirySubmission = z.output<typeof inquirySubmission>;

export const publicInquiryRequest = z
  .object({
    brief: inquirySubmission,
    turnstileToken: z.string().trim().min(1).max(2_048),
  })
  .strict();

export type PublicInquiryRequest = z.output<typeof publicInquiryRequest>;

export const publicInquiryConfirmation = z.object({ accepted: z.literal(true) }).strict();
export type PublicInquiryConfirmation = z.output<typeof publicInquiryConfirmation>;

export type InquiryScore = {
  complexity: "LOW" | "MEDIUM" | "HIGH";
  suggestedEngagement: "2-3 weeks" | "4-6 weeks" | "discovery required";
  reasons: string[];
  points: number;
};

/**
 * Produces planning guidance only. It is deliberately deterministic and must never
 * be used as a quote or as a client-controlled qualification decision.
 */
export function scoreInquiry(inquiry: InquirySubmission): InquiryScore {
  let points = 0;
  const reasons: string[] = [];

  if (inquiry.projectType === "web-application" || inquiry.projectType === "ecommerce") {
    points += 1;
    reasons.push("This project type includes application-level implementation work.");
  }

  if (inquiry.requirements.length >= 4) {
    points += 1;
    reasons.push("The brief includes four or more required feature groups.");
  }

  if (inquiry.requirements.includes("data-migration")) {
    points += 1;
    reasons.push("Data migration needs discovery and careful validation.");
  }

  if (inquiry.requiresAuthentication) {
    points += 1;
    reasons.push("Authentication adds account and access-control work.");
  }

  if (inquiry.requiresPayments) {
    points += 1;
    reasons.push("Payments require provider integration and secure purchase flows.");
  }

  if (inquiry.integrations.length >= 2) {
    points += 1;
    reasons.push("Multiple external integrations need coordination and testing.");
  }

  if (inquiry.designReadiness === "need-design") {
    points += 1;
    reasons.push("Design direction still needs to be defined before implementation.");
  }

  if (inquiry.timeline === "two-to-four-weeks") {
    points += 1;
    reasons.push("The requested timeline needs a focused delivery plan.");
  }

  if (inquiry.timeline === "under-two-weeks") {
    points += 2;
    reasons.push("The requested timeline is tight and needs early feasibility review.");
  }

  if (points <= 2) {
    return {
      complexity: "LOW",
      suggestedEngagement: "2-3 weeks",
      reasons: reasons.length > 0 ? reasons : ["The brief has a focused initial scope."],
      points,
    };
  }

  if (points <= 5) {
    return {
      complexity: "MEDIUM",
      suggestedEngagement: "4-6 weeks",
      reasons,
      points,
    };
  }

  return {
    complexity: "HIGH",
    suggestedEngagement: "discovery required",
    reasons,
    points,
  };
}
