# SYSTEM-DESIGN.md

## 1. System Overview

**ClientFlow / Freelance Platform** is an end-to-end client operations system for an independent freelancer, deliberately built for two simultaneous outcomes:

1. operate real freelance engagements from inquiry through delivery;
2. act as a public flagship portfolio project proving production full-stack engineering capability.

The repository does **not** contain the marketing/portfolio site. That site already exists and only hands prospects into this system through a **Start a Project** CTA.

The product boundary is:

```text
Existing marketing site
        |
        v
+---------------------+
| apps/start          |
| Prospect experience |
+----------+----------+
           |
           | shared API
           v
+---------------------+
| apps/api            |
| Business + security |
+----------+----------+
           |
           | accepted client/project
           v
+---------------------+
| apps/client         |
| Client + operator   |
+---------------------+
```

## 2. Design Goals

### G1. Cover the complete commercial workflow

The system should model a real freelance lifecycle rather than disconnected CRUD entities:

```text
Inquiry
  -> Qualification
  -> Discovery
  -> Proposal
  -> Acceptance
  -> Client creation
  -> Project execution
  -> Milestone review
  -> Feedback/revisions
  -> Delivery
  -> Completion
```

### G2. Be usable for real client work

The architecture must be safe enough to hold real client/project information. Public source code and public demos must be separated from production data.

### G3. Be immediately legible as a portfolio project

A nontechnical buyer should understand the business value by interacting with it. A technical reviewer should be able to inspect meaningful system design: typed APIs, auth, authorization, data modeling, object storage, workflow state, tests, deployment, and security.

### G4. Maintain a strict three-application product architecture

```text
apps/start
apps/client
apps/api
```

The existing marketing site is out of scope. Internal freelancer features live under an owner/admin section of `apps/client`, avoiding a fourth frontend.

### G5. Stay maintainable for one primary operator

The system should be production-shaped but not enterprise-theater. Avoid microservices, excessive infrastructure, and abstractions whose only justification is portfolio complexity.

### G6. Be Cloudflare-native and edge-friendly

The selected infrastructure is:
- Cloudflare Workers;
- Hono;
- D1 + Drizzle;
- R2 for object storage;
- Turnstile for public abuse protection;
- provider-abstracted transactional email.

Request handlers should remain short and I/O-focused.

## 3. Non-Goals

The initial system is not:
- a marketing/CMS site;
- a public freelancer marketplace;
- Upwork/Fiverr-style two-sided matching;
- a general-purpose enterprise CRM;
- a full accounting package;
- a chat product;
- a document editor;
- an AI-first product;
- a microservice architecture;
- a billing/subscription SaaS in V1.

Future invoicing, retainers, support requests, custom branding, webhooks, API keys, multi-workspace teams, and reporting are extensions, not initial requirements.

## 4. Users and Access Domains

### 4.1 Prospect

A person who has not yet become an accepted client.

Access domain: `apps/start`.

Capabilities:
- submit inquiry;
- complete structured brief;
- receive rule-based project complexity/engagement feedback if enabled;
- view a proposal using an opaque token;
- accept, decline, or request changes to a proposal;
- transition into client onboarding after acceptance.

Authentication:
- no normal account required for inquiry;
- proposal authorization via high-entropy token;
- public write operations protected against abuse.

### 4.2 Client

An accepted customer with an authenticated portal account/session.

Access domain: `apps/client`.

Capabilities are project-scoped:
- view assigned project(s);
- view milestones and progress;
- approve milestones;
- request changes;
- comment/provide feedback;
- upload/download authorized project files;
- view activity timeline;
- manage account/session.

### 4.3 Owner / Freelancer

The operator of the freelance business.

Access domain: `apps/client/admin`.

Capabilities:
- lead review and qualification;
- pipeline management;
- proposal creation and sending;
- client/project management;
- milestone management;
- delivery uploads;
- feedback/revision handling;
- activity inspection;
- later analytics/demo administration.

### 4.4 Demo Visitor

Optional later portfolio user.

Capabilities should operate exclusively on synthetic demo data and should be either read-only or safely resettable.

