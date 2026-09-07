# AGENTS.md

## Project Context

**Working name:** ClientFlow / Freelance Platform  
**Repository:** `freelance-platform/`  
**Primary purpose:** A production-grade freelance client operations platform that serves two purposes simultaneously:

1. **Real business software** used to run the owner's actual freelance workflow.
2. **Flagship public portfolio evidence** showing prospective clients and technical evaluators that the owner can turn a business workflow into a secure, polished, end-to-end web product.

This is not a generic CRM clone, a fake SaaS dashboard, or a marketing-site project. The existing portfolio/marketing site already exists and is **out of scope** for this repository.

The system starts where the marketing site CTA ends:

```text
Existing portfolio/marketing site
        |
        | Start a Project
        v
start.<domain>
Inquiry -> Qualification -> Proposal
        |
        | Proposal accepted
        v
client.<domain>
Projects -> Milestones -> Feedback -> Files -> Delivery
        |
        v
api.<domain>
Shared Hono API + D1 + R2
```

## Hard Repository Boundary

The intended top-level application split is fixed:

```text
freelance-platform/
├─ apps/
│  ├─ start/
│  ├─ client/
│  └─ api/
├─ packages/
│  ├─ db/
│  ├─ ui/
│  ├─ validators/
│  ├─ auth/
│  ├─ types/
│  └─ config/
├─ migrations/
├─ tests/
│  └─ e2e/
├─ pnpm-workspace.yaml
├─ turbo.json
├─ tsconfig.base.json
├─ package.json
├─ AGENTS.md
├─ SYSTEM-DESIGN.md
└─ SYSTEM-ARCHITECTURE.md
```

Do **not** add a marketing-site app. Do **not** create separate repositories for `start`, `client`, or `api`. Do **not** create a fourth admin frontend unless the architecture is deliberately reconsidered later.

## Product Definition

The product is a **ClientOps platform for an independent freelancer, with a path to small-agency/multi-workspace use later**.

It covers the complete post-marketing business lifecycle:

```text
PROSPECT
INQUIRY
  -> QUALIFIED
  -> DISCOVERY
  -> PROPOSAL_SENT
  -> ACCEPTED
  -> CLIENT_CREATED

CLIENT / PROJECT
PROJECT_CREATED
  -> ACTIVE
  -> MILESTONE_REVIEW
  -> FEEDBACK / REVISION
  -> MILESTONE_APPROVED
  -> DELIVERY
  -> COMPLETED
```

The most important business transition is:

> **Proposal acceptance atomically converts a qualified prospect into a client/project relationship.**

That transition should create the necessary client/project records and activity events without requiring duplicate manual data entry.

## Primary Actors

### Prospect

Unauthenticated or token-authorized person considering a project.

Can:
- submit a project inquiry;
- complete a multi-step project brief;
- provide budget, timeline, requirements, integrations, and context;
- view a proposal using a high-entropy public token;
- accept a proposal or request changes;
- later receive an invitation to the authenticated client portal.

Cannot:
- access client projects;
- enumerate proposals;
- access another prospect's information;
- use internal freelancer/admin functionality.

### Client

Authenticated accepted customer.

Can only access projects and records for which they have explicit membership/access.

Typical capabilities:
- project overview;
- milestone review;
- approve milestone;
- request changes;
- comments/feedback;
- files and deliverables;
- activity history;
- account/session management.

### Owner / Freelancer Operator

Authenticated system operator.

The operator UI lives inside `apps/client`, under an internal area such as `/admin`.

Typical capabilities:
- review and qualify leads;
- manage lead pipeline;
- create/edit/send proposals;
- create/manage clients and projects;
- manage milestones;
- upload deliverables;
- respond to feedback;
- inspect activity;
- administer demo data when needed.

### Public Demo Visitor

Optional portfolio-facing actor for a later version.

A demo visitor may explore a synthetic seeded client workspace without seeing real customer data. Any mutations must be sandboxed, resettable, or disabled.

## Application Responsibilities

### `apps/start`

**Purpose:** Prospect-facing lead funnel. This is not the marketing site and is not the authenticated client portal.

Expected deployment:

```text
start.<domain>
```

Core routes:

