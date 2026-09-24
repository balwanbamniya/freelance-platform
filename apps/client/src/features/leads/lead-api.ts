import type { LeadStatus } from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";
import { responseError } from "../../lib/api-response";
import type { OwnerFilters } from "../owner-discovery/collection-controls";

export async function listLeads(
  workspaceId: string,
  cursor?: string,
  filters: OwnerFilters = {},
  limit = 20,
) {
  const { status, ...rest } = filters;
  const response = await apiClient.api.admin.leads.$get({
    query: {
      workspaceId,
      limit: String(limit),
      ...(cursor ? { cursor } : {}),
      ...rest,
      ...(status ? { status: status as LeadStatus | "CLIENT_CREATED" } : {}),
    },
  });
  if (!response.ok) throw await responseError(response, "Unable to load leads.");
  return response.json();
}

export async function leadActivity(workspaceId: string, leadId: string, cursor?: string) {
  const response = await apiClient.api.admin.leads[":leadId"].activity.$get({
    param: { leadId },
    query: { workspaceId, limit: "20", ...(cursor ? { cursor } : {}) },
  });
  if (!response.ok) throw await responseError(response, "Unable to load lead activity.");
  return response.json();
}

export async function getLead(workspaceId: string, leadId: string) {
  const response = await apiClient.api.admin.leads[":leadId"].$get({
    param: { leadId },
    query: { workspaceId },
  });
  if (!response.ok) throw await responseError(response, "Unable to load this lead.");
  return response.json();
}

export async function changeLeadStatus(workspaceId: string, leadId: string, status: LeadStatus) {
  const response = await apiClient.api.admin.leads[":leadId"].status.$patch({
    param: { leadId },
    json: { workspaceId, status },
  });
  if (!response.ok) throw await responseError(response, "Unable to update this lead.");
  return response.json();
}
