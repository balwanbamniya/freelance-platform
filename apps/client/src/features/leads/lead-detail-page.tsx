import { Badge, Button } from "@clientflow/ui";
import type { LeadStatus } from "@clientflow/validators";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { useSession } from "../auth/auth-query";
import { ownerKeys } from "../operations/owner-api";
import { changeLeadStatus, leadActivity } from "./lead-api";
import { leadKeys, useLead } from "./lead-query";
import { OwnerGuard } from "./owner-guard";

const labels: Record<LeadStatus, string> = {
  INQUIRY: "Inquiry",
  QUALIFIED: "Qualify",
  DISCOVERY: "Start discovery",
  PROPOSAL_SENT: "Proposal sent",
  DECLINED: "Declined",
  DISQUALIFIED: "Disqualify",
  LOST: "Mark lost",
};
function Content() {
  const { leadId = "" } = useParams();
  const session = useSession();
  const queryClient = useQueryClient();
  const workspaceId = session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
  const lead = useLead(workspaceId, leadId);
  const activity = useInfiniteQuery({
    queryKey: [...leadKeys.detail(workspaceId, leadId), "activity"],
    queryFn: ({ pageParam }) => leadActivity(workspaceId, leadId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(workspaceId && leadId),
  });
  const mutation = useMutation({
    mutationFn: (status: LeadStatus) => changeLeadStatus(workspaceId, leadId, status),
    onSuccess: async (data) => {
      queryClient.setQueryData(leadKeys.detail(workspaceId, leadId), data);
      await queryClient.invalidateQueries({ queryKey: [...leadKeys.all(workspaceId), "list"] });
      await queryClient.invalidateQueries({ queryKey: ownerKeys.summary(workspaceId) });
      await queryClient.invalidateQueries({
        queryKey: [...leadKeys.detail(workspaceId, leadId), "activity"],
      });
    },
  });
  if (lead.isPending) return <p role="status">Loading lead…</p>;
  if (lead.isError)
    return (
      <div role="alert">
        <p>{lead.error.message}</p>
        <Button onClick={() => lead.refetch()}>Try again</Button>
      </div>
    );
  const item = lead.data;
  return (
    <article className="admin-stack">
      <Link to="/admin/leads">← All leads</Link>
      <header>
        <p className="eyebrow">Lead detail</p>
        <h1>{item.contactName}</h1>
        <Badge>{item.status}</Badge>
        <p>
          {item.contactEmail}
          {item.company ? ` · ${item.company}` : ""}
        </p>
      </header>
      <section className="detail-card">
        <h2>Qualification score</h2>
        <p>
          <strong>
            {item.score.points}/10 · {item.score.complexity}
          </strong>{" "}
          · {item.score.suggestedEngagement}
        </p>
        <ul>
          {item.score.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </section>
      <section className="detail-card">
        <h2>Project brief</h2>
        <p>{item.brief.projectSummary}</p>
        <dl>
          <dt>Project type</dt>
          <dd>{item.projectType}</dd>
          <dt>Budget</dt>
          <dd>{item.budgetRange}</dd>
          <dt>Timeline</dt>
          <dd>{item.timeline}</dd>
          <dt>Requirements</dt>
          <dd>{item.brief.requirements.join(", ")}</dd>
          <dt>Integrations</dt>
          <dd>{item.brief.integrations.join(", ") || "None"}</dd>
          <dt>Design</dt>
          <dd>{item.brief.designReadiness}</dd>
        </dl>
      </section>
      <section className="detail-card">
        <h2>Next action</h2>
        {item.allowedNextStatuses.length ? (
          <div className="actions">
            {item.allowedNextStatuses.map((status) => (
              <Button
                key={status}
                variant={status === "DISQUALIFIED" || status === "LOST" ? "outline" : "default"}
                disabled={mutation.isPending}
                onClick={() => mutation.mutate(status)}
              >
                {mutation.isPending ? "Updating…" : labels[status]}
              </Button>
            ))}
          </div>
        ) : (
          <p>This lead is in a terminal state.</p>
        )}
        {mutation.isSuccess ? <p role="status">Lead status updated.</p> : null}
        {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
      </section>
      <section className="detail-card">
        <h2>Activity</h2>
        <ol className="activity-list">
          {activity.data?.pages
            .flatMap((page) => page.items)
            .map((event) => (
              <li key={event.id}>
                <strong>{event.eventType.replaceAll("_", " ")}</strong>
                <time dateTime={new Date(event.createdAt).toISOString()}>
                  {new Date(event.createdAt).toLocaleString()}
                </time>
              </li>
            ))}
        </ol>
        {activity.isError ? <p role="alert">Unable to load activity.</p> : null}
        {activity.hasNextPage ? (
          <Button disabled={activity.isFetchingNextPage} onClick={() => activity.fetchNextPage()}>
            More activity
          </Button>
        ) : null}
      </section>
    </article>
  );
}
export function LeadDetailPage() {
  return (
    <OwnerGuard>
      <Content />
    </OwnerGuard>
  );
}
