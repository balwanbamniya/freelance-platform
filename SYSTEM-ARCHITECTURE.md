# SYSTEM-ARCHITECTURE.md

## 1. Architectural Style

ClientFlow uses a **modular monorepo with three independently deployable applications and shared internal packages**.

```text
freelance-platform/
├─ apps/
│  ├─ start/      # public prospect funnel
│  ├─ client/     # authenticated client portal + owner/admin console
│  └─ api/        # shared Hono business API
└─ packages/      # shared code with explicit boundaries
```

This is a modular monolith at the business/domain level, not a microservice system.

The frontends are split because they serve different trust and UX domains. The backend remains unified because inquiries, proposals, clients, projects, milestones, files, and activity are one continuous business lifecycle.

## 2. External System Context

```text
                        +-------------------------+
                        | Existing marketing site |
                        | services / case studies |
                        +------------+------------+
                                     |
                                     | Start a Project
                                     v
+------------------+        +------------------+        +------------------+
| Prospect browser |------->|   apps/start     |------->|                  |
+------------------+        | React + Vite     |        |                  |
                            +------------------+        |                  |
                                                       |    apps/api      |
+------------------+        +------------------+        | Hono on Workers  |
| Client browser   |------->|  apps/client     |------->|                  |
+------------------+        | React + Vite     |        |                  |
                            +------------------+        +----+--------+----+
                                                           |        |
+------------------+        +------------------+            |        |
| Owner/Freelancer |------->| apps/client      |            |        |
+------------------+        | /admin           |            |        |
                            +------------------+            v        v
                                                      +---------+ +---------+
                                                      |   D1    | |   R2    |
                                                      | data    | | objects |
                                                      +---------+ +---------+
                                                           |
                                                           v
                                                    +--------------+
                                                    | Email provider|
                                                    +--------------+

Public inquiry flow also integrates with Cloudflare Turnstile or equivalent bot verification.
```

## 3. Deployment Topology

Production topology:

```text
start.<domain>   -> apps/start Worker/static asset deployment
client.<domain>  -> apps/client Worker/static asset deployment
api.<domain>     -> apps/api Cloudflare Worker
```

The root marketing domain is not part of this repository.

Data bindings exist only where needed. Prefer keeping D1 and R2 bindings on `apps/api`; browser-facing frontends communicate with the API rather than receiving direct data-store bindings.

```text
Cloudflare
|
+-- start.<domain>
|   +-- React/Vite assets
|
+-- client.<domain>
|   +-- React/Vite assets
|
+-- api.<domain>
    +-- Hono Worker
        +-- DB    -> Cloudflare D1
        +-- FILES -> Cloudflare R2
        +-- email provider via HTTPS/API
        +-- Turnstile verification via server-side call
```

## 4. Monorepo Topology

Recommended scaffold:

```text
freelance-platform/
|
+-- apps/
|   |
|   +-- start/
|   |   +-- src/
|   |   |   +-- app/
|   |   |   +-- features/
|   |   |   |   +-- inquiry/
|   |   |   |   +-- proposal/
|   |   |   +-- components/
|   |   |   +-- lib/
|   |   +-- public/
|   |   +-- vite.config.ts
|   |   +-- wrangler.jsonc
|   |   +-- tsconfig.json
|   |   +-- package.json
|   |
|   +-- client/
|   |   +-- src/
|   |   |   +-- app/
|   |   |   +-- features/
|   |   |   |   +-- auth/
|   |   |   |   +-- leads/
|   |   |   |   +-- proposals/
|   |   |   |   +-- clients/
|   |   |   |   +-- projects/
|   |   |   |   +-- milestones/
|   |   |   |   +-- feedback/
|   |   |   |   +-- files/
|   |   |   |   +-- activity/
|   |   |   +-- components/
|   |   |   +-- lib/
|   |   +-- public/
|   |   +-- vite.config.ts
|   |   +-- wrangler.jsonc
|   |   +-- tsconfig.json
|   |   +-- package.json
|   |
|   +-- api/
|       +-- src/
|       |   +-- routes/
|       |   +-- middleware/
|       |   +-- services/
|       |   +-- repositories/      # optional; add only if it reduces coupling
|       |   +-- lib/
|       |   +-- env.ts
|       |   +-- index.ts
|       +-- vite.config.ts
|       +-- wrangler.jsonc
|       +-- tsconfig.json
|       +-- package.json
|
+-- packages/
|   +-- db/
|   |   +-- src/
|   |       +-- schema/
|   |       +-- relations.ts
|   |       +-- client.ts
|   |       +-- index.ts
|   +-- ui/
|   +-- validators/
|   +-- auth/
|   +-- types/
|   +-- config/
|
+-- migrations/
+-- tests/
|   +-- e2e/
|
+-- pnpm-workspace.yaml
+-- turbo.json
+-- tsconfig.base.json
+-- package.json
+-- biome.json
+-- AGENTS.md
+-- SYSTEM-DESIGN.md
+-- SYSTEM-ARCHITECTURE.md
+-- README.md
```

