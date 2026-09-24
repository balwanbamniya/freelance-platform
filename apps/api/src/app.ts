import { Hono } from "hono";
import type { AppEnv } from "./env";
import { apiCors } from "./middleware/cors";
import { demoReadOnly } from "./middleware/demo-read-only";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { requestContext } from "./middleware/request-context";
import { requestLogging } from "./middleware/request-logging";
import { securityHeaders } from "./middleware/security-headers";
import { requireWriteOrigin } from "./middleware/write-origin";
import {
  type AdminClientAccessRouteDependencies,
  createAdminClientAccessRoutes,
} from "./routes/admin-client-access";
import { type AdminLeadRouteDependencies, createAdminLeadRoutes } from "./routes/admin-leads";
import { createAdminProjectRoutes } from "./routes/admin-projects";
import {
  type AdminProposalRouteDependencies,
  createAdminProposalRoutes,
} from "./routes/admin-proposals";
import { type AuthRouteDependencies, createAuthRoutes } from "./routes/auth";
import { demoRoutes } from "./routes/demo";
import { createInquiryRoutes, type InquiryRouteDependencies } from "./routes/inquiries";
import { createProjectRoutes } from "./routes/projects";
import {
  createPublicProposalRoutes,
  type PublicProposalRouteDependencies,
} from "./routes/public-proposals";
import { systemRoutes } from "./routes/system";
import type { WriteRateLimit } from "./services/write-rate-limit.service";

export type AppDependencies = AuthRouteDependencies & {
  adminClientAccess?: AdminClientAccessRouteDependencies;
  adminLeads?: AdminLeadRouteDependencies;
  adminProposals?: AdminProposalRouteDependencies;
  inquiry?: InquiryRouteDependencies;
  publicProposals?: PublicProposalRouteDependencies;
  writeRateLimit?: WriteRateLimit;
};

export function createApp(dependencies: AppDependencies = {}) {
  const compositionRoot = new Hono<AppEnv>();

  compositionRoot.use("*", requestContext);
  compositionRoot.use("*", securityHeaders);
  compositionRoot.use("*", requestLogging);
  compositionRoot.use("*", apiCors);
  compositionRoot.use("*", demoReadOnly);
  compositionRoot.use("*", requireWriteOrigin);
  compositionRoot.onError(errorHandler);
  compositionRoot.notFound(notFoundHandler);

  return compositionRoot
    .route("/", systemRoutes)
    .route("/api/demo", demoRoutes)
    .route("/api/auth", createAuthRoutes(dependencies))
    .route(
      "/api/admin/client-access",
      createAdminClientAccessRoutes(dependencies.adminClientAccess),
    )
    .route("/api/admin/leads", createAdminLeadRoutes(dependencies.adminLeads))
    .route("/api/admin/proposals", createAdminProposalRoutes(dependencies.adminProposals))
    .route("/api/public/proposals", createPublicProposalRoutes(dependencies.publicProposals))
    .route("/api/admin", createAdminProjectRoutes(dependencies.writeRateLimit))
    .route("/api/projects", createProjectRoutes(dependencies.writeRateLimit))
    .route("/api/inquiries", createInquiryRoutes(dependencies.inquiry));
}

export const app = createApp();

export type AppType = typeof app;
