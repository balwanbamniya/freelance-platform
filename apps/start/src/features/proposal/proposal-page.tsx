import { Button, Skeleton, Textarea } from "@clientflow/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { TurnstileWidget } from "../inquiry/turnstile-widget";
import { acceptProposal, declineProposal, getPublicProposal, requestChanges } from "./proposal-api";

function ActionError({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="text-sm font-medium text-destructive" role="alert">
      {error.message}
    </p>
  );
}

function Money({ amountMinor, currency }: { amountMinor: number; currency: string }) {
  const format = new Intl.NumberFormat(undefined, { style: "currency", currency });
  // Minor units follow the currency's own precision (JPY has 0 decimals, KWD has 3).
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return (
    <p className="text-xl font-semibold text-foreground">
      {format.format(amountMinor / 10 ** digits)}
    </p>
  );
}

function Outcome({ title, message }: { title: string; message: string }) {
  return (
    <section className="max-w-2xl space-y-3 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{title}</h1>
      <p className="text-lg leading-8 text-muted-foreground" role="status">
        {message}
      </p>
    </section>
  );
}
export function ProposalPage() {
  const { token = "" } = useParams();
  const proposal = useQuery({
    queryKey: ["public-proposal", token],
    queryFn: () => getPublicProposal(token),
    enabled: Boolean(token),
    // An accepted proposal reads as unavailable afterwards; never refetch it behind the user.
    refetchOnWindowFocus: false,
  });
  const [note, setNote] = useState("");
  const [changesTurnstileToken, setChangesTurnstileToken] = useState<string>();
  const [declineTurnstileToken, setDeclineTurnstileToken] = useState<string>();
  const [changesReset, setChangesReset] = useState(0);
  const [declineReset, setDeclineReset] = useState(0);
  const [declineReady, setDeclineReady] = useState(false);
  const [acceptTurnstileToken, setAcceptTurnstileToken] = useState<string>();
  const [acceptReset, setAcceptReset] = useState(0);
  const changes = useMutation({
    mutationFn: () => requestChanges(token, note, changesTurnstileToken ?? ""),
    onSuccess: () => proposal.refetch(),
    onSettled: () => setChangesReset((value) => value + 1),
  });
  const decline = useMutation({
    mutationFn: () => declineProposal(token, declineTurnstileToken ?? ""),
    onSuccess: () => proposal.refetch(),
    onSettled: () => setDeclineReset((value) => value + 1),
  });
  const accept = useMutation({
    mutationFn: () => acceptProposal(token, acceptTurnstileToken ?? ""),
    onSettled: () => setAcceptReset((value) => value + 1),
  });
  if (proposal.isPending)
    return (
      <div aria-busy="true" className="max-w-2xl space-y-3 py-10">
        <p className="sr-only" role="status">
          Loading proposal…
        </p>
        <div aria-hidden="true" className="space-y-3">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-7 w-1/3" />
        </div>
      </div>
    );
  if (accept.isSuccess)
    return (
      <Outcome
        title="Proposal accepted"
        message={
          accept.data.onboarding.state === "SENT"
            ? "Your project is ready. Check your email to sign in to your project."
            : "Your project is ready. We could not send your sign-in email yet; the project owner will follow up with access."
        }
      />
    );
  if (proposal.isError || proposal.data.state === "UNAVAILABLE")
    return (
      <Outcome
        title="Proposal unavailable"
        message="This proposal is unavailable or has been replaced."
      />
    );
  if (proposal.data.state !== "ACTIVE") {
    const [title, message] =
      proposal.data.state === "EXPIRED"
        ? ["Proposal expired", "This proposal is no longer available for review."]
        : proposal.data.state === "CHANGES_REQUESTED"
          ? ["Changes requested", "Your request has been sent to the project owner."]
          : ["Proposal declined", "Your response has been recorded."];
    return <Outcome title={title} message={message} />;
  }
  const active = proposal.data;
  const valid = Boolean(changesTurnstileToken && note.trim());
  return (
    <section className="max-w-2xl space-y-8 py-8">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          {active.title}
        </h1>
        <p className="text-lg leading-8 text-muted-foreground">{active.scope}</p>
        <Money amountMinor={active.amountMinor} currency={active.currency} />
        <p className="text-sm text-muted-foreground">
          Valid until {new Date(active.validUntil).toLocaleDateString()}
        </p>
      </div>
      <div className="space-y-2 border-t border-border pt-6">
        <h2 className="text-lg font-semibold text-foreground">Deliverables</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          {active.deliverables.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div className="space-y-2 border-t border-border pt-6">
        <h2 className="text-lg font-semibold text-foreground">Assumptions</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          {active.assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <div className="space-y-2 border-t border-border pt-6">
        <h2 className="text-lg font-semibold text-foreground">Proposed milestones</h2>
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
          {active.milestones.map((item) => (
            <li key={item.position}>
              <strong className="text-foreground">{item.title}</strong>
              {item.description ? ` — ${item.description}` : ""}
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-2 border-t border-border pt-6">
        <h2 className="text-lg font-semibold text-foreground">Terms</h2>
        <div className="space-y-3 text-muted-foreground">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Revisions</h3>
            <p>{active.revisionTerms}</p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Support</h3>
            <p>{active.supportTerms}</p>
          </div>
        </div>
      </div>
      <div className="space-y-3 border-t border-border pt-6">
        <h2 className="text-lg font-semibold text-foreground">Acceptance</h2>
        <p className="text-muted-foreground">
          Accepting creates your project and sends a secure sign-in link.
        </p>
        <TurnstileWidget
          action="proposal_accept"
          onToken={setAcceptTurnstileToken}
          resetSignal={acceptReset}
        />
        <Button
          disabled={!acceptTurnstileToken || accept.isPending}
          onClick={() => accept.mutate()}
        >
          {accept.isPending ? "Accepting…" : "Accept proposal"}
        </Button>
        <ActionError error={accept.error} />
      </div>
      <div className="space-y-3 border-t border-border pt-6">
        <h2 className="text-lg font-semibold text-foreground">Request changes</h2>
        <div className="space-y-1">
          <label className="block text-sm font-medium text-foreground" htmlFor="proposal-note">
            What should change?
          </label>
          <Textarea
            id="proposal-note"
            maxLength={4000}
            onChange={(event) => setNote(event.target.value)}
            required
            value={note}
          />
        </div>
        <div aria-live="polite">
          {note.trim() ? (
            <TurnstileWidget
              action="proposal_request_changes"
              onToken={setChangesTurnstileToken}
              resetSignal={changesReset}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Describe what should change to run the verification check.
            </p>
          )}
        </div>
        <Button disabled={!valid || changes.isPending} onClick={() => changes.mutate()}>
          {changes.isPending ? "Sending…" : "Request changes"}
        </Button>
        <ActionError error={changes.error} />
      </div>
      <div className="space-y-3 border-t border-border pt-6">
        {declineReady ? (
          <>
            <TurnstileWidget
              action="proposal_decline"
              onToken={setDeclineTurnstileToken}
              resetSignal={declineReset}
            />
            <Button
              disabled={!declineTurnstileToken || decline.isPending}
              onClick={() => decline.mutate()}
              variant="outline"
            >
              Decline proposal
            </Button>
          </>
        ) : (
          <Button onClick={() => setDeclineReady(true)} variant="outline">
            Prepare to decline
          </Button>
        )}
        <ActionError error={decline.error} />
      </div>
    </section>
  );
}