```text
/start
/inquiry
/inquiry/success
/proposal/:token
/proposal/:token/accept
/proposal/:token/request-changes
```

Responsibilities:
- multi-step inquiry/brief wizard;
- transparent rule-based qualification/complexity scoring;
- Turnstile/bot protection on public write operations;
- token-based proposal viewing;
- proposal acceptance/request changes;
- conversion handoff to the client lifecycle;
- polished, responsive public UX.

Constraints:
- no full client login requirement for the initial prospect flow;
- no client project UI;
- no internal CRM dashboard;
- never expose sequential/guessable proposal IDs publicly.

### `apps/client`

**Purpose:** Authenticated client portal plus authenticated owner/freelancer operating console.

Expected deployment:

```text
client.<domain>
```

Client routes:

```text
/login
/dashboard
/projects
/projects/:projectId
/projects/:projectId/overview
/projects/:projectId/milestones
/projects/:projectId/files
/projects/:projectId/feedback
/projects/:projectId/activity
/account
```

Owner/operator routes:

```text
/admin
/admin/leads
/admin/leads/:leadId
/admin/proposals
/admin/proposals/:proposalId
/admin/clients
/admin/clients/:clientId
/admin/projects
/admin/projects/:projectId
```

Responsibilities:
- authentication and session-aware routing;
- client-specific project experience;
- owner CRM/project operations UI;
- milestone approvals/revision workflow;
- file browser/upload UI;
- feedback/comments;
- activity timeline;
- later: portfolio-safe demo workspace.

Constraints:
- role-specific UI is only a convenience; the API is the authority;
- never assume that hiding a route or button is authorization;
- keep the client experience intentionally simpler than the owner console.

### `apps/api`

**Purpose:** Shared business API and security boundary for `start` and `client`.

Expected deployment:

```text
api.<domain>
```

Stack:
- Hono;
- TypeScript;
- Cloudflare Workers;
- Drizzle ORM;
- Cloudflare D1;
- Cloudflare R2 when files are enabled;
- Zod/shared validators;
- Hono RPC where it improves end-to-end type safety.

Responsibilities:
- authentication/session enforcement;
- authorization and tenant/project access checks;
- request validation;
- business use cases;
- D1 persistence;
- R2 metadata and controlled object access;
- activity/audit event creation;
- Turnstile verification for public forms;
- transactional email abstraction;
- rate limiting and abuse controls;
- consistent errors and response contracts.

Handlers must remain thin. Business logic belongs in services/use cases/domain functions, not inline route handlers.

## Shared Package Responsibilities

### `packages/db`

Owns:
- Drizzle schemas;
- relations;
- database types;
- database client helpers;
- query helpers where genuinely reusable;
- schema-level indexes/constraints.

Do not make frontend apps import Worker runtime bindings directly.

### `packages/validators`

Owns request/domain validation schemas shared between frontend and API.

Examples:
- inquiry;
- proposal;
- project;
- milestone;
- feedback;
- auth.

Prefer one canonical schema over re-declaring frontend and backend validation separately.

### `packages/ui`

Owns only genuinely reusable presentation primitives and brand-level components.

Examples:
- Button;
- Dialog;
- Input;
- Textarea;
- Badge;
- Avatar;
- Progress;
- EmptyState;
- Logo.

Feature-specific UI stays in the application that owns the feature.

Bad:

```text
packages/ui/MilestoneApprovalCard.tsx
```

Preferred:

```text
apps/client/src/features/milestones/components/MilestoneApprovalCard.tsx
```

### `packages/auth`

Owns shared auth types, role definitions, permission constants, cookie/session helpers that are safe to share, and authorization vocabulary.

It must not become a place for request-specific business logic.

### `packages/types`

Use sparingly for cross-application types that are not already inferred from Zod, Drizzle, or Hono RPC.

Avoid a large manually synchronized type package.

### `packages/config`

Owns shared TypeScript/tooling/environment conventions where practical.

## Frontend Organization

Prefer feature-oriented source trees.

Example:

```text
apps/client/src/
├─ app/
│  ├─ router.tsx
│  ├─ providers.tsx
│  └─ query-client.ts
├─ features/
│  ├─ auth/
│  ├─ leads/
│  ├─ proposals/
│  ├─ projects/
│  ├─ milestones/
│  ├─ feedback/
│  ├─ files/
│  └─ activity/
├─ components/
│  ├─ app-shell.tsx
│  ├─ sidebar.tsx
│  └─ navbar.tsx
├─ lib/
│  ├─ api-client.ts
│  └─ utils.ts
├─ main.tsx
└─ app.tsx
```

Do not create a global `components/`, `hooks/`, `pages/`, `utils/` dumping ground containing unrelated features.

## API Organization

Target shape:

```text
apps/api/src/
├─ index.ts
├─ routes/
│  ├─ auth.ts
│  ├─ inquiries.ts
│  ├─ proposals.ts
│  ├─ clients.ts
│  ├─ projects.ts
│  ├─ milestones.ts
│  ├─ comments.ts
│  ├─ files.ts
│  └─ activity.ts
├─ middleware/
│  ├─ auth.ts
│  ├─ authorization.ts
│  ├─ cors.ts
│  ├─ rate-limit.ts
│  └─ error-handler.ts
├─ services/
│  ├─ inquiry.service.ts
│  ├─ proposal.service.ts
│  ├─ client.service.ts
│  ├─ project.service.ts
│  ├─ milestone.service.ts
│  ├─ file.service.ts
│  ├─ activity.service.ts
│  └─ email.service.ts
├─ lib/
│  ├─ errors.ts
│  ├─ response.ts
│  ├─ tokens.ts
│  └─ ids.ts
└─ env.ts
```

A route should generally perform:

```text
parse/validate request
  -> authenticate if required
  -> authorize resource access
  -> call service/use case
  -> map result to API response
```

Avoid business transitions directly in route handlers.

## Canonical Domain Model

The schema may evolve, but the model should preserve these concepts:

```text
users
workspaces
workspace_members
clients
client_users / client_memberships
inquiries (or leads)
proposals
proposal_items / proposal_milestones
projects
project_members
milestones
comments / feedback
files
activity_events
sessions
magic_link_tokens
```

### Ownership / isolation rule

Every business record that can contain customer data must be attributable to a tenant boundary, directly or through a parent relation.

At minimum:

```text
workspace -> client -> project -> milestone/comment/file/activity
```

All resource fetches in authenticated contexts must be scoped server-side to the authenticated principal and workspace/project membership.

Never implement:

```sql
SELECT * FROM projects WHERE id = ?
```

and then trust the frontend.

Prefer access-scoped queries or explicit authorization checks such as:

```text
load principal
  -> resolve workspace membership
  -> resolve project access
  -> load/mutate project resource
```

## Authentication Strategy

Preferred client authentication for the first production version:

```text
email
  -> magic link / one-time token
  -> server session
  -> secure HttpOnly cookie
```

The exact provider is replaceable; the product requirement is a low-friction client login experience.

Security requirements:
- HttpOnly cookie;
- Secure in production;
- SameSite policy chosen deliberately;
- session token stored only as a hash server-side;
- session expiration and revocation;
- one-time magic-link token expiration;
- prevent token replay;
- avoid sharing authenticated client sessions with `start` unless a later feature explicitly requires it.

Prospect proposal access is separate from client authentication and uses a high-entropy public token.

## Authorization Model

Initial roles:

```text
OWNER / FREELANCER
CLIENT
```

Design role/permission code so a later model can add:

```text
ADMIN
TEAM_MEMBER
CLIENT_ADMIN
CLIENT_MEMBER
```

Authorization is resource-aware, not only role-aware.

Examples:
- a `CLIENT` can read Project A only if a valid membership connects them to Project A;
- a `CLIENT` cannot manage leads or proposals globally;
- an `OWNER` can manage resources within the workspace they own;
- public proposal routes can operate only on the proposal represented by the supplied token and only while the token/status is valid.

## Important State Machines

### Lead lifecycle

```text
INQUIRY
  -> QUALIFIED
  -> DISCOVERY
  -> PROPOSAL_SENT
  -> ACCEPTED
  -> CLIENT_CREATED
```

Allow explicit rejected/lost states when implemented:

```text
DISQUALIFIED
DECLINED
EXPIRED
LOST
```

### Proposal lifecycle