## 5. Dependency Rules

Allowed high-level dependency graph:

```text
apps/start  -----> packages/ui
     |       ----> packages/validators
     |       ----> packages/types (only when needed)
     |       ----> packages/config
     |       ----> API contract / Hono RPC client
     |
     +--------------------------------------+
                                            v
                                         apps/api
                                            |
apps/client -----> packages/ui               |
     |       ----> packages/validators       |
     |       ----> packages/auth             |
     |       ----> packages/types            |
     |       ----> packages/config           |
     |       ----> API contract / Hono RPC   |
     |                                      |
     +--------------------------------------+ 
                                            |
                                            +----> packages/db ----> D1
                                            +----> packages/auth
                                            +----> packages/validators
                                            +----> R2 / email / Turnstile
```

### Rules

1. `apps/start` must not import feature code from `apps/client`.
2. `apps/client` must not import feature code from `apps/start`.
3. Frontend apps must not import D1/R2 runtime clients.
4. Database schema belongs in `packages/db`, but frontend code should consume public DTO/API types rather than database-row types by default.
5. `packages/ui` cannot depend on application feature modules.
6. `packages/validators` should remain runtime-portable and should not depend on Cloudflare bindings.
7. `packages/auth` may expose shared role/permission vocabulary but backend enforcement stays in `apps/api`.
8. Circular package dependencies are prohibited.
9. Frontends may import `@clientflow/api/contract` only. That entry point may reference the composed API through type-only imports and may ship the Hono client adapter, but it must not import Worker implementation or binding code at runtime.

## 6. Frontend Runtime Architecture

Both frontend apps use:
- React;
- TypeScript;
- Vite;
- React Router;
- Tailwind CSS;
- shadcn/ui;
- TanStack Query;
- React Hook Form;
- Zod/shared validators.

`packages/ui` supplies only reusable, accessible primitives: Button, Input, Textarea, Dialog,
Badge, Avatar, Progress, EmptyState and Logo. Components use Tailwind classes and Radix only
where platform behavior is needed (the dialog); each Vite frontend imports Tailwind and scans the
shared package source, so `packages/ui` does not own an application stylesheet or feature UI.

`packages/validators` owns portable Zod schemas and generic normalizers. Feature schemas are added
by their owning domain milestone and remain the canonical request-validation source for both browser
and Worker code. Consumers infer schema input/output types from Zod, API DTOs from Hono RPC and
database types from Drizzle. `packages/types` remains empty unless a cross-application type has no
such canonical owner; it must not import API, database, validator, auth, Hono, Zod or Drizzle code.

### 6.1 `apps/start` architecture

```text
Browser
  |
  v
React Router
  |
  +-- Inquiry feature
  |    +-- wizard state
  |    +-- React Hook Form
  |    +-- shared Zod schema
  |    +-- submit mutation
  |
  +-- Proposal feature
       +-- token route param
       +-- proposal query
       +-- accept mutation
       +-- request changes mutation
  |
  v
Typed API client
  |
  v
api.<domain>
```

Public frontend stores no privileged credentials. Proposal token URLs should be handled carefully to avoid leaking tokens to third-party telemetry/referrers.

### 6.2 `apps/client` architecture

