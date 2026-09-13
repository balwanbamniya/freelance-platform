import { Navigate } from "react-router";
import { useSession } from "../auth/auth-query";

export function OwnerGuard({ children }: { children: React.ReactNode }) {
  const session = useSession();
  if (session.isPending) return <p role="status">Checking your secure session…</p>;
  if (session.isError) return <p role="alert">{session.error.message}</p>;
  if (!session.data?.authenticated || session.data.kind !== "OWNER")
    return <Navigate replace to="/login" />;
  return children;
}
