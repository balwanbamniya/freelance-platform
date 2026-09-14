import { Button } from "@clientflow/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate } from "react-router";
import { logout } from "../auth/auth-api";
import { sessionQueryKey, useSession } from "../auth/auth-query";

export function HomePage() {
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

  if (session.isPending) {
    return <p role="status">Checking your secure session…</p>;
  }

  if (session.isError) {
    return <p role="alert">{session.error.message}</p>;
  }

  if (!session.data?.authenticated) {
    return <Navigate replace to="/login" />;
  }
  if (session.data.kind === "CLIENT") return <Navigate replace to="/dashboard" />;

  return (
    <section className="auth-card" aria-labelledby="access-title">
      <p className="eyebrow">Owner access</p>
      <h1 id="access-title">You are securely signed in</h1>
      <p>
        Signed in as <strong>{session.data.user.email}</strong>
      </p>
      <p>
        Workspace: <strong>{session.data.workspaces[0]?.name}</strong>
      </p>
      <Link to="/admin">Open owner console</Link>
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
