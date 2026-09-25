import { QueryClient } from "@tanstack/react-query";
import { isClientError } from "../lib/api-response";

export const queryClient = new QueryClient({
  defaultOptions: {
    // 4xx responses are deterministic; retrying them only delays the error screen.
    queries: { retry: (failureCount, error) => failureCount < 2 && !isClientError(error) },
  },
});
