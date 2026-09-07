import { Hono } from "hono";

const app = new Hono();

app.get("/", (context) =>
  context.json({
    service: "clientflow-api",
    status: "scaffold-ready",
  }),
);

app.get("/health", (context) => context.json({ status: "ok" }));

export default app;
