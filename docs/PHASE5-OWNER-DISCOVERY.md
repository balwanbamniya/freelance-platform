# P5-02 owner discovery and audit

The authenticated owner console provides workspace-scoped discovery for leads, proposals, clients,
and projects. This is operational UI, not a public analytics endpoint. Every collection and the
`GET /api/admin/summary` route first rechecks live `OWNER` membership and workspace ownership.

## Collection contract

The four owner collection routes accept `workspaceId`, optional `search`, `status`, `createdFrom`,
`createdTo`, `cursor`, and `limit`. `limit` defaults to 20 and cannot exceed 100. Dates are UTC
calendar dates: `createdFrom` is inclusive at midnight and `createdTo` is exclusive at midnight.
The API rejects impossible dates and a reversed range. Every
response has `{ items, nextCursor }`; a cursor is the ordered `(created_at, id)` tuple. Filters
and workspace scope are applied before `LIMIT` and cursor pagination. Changing filters in the UI
starts again at page one.

Search is case-insensitive literal substring matching. `%`, `_`, and the escape character are
escaped, not treated as user wildcards. Leads search contact and company names; proposals search
title plus related lead contact/company names; clients search name/company; projects search name.
No email, private note, description, or file content is searched. These small owner-workspace
collections use indexed workspace/status/date ordering with a bounded page; there is no global
full-text index or cross-workspace search. Project pages compute milestone progress and next action
in one set-based aggregate query rather than querying each project separately.

The project creation form uses a separate active-client picker with server-side name search and
cursor paging. It does not assume that the first 20 (or former fixed 100) clients are all clients.

## Metrics

`GET /api/admin/summary?workspaceId=…` reads authoritative D1 business tables, not activity
events or browser state. It returns:

- `leadStatuses`: all current inquiry status counts, including zeroes;
- `conversion.total`: all-time inquiry count in the workspace;
- `conversion.converted`: inquiries whose current status is `CLIENT_CREATED`;
- `conversion.percent`: `round(100 × converted / total)`, or `0` when `total` is zero;
- `activeProjects`: projects currently in `ACTIVE` status;
- `pendingMilestoneReviews`: `READY_FOR_REVIEW` milestones on `ACTIVE` projects.

The cohort is all-time and is unaffected by collection filters. Conversion counts inquiries,
not proposal revisions or activity rows. A client/project created outside proposal conversion
does not inflate this metric.

## Audit and audience boundary

Proposal revoke/reissue, standalone client creation, project activation/delivery, and milestone
creation now write an event in the same D1 batch as the successful operation. Duplicate/failed
operations do not intentionally emit a second event. Cosmetic edits remain outside this business
timeline. The activity event-type check and indexes are updated in
`migrations/0014_owner_discovery_audit.sql`; it is a forward table rebuild because SQLite cannot
alter the existing `CHECK` constraint in place. Review the migration and capture a recovery point
before remote production application.

Owner lead activity is read from `GET /api/admin/leads/:leadId/activity` in bounded, stable pages.
The DTO returns only event ID, type, actor category, and creation time. Stored metadata is never
serialized from that endpoint; proposal change-request notes and internal identifiers remain in
the database. Client project activity keeps its narrower event allowlist and joins only authorized
milestone/file summaries. Neither audience receives raw `metadata_json`.

## Evidence and release state

Local verification on 2026-09-23: `pnpm lint`, `pnpm typecheck`, `pnpm build`, package Worker and
UI suites, and the local Chromium suite passed after the picker-label correction. Worker cases
cover combined filters, UTC boundaries, cursor ties, literal wildcard escaping, owner denial,
same-owner cross-workspace separation, zero and mixed conversion cohorts, event ordering,
redacted metadata, and exactly-once event counts. A query-count test observes one D1 statement
for project pages of sizes 1 and 100. Local `EXPLAIN QUERY PLAN` observed workspace/date indexes
for leads/proposals and composite workspace/status/date indexes for clients/projects. The local
migration applied successfully and Drizzle's migration check passed.

Historical release evidence: staging migration `0014_owner_discovery_audit.sql` was applied on 2026-09-23 after both API and
client staging dry-runs. The staging API and client Workers were deployed at versions
`0510b277-a331-456e-94bb-dcbbf31adc43` and
`7ba23379-9f95-4f72-8671-c9d6d8e54514`, respectively. A second remote migration list
reported no pending migrations. The read-only staging Playwright smoke passed (5 checks); its
authenticated owner scenarios were intentionally skipped because staging credentials and mutable
fixture setup are not part of that smoke. Local browser and Worker suites cover the owner flow,
The staging environment was later retired. Current release preparation requires CI, production
recovery preparation, dry runs, and controlled custom-domain checks per `CLOUDFLARE.md`. Production
was not changed by the 2026-09-23 work.
