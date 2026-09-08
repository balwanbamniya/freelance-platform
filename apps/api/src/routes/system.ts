import { Hono } from "hono";
import type { AppEnv } from "../env";
import { getHealthStatus, getServiceStatus } from "../services/system.service";

export const systemRoutes = new Hono<AppEnv>()
  .get("/", (context) => context.json(getServiceStatus()))
  .get("/health", (context) => context.json(getHealthStatus()));
