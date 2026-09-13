import { useQuery } from "@tanstack/react-query";
import { getLead, listLeads } from "./lead-api";

export const leadKeys = {
  all: (workspaceId: string) => ["workspaces", workspaceId, "leads"] as const,
  list: (workspaceId: string, cursor?: string) =>
    [...leadKeys.all(workspaceId), "list", cursor ?? "first"] as const,
  detail: (workspaceId: string, leadId: string) =>
    [...leadKeys.all(workspaceId), "detail", leadId] as const,
};

export const useLeads = (workspaceId: string, cursor?: string) =>
  useQuery({
    queryKey: leadKeys.list(workspaceId, cursor),
    queryFn: () => listLeads(workspaceId, cursor),
    enabled: Boolean(workspaceId),
  });
export const useLead = (workspaceId: string, leadId: string) =>
  useQuery({
    queryKey: leadKeys.detail(workspaceId, leadId),
    queryFn: () => getLead(workspaceId, leadId),
    enabled: Boolean(workspaceId && leadId),
  });