## 5. Core Business Workflows

## 5.1 Inquiry Submission

### User flow

```text
Prospect opens start.<domain>
  -> starts inquiry wizard
  -> enters project type
  -> answers dynamic requirements
  -> enters timeline/budget/contact details
  -> submits Turnstile token + form
  -> receives success/next-step screen
```

### System flow

```text
POST /api/inquiries
  -> validate body
  -> verify anti-bot token
  -> normalize fields
  -> calculate transparent rule-based score if enabled
  -> create inquiry/lead
  -> create INQUIRY_CREATED activity
  -> notify owner asynchronously/provider call as appropriate
  -> return public confirmation DTO
```

The client cannot choose its own lead status.

The concrete V1 transport is a strict `{ brief, turnstileToken }` object. The API applies a 32 KiB
body limit, IP and normalized-email rate limits, and server-side Turnstile action/hostname checks.
It resolves the single provisioned owner workspace, recalculates the score, assigns `INQUIRY`, and
creates the inquiry plus `INQUIRY_CREATED` activity in one D1 batch. The `201` confirmation contains
only `{ accepted: true }`.

### Inquiry data

Candidate fields:
- contact name;
- email;
- company;
- project type;
- description/brief;
- required features;
- integrations;
- design readiness;
- auth requirements;
- payment requirements;
- budget range;
- desired deadline;
- existing URL;
- inspiration/reference URLs;
- qualification/complexity score;
- created timestamp;
- source/referrer metadata where lawful and useful.

## 5.2 Lead Qualification

Owner reviews inquiry and transitions it through controlled states.

Recommended lifecycle:

```text
INQUIRY
  -> QUALIFIED
  -> DISCOVERY
  -> PROPOSAL_SENT
  -> ACCEPTED
  -> CLIENT_CREATED
```

Alternative terminal states:

```text
DISQUALIFIED
LOST
DECLINED
```

State transitions must be validated by backend business logic.

P1 owner actions are deliberately forward-only: `INQUIRY` may become `QUALIFIED`,
`DISQUALIFIED`, or `LOST`; `QUALIFIED` may become `DISCOVERY` or `LOST`; and `DISCOVERY`
may become `LOST`. Terminal outcomes cannot be reopened. Proposal-driven states remain owned by
the later proposal workflow rather than a generic lead status editor.

## 5.3 Proposal Creation and Public Viewing

The owner creates a structured proposal from the lead.

Proposal content can include:
- title;
- summary/scope;
- deliverables;
- assumptions;
- timeline;
- proposed milestones;
- amount and currency;
- revision policy;
- maintenance/support terms;
- commercial terms;
- validity period.

When sent:

```text
proposal.status = SENT
public_token = cryptographically random opaque token
activity += PROPOSAL_SENT
email -> prospect
```

Public route:

```text
start.<domain>/proposal/:token
```

The token is the authorization capability for that proposal view. It must not reveal IDs or enable proposal enumeration.

## 5.4 Proposal Acceptance and Conversion

This is a critical business transaction.

### Preconditions
- proposal exists;
- token matches;
- proposal is `SENT` or another explicitly acceptable state;
- proposal is not expired/revoked;
- proposal has not already been converted;
- acceptance payload passes validation.

### Transactional effects

Prefer one transaction that performs logically atomic operations:

```text
proposal -> ACCEPTED
lead -> ACCEPTED
create/update client
create client-user invitation relationship
create project from proposal
create project milestones from proposal milestones, if applicable
create activity: PROPOSAL_ACCEPTED
create activity: CLIENT_CREATED
create activity: PROJECT_CREATED
mark proposal -> CONVERTED when conversion completes
```

The operation should be idempotent against accidental retry/double-click. A repeated acceptance should return the existing conversion result rather than create duplicate clients/projects.

After conversion, the user is directed toward client portal authentication/onboarding.

## 5.5 Client Authentication

Preferred first-version UX:

```text
Client enters email
  -> one-time magic-link token generated
  -> email sent
  -> client follows link
  -> token validated and consumed
  -> server session created
  -> secure HttpOnly cookie set
  -> redirect to client portal
```