```text
Browser
  |
  v
App providers
  +-- Router
  +-- QueryClient
  +-- session bootstrap
  |
  +-- client route branch
  |    +-- dashboard
  |    +-- projects
  |    +-- milestones
  |    +-- feedback
  |    +-- files
  |    +-- activity
  |
  +-- owner/admin route branch
       +-- leads
       +-- proposals
       +-- clients
       +-- projects
       +-- milestone management
  |
  v
Typed API client with credentials: include
  |
  v
api.<domain>
```

Route guards should provide UX redirects, but protected data is still fetched only through API authorization.

## 7. API Runtime Architecture

Hono is the composition layer.

```text
Incoming request
  |
  v
Global middleware
  +-- server-owned request context
  +-- API security headers
  +-- redacted operational logging
  +-- exact-origin CORS
  +-- centralized error boundary
  |
  v
Route group
  |
  +-- public routes
  |    +-- rate limit
  |    +-- Turnstile where required
  |    +-- token capability checks
  |
  +-- authenticated routes
       +-- session middleware
       +-- principal construction
       +-- authorization/resource scope
  |
  v
Zod request validation
  |
  v
Service / use case
  |
  +-- business state validation
  +-- transaction boundary
  +-- repository/query functions
  +-- activity write
  +-- side-effect request (email etc.)
  |
  v
D1 / R2
  |
  v
DTO mapping
  |
  v
HTTP response
```

### 7.1 Composition root

The Worker entry point re-exports the application assembled in `src/app.ts`. Conceptually, the composition root is:

```ts
const app = new Hono<AppEnv>()

app.use('*', requestContext)
app.use('*', securityHeaders)
app.use('*', requestLogging)
app.use('*', apiCors)
app.onError(errorHandler)
app.notFound(notFoundHandler)

app.route('/api/inquiries', inquiryRoutes)
app.route('/api/public/proposals', publicProposalRoutes)
app.route('/api/auth', authRoutes)
app.route('/api/projects', projectRoutes)
app.route('/api/admin', adminRoutes)

export type AppType = typeof app
export default app
```

Exact module names may differ. Preserve route ownership and type export for Hono RPC if used.

The owner lead module is mounted beneath `/api/admin/leads`. Every list, detail, and transition
request carries an explicit workspace identifier that is checked against the current owner
principal and live membership. Lists use bounded `(created_at, id)` cursor ordering; transitions
use conditional atomic D1 activity/update batches and expose only the forward P1 lifecycle actions.

The inquiry route applies its 32 KiB body limit and anonymous IP limiter before JSON parsing, then
strict shared validation and a normalized-email limiter before server-side Turnstile verification.
Only the inquiry service resolves workspace/state, scores the brief and issues the atomic D1 batch;
the public response never exposes the created lead or tenant identifiers.

Route modules own HTTP parsing and response mapping, then call services/use cases for application behavior. The foundation `system` route follows this convention for `/` and `/health`; `src/index.ts` contains no handlers or business logic.

## 8. API Module Architecture

A domain module should normally separate HTTP concerns from business logic.

Example proposal module:

```text
routes/proposals.ts
  -> parse params/body
  -> authorize owner/public token
  -> call proposal service

services/proposal.service.ts
  -> createProposal
  -> sendProposal
  -> requestProposalChanges
  -> acceptProposal
  -> convertAcceptedProposal

packages/db/schema/proposals.ts
packages/db/schema/projects.ts
packages/db/schema/clients.ts

activity.service.ts
email.service.ts
```

### Route layer may know
- Hono context;
- HTTP method/path;
- headers/cookies;
- params/query/body;
- response status.

### Service/use-case layer may know
- authenticated principal/actor;
- domain commands;
- database abstraction/client;
- business state;
- transaction semantics;
- activity/email dependencies.

### Domain/pure helpers should not know
- Hono context;
- React;
- raw HTTP responses;
- Wrangler environment globals.

## 9. Data Architecture

## 9.1 Primary data store

Cloudflare D1 stores relational business state.

Logical relationship graph:

```text
users
  |
  +-- workspace_members -- workspaces
  |                         |
  |                         +-- inquiries -- proposals
  |                         |
  |                         +-- clients -- projects -- milestones
  |                                      |      |        |
  |                                      |      |        +-- comments
  |                                      |      +----------- files
  |                                      |      +----------- activity_events
  |                                      |
  +-- client_users ----------------------+
  +-- project_members ---------------- projects
  +-- auth_sessions
  +-- magic_link_tokens
```

