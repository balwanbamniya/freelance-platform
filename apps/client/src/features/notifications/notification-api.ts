import { apiClient } from "../../lib/api-client";
import { expectJson } from "../../lib/api-response";

export const listNotifications = (workspaceId: string) =>
  expectJson(
    apiClient.api.admin.notifications.$get({ query: { workspaceId } }),
    "Unable to load notification deliveries.",
  );

export const retryNotification = (workspaceId: string, id: string) =>
  expectJson(
    apiClient.api.admin.notifications[":id"].retry.$post({
      param: { id },
      query: { workspaceId },
    }),
    "Unable to retry notification delivery.",
  );
