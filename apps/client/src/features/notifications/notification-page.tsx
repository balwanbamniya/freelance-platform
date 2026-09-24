import { Button, Card, CardContent, CardHeader, CardTitle } from "@clientflow/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { useSession } from "../auth/auth-query";
import { OwnerGuard } from "../leads/owner-guard";
import { listNotifications, retryNotification } from "./notification-api";

const notificationKey = (workspaceId: string) => ["owner", workspaceId, "notifications"] as const;

function time(value: unknown) {
  return typeof value === "number" ? new Date(value).toLocaleString() : "Not yet";
}

export function NotificationPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const workspaceId = session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
  const deliveries = useQuery({
    queryKey: notificationKey(workspaceId),
    queryFn: () => listNotifications(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const retry = useMutation({
    mutationFn: (id: string) => retryNotification(workspaceId, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationKey(workspaceId) });
    },
  });

  return (
    <OwnerGuard>
      <section className="admin-stack">
        <p className="eyebrow">Owner console</p>
        <h1>Notification deliveries</h1>
        <p>
          Diagnose workflow email failures and retry delivery without repeating business actions.
        </p>
        <Link to="/admin">Back to owner console</Link>
        {deliveries.isPending ? <p role="status">Loading notification deliveries…</p> : null}
        {deliveries.isError ? <p role="alert">{deliveries.error.message}</p> : null}
        {retry.isError ? <p role="alert">{retry.error.message}</p> : null}
        {deliveries.data?.length === 0 ? <p>No notification deliveries yet.</p> : null}
        {deliveries.data?.map((delivery) => (
          <Card key={String(delivery.id)}>
            <CardHeader>
              <CardTitle>{String(delivery.template).replaceAll("_", " ")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p>
                <strong>{String(delivery.state)}</strong> · {String(delivery.recipientEmail)}
              </p>
              <p>
                Attempts: {String(delivery.attemptCount)} · Last attempt:{" "}
                {time(delivery.lastAttemptAt)}
              </p>
              {delivery.failureCode ? <p>Diagnosis: {String(delivery.failureCode)}</p> : null}
              <p>Created: {time(delivery.createdAt)}</p>
              <a href={String(delivery.resourcePath)}>Open related record</a>
              {delivery.state === "FAILED" || delivery.state === "SENDING" ? (
                <Button
                  disabled={retry.isPending}
                  onClick={() => retry.mutate(String(delivery.id))}
                >
                  {retry.isPending ? "Retrying…" : "Retry delivery"}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </section>
    </OwnerGuard>
  );
}
