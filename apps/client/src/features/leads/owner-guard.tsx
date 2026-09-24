import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useSession } from "../auth/auth-query";

const CHECKING_SESSION_MESSAGE = "Checking your secure session…";

export type RouteGuardProps = {
  requireKind?: "OWNER" | "CLIENT";
  children: ReactNode;
};

/**
 * Single shared client-side gate for authenticated routes. The API remains the
 * authorization authority; this only avoids rendering a page whose data fetches
 * would be rejected server-side, and redirects unauthenticated/wrong-role
 * visitors to /login with consistent loading/error copy.
 */
export function RouteGuard({ children, requireKind }: RouteGuardProps) {
  const session = useSession();
  if (session.isPending) return <p role="status">{CHECKING_SESSION_MESSAGE}</p>;
  if (session.isError) return <p role="alert">{session.error.message}</p>;
  if (!session.data?.authenticated || (requireKind && session.data.kind !== requireKind))
    return <Navigate replace to="/login" />;
  return children;
}

export function OwnerGuard({ children }: { children: ReactNode }) {
  return <RouteGuard requireKind="OWNER">{children}</RouteGuard>;
}

export function ClientGuard({ children }: { children: ReactNode }) {
  return <RouteGuard requireKind="CLIENT">{children}</RouteGuard>;
}
