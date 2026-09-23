# Database migrations

The TypeScript schema in `packages/db/src/schema` is the source of truth. Drizzle Kit generates
reviewable SQLite migrations and metadata in this directory; Wrangler applies the SQL to D1.

## Naming and generation

Use a short lower-snake-case name that describes one schema change, such as `baseline_identity` or
`add_inquiries`. From the repository root:

```sh
pnpm --filter @clientflow/db run db:generate --name=baseline_identity
pnpm --filter @clientflow/db run db:check
```

Commit the generated numbered SQL file and `meta/` changes together with the schema change. Review
the SQL for destructive operations, table rebuilds, foreign-key behavior, indexes, and accidental
data changes before applying it. Generate migrations with Drizzle Kit rather than
`wrangler d1 migrations create`, and do not use schema push against shared environments; both would
bypass the committed Drizzle history.

An applied migration is immutable. Never edit, rename, reorder, or delete it. Correct a deployed
schema with a new forward migration. Reserve custom migrations for changes that Drizzle cannot
express, generate them through Drizzle Kit so metadata stays ordered, and document the handwritten
SQL in the change that introduces it.

Historical migrations `0008` onward are Wrangler-applied SQL without matching Drizzle journal
entries. In particular, `0014_owner_discovery_audit.sql` rebuilds the activity event table to
extend a SQLite `CHECK` constraint and adds collection indexes. `db:check` only validates the
recorded Drizzle history; it does not prove these later files apply. Run the full empty-D1 Worker
migration test and `wrangler d1 migrations list` for each target before promoting them. Do not
regenerate or rewrite already-applied files to repair the journal retrospectively.

## Application

The `DB` binding lives only in `apps/api/wrangler.jsonc`, with `migrations_dir` set to
`../../migrations`. The named `local` environment uses an isolated local D1 database. The named
`staging` environment is the only configured remote D1 database. Use these root-runnable commands:

```sh
# Local development database
pnpm --filter @clientflow/api run db:migrations:list:local
pnpm --filter @clientflow/api run db:migrate:local

# Staging database
pnpm --filter @clientflow/api run db:migrations:list:staging
pnpm --filter @clientflow/api run db:migrate:staging

# Production database; the default Worker environment is production
pnpm --filter @clientflow/api run db:migrations:list:production
pnpm --filter @clientflow/api run db:migrate:production
```

Wrangler applies pending files in numeric order and records successful applications in its D1
migration table. Apply to an empty local database first, then staging, then production. Do not apply
production migrations until the release gate in `CLOUDFLARE.md` is complete.

## Synthetic seed

`packages/db/seeds/baseline.sql` contains only fixed UUIDs, `.test` email addresses and deterministic
timestamps. It upserts the same owner, freelancer, workspace and memberships on every run without
deleting unrelated records. It is safe to apply repeatedly to local and staging:

```sh
pnpm --filter @clientflow/api run db:seed:local
pnpm --filter @clientflow/api run db:seed:staging
```

There is intentionally no production seed command. Never put customer data, exports, proposal
tokens or production identifiers in this fixture.

## Atomic-write policy

D1 runs in auto-commit mode. When relational writes must all succeed or all fail, pass prepared
statements to `D1Database.batch()`. A failed statement rejects and rolls back the whole batch;
application code must not issue `BEGIN`, `COMMIT` or `ROLLBACK` statements.

For conditional state changes:

1. Guard the authoritative update with the expected state or version in its `WHERE` clause.
2. Guard every dependent insert/update in the same batch with the same winning condition.
3. Require `result.meta.changes === 1` for the authoritative statement; zero means conflict.
4. Use unique constraints for idempotency and competing creates. Map constraint failures to a
   conflict rather than retrying blindly.
5. Retry overload/transient failures only when the operation is idempotent. Never retry an
   unguarded write whose outcome is unknown.

`apps/api/src/lib/d1-atomic-writes.worker.test.ts` is the executable proof: it covers successful
related writes, relational rollback, uniqueness under concurrent requests and guarded single-winner
updates in the Workers runtime.

## Baseline ownership model

`users` are authenticated identities. `workspaces.owner_user_id` names the workspace's canonical
owner, while `workspace_members` records internal access as `OWNER` or `FREELANCER`. Trusted owner
provisioning creates the user, workspace and matching `OWNER` membership through the package-owned
`owner:provision` command. It uses one guarded D1 batch, refuses a second workspace and never accepts
a caller-selected role.

`magic_link_tokens` stores only HMAC-SHA-256 token derivatives, purpose, expiry, revocation and the
one-time consumption/session fence. `auth_sessions` stores only hashed bearer values with expiry and
revocation. Both tables cascade when their user identity is deleted; no raw token belongs in D1.

All future customer-bearing records must resolve to a workspace directly or through a constrained
parent:

```text
user
  -> owned workspace / workspace membership
    -> inquiry or client
      -> project
        -> milestone, comment, file, activity
```

The membership table uses `(workspace_id, user_id)` as its primary key. Deleting a workspace or a
non-owning user removes its memberships, while deleting a user who still owns a workspace is
restricted.
