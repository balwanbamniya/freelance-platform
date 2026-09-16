# Phase 3 proposal release operations

Phase 3 adds proposal delivery, atomic acceptance/conversion and the commercial-handoff browser
journey. Use the release order and recovery rules in `PHASE2-OPERATIONS.md`; this document records
the additional proposal-specific controls.

## Synthetic email capture

Local and staging set `EMAIL_DELIVERY_MODE=capture`. The adapter accepts only normalized
`@example.test` recipients and writes the one-time delivery URL to `e2e_email_outbox`. There is no
HTTP route for the outbox: an authenticated operator reads it with Wrangler D1 commands during the
synthetic journey. `EMAIL_CAPTURE_FAIL_RECIPIENT=phase3-failure@example.test` fails that recipient's
first delivery once, using `e2e_email_failures`, so retry behavior can be proven without changing a
business record.

Production must keep `EMAIL_DELIVERY_MODE=resend`; never configure the failure recipient there.
Never print, log, commit or retain captured URLs. After staging acceptance, delete only the recorded
synthetic journey rows and both capture-table entries, then verify the owner/workspace invariant.

## Release order

1. Run the full local gate, proposal concurrency/rollback tests and all staging/production dry runs.
2. Record the staging Time Travel bookmark outside the repository, apply pending migrations and
   deploy API, start and client in that order.
3. Use an existing authenticated owner browser session to complete inquiry, qualification, proposal
   authoring and send. Read the proposal URL from D1 without echoing it, then complete public
   acceptance, captured magic-link authentication, revision, resubmission and approval in Browser.
4. Verify exactly one conversion/project, intended memberships and milestones, activity events,
   foreign-project concealment, and one-shot email failure followed by a successful retry.
5. Perform guarded synthetic cleanup and rerun staging smoke checks.
6. Merge the CI-passing release commit to `main`. Record the production Time Travel bookmark and
   Worker versions, apply reviewed migrations, and deploy the same commit API-first.
7. Run production topology, Turnstile, Resend, cookie/CORS and log-redaction checks. Use a real
   operator-controlled test inbox for the production synthetic journey; capture mode is forbidden.

## Failure and recovery

An acceptance whose onboarding state is `PENDING_RETRY` is already converted. Retry the same valid
capability or run the documented notification retry; do not delete or recreate the project. Query
`proposal_conversions` and `proposal_acceptance_notifications` by the privately recorded proposal ID
before intervening. Prefer a reviewed forward migration. D1 Time Travel restore remains a destructive
last resort requiring an explicit maintenance decision and the prior bookmark.
