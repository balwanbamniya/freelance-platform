# Cloudflare deployment

The operator release, recovery, onboarding, diagnostics, smoke, and cleanup procedure is documented
in [`docs/PHASE2-OPERATIONS.md`](docs/PHASE2-OPERATIONS.md).
Proposal capture, conversion retry and Phase 3 release controls are documented in
[`docs/PHASE3-OPERATIONS.md`](docs/PHASE3-OPERATIONS.md).
Owner collection, summary, and activity semantics plus the P5-02 release state are documented in
[`docs/PHASE5-OWNER-DISCOVERY.md`](docs/PHASE5-OWNER-DISCOVERY.md).
P5-03 accessibility, performance, and abuse evidence is documented in
[`docs/PHASE5-HARDENING.md`](docs/PHASE5-HARDENING.md).

## Product choices

ClientFlow uses three independent Cloudflare Workers deployments:

| Application   | Cloudflare product    | Reason                                                                                      |
| ------------- | --------------------- | ------------------------------------------------------------------------------------------- |
| `apps/start`  | Workers Static Assets | Public React SPA with deep-link fallback and no data bindings.                              |
| `apps/client` | Workers Static Assets | Authenticated React SPA with deep-link fallback and no direct data bindings.                |
| `apps/api`    | Workers               | Hono is the API and security boundary. D1, R2, Turnstile, and provider secrets belong here. |

Use D1 for relational business state when the data foundation lands. Add R2 only with the file feature; keep the bucket private and authorize every operation through `apps/api`. Turnstile protects public writes. Queues, Durable Objects, Workers AI, and Workflows are not justified by the current synchronous V1 architecture.

## Local validation

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Run one application with its normal development script:

```sh
pnpm --filter @clientflow/start dev
pnpm --filter @clientflow/client dev
pnpm --filter @clientflow/api dev
```

The Cloudflare Vite plugin makes the SPA routing and Worker runtime behavior available during Vite development. Use each package's `preview` script after `build` for a production-like local check.

The API development script selects the named `local` Cloudflare environment. Its `DB` binding is
local-only and persists beneath the ignored `.wrangler` directory. Prepare it from the repository
root before database-backed development:

```sh
pnpm --filter @clientflow/api run db:migrate:local
pnpm --filter @clientflow/api run db:seed:local
```

Do not add `--remote` to local commands.

## Environment and resource conventions

| Environment | Worker/API origins | Relational data | Future files/email/Turnstile |
| ----------- | ------------------ | --------------- | ---------------------------- |
| Local | `127.0.0.1` ports 5173, 5174 and 8787 | local Wrangler D1 state | Resend/auth secrets in ignored `.dev.vars` |
| Staging | `clientflow-{start,client,api}-staging.balwanbstudio.workers.dev` | `clientflow-staging` | separate Resend key and auth secret |
| Public demo | `clientflow-{start,api}-demo.balwanbstudio.workers.dev` | `clientflow-demo` | no auth, email, Turnstile or production secrets |
| Production | `start.balwanbamniya.xyz`, `client.balwanbamniya.xyz` and `api.balwanbamniya.xyz` | `clientflow-production` | separate private production secrets and Turnstile widget |

Bindings and secrets belong only to `apps/api`:

- `DB` is the D1 binding.
- `FILES` is the private R2 binding used only by the API Worker. The configured
  `clientflow-files-local`, `clientflow-files-staging`, and `clientflow-files-production` buckets
  must remain private; do not add a public domain, an r2.dev URL, or a frontend binding.
- `AUTH_TOKEN_SECRET`, `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` are required API-only secrets. The
  domain service remains provider-neutral; Resend is the production HTTP adapter. Turnstile is
  verified only by the API through Siteverify.
- `AUTH_EMAIL_RATE_LIMIT`, `AUTH_IP_RATE_LIMIT` and `AUTH_VERIFY_RATE_LIMIT` are Cloudflare
  authentication rate-limit bindings. `INQUIRY_EMAIL_RATE_LIMIT` and `INQUIRY_IP_RATE_LIMIT` protect
  public lead writes. Their counters are location-scoped, not billing/accounting primitives;
  Turnstile, bounded bodies and strict validation remain independent abuse controls.
