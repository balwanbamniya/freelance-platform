# Phase 3 proposal operations

Proposal delivery and acceptance convert a prospect into a client/project atomically. Use the
local-to-production release order and recovery rules in [Phase 2 operations](PHASE2-OPERATIONS.md).

## Local synthetic email capture

Only local development uses `EMAIL_DELIVERY_MODE=capture`. The adapter accepts normalized
`@example.test` recipients and writes one-time delivery URLs to `e2e_email_outbox`, which has no
HTTP route. The local E2E fixture reads those URLs directly from local D1 without printing them.
`EMAIL_CAPTURE_FAIL_RECIPIENT=phase3-failure@example.test` makes that recipient's first delivery
fail once through `e2e_email_failures`, proving retry without repeating a business transition.

Production uses `EMAIL_DELIVERY_MODE=resend`; never configure capture or the failure recipient there.
Never print, log, commit, or retain captured URLs. The existing email-capture migration is part of
the applied schema history and must not be edited or removed.

## Verification and release

1. Run the local flagship inquiry-to-conversion-to-milestone browser journey, proposal concurrency,
   rollback, idempotency, isolation, and email-failure/retry Worker tests.
2. Run the full CI gate and three production dry runs. Review pending migrations, record the private
   production Time Travel bookmark and last known-good Worker versions, then release the exact merged
   commit API first.
3. On the production custom domains, verify the proposal view and action protections, real
   Turnstile, Resend delivery with an operator-controlled inbox, conversion result, exact-origin
   CORS, cookies, and log redaction. Do not run the local capture fixture against production.

An acceptance with onboarding state `PENDING_RETRY` has already converted. Retry delivery through
the documented owner action; do not recreate the project. Inspect `proposal_conversions` and
`proposal_acceptance_notifications` using a privately recorded proposal ID before intervening.
Prefer a reviewed forward migration. D1 Time Travel restore is a destructive last resort.