### Tenant key

`workspace_id` is the primary business isolation root.

Even if V1 operates one workspace, records should be attributable to it directly or through a strongly constrained parent.

The baseline identity schema makes that chain concrete:

```text
user
  -> workspace.owner_user_id / workspace_members
    -> workspace-scoped inquiry or client
      -> project
        -> milestone, comment, file, activity
```

`workspaces.owner_user_id` identifies the canonical owner. `workspace_members` is the internal
authorization relationship and permits `OWNER` or `FREELANCER`; client access remains in the later
client/project membership tables. Trusted provisioning must create the workspace and its matching
`OWNER` membership atomically. Workspace deletion cascades its memberships, ordinary user deletion
cascades that user's memberships, and an owning user cannot be deleted while the workspace remains.

The schema source is `packages/db/src/schema`; Drizzle migration files and metadata live in
`migrations`. Migration naming, review, application, and forward-fix rules are documented in
`migrations/README.md`.

`inquiries` stores the normalized public brief and the complete server-generated score beneath a
workspace. `activity_events` initially links inquiry history and provides bounded actor, event and
metadata vocabulary for later project workflows. Their creation is one D1 `batch()` so neither row
can exist without the other.

## 9.2 Object storage

R2 stores file bytes.

D1 stores:
- business ownership;
- object key;
- name/type/size;
- uploader;
- timestamps;
- optional category/milestone linkage.

Recommended object naming:

```text
workspaces/{workspaceId}/projects/{projectId}/files/{fileId}/object
```

The original filename remains metadata and is used for UI/content disposition, not as the trust boundary or unique object key.

## 10. Authentication Architecture

The initial authentication model is server-session based.

```text
Client login form
  |
  | POST email
  v
/api/auth/magic-link
  |
  +-- normalize email
  +-- ensure user/client relationship is valid
  +-- create short-lived one-time token hash
  +-- email raw token URL

Client clicks URL
  |
  | token remains in client URL fragment and is removed immediately
  v
client.<domain>/auth/verify#token=...
  |
  | POST token body with credentials
  v
/api/auth/magic-link/verify
  |
  +-- hash supplied token
  +-- find unconsumed valid token
  +-- consume token and create session in one fenced D1 batch
  +-- persist session token hash
  +-- Set-Cookie HttpOnly/Secure
  v
client.<domain>/
```

Subsequent API request:

```text
Cookie
  -> auth middleware
  -> hash token
  -> load non-expired, non-revoked session
  -> load user
  -> construct Principal
```

Conceptual principal:

```ts
type Principal = {
  userId: string
  workspaceRoles: Array<{ workspaceId: string; role: string }>
  clientIds: string[]
  projectIds?: string[]
}
```

Do not eagerly load huge membership arrays if the system grows; this is only conceptual. Resource authorization can be query-based.

## 11. Authorization Architecture

Authorization occurs in two stages:

```text
authentication -> who are you?
authorization  -> may you perform this action on this resource?
```

### Owner path

```text
request project mutation
  -> session user
  -> verify owner/member role in project.workspace_id
  -> execute mutation
```

### Client path

```text
request project read/action
  -> session user
  -> verify client/project membership
  -> verify action allowed for client role and current resource state
  -> execute
```

### Public proposal path

```text
proposal token
  -> token lookup
  -> proposal exists + not expired/revoked
  -> requested public action is allowed in current status
  -> execute only against that proposal
```

Never expose an authorization function that effectively means `isAuthenticated()` for all protected resources.

## 12. Important Sequence: Inquiry Submission

```text
Prospect        start app        API Worker       Turnstile       D1
   |               |                |                 |            |
   | fill wizard   |                |                 |            |
   |-------------->|                |                 |            |
   |               | POST inquiry   |                 |            |
   |               |--------------->| verify token    |            |
   |               |                |---------------->|            |
   |               |                |<----------------|            |
   |               |                | validate/score  |            |
   |               |                | create inquiry  |----------->|
   |               |                | create activity |----------->|
   |               |<---------------| 201             |            |
   | success UI    |                |                 |            |
   |<--------------|                |                 |            |
```

