import { useQuery } from "@tanstack/react-query";
import { getSession } from "./auth-api";

export const sessionQueryKey = ["auth", "session"] as const;

export function useSession() {
  return useQuery({
    queryFn: getSession,
    queryKey: sessionQueryKey,
    retry: false,
    staleTime: 30_000,
  });
}

/** The owner's current workspace id, or "" before the session resolves. */
export function useWorkspaceId() {
  const session = useSession();
  return session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
}
