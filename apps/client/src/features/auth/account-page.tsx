import { RouteGuard } from "../leads/owner-guard";
import { useSession } from "./auth-query";

export function AccountPage() {
  return (
    <RouteGuard>
      <AccountDetails />
    </RouteGuard>
  );
}

function AccountDetails() {
  const session = useSession();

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
      <p>Use “Sign out” in the navigation above to end your session.</p>
    </section>
  );
}
