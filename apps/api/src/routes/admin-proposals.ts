import {
  proposalCreateCommand,
  proposalIdParam,
  proposalListQuery,
  proposalUpdateCommand,
} from "@clientflow/validators";
import { Hono } from "hono";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { databaseBinding } from "../lib/bindings";
import { AuthenticationRequired, ValidationError } from "../lib/errors";
import { requireAuthenticated, sessionAuthentication } from "../middleware/session-auth";
import { requireOwnerWorkspace } from "../services/auth.service";
import {
  createProposal,
  getProposal,
  listProposals,
  updateProposal,
} from "../services/proposal.service";

const parse =
  <T>(schema: {
    safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
  }) =>
  (value: unknown) => {
    const result = schema.safeParse(value);
    if (!result.success) throw new ValidationError({ cause: result.error });
    return result.data;
  };

function principal(context: { get(key: "principal"): AppEnv["Variables"]["principal"] }) {
  const value = context.get("principal");
  if (!value) throw new AuthenticationRequired();
  return value;
}

export type AdminProposalRouteDependencies = { now?: () => number };

export function createAdminProposalRoutes(dependencies: AdminProposalRouteDependencies = {}) {
  return new Hono<AppEnv>()
    .use("*", sessionAuthentication, requireAuthenticated)
    .get("/", validator("query", parse(proposalListQuery)), async (context) => {
      const query = context.req.valid("query");
      await requireOwnerWorkspace(
        databaseBinding(context.env),
        principal(context),
        query.workspaceId,
      );
      return context.json(
        await listProposals({
          database: databaseBinding(context.env),
          workspaceId: query.workspaceId,
          limit: query.limit,
          ...(query.cursor ? { cursor: query.cursor } : {}),
        }),
      );
    })
    .post("/", validator("json", parse(proposalCreateCommand)), async (context) => {
      const command = context.req.valid("json");
      await requireOwnerWorkspace(
        databaseBinding(context.env),
        principal(context),
        command.workspaceId,
      );
      return context.json(
        await createProposal({
          ...command,
          database: databaseBinding(context.env),
          ...(dependencies.now ? { now: dependencies.now() } : {}),
        }),
        201,
      );
    })
    .get(
      "/:proposalId",
      validator("param", parse(proposalIdParam)),
      validator("query", parse(proposalListQuery.pick({ workspaceId: true }))),
      async (context) => {
        const { workspaceId } = context.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(context.env), principal(context), workspaceId);
        return context.json(
          await getProposal({
            database: databaseBinding(context.env),
            proposalId: context.req.valid("param").proposalId,
            workspaceId,
          }),
        );
      },
    )
    .patch(
      "/:proposalId",
      validator("param", parse(proposalIdParam)),
      validator("json", parse(proposalUpdateCommand)),
      async (context) => {
        const command = context.req.valid("json");
        await requireOwnerWorkspace(
          databaseBinding(context.env),
          principal(context),
          command.workspaceId,
        );
        return context.json(
          await updateProposal({
            ...command,
            database: databaseBinding(context.env),
            proposalId: context.req.valid("param").proposalId,
            ...(dependencies.now ? { now: dependencies.now() } : {}),
          }),
        );
      },
    );
}
