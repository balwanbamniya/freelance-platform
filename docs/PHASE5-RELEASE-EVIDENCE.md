# Phase 5 production release evidence — 2026-09-24

This record contains sanitized release results only. Production bookmarks, inbox content,
proposal capabilities, fixture identifiers, object keys, and credentials remain outside the
repository.

## Release and local gate

- Pull request [#10](https://github.com/balwanbamniya/freelance-platform/pull/10) merged as
  `d68d1833a75cb5bfb6b877a9aa18263f9c8acb80`. Its **Pull request verification** check passed.
- The full local `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and
  `pnpm --filter @clientflow/db run db:check` chain passed after the merge. The test chain includes
  the isolated local D1 file-enabled flagship Playwright journey and Worker authorization,
  proposal-concurrency, file-recovery, and notification-retry suites.
- Production dry runs passed before deployment. The production D1 and private R2 identities,
  binding names, required secret names, and pending migration list were checked against committed
  configuration. Migrations `0012`, `0013`, and `0014` were reviewed and applied; none remained
  pending. A private pre-deployment D1 Time Travel bookmark was retained outside the checkout.
- The API was deployed first from `3163854` as Worker version
  `de5d155c-9f74-47ee-a8b7-a1e0f895a93e`. The merged fix changed the frontends only: start was
  deployed from `d68d183` as `b21b1ac8-ebea-4bea-a869-852fddea2d54`, then client as
  `6fb2262f-52eb-4fcf-abd0-3cb73c1a49e4`. Both custom domains resolved to their Workers.

## Production observations

- The public start page and direct inquiry route rendered. The real production Turnstile widget
  completed verification, a synthetic inquiry reached its success page, and its D1 record existed.
  An invalid public proposal capability displayed the expected unavailable state.
- Exact production origins passed CORS checks; a foreign origin was rejected. The API health route
  returned 200. The signed-in owner session survived a client page refresh, and the owner leads,
  proposals, clients, projects, and notification pages loaded.
- An operator-inbox synthetic inquiry appeared in the owner lead list with its activity. Qualification,
  discovery, proposal drafting and send, public proposal viewing, confirmed synthetic acceptance,
  and atomic conversion succeeded. D1 showed `CLIENT_CREATED`, `CONVERTED`, a project and client
  record, and a sent acceptance sign-in notification. The operator opened the delivered email link.
- The converted project activated and its milestone started. An unsupported text upload was rejected
  without leaving file metadata. An allowed one-page synthetic PDF uploaded; a reload showed the
  file and `FILE_UPLOADED` activity. D1 marked its metadata `AVAILABLE` with the expected size, and
  the exact private R2 object matched the source PDF byte for byte. The operator reported a
  successful Chrome download. The milestone was not advanced to review because its required preview
  URL was unset.
- Guarded cleanup removed both synthetic inquiries, the proposal, project, client record, file
  metadata, project notification, and exact R2 object. Re-query found zero remaining fixture rows;
  the production owner membership invariant remained one. The existing owner user and sessions were
  retained.

## Recovery and operations

- The full migration chain was applied to isolated local D1 state. A uniquely named disposable
  remote D1 database was created separately from production. A sentinel changed from `before` to
  `after`; Time Travel restored it to `before`. Its recorded name and ID were checked before guarded
  deletion, and a final list confirmed removal. No production restore was performed.
- [Phase 4 operations](PHASE4-OPERATIONS.md) documents R2 pending-upload cleanup, missing-object
  recovery, owner-only notification retry, stale sending claims, and forward-fix versus compatible
  Worker rollback. Local state uses separate D1/R2 resources and synthetic email capture; production
  uses its dedicated D1, private R2, and provider delivery.
- A tracked-file scan found no credential signatures, owner address, tracked environment files,
  database dumps, or image/PDF artifacts. Release fixtures and private resource identifiers were
  kept outside the repository.

## Checks still required for the core gate

- Complete the manual keyboard, zoom, contrast, and screen-reader review across critical states
  required by P5-03. Automated axe and earlier focused keyboard checks are recorded in
  [P5-03 evidence](PHASE5-HARDENING.md).
- Verify live session cookie attributes directly, a distinct client-role review/approval path,
  and the remaining production notification retry and negative access smoke. The owner-inbox
  conversion does not prove distinct client-role isolation.
- Finish a bounded contract reconciliation against `SYSTEM-DESIGN.md` and
  `SYSTEM-ARCHITECTURE.md`. The observed inquiry, atomic conversion, authenticated owner access,
  D1/R2 file storage, and milestone state rules match the reviewed sections, but this was not a
  complete source-document audit.

P5-04 acceptance and the Phase 5 completion gate remain open until these checks have evidence.