```text
DRAFT
  -> SENT
  -> ACCEPTED
  -> CONVERTED
```

Alternative terminal/intermediate states:

```text
CHANGES_REQUESTED
DECLINED
EXPIRED
```

Do not allow acceptance of an expired, revoked, or already-converted proposal.

### Milestone lifecycle

A minimal version:

```text
PLANNED
  -> IN_PROGRESS
  -> READY_FOR_REVIEW
  -> APPROVED
```

Revision loop:

```text
READY_FOR_REVIEW
  -> CHANGES_REQUESTED
  -> IN_PROGRESS
  -> READY_FOR_REVIEW
```

The API must validate legal state transitions.

## Activity / Audit Events

Important business actions should create activity records.

Examples:

```text
INQUIRY_CREATED
LEAD_QUALIFIED
PROPOSAL_SENT
PROPOSAL_CHANGES_REQUESTED
PROPOSAL_ACCEPTED
CLIENT_CREATED
PROJECT_CREATED
MILESTONE_STARTED
MILESTONE_READY_FOR_REVIEW
MILESTONE_CHANGES_REQUESTED
MILESTONE_APPROVED
FILE_UPLOADED
COMMENT_CREATED
PROJECT_COMPLETED
```

Activity events are not a substitute for authoritative business tables. They are a timeline/audit representation of important transitions.

## Files and Object Storage

Use D1 for file metadata and R2 for file objects.

Example metadata:

```text
files
- id
- workspace_id
- project_id
- uploaded_by_user_id
- r2_key
- original_name
- content_type
- size
- created_at
```

Object keys must use generated IDs, not raw user filenames.

Example:

```text
projects/{projectId}/files/{fileId}/object
```

File authorization must be checked before upload completion and download access.

Never expose production bucket listing or trust a client-supplied `r2_key`.

## Email

Email is infrastructure behind an internal service abstraction.

Business code should call semantic operations/templates, not a provider SDK directly.

Examples:

```text
proposal-ready
proposal-accepted
client-magic-link
milestone-ready-for-review
comment-received
project-completed
```

Provider choice must remain swappable.

## Public Form Abuse Protection

`start` public write endpoints must include:
- schema validation;
- Turnstile or equivalent bot verification;
- rate limiting;
- bounded input sizes;
- normalized email and URL fields;
- no direct client-controlled workflow state assignment.

Never let the browser submit fields such as `status=QUALIFIED` and trust them.

## API Contract Rules

Prefer:
- Hono RPC + Zod for end-to-end type inference where practical;
- typed errors;
- predictable HTTP status codes;
- idempotent behavior where users may retry important actions;
- stable domain DTOs rather than leaking raw database rows everywhere.

Use a single API client per frontend. Never scatter absolute `fetch("https://api...")` calls across features.

## Error Handling

Expected error classes/categories:

```text
ValidationError          -> 400
AuthenticationRequired   -> 401
Forbidden                -> 403
NotFound                 -> 404
Conflict                  -> 409
RateLimited               -> 429
InternalError             -> 500
```

Do not leak stack traces, SQL fragments, secrets, bucket keys, session tokens, or provider responses to clients.

## Database Design Rules

Use relational constraints and indexes deliberately.

Important index families include:
- workspace-scoped collections;
- project children;
- activity timeline pagination;
- unique/high-entropy proposal token lookup;
- session token hash lookup;
- normalized client/prospect email lookup where useful.

Prefer transactions for multi-record business transitions such as proposal acceptance/conversion.

Avoid storing large blobs in D1.

## Cloudflare Runtime Constraints

Design API requests as short edge operations:

```text
validate
  -> authenticate
  -> authorize
  -> a small number of indexed DB operations
  -> respond
```

Do not add heavyweight server-side image/video processing, LLM inference, giant report generation, or other long-running workloads to request handlers.

If a future feature requires long-running work, introduce an explicit asynchronous architecture rather than blocking the request path.

## Testing Expectations

Tooling target:
- Vitest;
- React Testing Library;
- Cloudflare Workers Vitest integration/test pool;
- Playwright.

Priorities:

### Unit tests
- validators;
- rule-based inquiry scoring;
- state transitions;
- permission helpers;
- token helpers;
- pure business logic.