Session storage should contain a hash of the session token, not the raw bearer value.

## 5.6 Project Workspace

A client-facing project includes:
- overview;
- overall progress;
- milestones;
- files;
- feedback/comments;
- activity timeline;
- final delivery state.

Owner view includes the same project plus management operations.

## 5.7 Milestone Review

Suggested state machine:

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

Actions:
- owner starts work;
- owner posts preview/deliverables;
- owner marks ready for review;
- client approves or requests changes;
- feedback is recorded;
- activity events are appended.

Project progress should be derived from milestones or updated through controlled server logic, not arbitrarily submitted by the browser.

## 5.8 File Upload / Delivery

Files are metadata in D1 and objects in R2.

Upload flow may use either Worker-mediated upload or signed/direct upload depending on runtime/storage constraints, but authorization must occur before upload capability is granted.

```text
Client/owner requests upload
  -> authenticate
  -> authorize project membership
  -> validate file metadata/limits
  -> generate canonical file ID/key
  -> upload object
  -> persist metadata
  -> FILE_UPLOADED activity
```

Download flow:

```text
request file
  -> authenticate/token-check if explicitly shareable
  -> authorize access
  -> retrieve/stream R2 object or issue controlled signed access
```

Never construct object keys directly from untrusted filenames.

## 6. Functional Requirements

### FR-1: Prospect intake
The system shall provide a multi-step project inquiry flow with validation and anti-bot protection.

### FR-2: Lead lifecycle
The owner shall be able to review leads and move them through a controlled pipeline.

### FR-3: Proposal workflow
The owner shall be able to create/send proposals; prospects shall be able to view and act on a proposal through a public opaque token.

### FR-4: Automatic conversion
Proposal acceptance shall convert the commercial relationship into client/project records without duplicate manual setup.

### FR-5: Client authentication
Accepted clients shall authenticate with a low-friction secure flow such as email magic link plus server session.

### FR-6: Project isolation
A client shall only access explicitly authorized project resources.

### FR-7: Milestones
The system shall support milestone lifecycle management, review, approval, and requested changes.

### FR-8: Feedback
Clients and owner shall be able to add project/milestone feedback subject to permissions.

### FR-9: Files
The system shall support controlled project file metadata and R2-backed objects.

### FR-10: Activity
Important workflow events shall be recorded and exposed as a project/owner timeline.

### FR-11: Owner operating console
The owner shall manage leads, proposals, clients, projects, and milestones from `/admin` within `apps/client`.

### FR-12: Public demo
A later version should offer a safe synthetic demo workspace for portfolio visitors.

## 7. Non-Functional Requirements

## 7.1 Security

The system must provide:
- server-side authentication and authorization;
- tenant/project isolation;
- high-entropy public proposal tokens;
- hashed session/token storage;
- secure cookies;
- validation on every external input;
- abuse protection for public forms;
- no production secrets/client data in source;
- controlled R2 access;
- rate limiting on sensitive/public endpoints;
- minimal sensitive data in logs;
- explicit CORS configuration.

## 7.2 Reliability

Critical state transitions must be transactional or otherwise idempotent.

Particularly important:
- proposal acceptance;
- project/client creation;
- milestone approval;
- file metadata completion;
- magic-link consumption.

## 7.3 Performance

The API should favor:
- indexed D1 queries;
- bounded page sizes;
- cursor/ordered pagination for activity lists when useful;
- small JSON DTOs;
- minimal Worker CPU work;
- client-side caching through TanStack Query;
- no unnecessary N+1 data access patterns.

## 7.4 Usability

The prospect and client experiences must be simpler than the internal owner console.

Key UX principles:
- clear single-purpose screens;
- obvious next action;
- responsive design;
- visible progress/status;
- explicit review/approval actions;
- predictable loading/error/empty states;
- no internal terminology exposed unnecessarily to clients.

## 7.5 Maintainability

Requirements:
- monorepo with shared packages;
- feature-oriented application code;
- shared validators;
- thin route handlers;
- domain-oriented services/use cases;
- testable pure logic;
- documented state transitions;
- centralized API clients;
- no excessive framework wrappers.

