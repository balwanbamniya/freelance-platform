import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";

const proposal = apiClient.api.public.proposals[":token"];

export const getPublicProposal = (token: string) =>
  expectJson(proposal.$get({ param: { token } }), "Unable to load this proposal.");

export type PublicProposal = Awaited<ReturnType<typeof getPublicProposal>>;

export const requestChanges = (token: string, note: string, turnstileToken: string) =>
  expectJson(
    proposal["request-changes"].$post({ param: { token }, json: { note, turnstileToken } }),
    "Unable to request changes.",
  );
export const declineProposal = (token: string, turnstileToken: string) =>
  expectJson(
    proposal.decline.$post({ param: { token }, json: { turnstileToken } }),
    "Unable to decline this proposal.",
  );
export const acceptProposal = (token: string, turnstileToken: string) =>
  expectJson(
    proposal.accept.$post({ param: { token }, json: { turnstileToken } }),
    "Unable to accept this proposal.",
  );
