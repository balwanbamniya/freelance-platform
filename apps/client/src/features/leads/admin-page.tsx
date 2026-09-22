import { Link } from "react-router";
import { useSession } from "../auth/auth-query";
import { ClientAccessForm } from "../client-access/client-access-form";
import { OwnerGuard } from "./owner-guard";

export function AdminPage() {
  const session = useSession();
  return (
    <OwnerGuard>
      <section className="admin-stack">
        <p className="eyebrow">Owner console</p>
        <h1>Run your client workflow</h1>
        <p>Review incoming work and move promising inquiries into discovery.</p>
        <Link className="primary-link" to="/admin/leads">
          Review leads
        </Link>
        <Link className="primary-link" to="/admin/proposals">
          Prepare proposals
        </Link>
        <Link className="primary-link" to="/admin/notifications">
          Review notification deliveries
        </Link>
        {session.data?.authenticated ? (
          <ClientAccessForm workspaceId={session.data.workspaces[0]?.id ?? ""} />
        ) : null}
      </section>
    </OwnerGuard>
  );
}
