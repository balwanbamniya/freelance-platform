import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";

export type ClientAccessCommand = {
  clientId: string;
  email: string;
  name: string;
  projectId: string;
  workspaceId: string;
};

export async function provisionClientAccess(command: ClientAccessCommand) {
  return expectJson(
    apiClient.api.admin["client-access"].$post({ json: command }),
    "Unable to provision access.",
  );
}
