# Phase 4 file and notification operations

Production uses private `clientflow-files-production` R2, production D1, API-only secrets, and Resend.
Local development uses isolated Wrangler storage and synthetic email capture. Never print captured
URLs, credentials, customer data, proposal capabilities, raw filenames, or provider responses in
release evidence.

## Release order

1. Run the full local quality gate, file-enabled flagship E2E, negative authorization and retry
   suites, schema check, and all three production Wrangler dry runs.
2. Confirm the production R2 bucket exists, remains private, and is bound only to the API Worker.
   Record the production D1 Time Travel bookmark and review pending migrations and Worker versions.
3. After PR CI passes and the commit merges to `main`, apply reviewed production migrations and
   deploy the exact commit: API, start, then client.
4. Run custom-domain topology and read-only browser smoke, then controlled authentication, file,
   notification, and Resend checks using an operator-controlled inbox. Do not enable capture mode or
   run local stateful E2E against customer data.

## File recovery

`PENDING` file metadata is not downloadable or listed. If upload streaming, R2 write or metadata
finalization fails, the request deletes the generated object and pending metadata. Diagnose stale
pending records by ID and creation time without logging filenames. Recheck current project access,
confirm the generated R2 key belongs to that exact metadata row, delete the object, then delete the
pending row. Never mark a row `AVAILABLE` manually and never delete by an unverified prefix.

An `AVAILABLE` row with a missing object returns not found and must not be presented as a valid
file. Restore the exact object only from a trusted source or remove the invalid metadata after an
operator review. Preserve activity history unless a guarded synthetic cleanup owns it.

## Notification diagnosis and retry

The owner diagnostics page displays masked recipients, template, state, attempt count, timestamps
and a fixed failure code. Provider bodies and addresses are not logged. Business actions commit
before delivery attempts; retrying a notification never reruns inquiry, proposal, milestone, file,
comment or project transitions.

`PENDING` and `FAILED` deliveries may be retried by the owner. A `SENDING` delivery is claimable only
after five minutes, which recovers a Worker interruption without allowing concurrent senders to
duplicate the provider request. Idempotency keys are derived from the workflow event and recipient.
If a delivery remains stuck, verify its last-attempt time and current recipient authorization before
using the owner retry action. Do not edit delivery state directly in normal operations.

## Verification and rollback

- Verify file size/type rejection, wrong-project and revoked access, missing-object behavior, D1/R2
  agreement, activity creation, recipient isolation, actor exclusion, provider timeout/failure,
  concurrent retry and redacted logs.
- Compatible application rollback is allowed only while the deployed code can operate with the
  migrated schema. D1 migrations are forward-only; otherwise keep the new code live and forward-fix.
- Before production changes, retain the private Time Travel bookmark and released Worker versions.
  After release, record migration status, version IDs, CI/browser results and cleanup counts without
  sensitive values.