## 7.6 Observability

At minimum, production should support:
- structured request/error logs;
- request correlation ID where practical;
- error category/status;
- no raw session tokens or private proposal tokens in logs.

The API Worker owns each request ID, returns it as `X-Request-ID` and does not trust an inbound
request-ID header. Its operational events contain only event name, request ID, method, matched route
template, status, duration and (for failures) a safe error code. They must exclude URL paths/query
strings/parameters, headers/cookies, request bodies, tokens, configuration, raw error text, stacks
and causes. Unexpected exceptions are classified as `INTERNAL_ERROR` without exposing their details.

Application activity events are persisted user/business history, not infrastructure logs. Worker
diagnostics never create activity records. The API applies its strict header policy on all API
responses; frontend static-asset CSP remains a separately deferred concern. `VITE_*` values and
`APP_ORIGINS` are public configuration, while database/email/Turnstile/session credentials are
secret Worker bindings and are never committed.

## 8. Domain Model

A normalized initial schema can use the following entities.

## 8.1 Users

```text
users
- id
- email
- name
- avatar_url?
- created_at
- updated_at
```

A user is an authenticated identity. Do not make `users` itself the client-company record.

## 8.2 Workspaces

```text
workspaces
- id
- owner_user_id
- name
- slug
- created_at
```

Even when V1 has only the owner's single workspace, retaining an explicit workspace boundary improves isolation and future extensibility.

## 8.3 Workspace Memberships

```text
workspace_members
- workspace_id
- user_id
- role
- created_at
```

Initially the only internal member may be the owner.

## 8.4 Clients

```text
clients
- id
- workspace_id
- name
- primary_email
- company?
- status
- created_at
- updated_at
```

Represents the commercial client/customer entity.

## 8.5 Client User Memberships

```text
client_users
- client_id
- user_id
- role
- created_at
```

Allows one client company to later have multiple portal users.

## 8.6 Inquiries / Leads

```text
inquiries
- id
- workspace_id
- contact_name
- contact_email
- company?
- project_type
- brief
- requirements_json?
- budget_band?
- target_date?
- complexity_score?
- status
- created_at
- updated_at
```

In V1, `inquiry` and `lead` can be one table/domain object. Avoid premature duplication unless sales workflow later requires it.

## 8.7 Proposals

```text
proposals
- id
- workspace_id
- inquiry_id
- status
- title
- scope
- amount
- currency
- valid_until?
- public_token_hash or lookup-safe token representation
- accepted_at?
- converted_project_id?
- created_at
- updated_at
```

If the raw public token must be used for direct lookup, design storage carefully. Prefer not to expose it through logs or normal admin DTOs.

P3-01 authoring keeps drafts editable only. The immutable reissue policy is documented in
[`docs/PROPOSAL-REVISION-POLICY.md`](docs/PROPOSAL-REVISION-POLICY.md): later sent versions are
never overwritten, and a successor version revokes the former capability only when it is reissued.

Potential child tables:

```text
proposal_items
proposal_milestones
```

## 8.8 Projects

```text
projects
- id
- workspace_id
- client_id
- proposal_id?
- name
- description?
- status
- start_date?
- target_date?
- completed_at?
- created_at
- updated_at
```

Do not rely on a manually editable `progress` field if progress can be derived from milestone state.

## 8.9 Project Memberships

```text
project_members
- project_id
- user_id
- role
- created_at
```

Use when explicit per-project access is required beyond client-level membership.

## 8.10 Milestones

```text
milestones
- id
- project_id
- title
- description?
- status
- position
- due_date?
- preview_url?
- ready_for_review_at?
- approved_at?
- created_at
- updated_at
```

## 8.11 Comments / Feedback

```text
comments
- id
- project_id
- milestone_id?
- author_user_id
- kind
- content
- created_at
- updated_at?
```

`kind` can distinguish general comment, review feedback, and change request without requiring multiple almost-identical tables early.

## 8.12 Files

