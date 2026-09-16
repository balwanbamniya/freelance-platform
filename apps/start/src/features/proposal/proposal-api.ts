import { apiClient } from "../../lib/api-client";

export type PublicProposal =
  | { state: "UNAVAILABLE" | "EXPIRED" | "CHANGES_REQUESTED" | "DECLINED" }
  | {
      state: "ACTIVE";
      title: string;
      scope: string;
      deliverables: string[];
      assumptions: string[];
      timeline: string;
      amountMinor: number;
      currency: string;
      revisionTerms: string;
      supportTerms: string;
      validUntil: number;
      milestones: {
        title: string;
        description: string | null;
        position: number;
        dueDate: number | null;
      }[];
    };

async function json<T>(responsePromise: Promise<{ json(): Promise<unknown>; ok: boolean }>) {
  const response = await responsePromise;
  const body = (await response.json()) as T & { error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? "Unable to load this proposal.");
  return body;
}

export const getPublicProposal = (token: string) =>
  json<PublicProposal>(apiClient.api.public.proposals[":token"].$get({ param: { token } }));
export const requestChanges = (token: string, note: string, turnstileToken: string) =>
  json<{ state: "CHANGES_REQUESTED" }>(
    apiClient.api.public.proposals[":token"]["request-changes"].$post({
      param: { token },
      json: { note, turnstileToken },
    }),
  );
export const declineProposal = (token: string, turnstileToken: string) =>
  json<{ state: "DECLINED" }>(
    apiClient.api.public.proposals[":token"].decline.$post({
      param: { token },
      json: { turnstileToken },
    }),
  );
export const acceptProposal = (token: string, turnstileToken: string) =>
  json<{ state: "CONVERTED"; projectId: string; onboarding: { state: "SENT" | "PENDING_RETRY" } }>(
    apiClient.api.public.proposals[":token"].accept.$post({
      param: { token },
      json: { turnstileToken },
    }),
  );
