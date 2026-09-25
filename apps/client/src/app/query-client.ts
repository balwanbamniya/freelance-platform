import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { sessionQueryKey } from "../features/auth/auth-query";
import { ApiError, isClientError } from "../lib/api-response";

/** A 401 anywhere means the session ended; refresh it so route guards redirect to sign-in. */
function refreshSessionOnUnauthorized(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
  }
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (query.queryKey !== sessionQueryKey) refreshSessionOnUnauthorized(error);
    },
  }),
  mutationCache: new MutationCache({ onError: refreshSessionOnUnauthorized }),
  defaultOptions: {
    // 4xx responses are deterministic; retrying them only delays the error screen.
    queries: {
      refetchOnWindowFocus: true,
      retry: (failureCount, error) => failureCount < 2 && !isClientError(error),
      staleTime: 10_000,
    },
  },
});
