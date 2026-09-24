import { Button } from "@clientflow/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { NavLink, useNavigate } from "react-router";
import { logout } from "../features/auth/auth-api";
import { sessionQueryKey, useSession } from "../features/auth/auth-query";

function linkClassName({ isActive }: { isActive: boolean }) {
  return isActive ? "main-nav-link main-nav-link-active" : "main-nav-link";
}

/**
 * Role-aware primary navigation, rendered only for an authenticated session.
 * Unauthenticated routes (/login, /auth/verify) and the pending/error session
 * states are handled by each page's own guard, so this renders nothing then.
 */
export function MainNav() {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.setQueryData(sessionQueryKey, { authenticated: false });
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      navigate("/login", { replace: true });
    },
  });

  if (!session.data?.authenticated) return null;

  return (
    <nav aria-label="Primary" className="main-nav">
      {session.data.kind === "CLIENT" ? (
        <>
          <NavLink className={linkClassName} to="/dashboard">
            Dashboard
          </NavLink>
          <NavLink className={linkClassName} to="/projects">
            Projects
          </NavLink>
        </>
      ) : (
        <>
          <NavLink className={linkClassName} to="/admin/leads">
            Leads
          </NavLink>
          <NavLink className={linkClassName} to="/admin/proposals">
            Proposals
          </NavLink>
          <NavLink className={linkClassName} to="/admin/clients">
            Clients
          </NavLink>
          <NavLink className={linkClassName} to="/admin/projects">
            Projects
          </NavLink>
        </>
      )}
      <NavLink className={linkClassName} to="/account">
        Account
      </NavLink>
      <Button
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
        size="small"
        variant="outline"
      >
        {signOut.isPending ? "Signing out…" : "Sign out"}
      </Button>
      {signOut.isError ? <p role="alert">{signOut.error.message}</p> : null}
    </nav>
  );
}
