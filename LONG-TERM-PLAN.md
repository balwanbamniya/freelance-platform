# Long-Term Implementation Plan

Phased delivery strategy paired with the authoritative [implementation checklist](CHECKLIST.md).

The numbered phases come from [SYSTEM-DESIGN.md §21](SYSTEM-DESIGN.md#21-delivery-roadmap). [SYSTEM-ARCHITECTURE.md §28](SYSTEM-ARCHITECTURE.md#28-architecture-evolution-path) provides the evolution path, not a separate numbered roadmap. Both documents follow [AGENTS.md](AGENTS.md), the design requirements and the architecture invariants.

**Baseline before these planning files (2026-09-07):** the repository contained AGENTS.md, SYSTEM-DESIGN.md and SYSTEM-ARCHITECTURE.md only. No application, infrastructure or test implementation is claimed complete. No delivery dates are assumed.

**Release interpretation:** Phases 0–2 establish V1, Phases 3–5 complete the V2/core showcase target, and Phase 6 retains conditional V3 extensions. Proposals stay in Phase 3. Phase 2 uses owner-created clients/projects. Owner authentication and minimal email delivery move forward to Phase 1 because a secure owner console cannot wait for Phase 2; Phase 2 extends that authentication, Phase 3 adds proposal mail, and Phase 4 expands notifications. These are dependency clarifications, not a renumbering of the source roadmap.

## Synchronization protocol

- CHECKLIST.md is the sole authoritative task-status record. LONG-TERM-PLAN.md explains scope, sequencing and acceptance; it does not duplicate completion percentages or status tables.
- Both files use identical phase names and stable workstream IDs, with reciprocal links. Keep IDs stable when reordering; do not reuse retired IDs for unrelated work.
- Update both files in the same change whenever scope, dependencies, phase placement or acceptance criteria change. Update the coverage map in both if requirement ownership changes.
- Check a task only after its result is verified. Add evidence under its checklist workstream (commit/PR, test command and result, staging check or document link). Partial work stays unchecked; annotate blockers and the next action there.
- Check a phase gate only when every required task and workstream acceptance criterion in that phase meets the common completion standard. Conditional Phase 6 work remains explicitly deferred until selected; an unchecked deferred task is not a core-release blocker.
- Before closing a phase, compare headings/IDs, links, dependencies and acceptance wording across both files. If implementation changes an architectural decision, deliberately update the source documents and both planning files together.

## Common completion standard

Every implemented feature must meet all applicable criteria before its tasks are considered complete:

- End-to-end behavior works with canonical runtime validation, safe typed DTOs/errors and thin HTTP handlers calling testable services.
- API authorization verifies identity, workspace and resource membership on reads and writes; child resources belong to the authorized parent. Route guards and browser caches are never authorization.
- Critical state changes and activity are consistent through D1-compatible atomic operations; retry/concurrency behavior is tested. External email does not repeat committed business actions.
- UI supports loading, empty, success and error states, keyboard access and responsive layouts. Mutations refresh related TanStack Query state and identity changes clear private cached data.
- Relevant unit, Worker/D1 integration, React and Playwright tests pass, including negative isolation and failure cases. CI runs frozen-lockfile install, lint, typecheck, tests and build.
- Queries and input sizes are bounded, indexes are deliberate, file bytes stay in R2, and Worker requests avoid heavy/long-running work.
- Logs, fixtures, demos, screenshots and public source contain no secrets or real client data; environments and data-store credentials are isolated.
- Migrations, contracts, source architecture documents and operator instructions reflect the implementation; release checks use staging before real customer traffic.

<a id="phase-0"></a>

## Phase 0 — foundation

**Outcome:** Establish a runnable, testable three-application monorepo with safe local and staging foundations.

**Entry dependencies:** None; the repository currently contains design documents only.

[Corresponding phase](CHECKLIST.md#phase-0).

<a id="p0-01"></a>

### P0-01 — Repository and tooling

[Tasks and completion evidence](CHECKLIST.md#p0-01)

**Outcome:** Scaffold the prescribed topology and reproducible development commands.

**Dependencies:** None.

**Approach:** Use pnpm workspaces and Turborepo only for task orchestration. Pin compatible tool versions during implementation and keep package dependency directions explicit.

**Delivery scope:**

- Create exactly apps/start, apps/client and apps/api plus packages/db, ui, validators, auth, types and config; add migrations and tests/e2e. Keep the marketing site outside this repository and /admin inside apps/client.
- Configure pnpm, the lockfile, TypeScript base/shared configuration, Biome and package exports; use root dev, build, lint, typecheck and test scripts backed by package-level tasks.
- Configure task dependencies, build outputs and environment-aware caching; keep development tasks persistent and uncached. Prohibit circular imports, cross-app feature imports and frontend imports of D1/R2 runtime code.

**Exit criteria:** A clean install and all root checks succeed; each app starts and the package graph respects the documented boundaries.

<a id="p0-02"></a>

### P0-02 — Application and contract foundations

[Tasks and completion evidence](CHECKLIST.md#p0-02)

**Outcome:** Provide shared infrastructure without prematurely building product features.

**Dependencies:** P0-01.

**Approach:** Use React, Vite, React Router, Tailwind CSS, shadcn/ui, TanStack Query and React Hook Form in the frontends; use Hono on Workers with portable shared Zod validators.

**Delivery scope:**

- Create feature-oriented frontend shells, providers and one typed API client per frontend; expose Hono RPC types through contract-safe exports without importing backend implementation into browser bundles.
- Create the API composition root, thin route conventions, service/use-case boundaries, environment typing and central safe error mapping for 400/401/403/404/409/429/500 responses.
- Add reusable accessible UI primitives and shared validation conventions; reserve packages/types for types that cannot be inferred from canonical contracts.
- Add request IDs, redacted structured logging and deliberate security headers; separate business activity from operational diagnostics and document public versus secret configuration.

**Exit criteria:** The two frontends can call a typed API smoke endpoint; invalid requests return safe errors and browser builds contain no server secrets or runtime bindings.

<a id="p0-03"></a>

### P0-03 — Data and environment foundations

[Tasks and completion evidence](CHECKLIST.md#p0-03)

**Outcome:** Make relational isolation and repeatable migrations available before customer features.

**Dependencies:** P0-01, P0-02.

**Approach:** Keep D1 bindings in apps/api and Drizzle schema/relations in packages/db. Add feature tables incrementally; establish the workspace root before storing inquiries.

**Delivery scope:**

- Create baseline workspace/user membership schema, generated IDs, timestamps, foreign keys and appropriate indexes; document the tenant ownership chain and migration naming/application process.
- Configure local Workers and D1, synthetic seed fixtures and separate local/staging/production resource conventions; document R2, Turnstile and email bindings for later activation.
- Add secret exclusions and safe configuration instructions without committing .env files, credentials, tokens or real customer records; distinguish VITE_* public values from API-only secrets.
- Validate D1-compatible atomic-write techniques in the Workers test environment before relying on transaction APIs; document the approach for conditional writes, uniqueness, concurrent requests and rollback.
- Document staging deployment, migration ordering, production backup/recovery prerequisites and frontend SPA route handling across start, client and api subdomains.

**Exit criteria:** Migrations apply from empty local and staging databases; synthetic seeds are reproducible and an injected relational failure proves the chosen atomic-write mechanism rolls back.

<a id="p0-04"></a>

### P0-04 — Verification and CI baseline

[Tasks and completion evidence](CHECKLIST.md#p0-04)

**Outcome:** Make regressions visible from the first feature.

**Dependencies:** P0-01, P0-02, P0-03.

**Approach:** Use Vitest for pure code, the Workers Vitest integration for D1-backed behavior, React Testing Library for UI and Playwright for journeys.

**Delivery scope:**

- Configure unit, Worker integration, React and E2E harnesses with synthetic fixtures and isolated test resources.
- Add a pull-request pipeline running pnpm install --frozen-lockfile, pnpm lint, pnpm typecheck, pnpm test and pnpm build; document a selected-branch/staging E2E job.
- Add smoke coverage for API errors, database migration/application and frontend rendering; document local setup and CI troubleshooting in the implementation README.

**Exit criteria:** CI passes from a fresh checkout and intentionally failing representative tests fail their respective jobs.

### Phase 0 completion gate

All foundation workstreams pass; a fresh checkout installs, migrates a local database, runs the applications, and passes CI. A staging smoke test proves frontend-to-API connectivity without production data.

<a id="phase-1"></a>

## Phase 1 — inquiry + owner lead management

**Outcome:** Deliver usable prospect intake and a securely authenticated owner lead console.

**Entry dependencies:** Phase 0; complete P1-01 before exposing any owner routes.

[Corresponding phase](CHECKLIST.md#phase-1).

<a id="p1-01"></a>

### P1-01 — Owner access and early email prerequisite

[Tasks and completion evidence](CHECKLIST.md#p1-01)

**Outcome:** Protect the Phase 1 owner console using the authentication model that Phase 2 will extend.

**Dependencies:** P0-03, P0-04.

**Approach:** Bring the minimum auth and email dependencies forward while preserving phase numbering. Bootstrap one owner/workspace through a trusted administrative setup procedure, never public role assignment.

**Delivery scope:**

- Implement trusted owner provisioning and the required user, workspace membership, auth_sessions and magic_link_tokens migrations; establish server-side OWNER/CLIENT vocabulary and resource-aware permission helpers.
- Implement owner magic-link request/verification, session bootstrap and logout with cryptographic tokens, hashed storage, expiry, revocation and atomic one-time token consumption plus session creation.
- Introduce a provider-independent email service with a test adapter and production-capable magic-link delivery; keep tokens out of application logs and return non-enumerating login responses.
- Configure host-only API HttpOnly cookies, Secure in production, deliberate SameSite behavior, credentialed client requests, exact-origin CORS and mutation-origin/CSRF protection; keep the start app out of authenticated session use.
- Add rate limits for login and verification; test expired/replayed tokens, revoked sessions, concurrent verification, unauthorized role assignment and cross-workspace owner access.

**Exit criteria:** The bootstrapped owner signs in by email and can sign out; public/client principals cannot access owner APIs, and concurrent token verification creates at most one valid login result.

<a id="p1-02"></a>

### P1-02 — Inquiry wizard and explainable scoring

[Tasks and completion evidence](CHECKLIST.md#p1-02)

**Outcome:** Collect an actionable project brief without requiring a prospect account.

**Dependencies:** P0-02.

**Approach:** Use canonical Zod validation and feature-local wizard state. Scoring is transparent guidance, never a binding quote or a client-selected qualification state.

**Delivery scope:**

- Build /start, /inquiry and /inquiry/success with project type, dynamic requirements, integrations, design readiness, auth/payment needs, budget, timeline and contact/context fields.
- Implement shared bounded field validation, normalized email/URLs and pure rule-based scoring with explanatory reasons; show accessible field errors, step progress and clear next steps.
- Test branching, back/forward navigation, preserved entered values, scoring boundaries, failed submission recovery and keyboard/mobile interaction.

**Exit criteria:** A prospect completes the wizard on mobile or desktop; all branch inputs validate and scoring results are reproducible and explained.

<a id="p1-03"></a>

### P1-03 — Inquiry persistence and abuse controls

[Tasks and completion evidence](CHECKLIST.md#p1-03)

**Outcome:** Persist trustworthy leads and their creation history.

**Dependencies:** P0-03, P1-02.

**Approach:** Use a single inquiry/lead domain object. The API resolves the owner workspace and workflow state; request payloads cannot choose them.

**Delivery scope:**

- Add inquiry schema/indexes and shared DTOs; implement POST /api/inquiries through a service with server normalization, scoring and initial state assignment.
- Enforce Turnstile verification, request/field size limits and route-appropriate rate limiting before public writes; return a minimal confirmation without exposing private lead data.
- Persist INQUIRY_CREATED activity consistently with the inquiry; add bounded event metadata and actor vocabulary for public and authenticated activity.
- Test invalid/oversized bodies, invalid or failed bot verification, rate limits, forbidden state/workspace assignment and atomic inquiry/activity persistence.

**Exit criteria:** A valid submission creates one lead and its activity; rejected submissions create no records and cannot select tenant or qualification status.

<a id="p1-04"></a>

### P1-04 — Owner lead workflow

[Tasks and completion evidence](CHECKLIST.md#p1-04)

**Outcome:** Enable the owner to review and qualify incoming work.

**Dependencies:** P1-01, P1-03.

**Approach:** Keep lead UI in apps/client under /admin and enforce workspace-scoped access in the API. Introduce only the currently supported lifecycle actions.

**Delivery scope:**

- Implement owner lead list/detail APIs and /admin, /admin/leads and /admin/leads/:leadId with bounded pagination, brief/score display and controlled INQUIRY, QUALIFIED and DISCOVERY transitions plus DISQUALIFIED/LOST outcomes.
- Record qualification and other implemented lifecycle changes with activity; reserve proposal-driven states for Phase 3 instead of allowing arbitrary status edits.
- Connect mutations to scoped TanStack Query keys and invalidation; implement loading, empty, success and error states.
- Add UI/integration coverage for owner workflow, illegal transitions and cross-workspace IDs; add a Playwright inquiry-to-owner-qualification journey.

**Exit criteria:** The owner can review and qualify a submitted lead with accurate activity; unauthenticated, client and foreign-workspace requests cannot read or modify it.

### Phase 1 completion gate

A prospect can submit a validated inquiry, and only the authenticated owner can review and qualify it in staging. Abuse, token replay and cross-workspace tests pass; no owner-auth bypass is deployed.

<a id="phase-2"></a>

## Phase 2 — auth + client/project portal

**Outcome:** Deliver the first production-usable client workflow with manually managed client/project creation.

**Entry dependencies:** Phase 1; reuse owner authentication and email rather than replacing them.

[Corresponding phase](CHECKLIST.md#phase-2).

<a id="p2-01"></a>

### P2-01 — Client authentication and memberships

[Tasks and completion evidence](CHECKLIST.md#p2-01)

**Outcome:** Extend the established login system to explicitly authorized clients.

**Dependencies:** P1-01.

**Approach:** Separate commercial clients from user identities. Use explicit project membership for project access, constrained to the same client/workspace; do not grant all projects merely because a user is authenticated.

**Delivery scope:**

- Add clients, client_users and project_members alongside the project schema; enforce unique memberships and tenant-consistent relationships.
- Implement owner-managed client invitations/access provisioning, client magic-link eligibility, /login, session-aware route branches and /account session/logout controls.
- Implement principal construction and access-scoped resource loaders; clear authenticated query caches when identity changes or sessions end.
- Test uninvited email handling, revoked memberships, expired sessions, client-to-admin denial, cross-client/project access and cross-workspace access with synthetic principals.

**Exit criteria:** Only provisioned clients can authenticate into assigned resources; changing identities or resource IDs cannot expose another client’s data.

<a id="p2-02"></a>

### P2-02 — Client and project operations

[Tasks and completion evidence](CHECKLIST.md#p2-02)

**Outcome:** Support actual engagements before proposal automation is available.

**Dependencies:** P2-01.

**Approach:** Owner-created clients/projects are the Phase 2 path; proposal references remain optional until Phase 3. D1 is authoritative for state and derived progress.

**Delivery scope:**

- Implement owner client/project create, read and update services and /admin/clients, /admin/clients/:clientId, /admin/projects and /admin/projects/:projectId; assign project access explicitly.
- Build /dashboard, /projects, /projects/:projectId and overview routes with project status, next actions and progress derived from milestones.
- Add controlled project activation, delivery and completion actions with completion timestamp and PROJECT_CREATED/PROJECT_COMPLETED activity; use preview/delivery URLs until R2 files arrive.
- Validate tenant-consistent foreign keys and legal project actions server-side; test inaccessible projects, empty dashboards, mutation failures and query invalidation.

**Exit criteria:** An owner can create and manage a client engagement and the assigned client sees only its authorized overview; completion and activity remain consistent.

<a id="p2-03"></a>

### P2-03 — Milestones and revision workflow

[Tasks and completion evidence](CHECKLIST.md#p2-03)

**Outcome:** Make client review a controlled, auditable business action.

**Dependencies:** P2-02.

**Approach:** Use the documented PLANNED → IN_PROGRESS → READY_FOR_REVIEW → APPROVED lifecycle and CHANGES_REQUESTED → IN_PROGRESS revision loop.

**Delivery scope:**

- Add ordered milestone schema, shared validators, owner management APIs/UI and client milestone views with due dates, preview URLs and review timestamps.
- Implement start, ready-for-review, request-changes and approve services with same-project membership checks and legal transition guards; require review feedback for a change request.
- Write milestone state, associated feedback and activity atomically where applicable; derive progress on the server and refresh affected client/owner queries.
- Test the complete revision loop, forbidden client schedule/status edits, duplicate/concurrent review actions, wrong-project milestone IDs and rollback when activity persistence fails.

**Exit criteria:** A client requests revisions, the owner resubmits and the client approves; illegal or racing actions cannot corrupt milestone state, feedback, progress or activity.

<a id="p2-04"></a>

### P2-04 — Feedback and activity experience

[Tasks and completion evidence](CHECKLIST.md#p2-04)

**Outcome:** Provide contextual communication and trustworthy history.

**Dependencies:** P2-02, P2-03.

**Approach:** Use comments with optional milestone linkage and a kind field for general feedback and review actions; keep event metadata bounded and safe for its audience.

**Delivery scope:**

- Implement scoped comment APIs and project feedback UI; validate content bounds and verify any linked milestone belongs to the authorized project.
- Implement project activity APIs/UI with stable created_at/id ordering, bounded pages and cursor pagination; expose only client-safe event DTOs.
- Test comment permissions, unsafe rendered content, event ordering and pagination, empty/error states and mutation-driven cache refresh.
- Extend Playwright coverage through client sign-in, feedback, requested changes, resubmission, approval and project completion; assert expected timeline events and explicit negative isolation cases.

**Exit criteria:** Authorized users can exchange feedback and navigate complete, correctly ordered activity without seeing internal-only or another project’s data.

<a id="p2-05"></a>

### P2-05 — First production release readiness

[Tasks and completion evidence](CHECKLIST.md#p2-05)

**Outcome:** Enable safe real-client operation at the end of Phase 2.

**Dependencies:** P0-04, P2-01, P2-02, P2-03, P2-04.

**Approach:** Deploy the three applications to their designated Cloudflare domains with isolated staging/production data and provider settings. Keep proposal and file features unavailable until their phases are complete.

**Delivery scope:**

- Configure production D1, domain routing/TLS, Worker bindings, Turnstile and email secrets; verify SPA deep links, cookie/CORS/CSRF behavior and email callbacks on deployed origins.
- Apply reviewed migrations using a documented backup/recovery and deployment order; exercise restore/recovery in staging and document forward-fix versus compatible application rollback.
- Run CI and staging E2E/security checks; verify structured redacted logs, error diagnosis, owner bootstrap and session revocation procedures.
- Document deployment/smoke checks, operator onboarding and known phase limits; test one synthetic engagement in the production topology before onboarding real customers.

**Exit criteria:** The release checklist has evidence for deployed auth, inquiry and client review, isolated resources, working email, recoverable migrations and safe operational logs.

### Phase 2 completion gate

The owner provisions a client/project, the client signs in and completes a revision/approval journey, and project completion is recorded. Isolation, CI, staging E2E and the production readiness workstream all pass before real client use.

<a id="phase-3"></a>

## Phase 3 — proposal workflow

**Outcome:** Connect qualification to client delivery through automatic proposal conversion.

**Entry dependencies:** Phase 2, especially memberships, project creation and the D1 atomic-write approach.

[Corresponding phase](CHECKLIST.md#phase-3).

<a id="p3-01"></a>

### P3-01 — Owner proposal authoring

[Tasks and completion evidence](CHECKLIST.md#p3-01)

**Outcome:** Create structured, sendable proposals from qualified leads.

**Dependencies:** P1-04, P2-02.

**Approach:** Store proposals and their item/milestone children relationally as needed; preserve the commercial content accepted by the prospect and avoid silent changes to sent terms.

**Delivery scope:**

- Add proposal schema, token-hash lookup indexes, proposal-to-project uniqueness and shared validators for scope, deliverables, assumptions, timeline, amount/currency, revision/support terms and validity.
- Build /admin/proposals and /admin/proposals/:proposalId with draft creation/editing, milestone authoring and controlled sending/revision behavior.
- Validate lead/workspace relationship and proposal lifecycle in services; document how changed proposals are reissued and previous capabilities invalidated.
- Test draft validation, owner-only access, wrong-workspace leads, illegal edits/transitions and preserved accepted proposal content.

**Exit criteria:** An owner can prepare a valid proposal tied to a qualified lead, with stable terms and proposed milestones suitable for conversion.

<a id="p3-02"></a>

### P3-02 — Token viewing, sending and prospect actions

[Tasks and completion evidence](CHECKLIST.md#p3-02)

**Outcome:** Let prospects review and respond securely before receiving client access.

**Dependencies:** P3-01, P1-01.

**Approach:** Treat the high-entropy token as a capability for one proposal. Public responses reveal only proposal content needed for the action, never owner-only data.

**Delivery scope:**

- Implement sending through the existing email service, PROPOSAL_SENT activity and controlled lead updates; generate opaque tokens, store safe hashes and support expiry/revocation.
- Build /proposal/:token plus acceptance and request-change screens in apps/start; implement scoped public GET and action APIs, including decline behavior described in the design.
- Protect public writes with validation, bot verification and rate limits; prevent proposal token exposure in logs, telemetry, referrers and shared caches.
- Implement changes-requested/declined/expired/unavailable UI and lifecycle handling; test guessed, revoked, expired and wrong tokens plus resending/reissuing behavior.

**Exit criteria:** A sent proposal is reachable only through its valid capability; permitted responses update its lifecycle and history without granting authenticated project access.

<a id="p3-03"></a>

### P3-03 — Atomic acceptance and conversion

[Tasks and completion evidence](CHECKLIST.md#p3-03)

**Outcome:** Convert an accepted proposal into one usable client/project relationship.

**Dependencies:** P3-02, P2-01, P2-02, P2-03.

**Approach:** Use the validated D1-compatible atomic mechanism and database uniqueness/conditional writes. Repeated valid acceptance returns the existing conversion result without performing a second state transition.

**Delivery scope:**

- Implement an acceptance service that validates proposal state/token, records acceptance, creates or reuses the correct workspace-scoped client, establishes invitation/user and project memberships, and creates the project and proposed milestones.
- Commit proposal CONVERTED, its project link, lead CLIENT_CREATED and acceptance/client/project activity consistently; create CLIENT_CREATED only when a client is actually created.
- Handle existing email/client identity relationships without granting unrelated project access; return a minimal onboarding result and direct the prospect to client authentication.
- Send onboarding/acceptance notifications after commit and record safe delivery failure/retry state; never roll back or repeat successful conversion because email failed.
- Test double-clicks, concurrent acceptance, retries after lost responses, expired/revoked tokens, invalid states, existing clients, cross-workspace email matches and injected failures at conversion writes.

**Exit criteria:** Acceptance creates exactly one project and the intended memberships/milestones/events, or no partial conversion; retries recover the same result and post-commit email failures do not duplicate data.

<a id="p3-04"></a>

### P3-04 — Flagship journey and proposal release

[Tasks and completion evidence](CHECKLIST.md#p3-04)

**Outcome:** Prove the complete commercial handoff in a deployed environment.

**Dependencies:** P3-03, P2-04, P2-05.

**Approach:** Extend the existing Playwright journey with token delivery and conversion assertions using synthetic email capture/test fixtures.

**Delivery scope:**

- Cover inquiry, owner qualification, proposal creation/sending, public review, acceptance, client authentication, milestone revision/resubmission/approval and expected activity in one E2E journey.
- Add negative E2E/integration assertions for project isolation after conversion and email failure after successful acceptance followed by retry.
- Run CI, concurrency/rollback tests and staging smoke checks; document new migrations/contracts and release proposal functionality with safe production token/log configuration.

**Exit criteria:** The flagship E2E journey and negative cases pass in staging; proposal release evidence includes atomicity, membership isolation and post-commit email failure handling.

### Phase 3 completion gate

The full flagship journey passes from inquiry through proposal acceptance, login, revision and approval. Concurrent acceptance creates exactly one conversion, and email failure after commit cannot duplicate records.

<a id="phase-4"></a>

## Phase 4 — files + notifications

**Outcome:** Add controlled project files and reliable workflow notifications.

**Entry dependencies:** Phase 3 for the complete lifecycle; file access reuses Phase 2 authorization.

[Corresponding phase](CHECKLIST.md#phase-4).

<a id="p4-01"></a>

### P4-01 — R2 storage and file authorization

[Tasks and completion evidence](CHECKLIST.md#p4-01)

**Outcome:** Keep file bytes private and ownership authoritative in D1.

**Dependencies:** P2-01, P2-02, P0-03.

**Approach:** Start with Worker-mediated streaming uploads. Generate workspaces/{workspaceId}/projects/{projectId}/files/{fileId}/object keys on the server; raw filenames remain metadata.

**Delivery scope:**

- Activate isolated R2 bindings and add file metadata/migrations with project/workspace, optional milestone, uploader, original name, content type, size and availability state.
- Implement authenticated upload/download APIs with project access checks, bounded file type/size policy, safe content disposition and server-generated keys; never expose bucket listing or trust client-supplied r2_key.
- Recheck authorization before finalization/download; handle aborted uploads, object-write failure, metadata-finalization failure and orphan cleanup without presenting missing objects as valid files.
- Finalize available metadata and FILE_UPLOADED activity consistently; test wrong-project files/milestones, revoked access, oversized/disallowed files and all partial failure boundaries.

**Exit criteria:** Only authorized users can access files; completed files have matching metadata/objects/activity and interrupted operations have a documented cleanup/recovery path.

<a id="p4-02"></a>

### P4-02 — File browser and delivery workflow

[Tasks and completion evidence](CHECKLIST.md#p4-02)

**Outcome:** Make secure files usable in project review and final delivery.

**Dependencies:** P4-01, P2-03.

**Approach:** Keep feature-specific file components in apps/client; connect deliverables to existing project/milestone state instead of introducing a separate document product.

**Delivery scope:**

- Build project files routes with upload progress, listing, download, metadata and actionable failure/retry states for permitted client and owner roles.
- Allow milestone deliverable association and final-delivery presentation; preserve explicit project completion and client review actions.
- Test keyboard/mobile upload/download behavior, revoked access during upload, failed upload recovery and affected files/activity query invalidation; extend the flagship journey with a deliverable.

**Exit criteria:** Owner and client can exchange authorized deliverables, review them in context and complete an engagement with accurate files and timeline views.

<a id="p4-03"></a>

### P4-03 — Notification expansion and recovery

[Tasks and completion evidence](CHECKLIST.md#p4-03)

**Outcome:** Notify users of meaningful workflow changes without coupling provider failures to business state.

**Dependencies:** P1-01, P3-03, P4-01.

**Approach:** Extend the existing semantic email service rather than introducing a second integration. Start with bounded provider calls and persistent retryable delivery state; add async infrastructure only for a demonstrated workload.

**Delivery scope:**

- Add inquiry/owner, proposal-ready/accepted, milestone-ready-for-review, file, comment and project-completed notifications as appropriate, with authorization-derived recipients and minimal private content.
- Add owner-visible failed-delivery diagnosis and resend actions; apply deduplication/retry rules so retries do not rerun acceptance, milestone or upload transitions.
- Test provider timeouts/failures after commit, duplicate retry requests, correct recipient isolation and template links across staging/production.
- Validate R2/email production bindings, file limits and log redaction in staging; update operational documentation and run CI plus the file-extended E2E suite before release.

**Exit criteria:** Notifications reach intended recipients; failed sends can be retried safely and provider outages leave authoritative workflow records intact.

### Phase 4 completion gate

Authorized uploads/downloads and delivery work in staging and production topology; failed uploads never appear as available files, unauthorized access is denied, and notification retries do not repeat business actions.

<a id="phase-5"></a>

## Phase 5 — public showcase hardening

**Outcome:** Complete the core product with safe public evidence and operational readiness.

**Entry dependencies:** Phases 0–4; security and accessibility must already exist before this hardening phase.

[Corresponding phase](CHECKLIST.md#phase-5).

<a id="p5-01"></a>

### P5-01 — Synthetic demo and public evidence

[Tasks and completion evidence](CHECKLIST.md#p5-01)

**Outcome:** Demonstrate the real workflow without exposing real customers.

**Dependencies:** P3-04, P4-02.

**Approach:** Default to a separate demo environment with synthetic seeded data and read-only visitor access. Any future interactive mutations require a documented reset/sandbox design before enablement.

**Delivery scope:**

- Create representative synthetic owner/client/project/proposal/milestone/file/activity fixtures in isolated demo resources; disable real outbound email and production access.
- Provide a visitor entry and guided workflow explanation inside the existing product boundary; do not create a marketing app or copy the existing marketing site.
- Capture synthetic screenshots and document architecture, security boundaries, conversion behavior, tests and demo limitations for portfolio reviewers.
- Test demo role restrictions, token handling and attempts to reach production resources; verify public source/artifacts contain no real client data or secrets.

**Exit criteria:** Visitors can understand the product through safe demo data and accurate evidence while all demo access remains separate from production.

<a id="p5-02"></a>

### P5-02 — Discovery, analytics and audit refinements

[Tasks and completion evidence](CHECKLIST.md#p5-02)

**Outcome:** Improve the owner’s daily operations using bounded, relevant data views.

**Dependencies:** P1-04, P2-04, P3-04.

**Approach:** Keep metrics focused on lead pipeline, project status and milestone review needs. Use workspace-scoped indexed queries; retain business tables as the source of truth.

**Delivery scope:**

- Add search/filtering to owner lead, proposal, client and project collections with bounded pagination and useful status/date filters.
- Add useful owner summaries for lead conversion/pipeline, active projects and pending milestone reviews; define metric calculations and test synthetic boundary cases.
- Review event completeness, safe audience-specific metadata and timeline pagination; add audit coverage for important previously uncovered operations.
- Test cross-workspace collection/aggregate isolation, filter correctness, event ordering and query counts to avoid N+1 patterns.

**Exit criteria:** The owner can locate work and trust scoped summaries; filtering and analytics cannot reveal another workspace or bypass collection limits.

<a id="p5-03"></a>

### P5-03 — Accessibility, performance and abuse hardening

[Tasks and completion evidence](CHECKLIST.md#p5-03)

**Outcome:** Polish real workflows and validate their behavior under realistic use.

**Dependencies:** P4-03, P5-01, P5-02.

**Approach:** Review prospect, client and owner experiences separately. Improve the existing security and performance baseline using measured findings.

**Delivery scope:**

- Audit keyboard navigation, focus/error handling, accessible names, contrast and responsive layouts across the wizard, login, proposals, review and files; fix loading/empty/success/error inconsistencies.
- Measure route bundles, duplicate requests, D1 query plans/counts and timeline/file performance; add route splitting and lazy admin components where useful, keeping Worker operations bounded.
- Review route/identity/IP rate limits for inquiries, login/verification, proposal actions, uploads and comments; test throttling, recovery and trusted-origin enforcement.
- Run regression checks for resource isolation, token leakage/caching, unsafe content rendering and secrets in logs, bundles or public artifacts; record findings and fixes.

**Exit criteria:** Critical journeys pass accessibility and abuse checks; measured performance issues are resolved or documented with explicit acceptable limits and no security blockers remain.

<a id="p5-04"></a>

### P5-04 — Core completion and operational handoff

[Tasks and completion evidence](CHECKLIST.md#p5-04)

**Outcome:** Make production delivery reproducible and maintainable by one operator.

**Dependencies:** P5-01, P5-02, P5-03.

**Approach:** Define core completion as Phases 0–5, not the entire speculative SaaS backlog. Preserve staged migrations and recovery procedures as the schema grows.

**Delivery scope:**

- Run full CI, the flagship file-enabled E2E journey and negative/concurrency suites against isolated staging; verify all required feature completion evidence is recorded.
- Rehearse deployment and D1 recovery with current migrations, review R2 orphan/recovery handling and notification retry procedures, and verify separation of production/demo credentials and resources.
- Finalize setup, deployment, rollback/forward-fix, backup/recovery, auth provisioning/revocation, error investigation and demo maintenance documentation; document operator checks for failures and usage.
- Validate production domains, bindings, email, Turnstile, cookie/CORS behavior and synthetic smoke flows; reconcile implemented contracts with source documents and close the core release gate.

**Exit criteria:** One operator can deploy, diagnose and recover the product from documented procedures; all core acceptance gates have evidence and public artifacts are production-data-safe.

### Phase 5 completion gate

All core workstream tasks and common completion criteria pass with linked evidence. The production workflow and isolated demo work, documentation is accurate, and no real customer data or credentials appear in public artifacts.

<a id="phase-6"></a>

## Phase 6 — later SaaS-grade extensions

**Outcome:** Retain a bounded, validation-gated roadmap without forcing speculative complexity into the core release.

**Entry dependencies:** Core completion plus evidence of a real need for each individual extension.

[Corresponding phase](CHECKLIST.md#phase-6).

**Default disposition: deferred.** Select extensions independently through P6-01; do not implement this entire backlog merely to complete the checklist.

<a id="p6-01"></a>

### P6-01 — Extension selection and architecture review

[Tasks and completion evidence](CHECKLIST.md#p6-01)

**Outcome:** Turn real-use evidence into deliberately scoped follow-up work.

**Dependencies:** P5-04.

**Approach:** All Phase 6 workstreams are deferred by default. Before selecting one, record the actual workflow problem and explicitly update both planning files with its approved scope and acceptance criteria.

**Delivery scope:**

- Collect operator/client feedback and identify the measurable problem solved by a proposed extension; record selected versus deferred disposition with rationale.
- For each selected extension, define actors, permissions, data changes, compatibility/migrations, bounded delivery steps and tests before implementation.
- Document any deliberate changes to architecture invariants and introduce queues/jobs only when a concrete workload requires them.

**Exit criteria:** Each selected extension has an implementable scope and acceptance gate; unvalidated ideas remain deferred and do not block core completion.

<a id="p6-02"></a>

### P6-02 — Workspace, team and branding extension

[Tasks and completion evidence](CHECKLIST.md#p6-02)

**Outcome:** Support a validated move beyond one independent operator.

**Dependencies:** P6-01; only if selected.

**Approach:** Extend the existing workspace boundary with resource-aware roles rather than scattering role-name checks; keep the three-app topology unless deliberately reconsidered.

**Delivery scope:**

- If selected, implement workspace selection/provisioning, team invitations and ADMIN/TEAM_MEMBER/client-admin/member permissions with membership lifecycle controls.
- If selected, add multiple client users and workspace branding through scoped configuration and safe asset handling.
- Validate role/action/resource matrices, tenant isolation, invitation/revocation behavior, existing single-workspace migration and branded client UX.

**Exit criteria:** Selected team/branding capabilities work without weakening existing workspace/project isolation or breaking single-owner operation.

<a id="p6-03"></a>

### P6-03 — Commercial and maintenance extension

[Tasks and completion evidence](CHECKLIST.md#p6-03)

**Outcome:** Support recurring commercial work only when real operations require it.

**Dependencies:** P6-01; only if selected.

**Approach:** Model invoicing, retainers and support as explicit domain workflows with scoped records and activity; do not turn the core into an accounting platform by default.

**Delivery scope:**

- If selected, implement invoicing/retainer records and their validated business states, amounts/currency, client visibility and reconciliation requirements.
- If selected, implement support/maintenance requests and project deployment/domain records with owner/client permissions and no exposed credentials.
- Add migration, authorization, state transition and end-to-end tests for each selected commercial workflow; document operational limitations.

**Exit criteria:** Selected commercial/maintenance workflows solve the recorded need and pass financial-data integrity, authorization and migration checks.

<a id="p6-04"></a>

### P6-04 — Integrations, reporting and automation extension

[Tasks and completion evidence](CHECKLIST.md#p6-04)

**Outcome:** Expose and automate established workflows with bounded operational cost.

**Dependencies:** P6-01; only if selected.

**Approach:** Add explicit asynchronous execution only for selected workloads such as reminders, webhook retries or large exports; preserve short request handlers.

**Delivery scope:**

- If selected, add scoped/revocable API keys, signed webhooks, delivery retry controls and versioned public API/OpenAPI documentation; test secret handling and access limits.
- If selected, add CSV exports, reports/monthly reports and scheduled reminders with tenant-scoped data, safe export content and idempotent scheduling/delivery.
- If selected, add realtime updates and further CI/CD hardening with measured benefit; document job failures, retry/monitoring behavior and rollback.
- Test each selected integration for cross-tenant leakage, replay/duplicate delivery, provider failures and bounded runtime/resource use.

**Exit criteria:** Selected integrations and jobs have tested permissions, safe retries and operational visibility; public contracts are documented and core workflows remain compatible.

### Phase 6 completion gate

No blanket Phase 6 completion requirement applies to the core product. Each selected extension needs a documented use case, bounded implementation scope, migration/security design, tests and release evidence; unselected items remain deferred.

## Requirement coverage and source traceability

| Source requirement | Owning workstreams |
|---|---|
| FR-1 Prospect intake | P1-02, P1-03 |
| FR-2 Lead lifecycle | P1-04, P3-02, P3-03 |
| FR-3 Proposal workflow | P3-01, P3-02 |
| FR-4 Automatic conversion | P3-03, P3-04 |
| FR-5 Client authentication | P1-01, P2-01 |
| FR-6 Project isolation | P2-01–P2-04, P3-03, P4-01 |
| FR-7 Milestones | P2-03 |
| FR-8 Feedback | P2-03, P2-04 |
| FR-9 Files | P4-01, P4-02 |
| FR-10 Activity | P1-03, P1-04, P2-02–P2-04, P3-02, P3-03, P4-01, P5-02 |
| FR-11 Owner operating console | P1-01, P1-04, P2-02, P2-03, P3-01, P5-02 |
| FR-12 Public demo | P5-01 |
| Security, threat model, privacy and isolation | P0-02, P0-03, P1-01, P1-03, P2-01, P3-02, P3-03, P4-01, P5-01, P5-03 |
| Reliability, relational integrity, transaction boundaries and idempotency | P0-03, P1-01, P1-03, P2-03, P3-03, P4-01, P4-03 |
| Performance, indexing, bounded queries and caching | P0-03, P1-04, P2-01–P2-04, P4-01, P5-02, P5-03 |
| Usability, accessibility and frontend organization | P0-02, P1-02, P1-04, P2-01–P2-04, P3-02, P4-02, P5-03 |
| Maintainability, package boundaries and typed contracts | P0-01, P0-02; common completion standard in every phase |
| Observability, safe activity and provider diagnostics | P0-02, P1-03, P2-04, P4-03, P5-02, P5-04 |
| Testing, CI/CD, environments, deployment and recovery | P0-03, P0-04, P2-05, P3-04, P4-03, P5-04 |
| Rule-based scoring | P1-02, P1-03 |
| V2 search/filtering, analytics and audit improvements | P5-02 |
| V3 team/branding, commercial, integration and operational extensions | P6-01–P6-04, conditional |

Source references:

- [AGENTS.md: Definition of Done](AGENTS.md#definition-of-done-for-a-feature), [Product Phasing](AGENTS.md#product-phasing), and its application/package, security, state-machine and engineering constraints.
- [SYSTEM-DESIGN.md §5](SYSTEM-DESIGN.md#5-core-business-workflows), [§6](SYSTEM-DESIGN.md#6-functional-requirements), [§7](SYSTEM-DESIGN.md#7-non-functional-requirements), §§8–17 (data, contracts, threats, scoring, activity and consistency), and §§18–21 (testing, deployment, showcase and roadmap).
- [SYSTEM-ARCHITECTURE.md §5](SYSTEM-ARCHITECTURE.md#5-dependency-rules), §§6–24 (runtime, authorization, sequences and infrastructure), [§25](SYSTEM-ARCHITECTURE.md#25-testing-architecture), [§26](SYSTEM-ARCHITECTURE.md#26-cicd-architecture), [§27](SYSTEM-ARCHITECTURE.md#27-environment-isolation), and [§30](SYSTEM-ARCHITECTURE.md#30-architectural-invariants).