## 13. Important Sequence: Proposal Acceptance

```text
Prospect      start app        API Worker          D1 transaction          Email
   |             |                 |                      |                  |
   | click accept|                 |                      |                  |
   |------------>| POST token      |                      |                  |
   |             |---------------->| lookup proposal      |----------------->|
   |             |                 | validate state       |                  |
   |             |                 | BEGIN TX             |                  |
   |             |                 | proposal ACCEPTED    |----------------->|
   |             |                 | lead ACCEPTED        |----------------->|
   |             |                 | create client        |----------------->|
   |             |                 | create project       |----------------->|
   |             |                 | create milestones    |----------------->|
   |             |                 | create events        |----------------->|
   |             |                 | proposal CONVERTED   |----------------->|
   |             |                 | COMMIT               |                  |
   |             |                 | send onboarding mail |----------------->|
   |             |<----------------| conversion result    |                  |
   | next step   |                 |                      |                  |
   |<------------|                 |                      |                  |
```

If the email fails after a committed conversion, do not create duplicate records on retry. Provide an owner-side resend mechanism later.

## 14. Important Sequence: Client Project Read

```text
Client         client app       API Worker       D1
  |                |                |             |
  | open project   |                |             |
  |--------------->| GET project    |             |
  |                |--------------->| session     |
  |                |                | lookup      |-->
  |                |                | membership  |-->
  |                |                | project     |-->
  |                |                |<------------|
  |                |<---------------| authorized DTO
  |<---------------| render         |             |
```

Cross-client IDs must fail even when a user manually edits the URL.

## 15. Important Sequence: Milestone Approval

```text
Client
  -> POST /projects/:projectId/milestones/:id/approve
  -> session auth
  -> project membership authorization
  -> load milestone under same project
  -> require status READY_FOR_REVIEW
  -> update APPROVED + approved_at
  -> append MILESTONE_APPROVED activity
  -> recalculate/derive project progress if needed
  -> return updated milestone/project summary
```

Use a transaction when multiple relational writes must remain consistent.

## 16. Important Sequence: File Upload

Architecture can begin with Worker-mediated uploads for simplicity and later move to signed/direct patterns if needed.

```text
Authenticated browser
  -> request upload permission/metadata
  -> API validates project membership + file policy
  -> API creates file ID + R2 key
  -> object uploaded
  -> D1 metadata finalized
  -> FILE_UPLOADED activity
```

Potential future two-phase record states:

```text
PENDING_UPLOAD -> AVAILABLE -> DELETED
```

This avoids treating abandoned upload metadata as a valid file.

## 17. Typed API Architecture

Preferred approach:

```text
Hono route definitions
  -> export AppType
  -> frontend Hono RPC client
  -> Zod validators at ingress
```

This provides compile-time request/response inference without introducing a separate manually maintained SDK.

Keep runtime validation even when TypeScript inference exists.

Do not let frontend code import backend implementation modules simply to obtain types. Expose contract-safe types/exports.

The contract-safe frontend entry point is `@clientflow/api/contract`. It exports the inferred `AppType`, a precomputed `ApiClient` type and the Hono client factory. Each frontend owns its configured client instance so the public start flow can omit credentials while the authenticated client application includes them. Dependency rules prohibit all other frontend imports from `apps/api` and prohibit the contract entry point from gaining runtime dependencies on API implementation or Worker binding modules.

## 18. Cross-Origin and Cookie Architecture

Because `client.<domain>` calls `api.<domain>`, CORS and cookies must be deliberate.

API requirements:
- parse `APP_ORIGINS` as an exact `http`/`https` origin allowlist; reject wildcard,
  malformed and unlisted origins;
- `Access-Control-Allow-Credentials` when session cookies are used;
- permit the explicit API methods and `Content-Type`, cache accepted preflights and set
  `Vary: Origin`;
- expose `X-Request-ID` to permitted browser clients;
- client API fetches use `credentials: 'include'`;
- do not use wildcard origin with credentials;
- cookie Domain should be host-only unless cross-subdomain sharing is explicitly required;
- `start` should not receive the client session by default.

The security boundary is cleaner when the authenticated cookie is scoped only as broadly as necessary.

