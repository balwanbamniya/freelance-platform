# Implementation Checklist

Actionable task status for the [long-term implementation plan](LONG-TERM-PLAN.md).

The numbered phases come from [SYSTEM-DESIGN.md §21](SYSTEM-DESIGN.md#21-delivery-roadmap). [SYSTEM-ARCHITECTURE.md §28](SYSTEM-ARCHITECTURE.md#28-architecture-evolution-path) provides the evolution path, not a separate numbered roadmap. Both documents follow [AGENTS.md](AGENTS.md), the design requirements and the architecture invariants.

**Baseline before these planning files (2026-09-07):** the repository contained AGENTS.md, SYSTEM-DESIGN.md and SYSTEM-ARCHITECTURE.md only. No application, infrastructure or test implementation is claimed complete. No delivery dates are assumed.

**Release interpretation:** Phases 0–2 establish V1, Phases 3–5 complete the V2/core showcase target, and Phase 6 retains conditional V3 extensions. Proposals stay in Phase 3. Phase 2 uses owner-created clients/projects. Owner authentication and minimal email delivery move forward to Phase 1 because a secure owner console cannot wait for Phase 2; Phase 2 extends that authentication, Phase 3 adds proposal mail, and Phase 4 expands notifications. These are dependency clarifications, not a renumbering of the source roadmap.

## Synchronization protocol

- CHECKLIST.md is the sole authoritative task-status record. LONG-TERM-PLAN.md explains scope, sequencing and acceptance; it does not duplicate completion percentages or status tables.
- Both files use identical phase names and stable workstream IDs, with reciprocal links. Keep IDs stable when reordering; do not reuse retired IDs for unrelated work.
- Update both files in the same change whenever scope, dependencies, phase placement or acceptance criteria change. Update the coverage map in both if requirement ownership changes.
- Check a task only after its result is verified. Add evidence under its checklist workstream (commit/PR, test command and result, production check or document link). Partial work stays unchecked; annotate blockers and the next action there.
- Check a phase gate only when every required task and workstream acceptance criterion in that phase meets the common completion standard. Conditional Phase 6 work remains explicitly deferred until selected; an unchecked deferred task is not a core-release blocker.
- Before closing a phase, compare headings/IDs, links, dependencies and acceptance wording across both files. If implementation changes an architectural decision, deliberately update the source documents and both planning files together.

## Current environment retirement (2026-09-24)

The staging and public-tour deployments and resources were removed by the operator. This change
removes their code, CI, scripts and configuration; local synthetic fixtures and production bindings
remain. Local `pnpm lint`, `pnpm typecheck`, `pnpm test` (45 API unit tests, 80 Worker tests and 15
Playwright journeys), `pnpm build`, `db:check`, and all three production deployment dry runs passed.
The generated deployment configs retain production custom domains and API D1/R2 bindings, set
`workers_dev` and `preview_urls` to `false`, and keep `EMAIL_DELIVERY_MODE=resend`. This is local
verification only; no production Worker was deployed or remotely checked by this change. Dated
staging and visitor-tour evidence below remains historical, not a current release path.

## Common completion standard

Every implemented feature must meet all applicable criteria before its tasks are considered complete:

- End-to-end behavior works with canonical runtime validation, safe typed DTOs/errors and thin HTTP handlers calling testable services.
- API authorization verifies identity, workspace and resource membership on reads and writes; child resources belong to the authorized parent. Route guards and browser caches are never authorization.
- Critical state changes and activity are consistent through D1-compatible atomic operations; retry/concurrency behavior is tested. External email does not repeat committed business actions.
- UI supports loading, empty, success and error states, keyboard access and responsive layouts. Mutations refresh related TanStack Query state and identity changes clear private cached data.
- Relevant unit, Worker/D1 integration, React and Playwright tests pass, including negative isolation and failure cases. CI runs frozen-lockfile install, lint, typecheck, tests and build.
- Queries and input sizes are bounded, indexes are deliberate, file bytes stay in R2, and Worker requests avoid heavy/long-running work.
- Logs, fixtures, screenshots and public source contain no secrets or real client data; environments and data-store credentials are isolated.
- Migrations, contracts, source architecture documents and operator instructions reflect the implementation; release checks use local CI, production dry runs and controlled production smoke before real customer traffic.

<a id="phase-0"></a>

## Phase 0 — foundation

**Outcome:** Establish a runnable, testable three-application monorepo with safe local and production foundations.

**Entry dependencies:** None. At Phase 0 entry, the repository contained design documents only.

[Corresponding phase](LONG-TERM-PLAN.md#phase-0).

Completed evidence below records the environment and commands used at the time. Current release
instructions are in `CLOUDFLARE.md`; retired staging and public-tour infrastructure is unavailable.

<a id="p0-01"></a>

### P0-01 — Repository and tooling

[Plan and rationale](LONG-TERM-PLAN.md#p0-01) · **Depends on:** None.

- [x] Create exactly apps/start, apps/client and apps/api plus packages/db, ui, validators, auth, types and config; add migrations and tests/e2e. Keep the marketing site outside this repository and /admin inside apps/client.

- [x] Configure pnpm, the lockfile, TypeScript base/shared configuration, Biome and package exports; use root dev, build, lint, typecheck and test scripts backed by package-level tasks.

- [x] Configure task dependencies, build outputs and environment-aware caching; keep development tasks persistent and uncached. Prohibit circular imports, cross-app feature imports and frontend imports of D1/R2 runtime code.

**Acceptance:** A clean install and all root checks succeed; each app starts and the package graph respects the documented boundaries.

**Evidence / blockers:** Completed 2026-09-07. `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` pass with pnpm 12.3.4. Dependency-cruiser reports no violations, and temporary negative probes confirmed circular, cross-app and frontend-to-database imports fail. Independent and root `pnpm dev` smoke checks served `start` on 5173, `client` on 5174 and the Hono API on 8787.

<a id="p0-02"></a>

### P0-02 — Application and contract foundations

[Plan and rationale](LONG-TERM-PLAN.md#p0-02) · **Depends on:** P0-01.

- [x] Create feature-oriented frontend shells, providers and one typed API client per frontend; expose Hono RPC types through contract-safe exports without importing backend implementation into browser bundles.

- [x] Create the API composition root, thin route conventions, service/use-case boundaries, environment typing and central safe error mapping for 400/401/403/404/409/429/500 responses.

- [x] Add reusable accessible UI primitives and shared validation conventions; reserve packages/types for types that cannot be inferred from canonical contracts.

- [x] Add request IDs, redacted structured logging and deliberate security headers; separate business activity from operational diagnostics and document public versus secret configuration.

**Acceptance:** Complete. The two frontends can call a typed API smoke endpoint; invalid requests return safe errors and browser builds contain no server secrets or runtime bindings.

**Evidence / blockers:** First item completed 2026-09-08. Both frontends now use feature-owned route content, app-level React Router and TanStack Query providers, and separately configured clients created through the browser-safe `@clientflow/api/contract` entry point. Compile probes resolved the typed health call, negative probes rejected direct API/Worker imports and contract runtime leakage, built assets contained no API implementation markers, and independent browser smoke checks rendered home/not-found routes in both apps. Second item completed 2026-09-08: the Worker entry point now delegates to a typed Hono composition root, system routes call runtime-agnostic services, `AppEnv` derives bindings from Wrangler output, and central handlers return safe stable errors for 400/401/403/404/409/429/500. Thirteen API tests cover routing, every error category, custom domain errors, canonical 404s and unexpected-error redaction. Third item completed 2026-09-08: `@clientflow/ui` now provides the documented accessible primitive catalog, both scaffold shells use the shared Logo, and `@clientflow/validators` provides portable bounded text, normalized email and HTTP(S) URL schemas. `@clientflow/types` remains empty and dependency-cruiser prevents it from importing canonical contract owners. Six new package tests passed; `pnpm install --frozen-lockfile`, lint/boundaries, typecheck, test and build passed; the temporary types-to-validator probe was rejected; both frontend dev servers served root and unknown SPA routes; and built frontend assets contained Tailwind utility output but no server-only markers. Final item and P0-02 acceptance completed 2026-09-08: the API composition root now issues server-owned UUID request IDs, returns `X-Request-ID`, emits redacted structured completion/error diagnostics, applies API-only security headers and enforces the exact `APP_ORIGINS` allowlist with credentials, preflight caching, `Vary: Origin` and request-ID exposure. Nine new middleware tests cover IDs, headers, HSTS, CORS and log redaction; all 22 API tests passed. `wrangler types` regenerated the binding declaration and `wrangler deploy --dry-run` validated the Worker configuration with invocation logs disabled and custom-log sampling enabled. A final frozen install, lint/boundaries, typecheck, tests and production builds passed; built frontend assets contained no API/runtime markers. Independent local start/client root and fallback smoke checks passed, both allowed origins returned the typed health payload and a foreign origin returned 403. P0-03 may begin.

<a id="p0-03"></a>

### P0-03 — Data and environment foundations

[Plan and rationale](LONG-TERM-PLAN.md#p0-03) · **Depends on:** P0-01, P0-02.

- [x] Create baseline workspace/user membership schema, generated IDs, timestamps, foreign keys and appropriate indexes; document the tenant ownership chain and migration naming/application process.

- [x] Configure local Workers and D1, synthetic seed fixtures and separate local/production resource conventions; document R2, Turnstile and email bindings for later activation.

- [x] Add secret exclusions and safe configuration instructions without committing .env files, credentials, tokens or real customer records; distinguish VITE\_\* public values from API-only secrets.

- [x] Validate D1-compatible atomic-write techniques in the Workers test environment before relying on transaction APIs; document the approach for conditional writes, uniqueness, concurrent requests and rollback.

- [x] Document production deployment, migration ordering, production backup/recovery prerequisites and frontend SPA route handling across start, client and api subdomains.

**Acceptance:** Migrations apply from an empty local database and the production database; synthetic seeds are reproducible and an injected relational failure proves the chosen atomic-write mechanism rolls back.

**Evidence / blockers:** Completed 2026-09-10. `@clientflow/db` owns the Drizzle `users`, `workspaces` and `workspace_members` schemas and relations, UUID v4 generation, millisecond timestamps, normalized unique emails, unique workspace slugs, constrained `OWNER`/`FREELANCER` roles, foreign keys and access-path indexes. Drizzle Kit generated and validated `migrations/0000_baseline_identity.sql` plus its metadata; repeat generation reported no schema changes. Five database tests verify the schema constraints and cascades. Named local/staging Worker environments now keep D1 on the API boundary; Cloudflare D1 `clientflow-staging` (`d176bad1-5f1a-42d5-b28d-ebd5c8a02c04`, APAC) was created empty, migrated successfully and reports no pending migrations. The deterministic `.test` seed was applied twice locally and twice remotely and remained 2 users, 1 workspace and 2 memberships with no foreign-key violations. Vitest 4.1.11 plus the installable Cloudflare Workers plugin 1.1.5 run four D1 integration tests proving successful batches, full rollback after an injected foreign-key failure, uniqueness under two concurrent requests and guarded single-winner conditional writes. All three staging builds/deployment dry runs passed without publishing Workers; local navigation smoke tests returned each SPA shell for documented deep links and unknown paths, and the local API retained typed health, exact-origin CORS and JSON 404 behavior. `CLOUDFLARE.md`, `migrations/README.md` and `SYSTEM-ARCHITECTURE.md` document environment isolation, public versus secret configuration, future R2/Turnstile/email activation, atomic-write policy, migration order and production recovery gates. R2 remains disabled and no production resource, DNS route, Worker or secret was created. Final `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `git diff --check` pass; dependency-cruiser reports no violations and source/bundle scans found no frontend database binding or committed secret material.

<a id="p0-04"></a>

### P0-04 — Verification and CI baseline

[Plan and rationale](LONG-TERM-PLAN.md#p0-04) · **Depends on:** P0-01, P0-02, P0-03.

- [x] Configure unit, Worker integration, React and E2E harnesses with synthetic fixtures and isolated test resources.

- [x] Add a pull-request pipeline running pnpm install --frozen-lockfile, pnpm lint, pnpm typecheck, pnpm test and pnpm build; run synthetic local E2E in CI.

- [x] Add smoke coverage for API errors, database migration/application and frontend rendering; document local setup and CI troubleshooting in the implementation README.

**Acceptance:** Complete. CI passes from a fresh checkout and intentionally failing representative tests fail their respective jobs.

**Evidence / blockers:** Completed 2026-09-13. Package-owned Vitest, Cloudflare
Workers/D1, React Testing Library and Playwright harnesses now run through the root Turbo graph with
synthetic fixtures and isolated Worker/D1 state. The API transit task regenerates the ignored Worker
binding declaration, and `db:smoke:local` applies the committed migration to a disposable D1,
applies the seed twice and verifies 2 users, 1 workspace, 2 memberships, four expected indexes and
zero foreign-key violations. Unit, React, Worker and Playwright temporary failure probes each exited
1 and were removed; the committed suites then passed with 39 Vitest/Workers assertions and five
local Playwright checks. A fresh exported checkout with no generated declaration, dependencies,
build output, Turbo cache or Wrangler state passed frozen install, lint/boundaries, typecheck, test
and build. The implementation README documents setup, targeted checks and CI troubleshooting.
Staging D1 `clientflow-staging` reported no pending migration, the idempotent seed retained the same
canonical counts with zero foreign-key violations, and API/start/client staging Workers were
deployed in order as versions `fc00dac7-11f1-4108-8620-36c75c796a48`,
`493d2b0e-c3dc-4d88-8b5a-8563570f415e` and
`489e6127-591c-4652-8979-8055075e63b0`. Five staging Playwright checks passed, including SPA
fallbacks, safe API errors and browser-origin health calls from both frontends. GitHub Actions
subsequently ran `Staging E2E smoke` run `#1` for `feat(e2e): set up end-to-end testing with
Playwright`; the supplied run evidence shows `Smoke deployed staging applications` succeeded in 58
seconds, including dependency installation, Chromium installation and the staging smoke step. The
separate `Pull request verification / Install, verify, test, and build (pull_request)` check then
completed successfully for pull request `Feat/inquiry owner lead management #1`, covering the
required frozen install, lint, typecheck, test and build sequence. This closes the second task and
the P0-04 acceptance gate.

### Phase 0 completion gate

- [x] All foundation workstreams pass; a fresh checkout installs, migrates a local database, runs the applications, and passes CI. Local E2E proves frontend-to-API connectivity without production data.

**Gate evidence:** Completed 2026-09-13. Local fresh-checkout installation, disposable
migration/application, all root checks and the live synthetic staging frontend-to-API smoke passed
2026-09-11. GitHub Actions completed `Staging E2E smoke` run `#1` successfully, and the separate
pull-request workflow subsequently passed the complete required frozen install, lint, typecheck,
test and build command sequence for pull request `Feat/inquiry owner lead management #1`. All Phase
0 workstreams and the completion gate are closed.

<a id="phase-1"></a>

## Phase 1 — inquiry + owner lead management

**Outcome:** Deliver usable prospect intake and a securely authenticated owner lead console.

**Entry dependencies:** Phase 0; complete P1-01 before exposing any owner routes.

[Corresponding phase](LONG-TERM-PLAN.md#phase-1).

<a id="p1-01"></a>

### P1-01 — Owner access and early email prerequisite

[Plan and rationale](LONG-TERM-PLAN.md#p1-01) · **Depends on:** P0-03, P0-04.

- [x] Implement trusted owner provisioning and the required user, workspace membership, auth_sessions and magic_link_tokens migrations; establish server-side OWNER/CLIENT vocabulary and resource-aware permission helpers.

- [x] Implement owner magic-link request/verification, session bootstrap and logout with cryptographic tokens, hashed storage, expiry, revocation and atomic one-time token consumption plus session creation.

- [x] Introduce a provider-independent email service with a test adapter and production-capable magic-link delivery; keep tokens out of application logs and return non-enumerating login responses.

- [x] Configure host-only API HttpOnly cookies, Secure in production, deliberate SameSite behavior, credentialed client requests, exact-origin CORS and mutation-origin/CSRF protection; keep the start app out of authenticated session use.

- [x] Add rate limits for login and verification; test expired/replayed tokens, revoked sessions, concurrent verification, unauthorized role assignment and cross-workspace owner access.

**Acceptance:** The bootstrapped owner signs in by email and can sign out; public/client principals cannot access owner APIs, and concurrent token verification creates at most one valid login result.

**Evidence / blockers:** Local implementation evidence completed 2026-09-11. Drizzle migration
`0001_auth_access.sql` adds hashed magic-link/session storage, lifecycle constraints, cascades and
indexed lookup paths; Drizzle check passed and repeat generation reported no schema changes. The
trusted package-owned provisioning command hardcodes `OWNER`, uses a guarded D1 batch and verifies
the owner/workspace/membership invariant. A disposable Wrangler D1 smoke applied both migrations,
created exactly one synthetic owner invariant and proved a repeated provisioning attempt is
rejected atomically. `@clientflow/auth` now supplies OWNER/CLIENT principals and resource-aware
workspace permissions, with API loaders rechecking the canonical owner and membership in D1.

The typed `/api/auth` routes implement non-enumerating owner link requests, fragment-delivered
32-byte tokens, HMAC-SHA-256-only persistence, 15-minute one-time links, fenced atomic consumption
and session creation, 30-day revocable sessions, bootstrap and idempotent per-session logout. The
provider-neutral email service has an inspectable test adapter and an escaped HTML/plain-text Resend
HTTP adapter with idempotency and bounded failure handling. Client-only exact-origin enforcement,
credentialed CORS, host-only HttpOnly cookie policies, local/production versus workers.dev SameSite
settings and three Cloudflare rate-limit bindings are configured; `apps/start` retains
`credentials: "omit"` and is denied every auth route. The minimal client UI covers login, neutral
delivery confirmation, immediate fragment removal, verification recovery, authenticated owner
confirmation and logout/query cleanup without exposing owner product routes.

Local gates passed: frozen install, lint plus dependency boundaries, typecheck, unit/Worker coverage
including token replay and cross-workspace authorization, disposable D1 smokes, Playwright checks,
production builds, `wrangler types`, Drizzle check/generate, `git diff --check`, and frontend/build
secret and server-import scans. The build sanitizer removes Cloudflare Vite's copied local
`.dev.vars` from the deployable output. Staging was verified 2026-09-13: migrations have no pending
entries; a controlled OWNER/workspace is provisioned; the Resend request showed the neutral delivery
confirmation; the delivered link consumed exactly once, removed its fragment before reaching the
owner console, and established a live HttpOnly session. D1 confirms a non-revoked owner session and
the consumed magic-link record without recording a raw token. Replay behavior remains covered by the
Worker suite.

<a id="p1-02"></a>

### P1-02 — Inquiry wizard and explainable scoring

[Plan and rationale](LONG-TERM-PLAN.md#p1-02) · **Depends on:** P0-02.

- [x] Build /start, /inquiry and /inquiry/success with project type, dynamic requirements, integrations, design readiness, auth/payment needs, budget, timeline and contact/context fields.

- [x] Implement shared bounded field validation, normalized email/URLs and pure rule-based scoring with explanatory reasons; show accessible field errors, step progress and clear next steps.

- [x] Test branching, back/forward navigation, preserved entered values, scoring boundaries, failed submission recovery and keyboard/mobile interaction.

**Acceptance:** A prospect completes the wizard on mobile or desktop; all branch inputs validate and scoring results are reproducible and explained.

**Evidence / blockers:** Implemented 2026-09-13. Canonical bounded inquiry validation and deterministic, reasoned scoring live in `@clientflow/validators`; the feature-local `apps/start` wizard uses them across all steps. Focused tests cover all five project-type branches, keyboard use, associated error focus, navigation/value preservation, normalization, scoring boundaries and failed-completion recovery. Local desktop and 390×844 mobile browser smoke checks rendered the wizard, advanced the web-application branch, and reported no console errors. Playwright also verifies `/start`, `/inquiry`, and the start-app SPA fallback. `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` passed locally. P1-03 remains responsible for replacing the temporary completion handler with the protected, persisted `POST /api/inquiries` flow; this item does not claim lead creation, Turnstile verification or server-side persistence.

<a id="p1-03"></a>

### P1-03 — Inquiry persistence and abuse controls

[Plan and rationale](LONG-TERM-PLAN.md#p1-03) · **Depends on:** P0-03, P1-02.

- [x] Add inquiry schema/indexes and shared DTOs; implement POST /api/inquiries through a service with server normalization, scoring and initial state assignment.

- [x] Enforce Turnstile verification, request/field size limits and route-appropriate rate limiting before public writes; return a minimal confirmation without exposing private lead data.

- [x] Persist INQUIRY_CREATED activity consistently with the inquiry; add bounded event metadata and actor vocabulary for public and authenticated activity.

- [x] Test invalid/oversized bodies, invalid or failed bot verification, rate limits, forbidden state/workspace assignment and atomic inquiry/activity persistence.

**Acceptance:** A valid submission creates one lead and its activity; rejected submissions create no records and cannot select tenant or qualification status.

**Evidence / blockers:** Implemented 2026-09-13. Migration `0002_add_inquiries.sql` and the exported Drizzle schema add bounded inquiry/activity records, owner-workspace foreign keys, actor/event vocabularies, consistency checks and indexed workspace/email/timeline access. Strict shared DTOs reject client-selected workspace, status and score data. `POST /api/inquiries` enforces a 32 KiB body limit, JSON/field validation, separate IP and hashed normalized-email rate limits, server-side Turnstile verification with bounded retry, exact production action/hostname checks, sole-owner-workspace resolution, canonical scoring, fixed `INQUIRY` state and an atomic D1 batch that returns only `{ accepted: true }`. Worker tests cover invalid and oversized bodies, content type, both rate limits, bot rejection/provider failure, forbidden workflow fields, absent/ambiguous ownership, redaction and forced activity failure rollback. Frontend tests cover Turnstile load/success/expiry/failure/reset, preserved retry values and typed submission; Playwright passes desktop and 390×844 mobile protected-submission journeys. `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Drizzle check, Worker type generation, API/start staging dry-runs and diff checks pass locally. Staging was verified 2026-09-13 with the registered real Turnstile widget: a fresh browser submission reached `/inquiry/success`, D1 contained exactly one new synthetic `INQUIRY` and one linked `PUBLIC` `INQUIRY_CREATED` activity, and no protected write evidence logged a token or secret. The deployed API version is `9793a976-66f3-4b73-b6cc-4fab9019135d`; the start deployment is `990d769e-6324-4b20-9e3e-d967943161a6`.

<a id="p1-04"></a>

### P1-04 — Owner lead workflow

[Plan and rationale](LONG-TERM-PLAN.md#p1-04) · **Depends on:** P1-01, P1-03.

- [x] Implement owner lead list/detail APIs and /admin, /admin/leads and /admin/leads/:leadId with bounded pagination, brief/score display and controlled INQUIRY, QUALIFIED and DISCOVERY transitions plus DISQUALIFIED/LOST outcomes.

- [x] Record qualification and other implemented lifecycle changes with activity; reserve proposal-driven states for Phase 3 instead of allowing arbitrary status edits.

- [x] Connect mutations to scoped TanStack Query keys and invalidation; implement loading, empty, success and error states.

- [x] Add UI/integration coverage for owner workflow, illegal transitions and cross-workspace IDs; add a Playwright inquiry-to-owner-qualification journey.

**Acceptance:** The owner can review and qualify a submitted lead with accurate activity; unauthenticated, client and foreign-workspace requests cannot read or modify it.

**Evidence / blockers:** Implemented 2026-09-13. Migration `0003_serious_microchip.sql`, Drizzle schema and strict shared validators add the five P1 lead states, bounded pagination inputs and lifecycle activity vocabulary while rejecting proposal-driven states. Owner-only `/api/admin/leads` list/detail/status routes validate live workspace ownership, use stable `(created_at, id)` cursor pagination, return full normalized brief/score/activity detail, conceal foreign lead IDs as not found and commit conditional status/activity changes atomically. Worker coverage verifies pagination, detail mapping, concurrent qualification, illegal transitions, activity rollback, actor attribution, unauthenticated/client access, revoked membership and cross-workspace isolation. The `/admin` lead console uses the single typed Hono client, workspace-scoped TanStack Query keys and accessible loading, empty, error, success, pagination and terminal states; 11 client tests pass. The local Playwright suite passes all 8 journeys, including protected inquiry submission on desktop/mobile and a synthetic cross-app inquiry-to-owner-qualification flow with updated activity. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Drizzle check, Worker type generation, local migration/provisioning smoke and API/client staging deployment dry-runs pass. Staging was verified 2026-09-13: the authenticated owner console displayed the submitted lead, completed `INQUIRY -> QUALIFIED`, removed the qualification control, rendered `LEAD QUALIFIED`, and D1 confirmed the matching `AUTHENTICATED` `LEAD_QUALIFIED` activity with an owner actor. Anonymous staging lead access returned 401. The client deployment is `af3d8b6f-77b8-4682-87ec-7d9cb23660da`.

### Phase 1 completion gate

- [x] A prospect can submit a validated inquiry, and only the authenticated owner can review and qualify it through the local flagship journey. Abuse, token replay and cross-workspace tests pass; no owner-auth bypass is deployed.

**Gate evidence:** Closed 2026-09-13. API/start/client staging deployments are `9793a976-66f3-4b73-b6cc-4fab9019135d`, `990d769e-6324-4b20-9e3e-d967943161a6`, and `af3d8b6f-77b8-4682-87ec-7d9cb23660da`; all staging migrations are applied. The real Turnstile-protected synthetic intake, Resend magic-link owner authentication and owner qualification flow were completed and checked against D1 activity/session evidence. The full local quality gate and the five-check read-only deployed smoke passed; all evidence is status/metadata only and contains no raw token or secret.

<a id="phase-2"></a>

## Phase 2 — auth + client/project portal

**Outcome:** Deliver the first production-usable client workflow with manually managed client/project creation.

**Entry dependencies:** Phase 1; reuse owner authentication and email rather than replacing them.

[Corresponding phase](LONG-TERM-PLAN.md#phase-2).

<a id="p2-01"></a>

### P2-01 — Client authentication and memberships

[Plan and rationale](LONG-TERM-PLAN.md#p2-01) · **Depends on:** P1-01.

- [x] Add clients, client_users and project_members alongside the project schema; enforce unique memberships and tenant-consistent relationships.

- [x] Implement owner-managed client invitations/access provisioning, client magic-link eligibility, /login, session-aware route branches and /account session/logout controls.

- [x] Implement principal construction and access-scoped resource loaders; clear authenticated query caches when identity changes or sessions end.

- [x] Test uninvited email handling, revoked memberships, expired sessions, client-to-admin denial, cross-client/project access and cross-workspace access with synthetic principals.

**Acceptance:** Only provisioned clients can authenticate into assigned resources; changing identities or resource IDs cannot expose another client’s data.

**Evidence / blockers:** Completed locally 2026-09-14. Drizzle migration `0004_add_client_access.sql` adds workspace-scoped clients and projects plus revocable client/project memberships, composite foreign keys and lookup indexes; `db:check`, schema tests and disposable local D1 migration smoke passed. The API now provisions access only through an owner-scoped existing client/project, sends a provider-neutral client magic link, dynamically validates live owner/client eligibility during link consumption and session loading, and builds principals with separate owner and client-project scopes. Worker tests cover uninvited email non-delivery, invitation/login, client-to-admin denial, membership revocation/session clearing, scoped project loading and foreign-workspace denial. The client has neutral provisioned-account login wording, client account/logout routing and non-auth query-cache clearing on identity/session changes. `pnpm lint`, `pnpm typecheck`, `pnpm test` (including 8 local Playwright checks) and `pnpm build` all passed; no staging deployment was performed.

<a id="p2-02"></a>

### P2-02 — Client and project operations

[Plan and rationale](LONG-TERM-PLAN.md#p2-02) · **Depends on:** P2-01.

- [x] Implement owner client/project create, read and update services and /admin/clients, /admin/clients/:clientId, /admin/projects and /admin/projects/:projectId; assign project access explicitly.

- [x] Build /dashboard, /projects, /projects/:projectId and overview routes with project status, next actions and progress derived from milestones.

- [x] Add controlled project activation, delivery and completion actions with completion timestamp and PROJECT_CREATED/PROJECT_COMPLETED activity; use preview/delivery URLs until R2 files arrive.

- [x] Validate tenant-consistent foreign keys and legal project actions server-side; test inaccessible projects, empty dashboards, mutation failures and query invalidation.

**Acceptance:** An owner can create and manage a client engagement and the assigned client sees only its authorized overview; completion and activity remain consistent.

**Evidence / blockers:** Completed and released 2026-09-15 in merge `0bb9b20`. Typed owner
client/project services and UI, explicit access provisioning, access-scoped client collections,
server-derived progress/next actions, strict `DRAFT -> ACTIVE -> DELIVERED -> COMPLETED` actions,
transition fences, composite tenant keys and atomic project activity are covered by validator, D1,
Worker, React and local Playwright tests. The production synthetic engagement reached `COMPLETED`
with start/completion timestamps and exactly one `PROJECT_CREATED` and `PROJECT_COMPLETED`; its
assigned client saw the completed project while a real unassigned control project returned concealed
not-found. All recorded synthetic rows were removed after evidence capture.

<a id="p2-03"></a>

### P2-03 — Milestones and revision workflow

[Plan and rationale](LONG-TERM-PLAN.md#p2-03) · **Depends on:** P2-02.

- [x] Add ordered milestone schema, shared validators, owner management APIs/UI and client milestone views with due dates, preview URLs and review timestamps.

- [x] Implement start, ready-for-review, request-changes and approve services with same-project membership checks and legal transition guards; require review feedback for a change request.

- [x] Write milestone state, associated feedback and activity atomically where applicable; derive progress on the server and refresh affected client/owner queries.

- [x] Test the complete revision loop, forbidden client schedule/status edits, duplicate/concurrent review actions, wrong-project milestone IDs and rollback when activity persistence fails.

**Acceptance:** A client requests revisions, the owner resubmits and the client approves; illegal or racing actions cannot corrupt milestone state, feedback, progress or activity.

**Evidence / blockers:** Completed and released 2026-09-15 in merge `0bb9b20`. Migration `0006`
adds ordered milestones and review timestamps and `0007` adds unique transition fences. Shared
validators, guarded services and owner/client UI cover edit, start, review, change-request,
resubmission and approval. Worker tests prove membership/project checks, illegal and racing action
rejection, required feedback, forced activity rollback and exact cache invalidation. The real
production journey completed the full revision loop; D1 showed one approved milestone, one
change-request comment/event, one approval event and the expected two review submissions.

<a id="p2-04"></a>

### P2-04 — Feedback and activity experience

[Plan and rationale](LONG-TERM-PLAN.md#p2-04) · **Depends on:** P2-02, P2-03.

- [x] Implement scoped comment APIs and project feedback UI; validate content bounds and verify any linked milestone belongs to the authorized project.

- [x] Implement project activity APIs/UI with stable created_at/id ordering, bounded pages and cursor pagination; expose only client-safe event DTOs.

- [x] Test comment permissions, unsafe rendered content, event ordering and pagination, empty/error states and mutation-driven cache refresh.

- [x] Extend Playwright coverage through client sign-in, feedback, requested changes, resubmission, approval and project completion; assert expected timeline events and explicit negative isolation cases.

**Acceptance:** Authorized users can exchange feedback and navigate complete, correctly ordered activity without seeing internal-only or another project’s data.

**Evidence / blockers:** Completed and released 2026-09-15 in merge `0bb9b20`. Owner and assigned
client comments are project-scoped and milestone linkage is validated. Client activity uses an
allowlisted DTO and stable `(created_at DESC, id DESC)` cursor pages with bounded load-more UI.
Worker/React tests cover permissions, invalid cursors, stable pagination, unsafe text, empty/error
states and refresh behavior; the nine-test local Playwright suite includes the complete Phase 2
journey. Production rendered script-like feedback as inert text, showed the expected ordered safe
timeline, denied owner routes to the client and concealed the unassigned project.

<a id="p2-05"></a>

### P2-05 — First production release readiness

[Plan and rationale](LONG-TERM-PLAN.md#p2-05) · **Depends on:** P0-04, P2-01, P2-02, P2-03, P2-04.

- [x] Configure production D1, domain routing/TLS, Worker bindings, Turnstile and email secrets; verify SPA deep links, cookie/CORS/CSRF behavior and email callbacks on deployed origins.

- [x] Apply reviewed migrations using a documented backup/recovery and deployment order; rehearse restore/recovery using disposable local or temporary D1 and document forward-fix versus compatible application rollback.

- [x] Run CI and local E2E/security checks; verify structured redacted logs, error diagnosis, owner bootstrap and session revocation procedures.

- [x] Document deployment/smoke checks, operator onboarding and known phase limits; test one synthetic engagement in the production topology before onboarding real customers.

**Acceptance:** The release checklist has evidence for deployed auth, inquiry and client review, isolated resources, working email, recoverable migrations and safe operational logs.

**Evidence / blockers:** Released 2026-09-15 from merged commit `0bb9b20` (release tree `d626a0f`).
The repaired staging deployment applied `0004`-`0007`, promoted API/start/client in order and passed
the post-merge GitHub `Staging E2E smoke` rerun `34833267119` (5 passed, 4 production-only journeys
skipped). A temporary APAC D1 applied `0000`-`0007`, restored a mutated sentinel from Time Travel and
was deleted after verification. Production D1 `9765d6ea-21d1-46b0-93f6-320240723acb` was captured
at a pre-migration bookmark, migrated through `0007`, and provisioned with the single trusted owner.
Production versions are API `49b6ab6c-cdb8-45a8-881d-c340703bef52`, start
`a7d28921-e0a9-407e-9f1c-55ece80df4ec`, and client
`619deb4b-7951-45c3-91d4-b6313fe2a1ee`. Custom-domain TLS/SPAs, exact CORS, foreign-origin/CSRF
denial, secure host-only session behavior, real Turnstile intake, Resend delivery/callbacks,
structured route-only application logs, owner provisioning and session revocation all passed.
`docs/PHASE2-OPERATIONS.md` records deployment, recovery/rollback, onboarding, diagnostics, cleanup
and deferred proposal/R2/later-phase limits. Synthetic production data and sessions were removed;
the owner invariant remains exactly one.

### Phase 2 completion gate

- [x] The owner provisions a client/project, the client signs in and completes a revision/approval journey, and project completion is recorded. Isolation, CI, local E2E and the production readiness workstream all pass before real client use.

**Gate evidence:** Closed 2026-09-15. Merge `0bb9b20`, the green post-merge staging rerun,
successful recovery drill, production versions and D1 evidence above prove the Phase 2 gate. The
real production browser journey alternated one-time owner/client sessions through revision,
resubmission, approval, delivery and completion; D1 confirmed exactly-once activity and server-derived
state, and the client was denied a real unassigned project. Guarded cleanup revoked the drill
sessions and removed only the recorded synthetic graph while preserving the production owner.

<a id="phase-3"></a>

## Phase 3 — proposal workflow

**Outcome:** Connect qualification to client delivery through automatic proposal conversion.

**Entry dependencies:** Phase 2, especially memberships, project creation and the D1 atomic-write approach.

[Corresponding phase](LONG-TERM-PLAN.md#phase-3).

<a id="p3-01"></a>

### P3-01 — Owner proposal authoring

[Plan and rationale](LONG-TERM-PLAN.md#p3-01) · **Depends on:** P1-04, P2-02.

- [x] Add proposal schema, token-hash lookup indexes, proposal-to-project uniqueness and shared validators for scope, deliverables, assumptions, timeline, amount/currency, revision/support terms and validity.

- [x] Build /admin/proposals and /admin/proposals/:proposalId with draft creation/editing, milestone authoring and controlled sending/revision behavior.

- [x] Validate lead/workspace relationship and proposal lifecycle in services; document how changed proposals are reissued and previous capabilities invalidated.

- [x] Test draft validation, owner-only access, wrong-workspace leads, illegal edits/transitions and preserved accepted proposal content.

**Acceptance:** An owner can prepare a valid proposal tied to a qualified lead, with stable terms and proposed milestones suitable for conversion.

**Evidence / blockers:** Completed locally on 2026-09-15. `0008_p3_proposal_authoring.sql` and the
new Drizzle schema add workspace-scoped proposals/proposed milestones, token-hash/project uniqueness,
and tenant-consistent foreign keys. Owner-only Worker integration tests cover draft authoring, foreign
workspace/ineligible leads, malformed/expired terms, and accepted-content immutability; validator,
schema, and React tests cover canonical terms, database constraints, UI states, milestone authoring,
and cache refresh. Passed `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and
`pnpm --filter @clientflow/db db:check`; API local smoke applied `0008` in an isolated D1 database.
P3-02 sending, token issuance, public routes, and deployment acceptance remain intentionally out of
scope and unchecked.

<a id="p3-02"></a>

### P3-02 — Token viewing, sending and prospect actions

[Plan and rationale](LONG-TERM-PLAN.md#p3-02) · **Depends on:** P3-01, P1-01.

- [x] Implement sending through the existing email service, PROPOSAL_SENT activity and controlled lead updates; generate opaque tokens, store safe hashes and support expiry/revocation.

- [x] Build /proposal/:token plus acceptance and request-change screens in apps/start; implement scoped public GET and action APIs, including decline behavior described in the design.

- [x] Protect public writes with validation, bot verification and rate limits; prevent proposal token exposure in logs, telemetry, referrers and shared caches.

- [x] Implement changes-requested/declined/expired/unavailable UI and lifecycle handling; test guessed, revoked, expired and wrong tokens plus resending/reissuing behavior.

**Acceptance:** A sent proposal is reachable only through its valid capability; permitted responses update its lifecycle and history without granting authenticated project access.

**Evidence / blockers:** Completed locally on 2026-09-15 from commit `89e6417` plus the
verification fixes that followed. The browser journey at `127.0.0.1` rendered the token-scoped
proposal and separately verified guessed/revoked concealment plus changes-requested, declined and
expired states. Worker coverage now proves opaque-token hashing, controlled lead/activity writes,
expiry/revocation, resend token rotation, reissue revision copying, action-scoped Turnstile,
IP/token rate limits and private no-store/no-referrer responses; React coverage proves every public
state and independent `proposal_request_changes` / `proposal_decline` verification tokens. The
localhost browser's external Turnstile iframe did not complete, so the protected write was verified
at the Worker and React integration boundaries rather than claimed as a live challenge pass. The
P3-03 atomic acceptance/conversion mutation remains intentionally separate; P3-02 exposes its
acceptance section without granting client access. Passed `pnpm lint`, `pnpm typecheck`, `pnpm test`
(including 51 Worker tests and 9 Playwright journeys), `pnpm build`, and
`pnpm --filter @clientflow/db db:check`; local D1 migration `0009` applied successfully.

<a id="p3-03"></a>

### P3-03 — Atomic acceptance and conversion

[Plan and rationale](LONG-TERM-PLAN.md#p3-03) · **Depends on:** P3-02, P2-01, P2-02, P2-03.

- [x] Implement an acceptance service that validates proposal state/token, records acceptance, creates or reuses the correct workspace-scoped client, establishes invitation/user and project memberships, and creates the project and proposed milestones.

- [x] Commit proposal CONVERTED, its project link, lead CLIENT_CREATED and acceptance/client/project activity consistently; create CLIENT_CREATED only when a client is actually created.

- [x] Handle existing email/client identity relationships without granting unrelated project access; return a minimal onboarding result and direct the prospect to client authentication.

- [x] Send onboarding/acceptance notifications after commit and record safe delivery failure/retry state; never roll back or repeat successful conversion because email failed.

- [x] Test double-clicks, concurrent acceptance, retries after lost responses, expired/revoked tokens, invalid states, existing clients, cross-workspace email matches and injected failures at conversion writes.

**Acceptance:** Acceptance creates exactly one project and the intended memberships/milestones/events, or no partial conversion; retries recover the same result and post-commit email failures do not duplicate data.

**Evidence / blockers:** Completed locally 2026-09-16 and released with P3-04 in PR #5 / merge `5f8b059`. Migration `0010_p3_acceptance_conversion.sql` adds durable conversion and onboarding-delivery state, a workspace-scoped primary-email uniqueness rule, and `CLIENT_CREATED`. The public acceptance route is Turnstile/rate-limit protected and returns an idempotent minimal onboarding result. Worker/D1 coverage verifies exactly-one conversion under concurrent attempts, lost-response retry, revoked/expired/unavailable tokens, same-workspace reuse, cross-workspace isolation, email failure after commit, and full rollback on an injected write failure. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `git diff --check`, staging browser acceptance and the production migration/deployment gate passed; P3-04 records the live release evidence.

<a id="p3-04"></a>

### P3-04 — Flagship journey and proposal release

[Plan and rationale](LONG-TERM-PLAN.md#p3-04) · **Depends on:** P3-03, P2-04, P2-05.

- [x] Cover inquiry, owner qualification, proposal creation/sending, public review, acceptance, client authentication, milestone revision/resubmission/approval and expected activity in one E2E journey.

- [x] Add negative E2E/integration assertions for project isolation after conversion and email failure after successful acceptance followed by retry.

- [x] Run CI, concurrency/rollback tests and production smoke checks; document new migrations/contracts and release proposal functionality with safe production token/log configuration.

**Acceptance:** The flagship E2E journey and negative cases pass locally; proposal release evidence includes atomicity, membership isolation and post-commit email failure handling.

**Evidence / blockers:** Released 2026-09-16 in PR #5 / merge `5f8b059`. The serialized local Playwright suite passes all 10 journeys, including the complete inquiry-to-qualification-to-proposal-to-conversion-to-authentication-to-revision/approval path, and the Worker/D1 suite passes all 57 tests covering concurrent acceptance, lost-response retry, rollback injection, same-workspace reuse, cross-workspace isolation and post-commit notification failure/retry without duplicate conversion. Migration `0011_p3_e2e_email_capture.sql` and explicit `capture` mode restrict raw-link capture to staging and synthetic `example.test` recipients; production remains `resend` and has no capture failure fixture. The live staging browser completed proposal creation/send, Turnstile public review and acceptance, client magic-link authentication, revision request, resubmission, approval and activity verification; a foreign project remained concealed, and guarded cleanup confirmed zero synthetic projects, users, inquiries and outbox rows. Pull-request CI run `35069438866` passed, then deployed-staging run `35069745644` passed 5/5 smoke checks. Production recovery state was recorded outside the repository, migrations `0008`-`0011` applied with none pending, and API/start/client versions `122cf37b-675f-417a-bc1c-f5ae33200f1d`, `e2d9d817-3f3e-4829-9ecc-bb5778a056ed`, and `419dc4ea-b580-4206-bca0-1a1e633357d9` were deployed from the merged commit. Production health, exact-origin CORS, unknown-origin denial, both SPA deep-link fallbacks, inquiry UI, client login UI, secure-cookie configuration, Resend mode and absence of capture configuration were verified. `docs/PHASE3-OPERATIONS.md` records capture restrictions, migration/deploy order, retry diagnostics, safe logging, cleanup and recovery/forward-fix procedure.

### Phase 3 completion gate

- [x] The full flagship journey passes from inquiry through proposal acceptance, login, revision and approval. Concurrent acceptance creates exactly one conversion, and email failure after commit cannot duplicate records.

**Gate evidence:** Closed 2026-09-16. PR #5 CI and the post-merge staging workflow passed; the guarded staging browser journey and negative isolation check passed and all synthetic data/captured links were removed. Production was migrated and deployed from merge `5f8b059`, with all migrations applied and the three released Worker versions recorded above. Atomicity and delivery-failure recovery remain enforced by the 57-test Worker/D1 contract suite, while production keeps only hashed proposal capabilities and Resend delivery.

<a id="phase-4"></a>

## Phase 4 — files + notifications

**Outcome:** Add controlled project files and reliable workflow notifications.

**Entry dependencies:** Phase 3 for the complete lifecycle; file access reuses Phase 2 authorization.

[Corresponding phase](LONG-TERM-PLAN.md#phase-4).

<a id="p4-01"></a>

### P4-01 — R2 storage and file authorization

[Plan and rationale](LONG-TERM-PLAN.md#p4-01) · **Depends on:** P2-01, P2-02, P0-03.

- [x] Activate isolated R2 bindings and add file metadata/migrations with project/workspace, optional milestone, uploader, original name, content type, size and availability state.

- [x] Implement authenticated upload/download APIs with project access checks, bounded file type/size policy, safe content disposition and server-generated keys; never expose bucket listing or trust client-supplied r2_key.

- [x] Recheck authorization before finalization/download; handle aborted uploads, object-write failure, metadata-finalization failure and orphan cleanup without presenting missing objects as valid files.

- [x] Finalize available metadata and FILE_UPLOADED activity consistently; test wrong-project files/milestones, revoked access, oversized/disallowed files and all partial failure boundaries.

**Acceptance:** Only authorized users can access files; completed files have matching metadata/objects/activity and interrupted operations have a documented cleanup/recovery path.

**Evidence:** Closed 2026-09-22 at user direction after local/browser verification and staging topology deployment. `0012_add_project_files.sql` creates the workspace/project/milestone-constrained metadata table; the API owns private local/staging/production `FILES` bindings, Worker-mediated upload/download routes, policy validation, finalization/activity atomicity and documented pending-upload cleanup. Fresh D1 migration smoke, `pnpm lint`, `pnpm typecheck`, `pnpm build`, DB schema check, six staging/production Wrangler dry-runs, 66 Worker tests and all 11 local Playwright journeys pass. Browser coverage includes authorized owner upload, client listing/download, wrong-project concealment and the delivery workflow.

<a id="p4-02"></a>

### P4-02 — File browser and delivery workflow

[Plan and rationale](LONG-TERM-PLAN.md#p4-02) · **Depends on:** P4-01, P2-03.

- [x] Build project files routes with upload progress, listing, download, metadata and actionable failure/retry states for permitted client and owner roles.

- [x] Allow milestone deliverable association and final-delivery presentation; preserve explicit project completion and client review actions.

- [x] Test keyboard/mobile upload/download behavior, revoked access during upload, failed upload recovery and affected files/activity query invalidation; extend the flagship journey with a deliverable.

**Acceptance:** Owner and client can exchange authorized deliverables, review them in context and complete an engagement with accurate files and timeline views.

**Evidence:** Closed 2026-09-22 at user direction after local/browser verification and staging topology deployment. Authorized owner/client paginated file listings return only available, safe metadata; upload activity carries safe file context; the client files route and owner project panel provide milestone association, progress/cancel/retry, authenticated downloads and final-delivery presentation. The full local gate passes with 66 Worker tests, 22 client tests and 11 serialized Playwright journeys. Browser evidence includes the file-enabled owner/client engagement plus a 390px keyboard-focus check.

<a id="p4-03"></a>

### P4-03 — Notification expansion and recovery

[Plan and rationale](LONG-TERM-PLAN.md#p4-03) · **Depends on:** P1-01, P3-03, P4-01.

- [x] Add inquiry/owner, proposal-ready/accepted, milestone-ready-for-review, file, comment and project-completed notifications as appropriate, with authorization-derived recipients and minimal private content.

- [x] Add owner-visible failed-delivery diagnosis and resend actions; apply deduplication/retry rules so retries do not rerun acceptance, milestone or upload transitions.

- [x] Test provider timeouts/failures after commit, duplicate retry requests, correct recipient isolation and template links across local/production.

- [x] Validate R2/email production bindings, file limits and log redaction locally and on production custom domains; update operational documentation and run CI plus the file-extended E2E suite before release.

**Acceptance:** Notifications reach intended recipients; failed sends can be retried safely and provider outages leave authoritative workflow records intact.

**Evidence:** Closed 2026-09-22 at user direction after local/browser verification and staging topology deployment. Migration `0013_notification_deliveries.sql` now applies cleanly from an empty database. Recipient-derived workflow delivery records cover inquiry, proposal acceptance, milestone-ready, file, comment and project-completed events without storing message content or capabilities; fixed idempotency keys, conditional claims and five-minute stale-`SENDING` recovery keep retries separate from business transitions. The owner-only diagnostics page exposes masked recipients, safe failure codes and retry actions. Worker coverage proves recipient isolation, actor exclusion, provider failure, deduplication, concurrent claim and stale recovery; React coverage proves failure/empty/retry states. `docs/PHASE4-OPERATIONS.md` documents R2/orphan and notification recovery. The full local lint/typecheck/test/build gate, schema check, six deployment dry-runs, 66 Worker tests, 22 client tests and 11 Playwright journeys pass.

### Phase 4 completion gate

- [x] Authorized uploads/downloads and delivery work in local and production topology; failed uploads never appear as available files, unauthorized access is denied, and notification retries do not repeat business actions.

**Gate evidence:** Closed 2026-09-22 at user direction. Local D1/browser and staged topology evidence is recorded above; production release verification remains documented in `docs/PHASE4-OPERATIONS.md` for the deployment owner.

<a id="phase-5"></a>

## Phase 5 — public showcase hardening

**Outcome:** Complete the core product with safe public evidence and operational readiness.

**Entry dependencies:** Phases 0–4; security and accessibility must already exist before this hardening phase.

[Corresponding phase](LONG-TERM-PLAN.md#phase-5).

<a id="p5-01"></a>

### P5-01 — Retired public tour

**Status:** Retired 2026-09-24. The separate visitor feature, Workers, D1/R2 resources and test
suite are no longer part of the product. Portfolio evidence may use synthetic local fixtures and
screenshots; this workstream is not a current acceptance gate.

**Historical evidence:** The public tour was previously marked complete 2026-09-23 after a separate
API/start deployment, dedicated D1/R2 provisioning, read-only Playwright smoke, Worker isolation
tests and screenshot review. These dated results describe removed infrastructure and do not imply
current availability.

### P5-02 — Discovery, analytics and audit refinements

[Plan and rationale](LONG-TERM-PLAN.md#p5-02) · **Depends on:** P1-04, P2-04, P3-04.

- [x] Add search/filtering to owner lead, proposal, client and project collections with bounded pagination and useful status/date filters.

- [x] Add useful owner summaries for lead conversion/pipeline, active projects and pending milestone reviews; define metric calculations and test synthetic boundary cases.

- [x] Review event completeness, safe audience-specific metadata and timeline pagination; add audit coverage for important previously uncovered operations.

- [x] Test cross-workspace collection/aggregate isolation, filter correctness, event ordering and query counts to avoid N+1 patterns.

**Acceptance:** The owner can locate work and trust scoped summaries; filtering and analytics cannot reveal another workspace or bypass collection limits.

**Evidence / blockers:** Implemented and locally verified 2026-09-23. Four owner collections now have validated literal name/title search, status and UTC creation-date filters, stable cursor pages (20 default, 100 maximum), and a pageable client picker. An owner-only summary uses workspace-scoped business tables for all-time inquiry conversion, lead-status counts, active projects, and pending reviews. Proposal revoke/reissue, standalone client creation, project activation/delivery, and milestone creation write atomic audit events; owner lead activity is cursor-paged and metadata-redacted. `pnpm lint`, `pnpm typecheck`, `pnpm test` (77 Worker tests and 12 local Playwright passes, with the unrelated demo-only test skipped), `pnpm build`, `pnpm --filter @clientflow/db run db:check`, and `git diff --check` passed. Worker cases cover foreign workspace and cursors, filter/date boundaries, conversion edge cases, event ordering/failed transitions, and one-query project pages at sizes 1 and 100; local `EXPLAIN QUERY PLAN` confirms use of the new composite indexes. Migration `0014_owner_discovery_audit.sql` applied locally and to staging. The API and client staging Workers were deployed, a remote migration list has no pending files, and read-only staging Playwright smoke passed 5 checks. See [P5-02 evidence and metric contract](docs/PHASE5-OWNER-DISCOVERY.md). The retired staging smoke did not establish production readiness. Current CI/merge, production recovery, migration, deployment and controlled custom-domain checks remain release gates; this checklist closure does not claim a production release.

<a id="p5-03"></a>

### P5-03 — Accessibility, performance and abuse hardening

[Plan and rationale](LONG-TERM-PLAN.md#p5-03) · **Depends on:** P4-03, P5-02.

- [x] Audit keyboard navigation, focus/error handling, accessible names, contrast and responsive layouts across the wizard, login, proposals, review and files; fix loading/empty/success/error inconsistencies.

- [x] Measure route bundles, duplicate requests, D1 query plans/counts and timeline/file performance; add route splitting and lazy admin components where useful, keeping Worker operations bounded.

- [x] Review route/identity/IP rate limits for inquiries, login/verification, proposal actions, uploads and comments; test throttling, recovery and trusted-origin enforcement.

- [x] Run regression checks for resource isolation, token leakage/caching, unsafe content rendering and secrets in logs, bundles or public artifacts; record findings and fixes.

**Acceptance:** Critical journeys pass accessibility and abuse checks; measured performance issues are resolved or documented with explicit acceptable limits and no security blockers remain.

**Evidence / blockers:** Local hardening verified 2026-09-23; P5-03 acceptance remains open pending full manual keyboard/zoom/contrast/screen-reader review across all critical states. Lazy start/client routes reduced shared entry gzip sizes from 154.36/161.69 KiB to 118.49/124.07 KiB; production-preview cold `/start` and `/login` loaded no proposal/owner chunk. The synthetic browser journey observed one milestone-list and one file-list GET; Worker tests held file/activity listing to one/two D1 statements at page sizes 1 and 100, with index use confirmed by `EXPLAIN QUERY PLAN`. Exact write-Origin enforcement and separate 60-second upload/comment user/IP limits fail closed; the demo has no write bindings. `pnpm lint`, `pnpm typecheck`, `pnpm build`, schema check, diff check, three staging dry-runs, root `pnpm test` (45 unit, 82 Worker, 15 local browser passes; one demo-only skip), then 83 Worker tests and targeted flagship browser checks after final cases all passed. Axe scans covered initial and revealed synthetic states; keyboard/error focus, 390px and simulated 200% entry checks passed. Public-artifact review found no secret signature or customer data in changed bundles/docs and visually inspected the synthetic demo screenshot. See [P5-03 evidence](docs/PHASE5-HARDENING.md). The separate 2026-09-23 staging path was retired; current production deployment evidence is in [Phase 5 release evidence](docs/PHASE5-RELEASE-EVIDENCE.md).

<a id="p5-04"></a>

### P5-04 — Core completion and operational handoff

[Plan and rationale](LONG-TERM-PLAN.md#p5-04) · **Depends on:** P5-02, P5-03.

- [ ] Run full CI, the flagship file-enabled E2E journey and negative/concurrency suites against isolated local state; verify all required feature completion evidence is recorded.

- [x] Rehearse deployment and D1 recovery with current migrations, review R2 orphan/recovery handling and notification retry procedures, and verify local/production resource separation.

- [x] Finalize setup, deployment, rollback/forward-fix, backup/recovery, auth provisioning/revocation, error investigation documentation; document operator checks for failures and usage.

- [ ] Validate production domains, bindings, email, Turnstile, cookie/CORS behavior and controlled smoke flows; reconcile implemented contracts with source documents and close the core release gate.

**Acceptance:** One operator can deploy, diagnose and recover the product from documented procedures; all core acceptance gates have evidence and public artifacts are production-data-safe.

**Evidence / blockers:** Local gate, passing PR CI, production Worker versions, migrations,
controlled custom-domain smoke, disposable D1 Time Travel recovery, private R2 file check, and
guarded synthetic cleanup are recorded in [Phase 5 release evidence](docs/PHASE5-RELEASE-EVIDENCE.md).
Production is deployed. Manual accessibility, live cookie attributes, distinct client-role review,
remaining notification/negative smoke, and full source-contract reconciliation remain open, so
P5-04 acceptance is not yet met.

### Phase 5 completion gate

- [ ] All core workstream tasks and common completion criteria pass with linked evidence. The
  production workflow and local synthetic evidence are accurate, and no real customer data or
  credentials appear in public artifacts.

**Gate evidence:** Partial evidence is linked from P5-04 above. P5-03 and P5-04 acceptance remain
open; the Phase 5 gate is not yet met.

<a id="phase-6"></a>

## Phase 6 — later SaaS-grade extensions

**Outcome:** Retain a bounded, validation-gated roadmap without forcing speculative complexity into the core release.

**Entry dependencies:** Core completion plus evidence of a real need for each individual extension.

[Corresponding phase](LONG-TERM-PLAN.md#phase-6).

**Default disposition: deferred.** Select extensions independently through P6-01; do not implement this entire backlog merely to complete the checklist.

<a id="p6-01"></a>

### P6-01 — Extension selection and architecture review

[Plan and rationale](LONG-TERM-PLAN.md#p6-01) · **Depends on:** P5-04.

- [ ] Collect operator/client feedback and identify the measurable problem solved by a proposed extension; record selected versus deferred disposition with rationale.

- [ ] For each selected extension, define actors, permissions, data changes, compatibility/migrations, bounded delivery steps and tests before implementation.

- [ ] Document any deliberate changes to architecture invariants and introduce queues/jobs only when a concrete workload requires them.

**Acceptance if selected:** Each selected extension has an implementable scope and acceptance gate; unvalidated ideas remain deferred and do not block core completion.

**Evidence / selection:** Deferred; no implementation selected or completed.

<a id="p6-02"></a>

### P6-02 — Workspace, team and branding extension

[Plan and rationale](LONG-TERM-PLAN.md#p6-02) · **Depends on:** P6-01; only if selected.

- [ ] If selected, implement workspace selection/provisioning, team invitations and ADMIN/TEAM_MEMBER/client-admin/member permissions with membership lifecycle controls.

- [ ] If selected, add multiple client users and workspace branding through scoped configuration and safe asset handling.

- [ ] Validate role/action/resource matrices, tenant isolation, invitation/revocation behavior, existing single-workspace migration and branded client UX.

**Acceptance if selected:** Selected team/branding capabilities work without weakening existing workspace/project isolation or breaking single-owner operation.

**Evidence / selection:** Deferred; no implementation selected or completed.

<a id="p6-03"></a>

### P6-03 — Commercial and maintenance extension

[Plan and rationale](LONG-TERM-PLAN.md#p6-03) · **Depends on:** P6-01; only if selected.

- [ ] If selected, implement invoicing/retainer records and their validated business states, amounts/currency, client visibility and reconciliation requirements.

- [ ] If selected, implement support/maintenance requests and project deployment/domain records with owner/client permissions and no exposed credentials.

- [ ] Add migration, authorization, state transition and end-to-end tests for each selected commercial workflow; document operational limitations.

**Acceptance if selected:** Selected commercial/maintenance workflows solve the recorded need and pass financial-data integrity, authorization and migration checks.

**Evidence / selection:** Deferred; no implementation selected or completed.

<a id="p6-04"></a>

### P6-04 — Integrations, reporting and automation extension

[Plan and rationale](LONG-TERM-PLAN.md#p6-04) · **Depends on:** P6-01; only if selected.

- [ ] If selected, add scoped/revocable API keys, signed webhooks, delivery retry controls and versioned public API/OpenAPI documentation; test secret handling and access limits.

- [ ] If selected, add CSV exports, reports/monthly reports and scheduled reminders with tenant-scoped data, safe export content and idempotent scheduling/delivery.

- [ ] If selected, add realtime updates and further CI/CD hardening with measured benefit; document job failures, retry/monitoring behavior and rollback.

- [ ] Test each selected integration for cross-tenant leakage, replay/duplicate delivery, provider failures and bounded runtime/resource use.

**Acceptance if selected:** Selected integrations and jobs have tested permissions, safe retries and operational visibility; public contracts are documented and core workflows remain compatible.

**Evidence / selection:** Deferred; no implementation selected or completed.

### Phase 6 completion gate

- [ ] No blanket Phase 6 completion requirement applies to the core product. Each selected extension needs a documented use case, bounded implementation scope, migration/security design, tests and release evidence; unselected items remain deferred.

**Gate evidence:** Deferred; core completion does not depend on this phase.

## Requirement coverage and source traceability

| Source requirement                                                        | Owning workstreams                                                   |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| FR-1 Prospect intake                                                      | P1-02, P1-03                                                         |
| FR-2 Lead lifecycle                                                       | P1-04, P3-02, P3-03                                                  |
| FR-3 Proposal workflow                                                    | P3-01, P3-02                                                         |
| FR-4 Automatic conversion                                                 | P3-03, P3-04                                                         |
| FR-5 Client authentication                                                | P1-01, P2-01                                                         |
| FR-6 Project isolation                                                    | P2-01–P2-04, P3-03, P4-01                                            |
| FR-7 Milestones                                                           | P2-03                                                                |
| FR-8 Feedback                                                             | P2-03, P2-04                                                         |
| FR-9 Files                                                                | P4-01, P4-02                                                         |
| FR-10 Activity                                                            | P1-03, P1-04, P2-02–P2-04, P3-02, P3-03, P4-01, P5-02                |
| FR-11 Owner operating console                                             | P1-01, P1-04, P2-02, P2-03, P3-01, P5-02                             |
| FR-12 Portfolio evidence                                                         | P5-04                                                                |
| Security, threat model, privacy and isolation                             | P0-02, P0-03, P1-01, P1-03, P2-01, P3-02, P3-03, P4-01, P5-03 |
| Reliability, relational integrity, transaction boundaries and idempotency | P0-03, P1-01, P1-03, P2-03, P3-03, P4-01, P4-03                      |
| Performance, indexing, bounded queries and caching                        | P0-03, P1-04, P2-01–P2-04, P4-01, P5-02, P5-03                       |
| Usability, accessibility and frontend organization                        | P0-02, P1-02, P1-04, P2-01–P2-04, P3-02, P4-02, P5-03                |
| Maintainability, package boundaries and typed contracts                   | P0-01, P0-02; common completion standard in every phase              |
| Observability, safe activity and provider diagnostics                     | P0-02, P1-03, P2-04, P4-03, P5-02, P5-04                             |
| Testing, CI/CD, environments, deployment and recovery                     | P0-03, P0-04, P2-05, P3-04, P4-03, P5-04                             |
| Rule-based scoring                                                        | P1-02, P1-03                                                         |
| V2 search/filtering, analytics and audit improvements                     | P5-02                                                                |
| V3 team/branding, commercial, integration and operational extensions      | P6-01–P6-04, conditional                                             |

Source references:

- [AGENTS.md: Definition of Done](AGENTS.md#definition-of-done-for-a-feature), [Product Phasing](AGENTS.md#product-phasing), and its application/package, security, state-machine and engineering constraints.
- [SYSTEM-DESIGN.md §5](SYSTEM-DESIGN.md#5-core-business-workflows), [§6](SYSTEM-DESIGN.md#6-functional-requirements), [§7](SYSTEM-DESIGN.md#7-non-functional-requirements), §§8–17 (data, contracts, threats, scoring, activity and consistency), and §§18–21 (testing, deployment, showcase and roadmap).
- [SYSTEM-ARCHITECTURE.md §5](SYSTEM-ARCHITECTURE.md#5-dependency-rules), §§6–24 (runtime, authorization, sequences and infrastructure), [§25](SYSTEM-ARCHITECTURE.md#25-testing-architecture), [§26](SYSTEM-ARCHITECTURE.md#26-cicd-architecture), [§27](SYSTEM-ARCHITECTURE.md#27-environment-isolation), and [§30](SYSTEM-ARCHITECTURE.md#30-architectural-invariants).
