import type {
  ClientCommand,
  ClientUpdateCommand,
  FeedbackCommand,
  MilestoneCommand,
  ProjectCommand,
  ProjectUpdateCommand,
} from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";
import type { OwnerFilters } from "../owner-discovery/collection-controls";

export const ownerKeys = {
  all: (workspaceId: string) => ["owner", workspaceId] as const,
  clientsBase: (workspaceId: string) => ["owner", workspaceId, "clients"] as const,
  clients: (workspaceId: string, filters: OwnerFilters = {}, cursor?: string) =>
    [...ownerKeys.clientsBase(workspaceId), "list", filters, cursor ?? "first"] as const,
  client: (workspaceId: string, clientId: string) =>
    ["owner", workspaceId, "clients", clientId] as const,
  projectsBase: (workspaceId: string) => ["owner", workspaceId, "projects"] as const,
  projects: (workspaceId: string, filters: OwnerFilters = {}, cursor?: string) =>
    [...ownerKeys.projectsBase(workspaceId), "list", filters, cursor ?? "first"] as const,
  summary: (workspaceId: string) => ["owner", workspaceId, "summary"] as const,
  project: (workspaceId: string, projectId: string) =>
    ["owner", workspaceId, "projects", projectId] as const,
  milestones: (workspaceId: string, projectId: string) =>
    ["owner", workspaceId, "projects", projectId, "milestones"] as const,
  comments: (workspaceId: string, projectId: string) =>
    ["owner", workspaceId, "projects", projectId, "comments"] as const,
  activity: (workspaceId: string, projectId: string) =>
    ["owner", workspaceId, "projects", projectId, "activity"] as const,
  files: (workspaceId: string, projectId: string) =>
    ["owner", workspaceId, "projects", projectId, "files"] as const,
};

export const ownerSummary = (workspaceId: string) =>
  expectJson(
    apiClient.api.admin.summary.$get({ query: { workspaceId } }),
    "Unable to load owner summary.",
  );

export const ownerClients = (workspaceId: string, filters: OwnerFilters = {}, cursor?: string) => {
  const { status, ...rest } = filters;
  return expectJson(
    apiClient.api.admin.clients.$get({
      query: {
        workspaceId,
        limit: "20",
        ...rest,
        ...(status ? { status: status as "ACTIVE" | "ARCHIVED" } : {}),
        ...(cursor ? { cursor } : {}),
      },
    }),
    "Unable to load clients.",
  );
};

export const ownerClient = (workspaceId: string, clientId: string) =>
  expectJson(
    apiClient.api.admin.clients[":clientId"].$get({
      param: { clientId },
      query: { workspaceId },
    }),
    "Unable to load client.",
  );

export const createOwnerClient = (command: ClientCommand) =>
  expectJson(apiClient.api.admin.clients.$post({ json: command }), "Unable to create client.");

export const updateOwnerClient = (clientId: string, command: ClientUpdateCommand) =>
  expectJson(
    apiClient.api.admin.clients[":clientId"].$patch({ param: { clientId }, json: command }),
    "Unable to update client.",
  );

export const ownerProjects = (workspaceId: string, filters: OwnerFilters = {}, cursor?: string) => {
  const { status, ...rest } = filters;
  return expectJson(
    apiClient.api.admin.projects.$get({
      query: {
        workspaceId,
        limit: "20",
        ...rest,
        ...(status
          ? { status: status as "DRAFT" | "ACTIVE" | "DELIVERED" | "COMPLETED" | "ARCHIVED" }
          : {}),
        ...(cursor ? { cursor } : {}),
      },
    }),
    "Unable to load projects.",
  );
};

export const ownerClientProjects = (workspaceId: string, clientId: string) =>
  expectJson(
    apiClient.api.admin.projects.$get({ query: { workspaceId, clientId, limit: "100" } }),
    "Unable to load this client's projects.",
  );

export const ownerProject = (workspaceId: string, projectId: string) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].$get({
      param: { projectId },
      query: { workspaceId },
    }),
    "Unable to load project.",
  );

export const createOwnerProject = (command: ProjectCommand) =>
  expectJson(apiClient.api.admin.projects.$post({ json: command }), "Unable to create project.");

export const updateOwnerProject = (projectId: string, command: ProjectUpdateCommand) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].$patch({ param: { projectId }, json: command }),
    "Unable to update project.",
  );

export const transitionOwnerProject = (
  workspaceId: string,
  projectId: string,
  action: "activate" | "deliver" | "complete",
) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"][":action"].$post({
      param: { projectId, action },
      json: { workspaceId },
    }),
    "Unable to update project.",
  );

export const ownerMilestones = (workspaceId: string, projectId: string) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].milestones.$get({
      param: { projectId },
      query: { workspaceId },
    }),
    "Unable to load milestones.",
  );

export const createOwnerMilestone = (projectId: string, command: MilestoneCommand) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].milestones.$post({
      param: { projectId },
      json: command,
    }),
    "Unable to create milestone.",
  );

export const updateOwnerMilestone = (
  projectId: string,
  milestoneId: string,
  command: MilestoneCommand,
) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].milestones[":milestoneId"].$patch({
      param: { projectId, milestoneId },
      json: command,
    }),
    "Unable to update milestone.",
  );

export const transitionOwnerMilestone = (
  workspaceId: string,
  projectId: string,
  milestoneId: string,
  action: "start" | "ready",
) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].milestones[":milestoneId"][":action"].$post({
      param: { projectId, milestoneId, action },
      json: { workspaceId },
    }),
    "Unable to update milestone.",
  );

export const ownerComments = (workspaceId: string, projectId: string) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].comments.$get({
      param: { projectId },
      query: { workspaceId },
    }),
    "Unable to load feedback.",
  );

export const addOwnerComment = (workspaceId: string, projectId: string, command: FeedbackCommand) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].comments.$post({
      param: { projectId },
      json: { ...command, workspaceId },
    }),
    "Unable to add feedback.",
  );

export const updateOwnerComment = (
  workspaceId: string,
  projectId: string,
  commentId: string,
  content: string,
) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].comments[":commentId"].$patch({
      param: { projectId, commentId },
      json: { content, workspaceId },
    }),
    "Unable to edit this comment.",
  );

export const deleteOwnerComment = (workspaceId: string, projectId: string, commentId: string) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].comments[":commentId"].$delete({
      param: { projectId, commentId },
      query: { workspaceId },
    }),
    "Unable to delete this comment.",
  );

export const ownerActivity = (workspaceId: string, projectId: string, cursor?: string) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].activity.$get({
      param: { projectId },
      query: { workspaceId, limit: "20", ...(cursor ? { cursor } : {}) },
    }),
    "Unable to load activity.",
  );

export const ownerFiles = (workspaceId: string, projectId: string, cursor?: string) =>
  expectJson(
    apiClient.api.admin.projects[":projectId"].files.$get({
      param: { projectId },
      query: { workspaceId, limit: "20", ...(cursor ? { cursor } : {}) },
    }),
    "Unable to load files.",
  );