For every business mutation, the API also verifies an exact `Origin` before route handling. Public
inquiry/proposal writes use `START_APP_ORIGIN`; cookie-authenticated writes, including streamed
uploads, use `CLIENT_APP_ORIGIN`. Authenticated file and comment writes consume separate per-user and
edge-IP rate-limit bindings; no frontend or read-only demo deployment receives write bindings. These
location-local counters are abuse controls, not globally exact quotas. Start and client feature
routes are lazy-loaded so the cold prospect entry and login do not load proposal/owner feature chunks.

The committed local `APP_ORIGINS` value is
`http://127.0.0.1:5173,http://127.0.0.1:5174`. Before staging or production deployment,
replace it with that environment's two exact frontend origins. Vite's API dev-server CORS is
disabled so the Worker policy is the single authority.

## 19. Configuration and Secrets

### Browser-exposed configuration

Only public values may use Vite-exposed environment variables, e.g.:

```text
VITE_API_URL
VITE_TURNSTILE_SITE_KEY
```

Never expose private credentials through `VITE_*`.

### API Worker configuration, bindings and secrets

`APP_ORIGINS` is public, non-secret Worker configuration. It may be committed with local defaults,
but must be changed to exact environment origins before deployment. `VITE_API_URL` is likewise a
browser-public build value; it is never a place for credentials.

Runtime bindings stay inside `apps/api` and are not browser configuration:

```text
DB                 # D1 binding
FILES              # R2 binding
```

Secrets such as `RESEND_API_KEY`, `AUTH_TOKEN_SECRET` and `TURNSTILE_SECRET` are managed outside
source control through Cloudflare secret bindings (and local ignored `.dev.vars` where needed).
Never add them to `vars`, `VITE_*`, logs, tests or committed environment files. Prefer Cloudflare
bindings/secrets over committed environment files.

P1-01 uses `CLIENT_APP_ORIGIN` to restrict every authentication route separately from the wider
`APP_ORIGINS` CORS allowlist, keeping `apps/start` out of authenticated session use. `EMAIL_FROM`, `AUTH_COOKIE_SECURE` and
`AUTH_COOKIE_SAME_SITE` are public runtime policy. The session cookie omits `Domain`, is HttpOnly,
uses `Path=/`, and is Secure outside local HTTP. Staging uses `SameSite=None` because distinct
`workers.dev` hosts are cross-site; the production custom subdomains use `SameSite=Lax`.

`AppEnv` connects Hono's `Bindings` type to the Wrangler-generated `Cloudflare.Env`. Regenerate `worker-configuration.d.ts` after binding changes; do not maintain a parallel handwritten binding interface.

## 20. Error and Logging Architecture

Global API error handling maps internal domain errors to safe HTTP errors.

```text
Domain/Auth error
  -> centralized error handler
  -> log safe structured event
  -> return stable public error DTO
```

The canonical application errors are `ValidationError` (400), `AuthenticationRequired` (401), `Forbidden` (403), `NotFound` (404), `Conflict` (409), `RateLimited` (429) and `InternalError` (500). Known domain errors may provide stable public codes/messages. Unknown exceptions and internal errors always return the generic `INTERNAL_ERROR` response; causes, stack traces and provider/storage details are never serialized.

Structured log fields may include:
- request ID;
- route;
- method;
- status;
- error code;
- duration.

The current Worker emits only two event shapes: `api.request.completed` with request ID, method,
matched route template, status and duration; and `api.request.failed` with request ID, method,
matched route template, status and safe error code. The request ID is generated by the Worker,
stored in typed Hono context and returned as `X-Request-ID`; inbound IDs are never trusted or
reflected. Unexpected exceptions are logged only as `INTERNAL_ERROR` and retain the generic client
response.

Do not log:
- URL paths, query strings or route parameters;
- session cookies;
- magic-link tokens;
- public proposal tokens;
- auth headers;
- request bodies;
- raw error messages, stacks or causes;
- raw inquiry descriptions by default;
- file contents;
- configuration or secret environment values.

Worker custom logs are sampled explicitly while platform invocation logs are disabled, because
invocation logs can carry raw request URLs. This is operational telemetry only: it must never be
persisted as product activity.

### 20.1 API response header policy