- `UPLOAD_{USER,IP}_RATE_LIMIT` and `COMMENT_{USER,IP}_RATE_LIMIT` are separate 60-second
  authenticated-write namespaces (uploads 10/user and 30/IP; comments 30/user and 60/IP).
  A missing binding denies the write. The public read-only demo has no write bindings.

`APP_ORIGINS`, `TURNSTILE_HOSTNAMES`, `VITE_API_URL` and `VITE_TURNSTILE_SITE_KEY` are public
configuration.
Anything named `VITE_*` is embedded in browser assets and must never contain credentials. Local API
secrets go in `apps/api/.dev.vars`; choose `.dev.vars`, not a parallel `.env` file. Deployed secrets
are entered interactively, for example:

```sh
pnpm --filter @clientflow/api exec wrangler secret put AUTH_TOKEN_SECRET --env staging
pnpm --filter @clientflow/api exec wrangler secret put RESEND_API_KEY --env staging
pnpm --filter @clientflow/api exec wrangler secret put TURNSTILE_SECRET_KEY --env staging
```

Create separate real Turnstile widgets for staging and production, register only the matching start
hostname, and provide each public site key while building `apps/start`. Local and automated tests use
Cloudflare's dummy pair from the checked-in example files. Siteverify returns a synthetic result
for this pair. The API bypasses action/hostname matching only when the exact always-pass dummy secret
is configured; production keys must never be committed.

Do not commit `.dev.vars`, `.env` files, database exports, SQLite files, secrets, tokens or customer
records. Do not add future secrets to Wrangler `vars`, frontend variables, logs, fixtures or tests.
The API build removes the Cloudflare Vite preview copy of `.dev.vars` before a build can be used by
the deployment dry-run or deploy scripts.

`CLIENT_APP_ORIGIN`, `EMAIL_FROM`, `AUTH_COOKIE_SECURE` and `AUTH_COOKIE_SAME_SITE` are public API
configuration. Local and production use `SameSite=Lax`; the separate `workers.dev` staging hosts
require `SameSite=None; Secure`. Every cookie is HttpOnly, host-only (no `Domain`) and restricted to
`Path=/`. Every auth route requires the exact client origin, so the separately allowed start origin
cannot request, verify, inspect or terminate sessions.
Every business write, including streamed file uploads, must send the exact configured `Origin`:
`START_APP_ORIGIN` for inquiry/proposal operations and `CLIENT_APP_ORIGIN` for authenticated writes.
Missing or foreign origins are rejected before D1, R2, or notification work.

## Deployment

Authenticate Wrangler once on the operator machine:

```sh
pnpm --filter @clientflow/api exec wrangler login
pnpm --filter @clientflow/api exec wrangler whoami
```

Deploy each application independently:

```sh
pnpm --filter @clientflow/start run deploy
pnpm --filter @clientflow/client run deploy
pnpm --filter @clientflow/api run deploy
```

The default Wrangler environment is production. Its committed configuration owns the production
custom domains and the `clientflow-production` D1 binding. Run all three `deploy:dry-run` scripts
before publishing. A normal Wrangler deploy preserves existing secret bindings; verify the required
secret names before and after deployment, and never move secret values into `vars`.

Initial deployments use `*.workers.dev` URLs. Add `start.<domain>`, `client.<domain>`, and `api.<domain>` only after staging smoke tests and after CORS, cookie, CSRF, email callback, and authentication settings use the final origins.

### Staging

The staging build scripts select the matching Cloudflare environment while Vite creates the
redirected deployment configuration. Validate all three without publishing:

```sh
pnpm --filter @clientflow/api run deploy:staging:dry-run
pnpm --filter @clientflow/start run deploy:staging:dry-run
pnpm --filter @clientflow/client run deploy:staging:dry-run
```

When staging deployment is authorized, use the same package scripts without `:dry-run`, in this
order:

1. List and apply the reviewed migrations to `clientflow-staging`.
2. Apply the synthetic staging seed only when the environment should contain demo data.
3. Deploy the API, then `start`, then `client`.
4. Verify API health and exact-origin CORS from both frontend origins.
5. Request `/start`, `/inquiry`, `/dashboard`, `/projects/example` and an unknown frontend path as
   browser navigation requests. Both SPAs must return their `index.html`; `api` must retain its JSON
   404 contract.

