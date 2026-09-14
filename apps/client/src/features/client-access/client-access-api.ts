import { apiClient } from "../../lib/api-client";

type ErrorBody = { error?: { message?: string } };

async function failure(response: { json(): Promise<unknown> }) {
  try {
    return new Error(
      ((await response.json()) as ErrorBody).error?.message ?? "Unable to provision access.",
    );
  } catch {
    return new Error("Unable to provision access.");
  }
}

export type ClientAccessCommand = {
  clientId: string;
  email: string;
  name: string;
  projectId: string;
  workspaceId: string;
};

export async function provisionClientAccess(command: ClientAccessCommand) {
  const response = await apiClient.api.admin["client-access"].$post({ json: command });
  if (!response.ok) throw await failure(response);
  return response.json();
}
