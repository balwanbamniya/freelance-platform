import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@clientflow/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { livePolling } from "../../lib/live-polling";
import { useWorkspaceId } from "../auth/auth-query";
import { OwnerGuard } from "../leads/owner-guard";
import { listNotifications, retryNotification } from "./notification-api";

const notificationKey = (workspaceId: string) => ["owner", workspaceId, "notifications"] as const;

type Delivery = Awaited<ReturnType<typeof listNotifications>>[number];

export const templateLabels: Record<Delivery["template"], { title: string; audience: string }> = {
  INQUIRY_CREATED: { title: "New inquiry alert", audience: "To you" },
  PROPOSAL_READY: { title: "Proposal link sent", audience: "To prospect" },
  PROPOSAL_ACCEPTED: { title: "Proposal accepted alert", audience: "To you" },
  MILESTONE_READY: { title: "Milestone ready for review", audience: "To client" },
  FILE_UPLOADED: { title: "File uploaded", audience: "To other party" },
  COMMENT_CREATED: { title: "New feedback", audience: "To other party" },
  PROJECT_COMPLETED: { title: "Project completed", audience: "To client" },
  CLIENT_ACCESS_INVITE: { title: "Client portal invitation", audience: "To client" },
};

const stateVariant = {
  SENT: "success",
  FAILED: "danger",
  SENDING: "warning",
  PENDING: "default",
} as const;

const failureMessages: Record<string, string> = {
  EMAIL_DELIVERY_FAILED: "The email provider rejected or timed out the message.",
  ILLEGAL_PROPOSAL_TRANSITION: "The proposal is no longer open, so no new link was sent.",
  CLIENT_ACCESS_REVOKED: "The client no longer has project access, so no invitation was sent.",
};

function time(value: number | null) {
  return value ? new Date(value).toLocaleString() : "Not yet";
}

type RetryOutcome = Awaited<ReturnType<typeof retryNotification>>;

function outcomeMessage(outcome: RetryOutcome) {
  if (outcome.state === "SENT") return "Delivered.";
  if (outcome.state === "PENDING_RETRY")
    return "Already being sent — check back in a few minutes before retrying.";
  return (
    ("message" in outcome && outcome.message) ||
    failureMessages[outcome.failureCode] ||
    "Delivery failed again."
  );
}

export function NotificationPage() {
  const queryClient = useQueryClient();
  const workspaceId = useWorkspaceId();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});
  const deliveries = useQuery({
    queryKey: notificationKey(workspaceId),
    queryFn: () => listNotifications(workspaceId),
    enabled: Boolean(workspaceId),
    ...livePolling,
  });
  const retry = useMutation({
    mutationFn: (id: string) => retryNotification(workspaceId, id),
    onMutate: (id) => {
      setPending((current) => new Set(current).add(id));
      setOutcomes(({ [id]: _previous, ...rest }) => rest);
    },
    onSuccess: (outcome, id) =>
      setOutcomes((current) => ({ ...current, [id]: outcomeMessage(outcome) })),
    onError: (error, id) => setOutcomes((current) => ({ ...current, [id]: error.message })),
    onSettled: async (_data, _error, id) => {
      setPending((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: notificationKey(workspaceId) });
    },
  });

  return (
    <OwnerGuard>
      <section className="admin-stack">
        <h1>Notification deliveries</h1>
        <p>
          Every workflow email, including proposal links and client invitations. Retrying a proposal
          or invitation sends a fresh secure link; earlier links stop working.
        </p>
        <Link to="/admin">Back to owner console</Link>
        {deliveries.isPending ? <p role="status">Loading notification deliveries…</p> : null}
        {deliveries.isError ? <p role="alert">{deliveries.error.message}</p> : null}
        {deliveries.data?.length === 0 ? <p>No notification deliveries yet.</p> : null}
        {deliveries.data?.map((delivery) => {
          const label = templateLabels[delivery.template] ?? {
            title: String(delivery.template).replaceAll("_", " "),
            audience: "",
          };
          const busy = pending.has(delivery.id);
          return (
            <Card key={delivery.id}>
              <CardHeader>
                <CardTitle>{label.title}</CardTitle>
              </CardHeader>
              <CardContent className="admin-stack">
                <p className="comment-meta">
                  <Badge variant={stateVariant[delivery.state]}>{delivery.state}</Badge>
                  {label.audience ? <span>{label.audience}</span> : null}
                  <span>{delivery.recipientEmail}</span>
                </p>
                <p>
                  Attempts: {delivery.attemptCount} · Last attempt: {time(delivery.lastAttemptAt)}
                </p>
                {delivery.failureCode ? (
                  <p>Diagnosis: {failureMessages[delivery.failureCode] ?? delivery.failureCode}</p>
                ) : null}
                <p>Created: {time(delivery.createdAt)}</p>
                <a href={delivery.resourcePath}>Open related record</a>
                {delivery.state === "FAILED" || delivery.state === "SENDING" ? (
                  <Button disabled={busy} onClick={() => retry.mutate(delivery.id)}>
                    {busy ? "Retrying…" : "Retry delivery"}
                  </Button>
                ) : null}
                {outcomes[delivery.id] ? <p role="status">{outcomes[delivery.id]}</p> : null}
              </CardContent>
            </Card>
          );
        })}
      </section>
    </OwnerGuard>
  );
}
