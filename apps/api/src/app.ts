import { Hono } from "hono";
import type { AppEnv } from "./env";
import { apiCors } from "./middleware/cors";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { requestLogging } from "./middleware/request-logging";
import { securityHeaders } from "./middleware/security-headers";
import {
  type AdminClientAccessRouteDependencies,
  createAdminClientAccessRoutes,
} from "./routes/admin-client-access";
import { type AdminLeadRouteDependencies, createAdminLeadRoutes } from "./routes/admin-leads";
import { type AuthRouteDependencies, createAuthRoutes } from "./routes/auth";
import { createInquiryRoutes, type InquiryRouteDependencies } from "./routes/inquiries";
import { systemRoutes } from "./routes/system";

export type AppDependencies = AuthRouteDependencies & {
  adminClientAccess?: AdminClientAccessRouteDependencies;
  adminLeads?: AdminLeadRouteDependencies;
  inquiry?: InquiryRouteDependencies;
};

export function createApp(dependencies: AppDependencies = {}) {
  const compositionRoot = new Hono<AppEnv>();

  compositionRoot.use("*", requestContext);
  compositionRoot.use("*", securityHeaders);
  compositionRoot.use("*", requestLogging);
  compositionRoot.use("*", apiCors);
  compositionRoot.onError(errorHandler);
  compositionRoot.notFound(notFoundHandler);

  return compositionRoot
    .route("/", systemRoutes)
    .route("/api/auth", createAuthRoutes(dependencies))
    .route(
      "/api/admin/client-access",
      createAdminClientAccessRoutes(dependencies.adminClientAccess),
    )
    .route("/api/admin/leads", createAdminLeadRoutes(dependencies.adminLeads))
    .route("/api/inquiries", createInquiryRoutes(dependencies.inquiry));
}

export const app = createApp();

export type AppType = typeof app;
