# Cloudflare deployment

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

Initial deployments use `*.workers.dev` URLs. Add `start.<domain>`, `client.<domain>`, and `api.<domain>` only after staging smoke tests and after CORS, cookie, CSRF, email callback, and authentication settings use the final origins.

## Resource activation order

1. Implement and test the first D1 schema and migrations locally using the process in
   [`migrations/README.md`](migrations/README.md).
2. Create separate staging and production D1 databases.
3. Add the `DB` bindings to `apps/api/wrangler.jsonc`; never bind D1 directly to either frontend.
4. Apply reviewed migrations to staging, deploy the API, then deploy both SPAs and run smoke tests.
5. Back up production, apply production migrations, deploy the API, and then deploy compatible frontends.
6. When files ship, enable R2, create separate staging and production private buckets, and add only the API `FILES` bindings.

Do not commit `.dev.vars`, `.env` files, secrets, database exports, proposal tokens, or bucket object listings. Wrangler state and generated build output are already ignored.