The current header policy is deliberately scoped to `apps/api`, including successful, not-found and
handled-error responses:

```text
Content-Security-Policy: default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=()
Strict-Transport-Security: max-age=31536000  # HTTPS requests only
```

Frontend CSP/static-asset headers are intentionally deferred until authentication, Turnstile and
third-party asset requirements are known; they are not supplied by this API middleware.

## 21. Activity vs Infrastructure Events

Keep two concepts separate:

### Business activity
Stored in D1 and visible in the product.

```text
PROPOSAL_ACCEPTED
MILESTONE_APPROVED
FILE_UPLOADED
```

### Infrastructure logs
Operational diagnostics emitted by the Worker/platform.

```text
request failed
email provider timeout
D1 query error
rate limit exceeded
```

Do not overload the activity table with operational debugging events.

## 22. Performance Architecture

### API
- indexed D1 queries;
- bounded collection endpoints;
- no large in-memory aggregation;
- avoid N+1 queries;
- select only needed columns when helpful;
- small Worker functions;
- owner collections use workspace-scoped, bounded `(created_at DESC, id DESC)` cursor pages with
  status/date indexes and literal name/title search; project progress is aggregated per page in
  one D1 query, and owner metrics use fixed-count scoped aggregate queries;
- direct R2/file streaming where appropriate.

### Frontend
- route-level code splitting where useful;
- TanStack Query caching;
- avoid duplicate fetches;
- optimistic updates only when rollback semantics are safe;
- lazy-load admin-only heavy components;
- keep client portal visually/lightweight.

### Activity pagination

Prefer ordered pagination such as:

```text
ORDER BY created_at DESC, id DESC
LIMIT N
```

with a cursor when timelines grow, rather than loading the full history.

## 23. Reliability and Transaction Boundaries

Candidate transactional use cases:
- proposal acceptance/conversion;
- magic-link consumption + session creation;
- milestone state change + activity event;
- project completion + activity event;
- file record finalization + activity event.

External email is generally not part of the DB transaction. Record enough state to retry notifications safely.

Phase 4 workflow notifications persist recipient-derived, idempotent delivery records after the
authoritative transition commits. Owner diagnostics expose only masked recipients and fixed failure
codes. A conditional delivery claim prevents concurrent sends and permits recovery of interrupted
`SENDING` attempts after a bounded stale interval; retries never rerun the business transition.

On D1, the baseline atomic primitive is a prepared-statement `D1Database.batch()`, not
application-issued transaction SQL. A failed batch statement rolls the complete batch back.
Conditional transitions guard the authoritative update and every dependent write with the expected
state/version, then require one affected row from the authoritative result. Uniqueness constraints
resolve competing creates; zero affected rows are conflicts. Only idempotent operations may retry
after an overload or an outcome that is safe to repeat. Workers integration tests must prove these
properties before a business transition adopts the pattern.

## 24. Rate Limiting Boundaries

Apply stricter controls to:
- `POST /inquiries`;
- magic-link request;
- public proposal actions;
- authentication verification attempts;
- upload initialization;
- potentially comment endpoints if abused.

Use identity/IP/route appropriate keys rather than one global blunt limit.

## 25. Testing Architecture

```text
packages/validators      -> Vitest
pure services/helpers    -> Vitest
apps/api Worker routes   -> Workers Vitest integration
React feature behavior   -> React Testing Library
full user journeys       -> Playwright
```

Test data uses synthetic fixtures.

The concrete foundation keeps Node unit tests and React Testing Library suites in their owning
packages. Worker integration tests use the Cloudflare Vitest plugin with migrations applied to an
isolated D1 instance. The API also owns a disposable Wrangler smoke that applies migrations and the
idempotent synthetic seed twice beneath a fresh operating-system temporary directory. Playwright is
owned by `tests/e2e`; local mode starts all three applications, while staging mode targets the fixed
non-production Workers without receiving deployment credentials.

Security regression tests are mandatory for access isolation:

```text
Client A authenticated
  -> GET Client A project => 200
  -> GET Client B project ID => 403 or 404
```

## 26. CI/CD Architecture

A baseline pull-request pipeline should run:

