# Database migrations

`packages/db/src/schema` is the source of truth for the schema. Wrangler applies the SQL files in this directory to D1, in numeric order. The `DB` binding and `migrations_dir` are defined in `apps/api/wrangler.jsonc`.

## Changing the schema

1. Edit the schema, then generate a migration with a short snake_case name. Do not use `wrangler d1 migrations create` or schema push.
   ```sh
   pnpm --filter @clientflow/db run db:generate --name=add_example
   pnpm --filter @clientflow/db run db:check
   ```
2. Review the SQL for destructive operations, table rebuilds, foreign-key behavior and indexes.
3. Commit the SQL file and the `meta/` changes together with the schema change.
4. Apply the migration locally, run the Workers tests (they migrate an empty D1), then follow the release steps in [CLOUDFLARE.md](../CLOUDFLARE.md).
   ```sh
   pnpm --filter @clientflow/api run db:migrate:local
   ```

Applied migrations are immutable: never edit, rename, reorder or delete them. Fix mistakes with a new forward migration.

Migrations `0008` onward were written by hand, without Drizzle journal entries. `0014` rebuilds `activity_events` to extend a `CHECK` constraint. `0015` adds the notification listing index. `db:check` validates only the Drizzle history. For hand-written SQL, rely on the empty-D1 Workers tests and `db:migrations:list:*`.

## Seed

`packages/db/seeds/baseline.sql` upserts fixed, synthetic `.test` identities. It is idempotent and meant for local use only:

```sh
pnpm --filter @clientflow/api run db:seed:local
```

There is no production seed. Never add customer data, exports or tokens to it.

## Atomic writes

D1 auto-commits every statement. Never issue `BEGIN`, `COMMIT` or `ROLLBACK`. When related writes must succeed or fail together, pass them to `D1Database.batch()`: any failing statement rolls back the whole batch.

For conditional state changes:

1. **Guard the authoritative `UPDATE`** with the expected state in its `WHERE` clause.
2. **Guard dependent statements with the same condition.** In practice, use `WHERE EXISTS` on the winning state or on a `last_transition_id` fence.
3. **Treat zero changes as a conflict.** Require `meta.changes === 1` on the authoritative statement.
4. **Use unique constraints for idempotency.** Map violations to `409` (see `conflictOnDuplicate` in `apps/api/src/lib/errors.ts`).
5. **Retry only idempotent operations.**

`apps/api/src/lib/d1-atomic-writes.worker.test.ts` demonstrates these rules.

## Tenancy model

```text
user -> workspace (owner / membership) -> inquiry | client -> project -> milestone, comment, file, activity
```

- **Workspaces and roles:** every customer record resolves to a workspace. `workspace_members` records `OWNER` and `FREELANCER` roles. Deleting a user who still owns a workspace is restricted.
- **Auth tokens:** `magic_link_tokens` and `auth_sessions` store only HMAC-SHA-256 hashes of their tokens, never the raw values.
- **Proposals:** a lead has at most one live (`SENT`) proposal. Sending a revision revokes its siblings, and acceptance converts the lead only while it is `PROPOSAL_SENT`.
