import { Hono } from "hono";
import type { AppEnv } from "./env";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { systemRoutes } from "./routes/system";

const compositionRoot = new Hono<AppEnv>();

compositionRoot.onError(errorHandler);
compositionRoot.notFound(notFoundHandler);

export const app = compositionRoot.route("/", systemRoutes);

export type AppType = typeof app;
