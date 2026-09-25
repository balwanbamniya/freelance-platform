import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";

export const projectKeys = {
  all: ["client-projects"] as const,
  detail: (id: string) => ["client-projects", id] as const,
  milestones: (id: string) => ["client-projects", id, "milestones"] as const,
  comments: (id: string) => ["client-projects", id, "comments"] as const,
  activity: (id: string) => ["client-projects", id, "activity"] as const,
  files: (id: string) => ["client-projects", id, "files"] as const,
};

export async function clientProjects(cursor?: string) {
  return expectJson(
    apiClient.api.projects.$get({ query: { limit: "20", ...(cursor ? { cursor } : {}) } }),
    "Unable to load projects.",
  );
}
export async function clientProject(projectId: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].$get({ param: { projectId } }),
    "Unable to load this project.",
  );
}
export async function projectMilestones(projectId: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].milestones.$get({ param: { projectId } }),
    "Unable to load milestones.",
  );
}
export async function projectComments(projectId: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].comments.$get({ param: { projectId } }),
    "Unable to load feedback.",
  );
}
export async function projectActivity(projectId: string, cursor?: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].activity.$get({
      param: { projectId },
      query: { limit: "20", ...(cursor ? { cursor } : {}) },
    }),
    "Unable to load activity.",
  );
}
export async function projectFiles(projectId: string, cursor?: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].files.$get({
      param: { projectId },
      query: { limit: "20", ...(cursor ? { cursor } : {}) },
    }),
    "Unable to load files.",
  );
}
export type ProjectComment = Awaited<ReturnType<typeof projectComments>>[number];

export async function addComment(projectId: string, content: string, parentId?: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].comments.$post({
      param: { projectId },
      json: { content, kind: "GENERAL", ...(parentId ? { parentId } : {}) },
    }),
    "Unable to add feedback.",
  );
}
export async function updateProjectComment(projectId: string, commentId: string, content: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].comments[":commentId"].$patch({
      param: { projectId, commentId },
      json: { content },
    }),
    "Unable to edit this comment.",
  );
}
export async function deleteProjectComment(projectId: string, commentId: string) {
  return expectJson(
    apiClient.api.projects[":projectId"].comments[":commentId"].$delete({
      param: { projectId, commentId },
    }),
    "Unable to delete this comment.",
  );
}
export async function reviewMilestone(
  projectId: string,
  milestoneId: string,
  action: "approve" | "request-changes",
  content?: string,
) {
  return expectJson(
    apiClient.api.projects[":projectId"].milestones[":milestoneId"][":action"].$post({
      param: { projectId, milestoneId, action },
      ...(action === "request-changes" ? { json: { content } } : {}),
    }),
    "Unable to update the milestone.",
  );
}
