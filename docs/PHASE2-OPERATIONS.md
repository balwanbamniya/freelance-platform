# Phase 2 release operations

This runbook covers the first ClientFlow production release. It assumes the fixed `start`, `client`,
and `api` Worker topology, D1-backed client projects, and provider-neutral email through Resend.

## Release identity and order

Release only a commit merged to `main` after the **Pull request verification** workflow passes. Record
the merge commit, workflow run, Worker version IDs, D1 migration list, Time Travel bookmark, and smoke
results outside the repository. Do not record tokens, email bodies, secret values, or customer data.

1. Run the full local gate and all three production `deploy:dry-run` scripts.
2. Capture the staging D1 bookmark, list pending migrations, then apply them.
3. Deploy staging API, start SPA, and client SPA; run staging security and browser smoke checks.
4. Complete the temporary D1 recovery drill described below.
5. Capture the production bookmark and verify the target database and reviewed migration list.
6. Apply production migrations before deploying code that requires them.
7. Provision the first owner only while the production database contains no workspace.
8. Deploy production API, start SPA, and client SPA from the exact merged commit.
9. Run the production topology checks and synthetic engagement before real onboarding.

Production commands use the default Wrangler environment; staging uses `--env staging` through the
package scripts. The committed Wrangler files own the D1 binding and custom domains.

## Migration recovery drill

Create a uniquely named temporary D1 database in the same account. Never point the drill at staging
or production. Bind it through a temporary Wrangler configuration outside the checkout, apply the
full migration chain, insert only synthetic fixtures, and capture its Time Travel bookmark. Mutate a
sentinel row, restore the bookmark, verify that the sentinel returned to its original state, and
record the undo bookmark returned by the restore. Delete only the resolved temporary database ID
after verification.

For a released schema defect, prefer a reviewed forward migration. Use Time Travel only for data
loss or corruption that cannot be forward-fixed safely. A restore overwrites the live database and
cancels in-flight work, so place the application in a maintenance window and obtain explicit operator
approval. An application rollback is compatible only when the previous Worker version can operate on
the migrated schema; otherwise keep the new application deployed and forward-fix.

## Owner onboarding and session revocation

Provision the owner with `pnpm --filter @clientflow/api run owner:provision -- --env production` and
the `OWNER_EMAIL`, `OWNER_NAME`, `WORKSPACE_NAME`, and `WORKSPACE_SLUG` environment variables. The
command refuses an unsupported environment, creates only the trusted `OWNER` role, verifies the owner
invariant, and never prints token or secret material.

To revoke a compromised or test session, identify the user by normalized email, record the exact user
ID privately, and update only active `auth_sessions` for that ID with `revoked_at` and `updated_at`.
Verify `/api/auth/session` becomes unauthenticated. Do not delete the owner user or workspace to revoke
a session.

## Production smoke and security checks

- Confirm all Worker version IDs match the release record and `api` reports the production D1 binding.
- Navigate directly to `/inquiry`, `/dashboard`, `/projects`, and a nested project route. Frontends
  return their SPA; an unknown API route returns the JSON `NOT_FOUND` contract.
- Verify exact-origin CORS for both production frontends and absence of CORS headers for a foreign
  origin. Auth writes from the start origin and foreign origins must be denied.
- Verify the session cookie is host-only, `HttpOnly`, `Secure`, `SameSite=Lax`, and `Path=/`.
- Submit a real Turnstile-protected inquiry and confirm the Resend delivery/callback path without
  recording the link token.
- Complete one synthetic owner/client revision, resubmission, approval, delivery, and completion.
  Confirm stable timeline order, exactly-once events, derived progress, and denial of an unassigned
  project.
- Inspect structured Worker logs by request ID. Query strings are redacted, invocation logs are
  disabled, and logs must contain no cookie, authorization header, token, secret, email body, SQL, or
  provider response body.

The application logger records the normalized route rather than the raw URL. Persisted platform logs
use Wrangler's `redact_query_string` setting and platform invocation logs are disabled. An
authenticated live `wrangler tail` transport can still include the raw request URL in its event
wrapper, so never place credentials in query strings and do not retain tail wrappers as release
artifacts; use the structured application log entry for diagnosis.

## Guarded synthetic cleanup

Record the synthetic IDs as they are created. Before cleanup, assert the project/client/email values
match the release fixture and none of the IDs equals the owner or workspace. Revoke fixture sessions,
then delete the fixture project (cascading milestones, comments, memberships, and project activity),
the fixture client links, and finally the synthetic client user only if it has no remaining access.
Delete the synthetic inquiry separately by its recorded ID. Re-query every recorded ID and verify the
owner, workspace, and owner membership invariant remains exactly one.

## Phase 2 limits

Phase 2 uses manual client/project creation and preview/delivery URLs. Proposal acceptance/conversion,
R2 file uploads, public demo workspaces, multi-workspace administration, invoicing, and later-phase
automation are intentionally unavailable. Do not imply those features are released.
