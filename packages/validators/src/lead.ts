import { z } from "zod";

export const leadStatuses = [
  "INQUIRY",
  "QUALIFIED",
  "DISCOVERY",
  "PROPOSAL_SENT",
  "DECLINED",
  "DISQUALIFIED",
  "LOST",
] as const;
export const leadStatus = z.enum(leadStatuses);
export type LeadStatus = z.output<typeof leadStatus>;

export const leadWorkspaceQuery = z
  .object({ workspaceId: z.string().trim().min(1).max(128) })
  .strict();
export const leadIdParam = z.object({ leadId: z.string().trim().min(1).max(128) }).strict();
export const leadListQuery = leadWorkspaceQuery.extend({
  cursor: z.string().trim().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type LeadListQuery = z.output<typeof leadListQuery>;

export const leadStatusCommand = z
  .object({ workspaceId: z.string().trim().min(1).max(128), status: leadStatus })
  .strict();
export type LeadStatusCommand = z.output<typeof leadStatusCommand>;
