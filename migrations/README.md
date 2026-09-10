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

## Application

The later P0-03 environment task will add the `DB` binding to `apps/api/wrangler.jsonc` with
`migrations_dir` set to `../../migrations`. After that binding exists, use these root-runnable
commands, replacing the database name with the configured resource when necessary:

```sh
# Local development database
pnpm --filter @clientflow/api exec wrangler d1 migrations list DB --local
pnpm --filter @clientflow/api exec wrangler d1 migrations apply DB --local

# Staging database
pnpm --filter @clientflow/api exec wrangler d1 migrations list DB --remote --env staging
pnpm --filter @clientflow/api exec wrangler d1 migrations apply DB --remote --env staging

# Production database; only after the documented backup and staging checks
pnpm --filter @clientflow/api exec wrangler d1 migrations list DB --remote --env production
pnpm --filter @clientflow/api exec wrangler d1 migrations apply DB --remote --env production
```

Wrangler applies pending files in numeric order and records successful applications in its D1
migration table. Apply to an empty local database first, then staging, then production. Do not apply
production migrations until the later P0-03 backup/recovery and deployment-order work is complete.

## Baseline ownership model

`users` are authenticated identities. `workspaces.owner_user_id` names the workspace's canonical
owner, while `workspace_members` records internal access as `OWNER` or `FREELANCER`. Trusted owner
provisioning must create the workspace and matching `OWNER` membership atomically; this is deferred
to P1-01.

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
