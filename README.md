# ClientFlow implementation

ClientFlow is a three-application ClientOps platform: `apps/start` owns the public inquiry and
proposal entry, `apps/client` owns the authenticated client portal and owner console, and
`apps/api` is the Hono/Cloudflare security and data boundary. The existing marketing site is not
part of this repository.

## Prerequisites and installation

- Node.js 24, matching `.nvmrc`
- Corepack with pnpm 12.3.4, matching the root `packageManager`
- A Chromium browser installed by Playwright for end-to-end checks
- Wrangler authentication only for remote staging operations

From a fresh checkout:

```sh
corepack enable
corepack prepare pnpm@12.3.4 --activate
pnpm install --frozen-lockfile
pnpm --filter @clientflow/e2e exec playwright install chromium
```

The API's generated `worker-configuration.d.ts` is intentionally ignored. Turborepo runs the API
`transit` task before lint, typecheck, and tests, so those commands generate or restore the current
declaration from `apps/api/wrangler.jsonc`. Run `pnpm --filter @clientflow/api run cf-typegen`
directly after editing Worker bindings when an editor needs the declaration immediately.

## Local database and applications

Prepare the persistent local D1 database with synthetic fixtures:

```sh
pnpm --filter @clientflow/api run db:migrate:local
pnpm --filter @clientflow/api run db:seed:local
```

The seed is idempotent and contains only `.test` identities. Never replace it with customer data.
For a disposable migration/application check that cannot touch normal local state, run:

```sh
pnpm --filter @clientflow/api run db:smoke:local
```

## Owner authentication

Copy `apps/api/.dev.vars.example` to the ignored `apps/api/.dev.vars`, replace the auth and email placeholders,
and use an `AUTH_TOKEN_SECRET` containing at least 32 random characters. The Resend key and the
configured `EMAIL_FROM` sender require a verified Resend sending domain before real delivery works.
The API never logs or stores raw magic-link/session tokens.

For local inquiry development, copy `apps/start/.env.example` to the ignored `apps/start/.env`.
The examples use Cloudflare's public always-pass Turnstile test site/secret pair. Its synthetic
validation result bypasses action/hostname matching only when that exact dummy secret is configured;
never deploy that pair. A real environment needs `VITE_TURNSTILE_SITE_KEY` in the start-app build environment and a
matching API-only `TURNSTILE_SECRET_KEY`. The public inquiry route also checks the environment's
configured hostname and `inquiry_submit` action before atomically creating the inquiry and activity.

The synthetic seed already contains the local owner `owner@clientflow.test`; it is intended for
database and injected-email tests, not real delivery. To bootstrap an empty local database through
the trusted operator command, omit any role input and provide only these non-secret identity values:

```sh
OWNER_EMAIL=owner@example.test \
OWNER_NAME='Example Owner' \
WORKSPACE_NAME='Example Workspace' \
WORKSPACE_SLUG='example-workspace' \
pnpm --filter @clientflow/api run owner:provision -- --env local
```

Use `--env staging` only against an intentionally empty remote staging database. The command
hardcodes `OWNER`, creates the identity/workspace/membership in one D1 batch, refuses a second
workspace, verifies the invariant, and removes its permission-restricted temporary SQL file.
Production provisioning uses the committed default production D1 binding and must be run only for an
intentionally empty database, following `docs/PHASE2-OPERATIONS.md`. The command still refuses a
second workspace and does not accept a role input.

Start all applications with `pnpm dev`, or run them independently:

```sh
pnpm --filter @clientflow/start dev
pnpm --filter @clientflow/client dev
pnpm --filter @clientflow/api dev
```

The local frontend origins are `http://127.0.0.1:5173`, `http://127.0.0.1:5174`,
`http://localhost:5173`, and `http://localhost:5174`; the API is `http://127.0.0.1:8787`.
The Worker inspector ports are separately assigned so the three Vite
processes can run together.

## Verification

