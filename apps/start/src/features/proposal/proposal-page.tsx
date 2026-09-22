import { Button, Textarea } from "@clientflow/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { TurnstileWidget } from "../inquiry/turnstile-widget";
import { acceptProposal, declineProposal, getPublicProposal, requestChanges } from "./proposal-api";

function Money({ amountMinor, currency }: { amountMinor: number; currency: string }) {
  return (
    <p>
      {new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amountMinor / 100)}
    </p>
  );
}
export function ProposalPage() {
  const { token = "" } = useParams();
  const proposal = useQuery({
    queryKey: ["public-proposal", token],
    queryFn: () => getPublicProposal(token),
    enabled: Boolean(token),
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
  if (proposal.isPending) return <p role="status">Loading proposal…</p>;
  if (proposal.isError || proposal.data.state === "UNAVAILABLE")
    return (
      <section>
        <h1>Proposal unavailable</h1>
        <p>This proposal is unavailable or has been replaced.</p>
      </section>
    );
  if (proposal.data.state !== "ACTIVE") {
    const copy =
      proposal.data.state === "EXPIRED"
        ? ["Proposal expired", "This proposal is no longer available for review."]
        : proposal.data.state === "CHANGES_REQUESTED"
          ? ["Changes requested", "Your request has been sent to the project owner."]
          : ["Proposal declined", "Your response has been recorded."];
    return (
      <section>
        <h1>{copy[0]}</h1>
        <p>{copy[1]}</p>
      </section>
    );
  }
  const active = proposal.data;
  const valid = Boolean(changesTurnstileToken && note.trim());
  return (
    <section className="admin-stack">
      <h1>{active.title}</h1>
      <p>{active.scope}</p>
      <Money amountMinor={active.amountMinor} currency={active.currency} />
      <p>Valid until {new Date(active.validUntil).toLocaleDateString()}</p>
      <h2>Deliverables</h2>
      <ul>
        {active.deliverables.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h2>Assumptions</h2>
      <ul>
        {active.assumptions.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h2>Proposed milestones</h2>
      <ol>
        {active.milestones.map((item) => (
          <li key={item.position}>
            <strong>{item.title}</strong>
            {item.description ? ` — ${item.description}` : ""}
          </li>
        ))}
      </ol>
      <h2>Acceptance</h2>
      {accept.isSuccess ? (
        <p role="status">Your proposal is accepted. Check your email to sign in to your project.</p>
      ) : (
        <>
          <p>Accepting creates your project and sends a secure sign-in link.</p>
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
        </>
      )}
      <h2>Request changes</h2>
      <label htmlFor="proposal-note">What should change?</label>
      <Textarea
        id="proposal-note"
        maxLength={4000}
        onChange={(event) => setNote(event.target.value)}
        required
        value={note}
      />
      {note.trim() ? (
        <TurnstileWidget
          action="proposal_request_changes"
          onToken={setChangesTurnstileToken}
          resetSignal={changesReset}
        />
      ) : null}
      <Button disabled={!valid || changes.isPending} onClick={() => changes.mutate()}>
        {changes.isPending ? "Sending…" : "Request changes"}
      </Button>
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
      {changes.error || decline.error || accept.error ? (
        <p role="alert">{(changes.error ?? decline.error ?? accept.error)?.message}</p>
      ) : null}
    </section>
  );
}
