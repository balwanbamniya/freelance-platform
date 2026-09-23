import {
  cursorQuery,
  leadIdParam,
  leadListQuery,
  leadStatusCommand,
  leadWorkspaceQuery,
} from "@clientflow/validators";
import { Hono } from "hono";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { databaseBinding } from "../lib/bindings";
import { AuthenticationRequired, ValidationError } from "../lib/errors";
import { requireAuthenticated, sessionAuthentication } from "../middleware/session-auth";
import { requireOwnerWorkspace } from "../services/auth.service";
import { getLead, listLeadActivity, listLeads, transitionLead } from "../services/lead.service";

const parse =
  <T>(schema: {
    safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
  }) =>
  (value: unknown) => {
    const result = schema.safeParse(value);
    if (!result.success) throw new ValidationError({ cause: result.error });
    return result.data;
  };

export type AdminLeadRouteDependencies = { generateId?: () => string; now?: () => number };

function authenticatedPrincipal(context: {
  get(key: "principal"): AppEnv["Variables"]["principal"];
}) {
  const principal = context.get("principal");
  if (!principal) throw new AuthenticationRequired();
  return principal;
}

export function createAdminLeadRoutes(dependencies: AdminLeadRouteDependencies = {}) {
  return new Hono<AppEnv>()
    .use("*", sessionAuthentication, requireAuthenticated)
    .get("/", validator("query", parse(leadListQuery)), async (context) => {
      const query = context.req.valid("query");
      const principal = authenticatedPrincipal(context);
      await requireOwnerWorkspace(databaseBinding(context.env), principal, query.workspaceId);
      return context.json(
        await listLeads({
          database: databaseBinding(context.env),
          workspaceId: query.workspaceId,
          limit: query.limit,
          ...(query.cursor ? { cursor: query.cursor } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.search ? { search: query.search } : {}),
          ...(query.createdFrom ? { createdFrom: query.createdFrom } : {}),
          ...(query.createdTo ? { createdTo: query.createdTo } : {}),
        }),
      );
    })
    .get(
      "/:leadId/activity",
      validator("param", parse(leadIdParam)),
      validator("query", parse(cursorQuery.and(leadWorkspaceQuery))),
      async (context) => {
        const query = context.req.valid("query");
        await requireOwnerWorkspace(
          databaseBinding(context.env),
          authenticatedPrincipal(context),
          query.workspaceId,
        );
        return context.json(
          await listLeadActivity({
            database: databaseBinding(context.env),
            workspaceId: query.workspaceId,
            leadId: context.req.valid("param").leadId,
            limit: query.limit,
            ...(query.cursor ? { cursor: query.cursor } : {}),
          }),
        );
      },
    )
    .get(
      "/:leadId",
      validator("param", parse(leadIdParam)),
      validator("query", parse(leadWorkspaceQuery)),
      async (context) => {
        const { workspaceId } = context.req.valid("query");
        const principal = authenticatedPrincipal(context);
        await requireOwnerWorkspace(databaseBinding(context.env), principal, workspaceId);
        return context.json(
          await getLead({
            database: databaseBinding(context.env),
            leadId: context.req.valid("param").leadId,
            workspaceId,
          }),
        );
      },
    )
    .patch(
      "/:leadId/status",
      validator("param", parse(leadIdParam)),
      validator("json", parse(leadStatusCommand)),
      async (context) => {
        const command = context.req.valid("json");
        const principal = authenticatedPrincipal(context);
        await requireOwnerWorkspace(databaseBinding(context.env), principal, command.workspaceId);
        return context.json(
          await transitionLead({
            actorUserId: principal.userId,
            database: databaseBinding(context.env),
            ...(dependencies.generateId ? { generateId: dependencies.generateId } : {}),
            leadId: context.req.valid("param").leadId,
            ...(dependencies.now ? { now: dependencies.now() } : {}),
            targetStatus: command.status,
            workspaceId: command.workspaceId,
          }),
        );
      },
    );
}
