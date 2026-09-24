import { z } from "zod";
import { ownerCollectionFields, validCreatedRange } from "./owner-collection";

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
export const leadCollectionStatuses = [...leadStatuses, "CLIENT_CREATED"] as const;

export const leadWorkspaceQuery = z
  .object({ workspaceId: z.string().trim().min(1).max(128) })
  .strict();
export const leadIdParam = z.object({ leadId: z.string().trim().min(1).max(128) }).strict();
export const leadListQuery = z
  .object({ ...ownerCollectionFields, status: z.enum(leadCollectionStatuses).optional() })
  .strict()
  .refine(validCreatedRange, { path: ["createdTo"] });
export type LeadListQuery = z.output<typeof leadListQuery>;

export const leadStatusCommand = z
  .object({ workspaceId: z.string().trim().min(1).max(128), status: leadStatus })
  .strict();
export type LeadStatusCommand = z.output<typeof leadStatusCommand>;
