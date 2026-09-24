import { z } from "zod";
import { ownerCollectionFields, validCreatedRange } from "./owner-collection";
import { entityId } from "./project";
import { requiredText } from "./text";

export const proposalStatuses = [
  "DRAFT",
  "SENT",
  "CHANGES_REQUESTED",
  "DECLINED",
  "EXPIRED",
  "REVOKED",
  "ACCEPTED",
  "CONVERTED",
] as const;
export const proposalStatus = z.enum(proposalStatuses);
export type ProposalStatus = z.output<typeof proposalStatus>;

const dateTime = z.number().int().positive();
const proposalText = (maxLength: number) => requiredText({ maxLength });
const proposalLines = z.array(proposalText(1000)).min(1).max(50);

export const proposalMilestoneCommand = z
  .object({
    title: proposalText(160),
    description: z
      .string()
      .trim()
      .max(4000)
      .optional()
      .transform((value) => value || undefined),
    position: z.number().int().min(0),
    dueDate: dateTime.optional(),
  })
  .strict();
export type ProposalMilestoneCommand = z.output<typeof proposalMilestoneCommand>;

const proposalTerms = z.object({
  title: proposalText(160),
  scope: proposalText(12000),
  deliverables: proposalLines,
  assumptions: proposalLines,
  timeline: proposalText(1000),
  amountMinor: z.number().int().positive().max(1_000_000_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  revisionTerms: proposalText(4000),
  supportTerms: proposalText(4000),
  validUntil: dateTime,
  milestones: z.array(proposalMilestoneCommand).min(1).max(50),
});

const uniquePositions = (
  value: { milestones: ProposalMilestoneCommand[] },
  context: z.RefinementCtx,
) => {
  const positions = new Set<number>();
  value.milestones.forEach((milestone, index) => {
    if (positions.has(milestone.position)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Milestone positions must be unique.",
        path: ["milestones", index, "position"],
      });
    }
    positions.add(milestone.position);
  });
};

export const proposalCreateCommand = z
  .object({ workspaceId: entityId, inquiryId: entityId })
  .extend(proposalTerms.shape)
  .strict()
  .superRefine(uniquePositions);
export type ProposalCreateCommand = z.output<typeof proposalCreateCommand>;

export const proposalUpdateCommand = z
  .object({ workspaceId: entityId })
  .extend(proposalTerms.shape)
  .strict()
  .superRefine(uniquePositions);
export type ProposalUpdateCommand = z.output<typeof proposalUpdateCommand>;

export const proposalIdParam = z.object({ proposalId: entityId }).strict();
export const proposalOwnerActionCommand = z.object({ workspaceId: entityId }).strict();
export const publicProposalTokenParam = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
  .strict();
export const proposalChangeRequestCommand = z
  .object({ note: proposalText(4000), turnstileToken: z.string().trim().min(1).max(4096) })
  .strict();
export const proposalDeclineCommand = z
  .object({ turnstileToken: z.string().trim().min(1).max(4096) })
  .strict();
export const proposalAcceptCommand = z
  .object({ turnstileToken: z.string().trim().min(1).max(4096) })
  .strict();
export type ProposalOwnerActionCommand = z.output<typeof proposalOwnerActionCommand>;
export type ProposalChangeRequestCommand = z.output<typeof proposalChangeRequestCommand>;
export type ProposalDeclineCommand = z.output<typeof proposalDeclineCommand>;
export type ProposalAcceptCommand = z.output<typeof proposalAcceptCommand>;
export const proposalListQuery = z
  .object({ ...ownerCollectionFields, status: proposalStatus.optional() })
  .strict()
  .refine(validCreatedRange, { path: ["createdTo"] });