```text
files
- id
- workspace_id
- project_id
- milestone_id?
- uploaded_by_user_id
- r2_key
- original_name
- content_type
- size
- category?
- created_at
```

## 8.13 Activity Events

```text
activity_events
- id
- workspace_id
- project_id?
- inquiry_id?
- actor_user_id?
- actor_type
- event_type
- metadata_json
- created_at
```

Metadata must be bounded and must not become an unstructured duplicate of the database.

Activity metadata is a JSON object capped at 2 KiB. Actor vocabulary is `PUBLIC`, `AUTHENTICATED`,
or `SYSTEM`; authenticated actors require a user reference while public/system actors cannot attach
one. Public inquiry creation stores empty metadata because the linked inquiry is authoritative.

## 8.14 Auth Sessions

```text
auth_sessions
- id
- user_id
- token_hash
- expires_at
- created_at
- revoked_at?
```

## 8.15 Magic Link Tokens

```text
magic_link_tokens
- id
- user_id
- token_hash
- purpose
- expires_at
- consumed_at?
- consumed_session_id?
- revoked_at?
- created_at
```

## 9. Relational Integrity and Indexing

Important relationships:

```text
workspace 1 -> many clients
workspace 1 -> many inquiries
inquiry 1 -> many proposal revisions / proposals
client 1 -> many projects
proposal 0..1 -> 1 converted project
project 1 -> many milestones
project 1 -> many comments
project 1 -> many files
project 1 -> many activity events
user many <-> many clients/projects through membership tables
```

Recommended indexes:

```text
inquiries(workspace_id, status, created_at)
clients(workspace_id, created_at)
projects(workspace_id, status, created_at)
projects(client_id, created_at)
milestones(project_id, position)
comments(project_id, created_at)
activity_events(project_id, created_at)
files(project_id, created_at)
auth_sessions(token_hash)
magic_link_tokens(token_hash)
```

For public proposal lookup, use a unique lookup strategy around the public token or its safe derivative.

## 10. API Design

Base namespace:

```text
/api
```

Representative endpoints:

```text
POST   /api/inquiries
GET    /api/inquiries/:id                 # owner only
PATCH  /api/inquiries/:id/status          # owner only

POST   /api/proposals                     # owner only
GET    /api/proposals/:id                  # owner only
PATCH  /api/proposals/:id                  # owner only
POST   /api/proposals/:id/send             # owner only
GET    /api/public/proposals/:token        # public token
POST   /api/public/proposals/:token/accept
POST   /api/public/proposals/:token/request-changes

POST   /api/auth/magic-link
POST   /api/auth/magic-link/verify
POST   /api/auth/logout
GET    /api/auth/session

GET    /api/projects
GET    /api/projects/:projectId
GET    /api/projects/:projectId/milestones
POST   /api/projects/:projectId/milestones                # owner
PATCH  /api/projects/:projectId/milestones/:milestoneId   # owner/controlled
POST   /api/projects/:projectId/milestones/:milestoneId/approve
POST   /api/projects/:projectId/milestones/:milestoneId/request-changes

GET    /api/projects/:projectId/comments
POST   /api/projects/:projectId/comments

GET    /api/projects/:projectId/files
POST   /api/projects/:projectId/files
GET    /api/projects/:projectId/files/:fileId/download

GET    /api/projects/:projectId/activity

GET    /api/admin/leads
GET    /api/admin/clients
GET    /api/admin/projects
```

Exact endpoint names may change. The invariants are more important:
- public, client-authenticated, and owner-only capabilities are clearly separated;
- every resource access is authorized server-side;
- mutation endpoints model business actions where state transitions matter rather than exposing unrestricted row updates.

## 11. API Response and Error Conventions

Use stable JSON contracts.

Example success envelope only if it adds consistency; otherwise return typed resources directly. Do not create needless nesting.

Errors should be machine-readable:

```json
{
  "error": {
    "code": "PROPOSAL_EXPIRED",
    "message": "This proposal is no longer available for acceptance."
  }
}
```

Do not expose internal stack traces.

