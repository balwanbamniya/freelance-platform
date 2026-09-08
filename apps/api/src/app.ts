import { Hono } from "hono";
import type { AppEnv } from "./env";
import { apiCors } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { requestLogging } from "./middleware/request-logging";
import { securityHeaders } from "./middleware/security-headers";
import { systemRoutes } from "./routes/system";

const compositionRoot = new Hono<AppEnv>();

compositionRoot.use("*", requestContext);
compositionRoot.use("*", securityHeaders);
compositionRoot.use("*", requestLogging);
compositionRoot.use("*", apiCors);
compositionRoot.onError(errorHandler);
compositionRoot.notFound(notFoundHandler);

export const app = compositionRoot.route("/", systemRoutes);

export type AppType = typeof app;
