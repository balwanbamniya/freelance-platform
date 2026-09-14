import { apiClient } from "../../lib/api-client";

type ErrorBody = { error?: { message?: string } };

async function failure(response: { json(): Promise<unknown> }, fallback: string) {
  try {
    return new Error(((await response.json()) as ErrorBody).error?.message ?? fallback);
  } catch {
    return new Error(fallback);
  }
}

export async function clientProjects() {
  const response = await apiClient.api.projects.$get({ query: { limit: "20" } });
  if (!response.ok) throw await failure(response, "Unable to load projects.");
  return response.json();
}
export async function clientProject(projectId: string) {
  const response = await apiClient.api.projects[":projectId"].$get({ param: { projectId } });
  if (!response.ok) throw await failure(response, "Unable to load this project.");
  return response.json();
}
export async function projectMilestones(projectId: string) {
  const response = await apiClient.api.projects[":projectId"].milestones.$get({
    param: { projectId },
  });
  if (!response.ok) throw await failure(response, "Unable to load milestones.");
  return response.json();
}
export async function projectComments(projectId: string) {
  const response = await apiClient.api.projects[":projectId"].comments.$get({
    param: { projectId },
  });
  if (!response.ok) throw await failure(response, "Unable to load feedback.");
  return response.json();
}
export async function projectActivity(projectId: string) {
  const response = await apiClient.api.projects[":projectId"].activity.$get({
    param: { projectId },
    query: { limit: "20" },
  });
  if (!response.ok) throw await failure(response, "Unable to load activity.");
  return response.json();
}
export async function addComment(projectId: string, content: string) {
  const response = await apiClient.api.projects[":projectId"].comments.$post({
    param: { projectId },
    json: { content, kind: "GENERAL" },
  });
  if (!response.ok) throw await failure(response, "Unable to add feedback.");
  return response.json();
}
export async function reviewMilestone(
  projectId: string,
  milestoneId: string,
  action: "approve" | "request-changes",
  content?: string,
) {
  const response = await apiClient.api.projects[":projectId"].milestones[":milestoneId"][
    ":action"
  ].$post({
    param: { projectId, milestoneId, action },
    ...(action === "request-changes" ? { json: { content } } : {}),
  } as never);
  if (!response.ok) throw await failure(response, "Unable to update the milestone.");
  return response.json();
}
