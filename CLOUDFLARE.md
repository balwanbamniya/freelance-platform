# Cloudflare deployment

There is one production environment, made up of three Workers on custom domains:

| Worker | Domain | Bindings |
| --- | --- | --- |
| `apps/start` | `start.balwanbamniya.xyz` | static SPA only |
| `apps/client` | `client.balwanbamniya.xyz` | static SPA only |
| `apps/api` | `api.balwanbamniya.xyz` | D1 `clientflow-production`, private R2 `clientflow-files-production`, rate limiters |

- **Environments:** the default Wrangler config is production. Only the API has a named `local` environment.
- **Disabled URLs:** `workers_dev` and `preview_urls` are off for every Worker.

## Security rules

- **API secrets:** `AUTH_TOKEN_SECRET`, `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY`. Set them only with `wrangler secret put`. Never put them in `vars`, frontend env, logs or source.
- **Email and Turnstile:** production uses `EMAIL_DELIVERY_MODE=resend` and a real Turnstile widget for the start hostname. Never enable local capture email or the capture-failure recipient in production.
- **Cookies and origins:** session cookies are host-only, `HttpOnly; Secure; SameSite=Lax`. Every business write requires an allowed browser `Origin`. Rate-limit bindings fail closed.
- **Files:** the R2 bucket stays private, with no public domain and no `r2.dev` URL. Files are served only through authorized API routes.
- **Build variables:** frontend builds embed `VITE_API_URL`, plus `VITE_TURNSTILE_SITE_KEY` for start. Both are public values set by each app's deploy script. The API build strips any copied `.dev.vars`.

## Release

Release only a reviewed commit on `main` whose CI has passed.

1. **Before migrating:**
   - Review the pending migrations: `pnpm --filter @clientflow/api run db:migrations:list:production`.
   - Record a D1 Time Travel bookmark and the last known-good Worker versions. Keep both outside the repo.
2. **Dry-run all three Workers** from the release commit, then confirm the domains, bindings, secret names and disabled `workers.dev`/preview URLs:
   ```sh
   pnpm --filter @clientflow/api run deploy:dry-run
   pnpm --filter @clientflow/start run deploy:dry-run
   pnpm --filter @clientflow/client run deploy:dry-run
   ```
3. **Migrate, then deploy in order:**
   ```sh
   pnpm --filter @clientflow/api run db:migrate:production
   pnpm --filter @clientflow/api run deploy
   pnpm --filter @clientflow/start run deploy
   pnpm --filter @clientflow/client run deploy
   ```
4. **Smoke-test the custom domains:**
   - API health, SPA deep links and exact-origin CORS.
   - Sign-in, using an inbox the operator controls.
   - Turnstile and inquiry submission, file upload and download, and redacted logs.
   - Do not run stateful automated E2E against customer data.

**First-time setup:** provision the owner once, into the empty production database:

```sh
OWNER_EMAIL=… OWNER_NAME=… WORKSPACE_NAME=… WORKSPACE_SLUG=… \
pnpm --filter @clientflow/api run owner:provision -- --env production
```

## Recovery

- **Schema defects:** prefer a reviewed forward migration. Roll back Worker code only to a version that is compatible with the migrated schema.
- **D1 Time Travel restore:** this overwrites remote D1 and cancels in-flight requests. Reserve it for data loss or corruption, and only under an explicit maintenance decision.
- **Failed notifications:** retry them from the owner console's notifications page. Stale `SENDING` claims are reclaimed after 5 minutes.
- **Proposal acceptance and conversions:** these are idempotent, so resubmitting the same acceptance returns the existing conversion.
- **File objects:** these are keyed by workspace, project and file id. A `files` row in `PENDING_UPLOAD` without an R2 object is safe to leave, because it is never served.