Status guidance:
- 400 invalid input;
- 401 unauthenticated;
- 403 authenticated but unauthorized;
- 404 resource not found or intentionally hidden;
- 409 invalid/duplicate state transition;
- 422 only if deliberately used for semantic validation;
- 429 rate limited;
- 500 unexpected server failure.

## 12. Authorization Design

Authorization must combine identity, role, and resource membership.

Conceptual policy:

```text
can(principal, action, resource)
```

Examples:

```text
OWNER can manage any resource in owned workspace
CLIENT can read assigned project
CLIENT can comment on assigned project
CLIENT can approve milestone in assigned project when status == READY_FOR_REVIEW
CLIENT cannot alter milestone schedule/status arbitrarily
PUBLIC_TOKEN can view/act only on represented proposal and permitted action
```

Where practical, resource loaders should accept the principal/workspace scope so unsafe unscoped fetches are harder to write.

## 13. Security Threat Model

### Threat: IDOR / cross-client access
Mitigation:
- project/client membership checks on API;
- workspace scoping;
- authorization integration tests.

### Threat: proposal token guessing/leakage
Mitigation:
- cryptographically random high-entropy token;
- expiration/revocation;
- no token in logs/analytics payloads;
- no sequential public IDs.

### Threat: replayed acceptance
Mitigation:
- transactional status check;
- idempotent conversion;
- conflict on invalid second state transition.

### Threat: spam inquiry submissions
Mitigation:
- Turnstile;
- rate limit;
- request size limits;
- server validation.

### Threat: malicious file upload
Mitigation:
- file type/size policy;
- generated object key;
- authorization before upload/download;
- content-disposition controls;
- optional future scanning pipeline if needed.

### Threat: session theft
Mitigation:
- HttpOnly + Secure cookies;
- expiry/revocation;
- rotate/replace on login where appropriate;
- avoid localStorage auth tokens.

### Threat: production-data exposure through public portfolio
Mitigation:
- separate demo data/environment;
- synthetic screenshots;
- no DB dumps/secrets in repository;
- logs avoid sensitive payloads.

## 14. Rule-Based Inquiry Scoring

If the inquiry wizard displays complexity or engagement guidance, it should be explainable rather than a fake AI estimate.

Example inputs:
- number of required feature groups;
- auth required;
- payments required;
- external integrations;
- design readiness;
- data migration;
- deadline tightness;
- project type.

Example output:

```text
complexity: LOW | MEDIUM | HIGH
suggested_engagement: "2-3 weeks" | "4-6 weeks" | "discovery required"
reasons: [ ... ]
```

The score is guidance, not a binding quote.

## 15. Activity Design

Activity should improve client trust and owner visibility.

Event structure:

```text
id
workspace_id
project_id?
actor_user_id?
actor_type
kind
timestamp
metadata
```

Display-friendly examples:
- “Proposal accepted”;
- “Client approved UI Design”;
- “Homepage v3 uploaded”;
- “Changes requested on Landing Page Implementation”.

Activity events should be produced within the same business operation where practical so the timeline does not silently diverge from state.

## 16. Caching and Client State

Frontend server-state tool: TanStack Query.

Rules:
- queries are scoped by resource IDs and authenticated context;
- mutations invalidate/update only related keys;
- never treat browser cache as authorization;
- avoid caching highly sensitive responses beyond what normal in-memory application state requires;
- public proposal pages should not become publicly cacheable if tokenized/private content could be exposed.

## 17. Consistency Model

D1 remains the source of truth for business state.

R2 stores file bytes only; D1 metadata determines ownership and access.

Activity is derived/audit history, not the source of truth for current state.

Owner pipeline and review summaries also derive from current workspace-scoped inquiry, project,
and milestone rows. All-time inquiry conversion counts current `CLIENT_CREATED` inquiries over all
inquiries in the workspace; it does not count proposal revisions or activity events.

Email delivery is side-effect infrastructure. A temporary email failure should not necessarily roll back an already valid business transaction; record/log the failure and allow retry where needed.

## 18. Testing Strategy

### Unit
- Zod schemas;
- qualification scoring;
- state transition guards;
- permission predicates;
- IDs/tokens;
- DTO mappers.

