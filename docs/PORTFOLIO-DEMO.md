# ClientFlow public demo

The read-only public demo is available at
[`clientflow-start-demo.balwanbstudio.workers.dev/demo`](https://clientflow-start-demo.balwanbstudio.workers.dev/demo).
It demonstrates a complete synthetic lifecycle without exposing a customer, a credential, or a
production capability.

![Synthetic ClientFlow guided workflow](assets/demo/guided-workflow.png)

## What the visitor sees

The guided tour presents a synthetic prospect brief, owner qualification, converted proposal,
client/project relationship, milestone review, file metadata, and activity history. The proposal
example is deliberately already converted: in the product, acceptance atomically creates the client,
project, memberships, milestones, and activity events. The demo does not expose its public proposal
capability or make that transition repeatable.

## Isolation and security boundary

```text
Public visitor
  -> clientflow-start-demo Workers.dev SPA
  -> clientflow-api-demo Workers.dev GET /api/demo/overview
  -> clientflow-demo D1 + clientflow-files-demo R2

Production start/client/API + production D1/R2/secrets: no shared bindings or route access
```

- The demo Worker has separate D1 and R2 bindings, a separate workspace, exact-origin CORS, and no
  production custom route.
- In `DEMO_MODE=read-only`, the API allows only service health/status and one redacted overview GET;
  every existing business, auth, proposal, file, and mutation route returns the ordinary JSON 404.
- The overview DTO omits emails, database IDs, session data, proposal capabilities, R2 keys, and
  downloadable object URLs. The demo email adapter is disabled.
- Fixture identities use `example.test`. The R2 object is harmless synthetic text and has no public
  browser endpoint.

## Evidence and limitations

Run `pnpm --filter @clientflow/api run demo:artifacts:verify` to audit the checked-in fixture,
configuration, and portfolio evidence. Run `pnpm --filter @clientflow/e2e run test:demo` against the
deployed demo for its public smoke checks. The screenshot above is captured only after that smoke
passes and is manually reviewed for synthetic-only content.

This is not an interactive sandbox: it cannot submit inquiries, send email, sign in, mutate data,
download files, or demonstrate a reusable public proposal token. Real prospects use the regular
inquiry flow; production remains a separately deployed application and data boundary.
