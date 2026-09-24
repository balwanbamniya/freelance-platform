# P5-03 hardening evidence

This is the local hardening evidence and isolated-staging status for accessibility, bounded performance, and abuse controls. It is not a production release approval. P5-04 owns production promotion.

## Accessibility

Target: WCAG 2.2 AA. The local Playwright suite uses axe on the prospect entry, inquiry, and login at 1280, 640, and 390 px, including a validation-error state. The synthetic end-to-end proposal journey scans the proposal, client milestone review, and file exchange. The wizard test checks keyboard reachability and first-error focus, and a separate browser check exercises the three entry routes at simulated 200% zoom without horizontal overflow. The Phase 2 browser journey checks mobile keyboard reachability of file controls. These automated checks do not replace a full manual keyboard, focus-order, zoom, contrast, and screen-reader review of every state. Client login now reports session loading/failure and focuses request errors; milestone/feedback and file actions announce successful completion.

## Performance baseline and result

The pre-split production builds had a single start JS asset of 502.18 kB raw / 154.36 KiB gzip and a single client JS asset of 543.26 kB raw / 161.69 KiB gzip. After route-level lazy imports, the shared start entry is 374.80 kB raw / 118.49 KiB gzip and the shared client entry is 393.75 kB raw / 124.07 KiB gzip. These are build output sizes, not a network trace; vendor code is still in the shared entries. The accepted interim limit is under 130 KiB gzip for each shared entry. Further vendor splitting belongs to a measured follow-up if cold-route transfer becomes a problem.

Production-build Chromium preview at `/start` requested the entry and home chunk only (two JS requests, 375,108 + 1,387 uncompressed transfer-size bytes reported by the local resource timing API). `/login` requested the entry, login chunk, and shared mutation helper only (three JS requests, 394,055 + 2,052 + 2,604 corresponding bytes). Neither cold route requested a proposal or owner-console chunk. The synthetic browser journey additionally asserts one milestone-list GET and one file-list GET for stable loaded route keys. The local preview does not model deployed compression or cache behavior. Chrome DevTools MCP tracing was unavailable; repeat a live trace if that integration is configured.

Worker tests count the D1 prepare calls for file and activity pages at limits 1 and 100: one statement for file listings and two for activity (timeline plus actor lookup) at either size. Representative `EXPLAIN QUERY PLAN` checks use `files_project_availability_created_at_idx` and `activity_events_project_created_at_id_idx`; no new index was warranted. Client milestone listing no longer repeats an access query after the project access loader has already authorized the request. The accepted query-count limits are one for the file collection and two for the activity collection, independent of the requested page size (maximum 100).

## Abuse and isolation boundaries

All business mutations require an exact browser `Origin`: the start origin for inquiry/proposal writes and the client origin for cookie-authenticated operations, including binary uploads. Missing, foreign, and cross-app origins receive 403 before a mutation. Existing inquiry, authentication, and proposal controls remain in place. Authenticated uploads additionally consume independent 60-second user/IP counters (10/30); comments use 30/60. Limits use separate namespaces for local, staging, and production, and the read-only demo has no write-limit bindings or write routes. A missing required binding fails closed with 429. Keys use the authenticated user and Cloudflare's `CF-Connecting-IP` header, never a caller-provided forwarding header. Cloudflare Worker rate-limit counters are location-local, so they are abuse friction rather than globally exact quotas.

Tests cover independent keys, rejection, window recovery, absent bindings, Origin rejection, and the absence of file/comment/activity/notification writes after rejection. Existing Worker regression tests cover cross-workspace access, proposal token/cache constraints, unsafe text rendering, and redacted request logs. No production resources were used for local fixtures.

## Validation record

- Local `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm --filter @clientflow/db run db:check`, `git diff --check`, and all three staging dry-runs passed. The full root `pnpm test` passed with 45 API unit tests, 82 Worker tests, and 15 local Playwright journeys (one demo-only target skipped). Final targeted runs passed 83 Worker tests after the added proposal-Origin case, nine client-shell tests including failed-login focus, and the synthetic flagship journey with run-unique `.example.test` identity and duplicate-request assertions. A file-browser async test needed a longer explicit wait under parallel package load; it passed independently and in the full rerun.
- Staging deployment is API then start then client, with no schema migration in this workstream. Authenticated synthetic staging checks must be recorded separately from anonymous smoke.
- Public-artifact review covers changed source, frontend bundles, demo screenshots/docs, and tracked files for secret-like material and real customer identifiers. This review is not a substitute for rotating a credential if one is ever found.

Artifact review found no private-key/API-key signatures in the built start/client assets or the reviewed demo screenshot/documentation; the API deployment output had no `.dev.vars` copy after its sanitizer ran. The committed demo screenshot was visually inspected: it shows synthetic names and a harmless text-file summary, with no addresses, capability tokens, request IDs, or private object keys. The demo dry-run listed only its dedicated D1/R2 resources and public, email-disabled configuration. This is a scoped audit of the changed public artifacts, not proof about unrelated historical commits.

Staging publication is blocked at the API step: the Wrangler CLI reports no authenticated session or `CLOUDFLARE_API_TOKEN` in this non-interactive environment. No P5-03 API/start/client staging Worker was published, so current remote staging smoke would test older code and is not counted. Resume after the operator authenticates Wrangler outside the repository; rerun dry-runs, deploy API → start → client, then run read-only smoke and authenticated synthetic checks. Never paste a token into source, docs, or chat.

## Explicit limitations

Automated axe findings are only part of WCAG evidence. A human keyboard/zoom/contrast pass is still required before marking the accessibility checklist line complete. The local preview reports uncompressed transfer-size accounting; deployed CDN compression and cache latency need separate observation. Staging evidence never implies production readiness.
