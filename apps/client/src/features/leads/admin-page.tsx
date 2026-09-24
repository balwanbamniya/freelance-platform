import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { useSession } from "../auth/auth-query";
import { ClientAccessForm } from "../client-access/client-access-form";
import { ownerKeys, ownerSummary } from "../operations/owner-api";
import { OwnerGuard } from "./owner-guard";

export function AdminPage() {
  const session = useSession();
  const workspaceId = session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
  const summary = useQuery({
    queryKey: ownerKeys.summary(workspaceId),
    queryFn: () => ownerSummary(workspaceId),
    enabled: Boolean(workspaceId),
  });
  return (
    <OwnerGuard>
      <section className="admin-stack">
        <p className="eyebrow">Owner console</p>
        <h1>Run your client workflow</h1>
        <p>Review incoming work and move promising inquiries into discovery.</p>
        <section className="detail-card" aria-label="Owner summary">
          <h2>At a glance</h2>
          {summary.isPending ? (
            <p role="status">Loading summary…</p>
          ) : summary.isError ? (
            <p role="alert">Unable to load summary.</p>
          ) : (
            <>
              <p>
                Lead conversion: {summary.data.conversion.converted} of{" "}
                {summary.data.conversion.total} inquiries ({summary.data.conversion.percent}%)
              </p>
              <p>Active projects: {summary.data.activeProjects}</p>
              <p>Milestones awaiting review: {summary.data.pendingMilestoneReviews}</p>
              <h3>Lead pipeline</h3>
              <ul>
                {Object.entries(summary.data.leadStatuses).map(([status, count]) => (
                  <li key={status}>
                    {status.replaceAll("_", " ")}: {count}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <Link className="primary-link" to="/admin/leads">
          Review leads
        </Link>
        <Link className="primary-link" to="/admin/proposals">
          Prepare proposals
        </Link>
        <Link className="primary-link" to="/admin/clients">
          Manage clients
        </Link>
        <Link className="primary-link" to="/admin/projects">
          Manage projects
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
