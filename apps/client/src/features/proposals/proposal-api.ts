import type { ProposalCreateCommand, ProposalUpdateCommand } from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";

export const proposalKeys = {
  all: (workspaceId: string) => ["owner", workspaceId, "proposals"] as const,
  list: (workspaceId: string) => [...proposalKeys.all(workspaceId), "list"] as const,
  detail: (workspaceId: string, proposalId: string) =>
    [...proposalKeys.all(workspaceId), "detail", proposalId] as const,
};

export const listProposals = (workspaceId: string) =>
  expectJson(
    apiClient.api.admin.proposals.$get({ query: { workspaceId, limit: "20" } }),
    "Unable to load proposals.",
  );

export const getProposal = (workspaceId: string, proposalId: string) =>
  expectJson(
    apiClient.api.admin.proposals[":proposalId"].$get({
      param: { proposalId },
      query: { workspaceId },
    }),
    "Unable to load this proposal.",
  );

export const createProposal = (command: ProposalCreateCommand) =>
  expectJson(apiClient.api.admin.proposals.$post({ json: command }), "Unable to create proposal.");

export const updateProposal = (proposalId: string, command: ProposalUpdateCommand) =>
  expectJson(
    apiClient.api.admin.proposals[":proposalId"].$patch({ param: { proposalId }, json: command }),
    "Unable to save proposal.",
  );