```text
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

E2E can run on selected branches/preview deployments depending on cost and setup.

The concrete GitHub baseline runs the five root commands on pull requests targeting `main` and
installs only Chromium for the Playwright portion. A separate read-only staging smoke runs manually
or after pushes to `main`; it verifies already-deployed staging Workers and never deploys resources.
Generated Worker bindings are an API transit prerequisite, so a fresh checkout does not depend on
an ignored local declaration. A workflow is not considered verified until GitHub Actions itself has
completed it successfully.

Turborepo orchestrates tasks; it is not a business architecture layer.

Suggested root scripts:

```json
{
  "scripts": {
    "dev": "turbo dev",
    "build": "turbo build",
    "lint": "turbo lint",
    "typecheck": "turbo typecheck",
    "test": "turbo test"
  }
}
```

## 27. Environment Isolation

Recommended resource separation:

```text
local
  -> local/dev D1
  -> local/dev R2 equivalent/binding

preview/staging
  -> staging D1
  -> staging R2
  -> staging email behavior

production
  -> production D1
  -> production R2
  -> production email
```

The concrete foundation uses an isolated local Wrangler D1 database and `clientflow-staging` for
staging. Staging Worker names use `clientflow-*-staging.balwanbstudio.workers.dev`; the reserved
production origins are `start.balwanbamniya.xyz`, `client.balwanbamniya.xyz` and
`api.balwanbamniya.xyz`. No production D1, production route or future R2/email/Turnstile resource is
created by P0-03.

The public demo should preferably use separate synthetic data or a strongly isolated demo workspace with reset behavior. It must never be a view into real production clients.

## 28. Architecture Evolution Path

### Current target

```text
3 apps
1 API
1 primary relational DB
1 object store
1 owner workspace
client/project scoped auth
```

### Later, if validated

```text
multiple workspaces
  -> workspace member RBAC
  -> custom branding
  -> multiple client users
  -> webhooks/API keys
  -> scheduled jobs/reminders
  -> reporting/export
```

### Only introduce async infrastructure when a concrete workload requires it

Examples:
- scheduled reminders;
- virus scanning;
- large exports;
- webhook retries;
- heavy report generation.

Do not add queues or service decomposition solely for appearance.

## 29. Architecture Decision Summary

| Decision | Choice | Rationale |
|---|---|---|
| Repo | pnpm workspace + Turborepo monorepo | One business system, shared contracts, coordinated evolution |
| Prospect UI | `apps/start` | Public/token-based trust domain and focused lead UX |
| Authenticated UI | `apps/client` | Client portal and owner console share authenticated product shell |
| Owner UI | `/admin` inside `apps/client` | Preserves three-app architecture; avoids unnecessary fourth frontend |
| Backend | `apps/api` with Hono | Single business/security boundary for both frontends |
| API typing | Hono RPC + Zod | End-to-end inference plus runtime validation |
| DB | D1 + Drizzle | Relational workflow model with lightweight Worker-compatible ORM |
| Files | R2 + D1 metadata | Object bytes separate from relational ownership/access state |
| Auth | magic link + server session | Low-friction client login and secure HttpOnly cookie model |
| Public proposal auth | opaque high-entropy token | Prospect can review before having an account |
| Validation | shared Zod schemas | Prevent frontend/backend drift |
| Frontend state | TanStack Query | Server-state caching/mutation coordination |
| Code organization | feature-oriented | Keeps product capabilities cohesive as the system grows |
| Security | API-enforced resource authorization | Prevents IDOR/cross-client data access |
| Demo | synthetic isolated workspace | Portfolio interactivity without production-data exposure |

## 30. Architectural Invariants

These must remain true unless a documented architecture decision changes them:

1. The repository contains `start`, `client`, and `api`; no marketing app.
2. `start` is prospect-facing and mostly public/token-based.
3. `client` is authenticated and contains both client and owner/admin experiences.
4. `api` is the authoritative security and business-rule boundary.
5. Client isolation is enforced server-side on every protected resource access.
6. Proposal acceptance is a controlled, idempotent conversion workflow.
7. D1 owns relational state; R2 owns file bytes.
8. Shared packages contain true cross-app primitives/contracts, not arbitrary feature dumping.
9. Public/demo code and data never expose real client information.
10. The architecture must remain credible for real freelance use, not merely impressive in screenshots.
