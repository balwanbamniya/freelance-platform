# Cloudflare deployment

ClientFlow has local development and one production deployment. The production applications are three
Workers on `start.balwanbamniya.xyz`, `client.balwanbamniya.xyz`, and `api.balwanbamniya.xyz`.
`apps/start` and `apps/client` serve static SPAs; `apps/api` owns Hono, D1, private R2, Turnstile,
and email. The default Wrangler configuration is production. Only the API has a named `local`
environment. Production `workers.dev` and preview URLs are disabled; use the custom domains.

The operator procedures are in [Phase 2 operations](docs/PHASE2-OPERATIONS.md),
[proposal operations](docs/PHASE3-OPERATIONS.md), and
[file and notification operations](docs/PHASE4-OPERATIONS.md).

## Local development and verification

Run `pnpm install --frozen-lockfile`, then prepare the API's isolated local D1 state:

```sh
pnpm --filter @clientflow/api run db:migrate:local
pnpm --filter @clientflow/api run db:seed:local
pnpm dev
```

The seed contains only synthetic `.test` identities and must never be applied to production.
Local Wrangler state is under ignored `.wrangler` directories. Do not add `--remote` to local
commands. The three applications use ports 5173, 5174, and 8787. API secrets for development
belong in ignored `apps/api/.dev.vars`; the start app's public Turnstile site key belongs in its
ignored `.env`. The checked-in examples use Cloudflare's dummy test pair only for local development.

The pull-request gate is:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @clientflow/db run db:check
```

`pnpm test` includes the local Playwright journeys. CI runs this gate on pull requests to `main`.

## Production resources and security

The API's default config binds `clientflow-production` D1 and private `clientflow-files-production`
R2. Neither frontend gets a database or bucket binding. Keep the R2 bucket private, with no public
domain or r2.dev URL; files are accessible only through authorized API routes. Production API
secrets are `AUTH_TOKEN_SECRET`, `RESEND_API_KEY`, and `TURNSTILE_SECRET_KEY`. Enter them through
Wrangler's secret management; never place values in `vars`, frontend variables, logs, or source.

Production uses `EMAIL_DELIVERY_MODE=resend`, exact frontend origins, a real Turnstile widget for
the start hostname, and host-only HttpOnly `Secure; SameSite=Lax` session cookies. The local API
uses capture email restricted to synthetic `example.test` recipients. Do not enable capture or its
one-shot failure recipient in production. Required write rate-limit bindings fail closed when absent.
Every business write requires its configured browser `Origin`; frontend route visibility does not
authorize API access.

Vite embeds `VITE_*` values in public assets. Set `VITE_API_URL` only to the production API origin
when building the frontends. The API build sanitizes any Vite-copied `.dev.vars` before deployment.
Do not commit `.env`, `.dev.vars`, D1 exports, R2 keys or listings, proposal capabilities, tokens,
provider responses, or customer data.

## Production release

Release only a reviewed commit merged to `main` after CI and the full local gate pass. Verify the
production D1 migration list and schema changes, record a private D1 Time Travel bookmark and
last known-good Worker versions, and decide the maintenance and recovery owner before applying a
migration. Use a disposable local D1 database for full-chain migration and recovery rehearsal.
Never run the local seed against production. Run all three dry runs from the release commit:

```sh
pnpm --filter @clientflow/api run deploy:dry-run
pnpm --filter @clientflow/start run deploy:dry-run
pnpm --filter @clientflow/client run deploy:dry-run
```

Confirm the dry-run configurations retain the three custom domains, production D1/R2 bindings,
required API secret names, `workers_dev: false`, and `preview_urls: false`. Apply reviewed production
migrations, then deploy API, start, and client from the same merged commit:

```sh
pnpm --filter @clientflow/api run db:migrations:list:production
pnpm --filter @clientflow/api run db:migrate:production
pnpm --filter @clientflow/api run deploy
pnpm --filter @clientflow/start run deploy
pnpm --filter @clientflow/client run deploy
```

Verify API health, SPA deep links, exact-origin CORS, authentication and cookie settings, real
Turnstile and email delivery with an operator-controlled inbox, authorized file access, and
redacted logs on the custom domains. Avoid stateful automated E2E against customer data. Record
release IDs and check results without sensitive payloads. A normal deploy preserves existing
secret bindings; verify required names before and after deployment.

For a released schema defect, prefer a reviewed forward migration. Roll back application code only
when it is compatible with the migrated schema. Time Travel restore overwrites remote D1 and cancels
in-flight requests; reserve it for data loss/corruption under an explicit maintenance decision.
Keep recovery bookmarks and exports outside the repository. Follow the file and notification
recovery procedures in [Phase 4 operations](docs/PHASE4-OPERATIONS.md).
