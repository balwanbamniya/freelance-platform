import { createApiClient } from "@clientflow/api/contract";

const localApiUrl = "http://127.0.0.1:8787";

export function apiBaseUrl() {
  const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

  if (configuredApiUrl) {
    return configuredApiUrl.replace(/\/+$/, "");
  }

  if (import.meta.env.DEV) {
    return localApiUrl;
  }

  throw new Error("VITE_API_URL must be configured for production builds");
}

export const apiClient = createApiClient(apiBaseUrl(), {
  init: {
    credentials: "include",
  },
});
