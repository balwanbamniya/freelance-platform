# ClientFlow

A ClientOps platform for a freelance practice, deployed as three Cloudflare Workers:

| App | Purpose | Local port |
| --- | --- | --- |
| `apps/start` | Public inquiry wizard and proposal review/acceptance | 5173 |
| `apps/client` | Client portal and owner console | 5174 |
| `apps/api` | Hono API: auth, D1, private R2 files, Turnstile, email | 8787 |

Shared code is in `packages/` (`db` schema, `validators`, `auth`, `ui`, `config`). The E2E tests are in `tests/e2e`.

## Setup

Requires Node 24 (`.nvmrc`) and pnpm 12.3.4.

```sh
corepack enable && corepack prepare pnpm@12.3.4 --activate
pnpm install --frozen-lockfile
pnpm --filter @clientflow/e2e exec playwright install chromium
cp apps/api/.dev.vars.example apps/api/.dev.vars   # set AUTH_TOKEN_SECRET (32+ chars)
cp apps/start/.env.example apps/start/.env         # Cloudflare's test Turnstile key
pnpm --filter @clientflow/api run db:migrate:local
pnpm --filter @clientflow/api run db:seed:local    # synthetic .test identities only
pnpm dev
```

- **Local email:** the local API captures email instead of sending it. To read the latest magic link:
  ```sh
  pnpm --filter @clientflow/api exec wrangler d1 execute DB --local --env local --json \
    --command "SELECT * FROM e2e_email_outbox ORDER BY created_at DESC LIMIT 3;"
  ```
- **Seeded owner:** `owner@clientflow.test`.
- **Generated types:** `apps/api/worker-configuration.d.ts` is generated and git-ignored. Lint, typecheck and test regenerate it. After editing Worker bindings, run `pnpm --filter @clientflow/api run cf-typegen`.

## Owner provisioning

The provisioning command creates one owner, one workspace and the owner's membership in a single D1 batch. It refuses to run if a workspace already exists, and it never accepts a role input.

```sh
OWNER_EMAIL=owner@example.test OWNER_NAME='Example Owner' \
WORKSPACE_NAME='Example Workspace' WORKSPACE_SLUG='example-workspace' \
pnpm --filter @clientflow/api run owner:provision -- --env local
```

Use `--env production` only against an intentionally empty production database.

## Verification

CI (`.github/workflows/ci.yml`) runs these on every pull request to `main`:

```sh
pnpm lint        # Biome + dependency-cruiser boundaries
pnpm typecheck
pnpm test        # unit, React, Workers/D1, D1 smoke, Playwright E2E
pnpm build
```

To run a single layer, pick one of:
- `pnpm --filter @clientflow/<start|client> test`
- `pnpm --filter @clientflow/api run test:<unit|workers>`
- `pnpm --filter @clientflow/e2e test`

## Docs

- **[CLOUDFLARE.md](CLOUDFLARE.md):** production resources, secrets, release and recovery.
- **[migrations/README.md](migrations/README.md):** schema changes, atomic-write rules, tenancy model.

## Troubleshooting

- **Missing `Cloudflare.Env` types:** run the API `cf-typegen` script.
- **Port in use:** stop stale Vite or workerd processes. Inspector ports are 9230–9232.
- **CORS or auth failures:** the browser origin must exactly match `APP_ORIGINS`/`CLIENT_APP_ORIGIN`, and `VITE_API_URL` must name the API origin.
- **Inquiry fails locally:** `TURNSTILE_SECRET_KEY` (API) and `VITE_TURNSTILE_SITE_KEY` (start) must be a matching pair. Turnstile tokens are single-use.
- **Stale local D1:** list the migrations with `db:migrations:list:local`. For a clean, disposable check, run `db:smoke:local`.

Never put secrets in `VITE_*` variables, because Vite embeds them in public bundles. Never commit `.env`, `.dev.vars`, D1 exports, tokens or customer data.
