import { Button } from "@clientflow/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { RouteGuard } from "../leads/owner-guard";
import { logout } from "./auth-api";
import { sessionQueryKey, useSession } from "./auth-query";

export function AccountPage() {
  return (
    <RouteGuard>
      <AccountDetails />
    </RouteGuard>
  );
}

function AccountDetails() {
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
    <section className="auth-card" aria-labelledby="account-title">
      <p className="eyebrow">Your account</p>
      <h1 id="account-title">Signed in to ClientFlow</h1>
      <p>
        Signed in as <strong>{session.data.user.email}</strong>
      </p>
      {session.data.kind === "CLIENT" ? (
        <p>You have access to {session.data.clientProjects.length} assigned project(s).</p>
      ) : (
        <p>You are signed in as an owner.</p>
      )}
      {signOut.error ? (
        <p className="form-error" role="alert">
          {signOut.error.message}
        </p>
      ) : null}
      <Button disabled={signOut.isPending} onClick={() => signOut.mutate()} variant="outline">
        {signOut.isPending ? "Signing out…" : "Sign out"}
      </Button>
    </section>
  );
}
