import type {
  ProposalCreateCommand,
  ProposalStatus,
  ProposalUpdateCommand,
} from "@clientflow/validators";
import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";
import type { OwnerFilters } from "../owner-discovery/collection-controls";

export const proposalKeys = {
  all: (workspaceId: string) => ["owner", workspaceId, "proposals"] as const,
  lists: (workspaceId: string) => [...proposalKeys.all(workspaceId), "list"] as const,
  list: (workspaceId: string, filters: OwnerFilters = {}, cursor?: string) =>
    [...proposalKeys.all(workspaceId), "list", filters, cursor ?? "first"] as const,
  detail: (workspaceId: string, proposalId: string) =>
    [...proposalKeys.all(workspaceId), "detail", proposalId] as const,
};

export const listProposals = (workspaceId: string, filters: OwnerFilters = {}, cursor?: string) => {
  const { status, ...rest } = filters;
  return expectJson(
    apiClient.api.admin.proposals.$get({
      query: {
        workspaceId,
        limit: "20",
        ...rest,
        ...(status ? { status: status as ProposalStatus } : {}),
        ...(cursor ? { cursor } : {}),
      },
    }),
    "Unable to load proposals.",
  );
};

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

export const sendProposal = (proposalId: string, workspaceId: string) =>
  expectJson(
    apiClient.api.admin.proposals[":proposalId"].send.$post({
      param: { proposalId },
      json: { workspaceId },
    }),
    "Unable to send proposal.",
  );
export const resendProposal = (proposalId: string, workspaceId: string) =>
  expectJson(
    apiClient.api.admin.proposals[":proposalId"].resend.$post({
      param: { proposalId },
      json: { workspaceId },
    }),
    "Unable to resend proposal.",
  );
export const revokeProposal = (proposalId: string, workspaceId: string) =>
  expectJson(
    apiClient.api.admin.proposals[":proposalId"].revoke.$post({
      param: { proposalId },
      json: { workspaceId },
    }),
    "Unable to revoke proposal.",
  );
export const reissueProposal = (proposalId: string, workspaceId: string) =>
  expectJson(
    apiClient.api.admin.proposals[":proposalId"].reissue.$post({
      param: { proposalId },
      json: { workspaceId },
    }),
    "Unable to reissue proposal.",
  );
