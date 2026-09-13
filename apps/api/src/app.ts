import { Hono } from "hono";
import type { AppEnv } from "./env";
import { apiCors } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { requestLogging } from "./middleware/request-logging";
import { securityHeaders } from "./middleware/security-headers";
import { type AuthRouteDependencies, createAuthRoutes } from "./routes/auth";
import { systemRoutes } from "./routes/system";

export function createApp(dependencies: AuthRouteDependencies = {}) {
  const compositionRoot = new Hono<AppEnv>();

  compositionRoot.use("*", requestContext);
  compositionRoot.use("*", securityHeaders);
  compositionRoot.use("*", requestLogging);
  compositionRoot.use("*", apiCors);
  compositionRoot.onError(errorHandler);
  compositionRoot.notFound(notFoundHandler);

  return compositionRoot
    .route("/", systemRoutes)
    .route("/api/auth", createAuthRoutes(dependencies));
}

export const app = createApp();

export type AppType = typeof app;
