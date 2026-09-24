import { Badge, Button, EmptyState, Skeleton } from "@clientflow/ui";
import { leadCollectionStatuses } from "@clientflow/validators";
import { Link } from "react-router";
import { useSession } from "../auth/auth-query";
import {
  CollectionFiltersForm,
  CollectionPages,
  useCollectionControls,
} from "../owner-discovery/collection-controls";
import { useLeads } from "./lead-query";
import { OwnerGuard } from "./owner-guard";

function Content() {
  const session = useSession();
  const workspaceId = session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
  const controls = useCollectionControls();
  const leads = useLeads(workspaceId, controls.cursor, controls.filters);
  if (leads.isPending)
    return (
      <div aria-busy="true">
        <p className="sr-only" role="status">
          Loading leads…
        </p>
        <ul aria-hidden="true" className="lead-list">
          {[0, 1, 2].map((key) => (
            <li className="detail-card" key={key}>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </li>
          ))}
        </ul>
      </div>
    );
  if (leads.isError)
    return (
      <div role="alert">
        <p>{leads.error.message}</p>
        <Button onClick={() => leads.refetch()}>Try again</Button>
      </div>
    );
  return (
    <section className="admin-stack">
      <div>
        <p className="eyebrow">Owner console</p>
        <h1>Leads</h1>
      </div>
      <CollectionFiltersForm
        filters={controls.filters}
        onApply={controls.apply}
        statuses={leadCollectionStatuses}
        label="Leads"
      />
      {!leads.data.items.length ? (
        controls.page === 1 ? (
          <EmptyState
            title={Object.keys(controls.filters).length ? "No matching leads" : "No leads yet"}
            description="Try different filters or wait for a new inquiry."
          />
        ) : (
          <p>No more leads on this page.</p>
        )
      ) : (
        <ul className="lead-list">
          {leads.data.items.map((lead) => (
            <li key={lead.id}>
              <Link to={`/admin/leads/${lead.id}`}>
                <span>
                  <strong>{lead.contactName}</strong>
                  {lead.company ? ` · ${lead.company}` : ""}
                </span>
                <span>
                  {lead.projectType} · {lead.score.complexity} complexity
                </span>
                <Badge>{lead.status}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CollectionPages
        label="Lead"
        page={controls.page}
        nextCursor={leads.data.nextCursor}
        previous={controls.previous}
        next={controls.next}
      />
    </section>
  );
}
export function LeadListPage() {
  return (
    <OwnerGuard>
      <Content />
    </OwnerGuard>
  );
}