The pull-request baseline is:

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` includes Node unit tests, React Testing Library checks, isolated Workers/D1 tests, the
disposable Wrangler D1 smoke, and local Chromium E2E tests. Target one layer with:

```sh
pnpm --filter @clientflow/start test
pnpm --filter @clientflow/client test
pnpm --filter @clientflow/api run test:unit
pnpm --filter @clientflow/api run test:workers
pnpm --filter @clientflow/api run db:smoke:local
pnpm --filter @clientflow/api run owner:smoke:local
pnpm --filter @clientflow/e2e run test:local
pnpm --filter @clientflow/e2e run test:staging
```

Local E2E starts the three applications automatically. Staging E2E never deploys or mutates
resources; it checks the fixed `clientflow-*-staging.balwanbstudio.workers.dev` endpoints.

## CI and staging

`.github/workflows/ci.yml` runs the frozen install and all five root gates on pull requests targeting
`main`. `.github/workflows/staging-e2e.yml` runs the deployed staging smoke manually and after pushes
to `main`. Both workflows use Node 24, pnpm 12.3.4, Chromium only, read-only repository permissions,
and upload Playwright diagnostics only after a failure.

The staging job assumes the three Workers already exist. It does not receive Cloudflare credentials
and cannot deploy. Follow [CLOUDFLARE.md](CLOUDFLARE.md) for the reviewed migration, deployment,
smoke, and recovery order. Follow [migrations/README.md](migrations/README.md) for migration naming
and forward-fix rules. Phase 3 capture and conversion controls are documented in
[docs/PHASE3-OPERATIONS.md](docs/PHASE3-OPERATIONS.md).

## Public product demo

Owner search, bounded collection paging, workspace-scoped summaries, and audit semantics are
documented in [the P5-02 owner-discovery guide](docs/PHASE5-OWNER-DISCOVERY.md).

The read-only synthetic tour is available at
[`clientflow-start-demo.balwanbstudio.workers.dev/demo`](https://clientflow-start-demo.balwanbstudio.workers.dev/demo).
It is backed by a separate demo API, D1 database, and private R2 bucket. It has no production
bindings or email/auth/Turnstile secrets, and the API permits only the redacted overview endpoint.
See [the portfolio-demo documentation](docs/PORTFOLIO-DEMO.md) for the security boundary,
conversion behavior, screenshots, limitations, and repeatable smoke checks.

## Troubleshooting

- **`worker-configuration.d.ts` or `Cloudflare.Env` is missing:** run the API `cf-typegen` command,
  then rerun typecheck. Root lint, typecheck, and test do this automatically.
- **Chromium executable is missing:** run
  `pnpm --filter @clientflow/e2e exec playwright install chromium`. In Linux CI, add `--with-deps`.
- **A local HTTP or inspector port is occupied:** stop stale Vite/workerd processes. Application
  ports are 5173, 5174, and 8787; inspector ports are 9230, 9231, and 9232.
- **workerd or esbuild was not installed:** use the frozen root install. `pnpm-workspace.yaml`
  explicitly permits only their required build scripts.
- **Local D1 state is stale:** list migrations before applying them. Use `db:smoke:local` when you
  need a clean disposable proof rather than deleting normal Wrangler state.
- **CORS fails:** confirm the browser origin exactly matches `APP_ORIGINS` for the selected Worker
  environment and that `VITE_API_URL` names the matching public API origin.
- **Magic-link requests fail locally:** confirm local D1 migrations are applied, `.dev.vars`
  contains the auth and email secrets, the request originates from `http://127.0.0.1:5174`, and the
  configured Resend sender domain is verified.
- **Inquiry submission fails locally:** apply local migrations and the synthetic seed, confirm the
  API `.dev.vars` contains `TURNSTILE_SECRET_KEY`, and confirm the start `.env` contains the matching
  `VITE_TURNSTILE_SITE_KEY`. Expired or spent Turnstile tokens must be regenerated before retrying.
- **A value prefixed with `VITE_` contains a secret:** remove it immediately. Vite embeds those
  values into public browser bundles; API credentials belong in ignored `.dev.vars` files or
  deployed Wrangler secrets.
- **Playwright fails only in CI:** inspect the uploaded trace, screenshot, and HTML report. The CI
  configuration deliberately uses one worker to keep Worker processes and browser servers stable.

Do not commit `.env`, `.dev.vars`, database exports, SQLite files, tokens, or customer records.
