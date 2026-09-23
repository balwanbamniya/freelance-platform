import { Hono } from "hono";
import type { AppEnv } from "../env";
import { databaseBinding } from "../lib/bindings";
import { NotFound } from "../lib/errors";
import { isReadOnlyDemo } from "../middleware/demo-read-only";
import { getDemoOverview } from "../services/demo.service";

export const demoRoutes = new Hono<AppEnv>().get("/overview", async (context) => {
  if (!isReadOnlyDemo(context.env)) throw new NotFound();

  context.header("Cache-Control", "no-store");
  return context.json(
    await getDemoOverview({ database: databaseBinding(context.env), env: context.env }),
  );
});