### API/integration tests
- auth middleware;
- resource isolation;
- D1-backed route behavior;
- proposal acceptance transaction;
- milestone state transitions;
- file authorization.

### UI tests
- critical forms;
- route guards;
- client review actions;
- error/empty/loading states.

### E2E flagship test

Maintain at least one portfolio-worthy journey:

```text
Submit inquiry
  -> owner qualifies lead
  -> owner creates/sends proposal
  -> prospect accepts proposal
  -> client/project is created
  -> client authenticates
  -> client reviews milestone
  -> client requests change or approves
  -> activity timeline reflects workflow
```

## Product Phasing

Do not build every possible freelance-management feature immediately.

### V1 — real and portfolio-worthy

Prioritize:
- inquiry wizard;
- lead records and owner lead view;
- authentication;
- clients;
- projects;
- milestones;
- comments/feedback;
- activity log;
- client portal;
- Hono API;
- D1;
- Cloudflare deployment.

Because the marketing site already exists, **do not include a landing/marketing page in V1 for this repository**.

### V2 — strong commercial showcase

Add:
- proposal builder;
- proposal token viewing;
- acceptance and automatic conversion;
- R2 file uploads;
- transactional email;
- search/filtering;
- analytics;
- demo workspace;
- audit improvements;
- stronger rate limiting.

If proposal workflow is considered essential to the initial real freelance workflow, it may be promoted into V1; maintain the architecture either way.

### V3 — SaaS-grade extension

Potential future features:
- multiple workspaces;
- team roles/RBAC;
- custom branding;
- webhooks;
- API keys;
- CSV export;
- scheduled reminders;
- realtime-ish updates;
- CI/CD hardening;
- public API/OpenAPI docs;
- invoicing;
- retainers;
- maintenance/support tickets;
- deployment/domain records;
- monthly reports.

Do not prematurely architect all V3 features into V1.

## Portfolio / Public Repository Safety

Assume the source repository may be public while the deployed system contains real private client data.

Never commit:
- `.env` files;
- production database dumps;
- real client emails/data;
- Wrangler secrets;
- auth/session tokens;
- private proposal tokens;
- R2 production object listings;
- webhook secrets;
- provider API keys.

Use synthetic fixtures and seed data for screenshots, demos, and tests.

The demo environment must never share access to production client data.

## Engineering Style

Prefer:
- explicit domain names;
- small composable modules;
- typed boundaries;
- server-side authorization;
- feature folders;
- domain state machines;
- transactions for critical transitions;
- testable business services;
- accessible responsive UI;
- simple infrastructure appropriate for one operator.

Avoid:
- speculative microservices;
- premature event sourcing;
- unnecessary queues;
- duplicate validation schemas;
- giant generic repositories/services;
- an oversized internal UI framework;
- framework novelty without product benefit;
- AI features that do not solve a real workflow problem.

## Decision Heuristics for Coding Agents

When requirements are ambiguous, optimize in this order:

1. **Correct isolation and authorization.**
2. **Real freelance workflow usefulness.**
3. **Clear business-domain modeling.**
4. **Simple maintainable architecture for one operator.**
5. **Portfolio demonstrability.**
6. **Performance and Cloudflare runtime fit.**
7. **Extensibility without speculative complexity.**

When choosing between a clever abstraction and code that clearly expresses the business flow, prefer the latter.

## Definition of Done for a Feature

A feature is not done until relevant items are satisfied:
- product flow works end to end;
- authorization exists on the API;
- validation is shared/canonical where appropriate;
- loading, empty, success, and error states exist;
- mutations invalidate/update TanStack Query state correctly;
- important action creates an activity event if applicable;
- accessibility basics are handled;
- tests cover the critical path;
- no secrets or real client data appear in fixtures/logs;
- documentation is updated when architecture/domain contracts change.

## Related Documents

Read before significant architectural work:

- `SYSTEM-DESIGN.md` — product/system requirements, domain model, workflows, security, data, API behavior, and quality attributes.
- `SYSTEM-ARCHITECTURE.md` — concrete application/package topology, dependency rules, deployment topology, request flows, and runtime architecture.

If implementation decisions conflict with these documents, update the documents deliberately rather than silently diverging from them.
