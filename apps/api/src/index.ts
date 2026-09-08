import { Hono } from "hono";

const app = new Hono()
  .get("/", (context) =>
    context.json({
      service: "clientflow-api",
      status: "scaffold-ready",
    }),
  )
  .get("/health", (context) => context.json({ status: "ok" }));

export type AppType = typeof app;

export default app;
