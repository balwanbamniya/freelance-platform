import type { LeadStatus } from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";

type ErrorBody = { error?: { message?: string } };
async function failure(response: { json(): Promise<unknown> }, fallback: string) {
  try {
    return new Error(((await response.json()) as ErrorBody).error?.message ?? fallback);
  } catch {
    return new Error(fallback);
  }
}

export async function listLeads(workspaceId: string, cursor?: string) {
  const response = await apiClient.api.admin.leads.$get({
    query: { workspaceId, limit: "20", ...(cursor ? { cursor } : {}) },
  });
  if (!response.ok) throw await failure(response, "Unable to load leads.");
  return response.json();
}

export async function getLead(workspaceId: string, leadId: string) {
  const response = await apiClient.api.admin.leads[":leadId"].$get({
    param: { leadId },
    query: { workspaceId },
  });
  if (!response.ok) throw await failure(response, "Unable to load this lead.");
  return response.json();
}

export async function changeLeadStatus(workspaceId: string, leadId: string, status: LeadStatus) {
  const response = await apiClient.api.admin.leads[":leadId"].status.$patch({
    param: { leadId },
    json: { workspaceId, status },
  });
  if (!response.ok) throw await failure(response, "Unable to update this lead.");
  return response.json();
}