### Worker integration
- auth/session routes;
- public inquiry flow;
- proposal token behavior;
- proposal acceptance transaction;
- project access isolation;
- milestone actions;
- R2 metadata authorization.

### React tests
- inquiry wizard branching;
- proposal acceptance UI;
- project/milestone review;
- owner pipeline operations;
- route/auth guards;
- loading/error/empty states.

### E2E

Primary reference journey:

```text
Prospect submits inquiry
  -> owner opens lead
  -> owner qualifies lead
  -> owner creates and sends proposal
  -> prospect opens token URL
  -> prospect accepts
  -> project/client records exist
  -> client signs in via magic link
  -> client opens project
  -> client reviews milestone
  -> client requests changes
  -> owner marks ready again
  -> client approves
  -> activity timeline contains the expected events
```

Add explicit negative E2E/integration coverage for cross-client project access.

## 19. Deployment and Environments

At minimum:
- local development;
- preview/staging;
- production.

Production logical domains:

```text
start.<domain>
client.<domain>
api.<domain>
```

The marketing root domain exists separately and is not deployed from this monorepo.

Environment resources should be distinct where real data is involved:
- D1 database;
- R2 bucket;
- auth secrets;
- email credentials;
- Turnstile keys.

## 20. Portfolio Showcase Design

The public showcase should prove a business claim:

> The developer can map an operational process and build the complete application from data model and API to polished client experience and deployment.

Strong proof points:
- real inquiry workflow;
- automatic proposal-to-project conversion;
- client-safe authorization;
- relational data model;
- milestone approval state machine;
- secure object storage;
- activity history;
- comprehensive E2E workflow;
- architecture documentation;
- synthetic interactive demo.

Do not add superficial features solely to lengthen the tech stack.

## 21. Delivery Roadmap

### Phase 0 — foundation
- pnpm workspace + Turborepo;
- TypeScript base config;
- Biome;
- app/package scaffolds;
- local Cloudflare/Worker setup;
- shared UI and validators baseline;
- DB schema/migrations baseline;
- CI checks.

### Phase 1 — inquiry + owner lead management
- inquiry wizard;
- public validation/Turnstile;
- inquiry API;
- owner lead list/detail;
- status transitions;
- activity baseline.

### Phase 2 — auth + client/project portal
- user/session tables;
- magic link flow;
- client/project membership;
- project views;
- milestone management;
- client review actions;
- feedback;
- isolation tests.

### Phase 3 — proposal workflow
- proposal builder;
- proposal public token;
- send/notify;
- request changes;
- acceptance transaction;
- automatic client/project conversion;
- acceptance E2E.

### Phase 4 — files + notifications
- R2 integration;
- upload/download controls;
- email service abstraction;
- milestone/file notifications.

### Phase 5 — public showcase hardening
- synthetic demo workspace;
- architecture documentation/screens;
- performance review;
- stronger rate limits;
- accessibility pass;
- production-safe fixtures/screenshots.

### Phase 6 — later SaaS-grade extensions
Only after real use validates them:
- multi-workspace/team RBAC;
- custom branding;
- invoicing/retainers;
- support/maintenance requests;
- webhooks/API keys;
- reports/exports;
- scheduled reminders.

## 22. Key Design Decisions

1. **Three deployables, one business system.** `start` and `client` are distinct frontends but share one API/data model.
2. **No marketing app here.** The existing site stays independent.
3. **Owner console inside `client`.** This avoids a fourth frontend while preserving role-specific experiences.
4. **Public prospect boundary vs authenticated client boundary.** Proposal tokens remain on `start`; project work lives on `client`.
5. **API is the authorization authority.** Frontend route guards are UX, not security.
6. **D1 for relational state, R2 for file bytes.**
7. **Feature folders + shared primitives/validators.** Share intentionally, not indiscriminately.
8. **Business actions over generic CRUD for important transitions.**
9. **Real workflow first, portfolio value second—but design so the same implementation provides both.**
10. **Progressive complexity.** V1 remains maintainable for one freelancer; later multi-tenant/team features are possible without being forced into the first release.