The committed `single-page-application` asset setting provides the frontend navigation fallback.
P0-04 published the first three staging Workers after the migration and synthetic-seed checks. Run
the read-only browser smoke without deploying again:

```sh
pnpm --filter @clientflow/e2e run test:staging
```

The staging E2E workflow performs the same check manually and after pushes to `main`; it has no
Cloudflare credentials and cannot mutate resources.

### Public read-only demo

The demo is a separate Workers.dev deployment, not a production workspace. Its committed D1 binding
is `clientflow-demo` (`bba5c821-4e0e-44a3-ac79-9488bc929993`) and its private API-only R2 bucket is
`clientflow-files-demo`. The demo environment deliberately declares no auth, Resend, or Turnstile
secrets and enables `DEMO_MODE=read-only`, which conceals every route except health/status and the
redacted public overview.

After reviewing the normal local quality gate, deploy in this order:

```sh
pnpm --filter @clientflow/api run deploy:demo:dry-run
pnpm --filter @clientflow/start run deploy:demo:dry-run
pnpm --filter @clientflow/api exec wrangler d1 migrations apply DB --remote --env demo
pnpm --filter @clientflow/api run db:seed:demo
pnpm --filter @clientflow/api run deploy:demo
pnpm --filter @clientflow/start run deploy:demo
pnpm --filter @clientflow/api run demo:artifacts:verify
pnpm --filter @clientflow/e2e run test:demo
pnpm --filter @clientflow/e2e run capture:demo
```

Review `docs/assets/demo/guided-workflow.png` before committing it. The seed resets only its fixed
synthetic workspace in the separate demo database and overwrites only its fixed harmless R2 object;
do not point either command at local, staging, or production. Do not add a public bucket domain,
custom route, capture email mode, or interactive demo mutation without a new isolated reset design.

### Production migration and recovery gate

Production deployment requires the following release record:

1. Confirm the migration passed locally and against staging from an empty database.
2. Run `wrangler d1 info` and confirm the database uses the production storage backend.
3. Capture the current recovery bookmark with `wrangler d1 time-travel info` and record it outside
   the repository. If longer retention is required, create an encrypted SQL export outside the
   checkout; exports block database requests while running.
4. Name the person authorized to restore, decide whether a maintenance window is needed and record
   the last known-good Worker version.
5. List and apply migrations, verify the schema/foreign keys, deploy the API, deploy compatible
   frontends and run the smoke checks.

Prefer a forward migration to correct a released schema. Time Travel is the disaster-recovery path:
`wrangler d1 time-travel restore <database> --bookmark <bookmark>` overwrites the remote database in
place, cancels in-flight work and therefore requires explicit operator approval. Record the
previous bookmark returned by a restore so the restore itself can be undone.

## Resource activation order

1. Implement and test the first D1 schema and migrations locally using the process in
   [`migrations/README.md`](migrations/README.md).
2. Use the configured `clientflow-staging` and `clientflow-production` databases; never share data between them.
3. Keep `DB` bindings in `apps/api/wrangler.jsonc`; never bind D1 directly to either frontend.
4. Apply reviewed migrations to staging, deploy the API, then deploy both SPAs and run smoke tests.
5. Capture the production recovery point, apply production migrations, deploy the API, and then deploy compatible frontends.
6. Before a P4 deployment, create the separate private `clientflow-files-staging` and
   `clientflow-files-production` buckets in the target account, then verify that the API-only
   `FILES` binding resolves in each environment. Never enable public access or bucket listing for
   browser clients.

## P4 file recovery

Uploads create a D1 `PENDING_UPLOAD` record before writing a generated R2 key. Only the atomic
`AVAILABLE` transition plus `FILE_UPLOADED` activity makes a file downloadable. A failed write,
aborted request, authorization loss, or failed finalization immediately attempts to delete the
generated object and remove its pending metadata.

If that delete attempt fails, the pending record remains intentionally hidden from all API reads.
An operator may query only bounded stale `PENDING_UPLOAD` rows from D1, delete each exact generated
key with an authenticated Wrangler R2 command, and then remove the matching D1 row. Do not list the
bucket, do not expose keys to a browser, and do not mark a pending row available during recovery.

Do not commit `.dev.vars`, `.env` files, secrets, database exports, proposal tokens, or bucket object listings. Wrangler state and generated build output are already ignored.
