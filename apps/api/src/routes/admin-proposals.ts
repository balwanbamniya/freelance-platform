import {
  proposalCreateCommand,
  proposalIdParam,
  proposalListQuery,
  proposalOwnerActionCommand,
  proposalUpdateCommand,
  workspaceIdQuery,
} from "@clientflow/validators";
import { Hono } from "hono";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { databaseBinding } from "../lib/bindings";
import { AuthenticationRequired, ValidationError } from "../lib/errors";
import { logEmailDeliveryFailed } from "../lib/operational-log";
import { requireAuthenticated, sessionAuthentication } from "../middleware/session-auth";
import { requireOwnerWorkspace } from "../services/auth.service";
import { createConfiguredEmailService, type EmailService } from "../services/email.service";
import {
  createProposal,
  getProposal,
  listProposals,
  reissueProposal,
  resendProposal,
  revokeProposal,
  sendProposal,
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

export type AdminProposalRouteDependencies = { emailService?: EmailService; now?: () => number };

export function createAdminProposalRoutes(dependencies: AdminProposalRouteDependencies = {}) {
  const sendEmail = async (
    context: import("hono").Context<AppEnv>,
    result: Awaited<ReturnType<typeof sendProposal>>,
  ) => {
    const url = new URL(`/proposal/${result.token}`, context.env.START_APP_ORIGIN).toString();
    try {
      const service =
        dependencies.emailService ??
        createConfiguredEmailService(context.env, databaseBinding(context.env));
      if (!service.sendProposalReady) throw new Error("EMAIL_DELIVERY_FAILED");
      await service.sendProposalReady({
        idempotencyKey: `proposal/${result.proposal.id}/${result.proposal.sentAt ?? Date.now()}`,
        proposalUrl: url,
        recipient: result.recipient,
        title: result.proposal.title,
      });
      return false;
    } catch {
      logEmailDeliveryFailed(context, "proposal-ready");
      return true;
    }
  };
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
          ...(query.status ? { status: query.status } : {}),
          ...(query.search ? { search: query.search } : {}),
          ...(query.createdFrom ? { createdFrom: query.createdFrom } : {}),
          ...(query.createdTo ? { createdTo: query.createdTo } : {}),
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
      validator("query", parse(workspaceIdQuery)),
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
    )
    .post(
      "/:proposalId/send",
      validator("param", parse(proposalIdParam)),
      validator("json", parse(proposalOwnerActionCommand)),
      async (context) => {
        const command = context.req.valid("json");
        const user = principal(context);
        await requireOwnerWorkspace(databaseBinding(context.env), user, command.workspaceId);
        const result = await sendProposal({
          actorUserId: user.userId,
          database: databaseBinding(context.env),
          proposalId: context.req.valid("param").proposalId,
          workspaceId: command.workspaceId,
          ...(dependencies.now ? { now: dependencies.now() } : {}),
        });
        return context.json({
          proposal: result.proposal,
          deliveryFailed: await sendEmail(context, result),
        });
      },
    )
    .post(
      "/:proposalId/resend",
      validator("param", parse(proposalIdParam)),
      validator("json", parse(proposalOwnerActionCommand)),
      async (context) => {
        const command = context.req.valid("json");
        const user = principal(context);
        await requireOwnerWorkspace(databaseBinding(context.env), user, command.workspaceId);
        const result = await resendProposal({
          actorUserId: user.userId,
          database: databaseBinding(context.env),
          proposalId: context.req.valid("param").proposalId,
          workspaceId: command.workspaceId,
          ...(dependencies.now ? { now: dependencies.now() } : {}),
        });
        return context.json({
          proposal: result.proposal,
          deliveryFailed: await sendEmail(context, result),
        });
      },
    )
    .post(
      "/:proposalId/revoke",
      validator("param", parse(proposalIdParam)),
      validator("json", parse(proposalOwnerActionCommand)),
      async (context) => {
        const command = context.req.valid("json");
        await requireOwnerWorkspace(
          databaseBinding(context.env),
          principal(context),
          command.workspaceId,
        );
        return context.json(
          await revokeProposal({
            actorUserId: principal(context).userId,
            database: databaseBinding(context.env),
            proposalId: context.req.valid("param").proposalId,
            workspaceId: command.workspaceId,
            ...(dependencies.now ? { now: dependencies.now() } : {}),
          }),
        );
      },
    )
    .post(
      "/:proposalId/reissue",
      validator("param", parse(proposalIdParam)),
      validator("json", parse(proposalOwnerActionCommand)),
      async (context) => {
        const command = context.req.valid("json");
        await requireOwnerWorkspace(
          databaseBinding(context.env),
          principal(context),
          command.workspaceId,
        );
        return context.json(
          await reissueProposal({
            actorUserId: principal(context).userId,
            database: databaseBinding(context.env),
            proposalId: context.req.valid("param").proposalId,
            workspaceId: command.workspaceId,
            ...(dependencies.now ? { now: dependencies.now() } : {}),
          }),
          201,
        );
      },
    );
}
