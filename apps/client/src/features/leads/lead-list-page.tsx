import { Badge, Button, EmptyState } from "@clientflow/ui";
import { useState } from "react";
import { Link } from "react-router";
import { useSession } from "../auth/auth-query";
import { useLeads } from "./lead-query";
import { OwnerGuard } from "./owner-guard";

function Content() {
  const session = useSession();
  const workspaceId = session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const cursor = cursors.at(-1);
  const leads = useLeads(workspaceId, cursor);
  if (leads.isPending) return <p role="status">Loading leads…</p>;
  if (leads.isError)
    return (
      <div role="alert">
        <p>{leads.error.message}</p>
        <Button onClick={() => leads.refetch()}>Try again</Button>
      </div>
    );
  if (!leads.data.items.length && cursors.length === 1)
    return (
      <EmptyState title="No leads yet" description="New project inquiries will appear here." />
    );
  return (
    <section className="admin-stack">
      <div>
        <p className="eyebrow">Owner console</p>
        <h1>Leads</h1>
      </div>
      {!leads.data.items.length ? (
        <p>No more leads on this page.</p>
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
      <nav className="pagination" aria-label="Lead pages">
        <Button
          variant="outline"
          disabled={cursors.length === 1}
          onClick={() => setCursors((value) => value.slice(0, -1))}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={!leads.data.nextCursor}
          onClick={() =>
            leads.data.nextCursor &&
            setCursors((value) => [...value, leads.data.nextCursor ?? undefined])
          }
        >
          Next
        </Button>
      </nav>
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
