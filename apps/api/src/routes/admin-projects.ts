import {
  clientCommand,
  clientIdParam,
  clientListQuery,
  clientUpdateCommand,
  commentIdParam,
  commentUpdateCommand,
  cursorQuery,
  feedbackCommand,
  fileIdParam,
  fileUploadMetadataQuery,
  milestoneCommand,
  milestoneIdParam,
  milestoneUpdateCommand,
  projectAction,
  projectCommand,
  projectIdParam,
  projectListQuery,
  projectUpdateCommand,
  workspaceIdQuery,
} from "@clientflow/validators";
import { Hono } from "hono";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { generateOpaqueToken } from "../lib/auth-tokens";
import { runAfterResponse } from "../lib/background";
import { databaseBinding, filesBinding } from "../lib/bindings";
import { AuthenticationRequired, NotFound, ValidationError } from "../lib/errors";
import { clientOrigin } from "../middleware/auth-origin";
import {
  authSecret,
  requireAuthenticated,
  sessionAuthentication,
} from "../middleware/session-auth";
import { requireOwnerWorkspace } from "../services/auth.service";
import { createConfiguredEmailService } from "../services/email.service";
import {
  attachmentContentDisposition,
  downloadProjectFile,
  listProjectFiles,
  uploadProjectFile,
} from "../services/file.service";
import {
  deliverNotification,
  emitWorkflowNotifications,
  listNotificationDeliveries,
  type NotificationTemplate,
} from "../services/notification.service";
import { createNotificationResenders } from "../services/notification-resenders";
import { ownerSummary } from "../services/owner-summary.service";
import {
  createClient,
  createComment,
  createMilestone,
  createProject,
  deleteComment,
  getClient,
  getProject,
  listActivity,
  listClients,
  listComments,
  listMilestones,
  listProjects,
  transitionMilestone,
  transitionProject,
  updateClient,
  updateComment,
  updateMilestone,
  updateProject,
} from "../services/project.service";
import { enforceWriteRateLimit, type WriteRateLimit } from "../services/write-rate-limit.service";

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

async function notifyProject(
  context: import("hono").Context<AppEnv>,
  input: {
    actorUserId: string;
    audience: "CLIENTS" | "OPPOSITE_PARTY";
    eventId: string;
    projectId: string;
    template: NotificationTemplate;
    workspaceId: string;
  },
) {
  await runAfterResponse(context, () =>
    emitWorkflowNotifications({
      ...input,
      database: databaseBinding(context.env),
      emailService: createConfiguredEmailService(context.env, databaseBinding(context.env)),
      resourceUrl: new URL(
        `/projects/${input.projectId}/${input.template === "FILE_UPLOADED" ? "files" : input.template === "COMMENT_CREATED" ? "feedback" : "milestones"}`,
        context.env.CLIENT_APP_ORIGIN,
      ).toString(),
    }),
  );
}

export function createAdminProjectRoutes(writeRateLimit: WriteRateLimit = enforceWriteRateLimit) {
  return new Hono<AppEnv>()
    .use("*", sessionAuthentication, requireAuthenticated)
    .get("/notifications", validator("query", parse(workspaceIdQuery)), async (c) => {
      const { workspaceId } = c.req.valid("query");
      await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
      return c.json(
        await listNotificationDeliveries({ database: databaseBinding(c.env), workspaceId }),
      );
    })
    .post("/notifications/:id/retry", validator("query", parse(workspaceIdQuery)), async (c) => {
      const { workspaceId } = c.req.valid("query");
      await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
      return c.json(
        await deliverNotification({
          database: databaseBinding(c.env),
          emailService: createConfiguredEmailService(c.env, databaseBinding(c.env)),
          id: c.req.param("id"),
          resenders: createNotificationResenders({
            actorUserId: principal(c).userId,
            clientOrigin: clientOrigin(c.env),
            database: databaseBinding(c.env),
            emailService: createConfiguredEmailService(c.env, databaseBinding(c.env)),
            generateToken: generateOpaqueToken,
            now: Date.now(),
            secret: authSecret(c.env),
            startOrigin: c.env.START_APP_ORIGIN,
            workspaceId,
          }),
          workspaceId,
        }),
      );
    })
    .get("/summary", validator("query", parse(workspaceIdQuery)), async (c) => {
      const { workspaceId } = c.req.valid("query");
      await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
      return c.json(await ownerSummary({ database: databaseBinding(c.env), workspaceId }));
    })
    .get("/clients", validator("query", parse(clientListQuery)), async (c) => {
      const query = c.req.valid("query");
      await requireOwnerWorkspace(databaseBinding(c.env), principal(c), query.workspaceId);
      return c.json(await listClients({ database: databaseBinding(c.env), ...query }));
    })
    .post("/clients", validator("json", parse(clientCommand)), async (c) => {
      const command = c.req.valid("json");
      await requireOwnerWorkspace(databaseBinding(c.env), principal(c), command.workspaceId);
      return c.json(
        await createClient({
          ...command,
          actorUserId: principal(c).userId,
          database: databaseBinding(c.env),
        }),
        201,
      );
    })
    .get(
      "/clients/:clientId",
      validator("param", parse(clientIdParam)),
      validator("query", parse(workspaceIdQuery)),
      async (c) => {
        const { workspaceId } = c.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
        return c.json(
          await getClient({
            database: databaseBinding(c.env),
            workspaceId,
            clientId: c.req.valid("param").clientId,
          }),
        );
      },
    )
    .patch(
      "/clients/:clientId",
      validator("param", parse(clientIdParam)),
      validator("json", parse(clientUpdateCommand)),
      async (c) => {
        const command = c.req.valid("json");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), command.workspaceId);
        return c.json(
          await updateClient({
            ...command,
            database: databaseBinding(c.env),
            clientId: c.req.valid("param").clientId,
          }),
        );
      },
    )
    .get("/projects", validator("query", parse(projectListQuery)), async (c) => {
      const query = c.req.valid("query");
      await requireOwnerWorkspace(databaseBinding(c.env), principal(c), query.workspaceId);
      return c.json(
        await listProjects({
          database: databaseBinding(c.env),
          workspaceId: query.workspaceId,
          ...(query.cursor ? { cursor: query.cursor } : {}),
          limit: query.limit,
          ...(query.status ? { status: query.status } : {}),
          ...(query.search ? { search: query.search } : {}),
          ...(query.createdFrom ? { createdFrom: query.createdFrom } : {}),
          ...(query.createdTo ? { createdTo: query.createdTo } : {}),
          ...(query.clientId ? { clientId: query.clientId } : {}),
        }),
      );
    })
    .post("/projects", validator("json", parse(projectCommand)), async (c) => {
      const command = c.req.valid("json");
      const actor = principal(c);
      await requireOwnerWorkspace(databaseBinding(c.env), actor, command.workspaceId);
      return c.json(
        await createProject({
          ...command,
          database: databaseBinding(c.env),
          actorUserId: actor.userId,
        }),
        201,
      );
    })
    .get(
      "/projects/:projectId",
      validator("param", parse(projectIdParam)),
      validator("query", parse(workspaceIdQuery)),
      async (c) => {
        const { workspaceId } = c.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
        return c.json(
          await getProject({
            database: databaseBinding(c.env),
            projectId: c.req.valid("param").projectId,
            workspaceId,
            role: "OWNER",
          }),
        );
      },
    )
    .patch(
      "/projects/:projectId",
      validator("param", parse(projectIdParam)),
      validator("json", parse(projectUpdateCommand)),
      async (c) => {
        const command = c.req.valid("json");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), command.workspaceId);
        return c.json(
          await updateProject({
            ...command,
            database: databaseBinding(c.env),
            projectId: c.req.valid("param").projectId,
          }),
        );
      },
    )
    .get(
      "/projects/:projectId/milestones",
      validator("param", parse(projectIdParam)),
      validator("query", parse(workspaceIdQuery)),
      async (c) => {
        const { workspaceId } = c.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
        return c.json(
          await listMilestones({
            database: databaseBinding(c.env),
            projectId: c.req.valid("param").projectId,
            workspaceId,
          }),
        );
      },
    )
    .get(
      "/projects/:projectId/files",
      validator("param", parse(projectIdParam)),
      validator("query", parse(cursorQuery.and(workspaceIdQuery))),
      async (c) => {
        const projectId = c.req.valid("param").projectId;
        const query = c.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), query.workspaceId);
        return c.json(
          await listProjectFiles({
            database: databaseBinding(c.env),
            projectId,
            workspaceId: query.workspaceId,
            limit: query.limit,
            ...(query.cursor ? { cursor: query.cursor } : {}),
          }),
        );
      },
    )
    .post(
      "/projects/:projectId/files",
      validator("param", parse(projectIdParam)),
      validator("query", parse(fileUploadMetadataQuery.and(workspaceIdQuery))),
      async (c) => {
        const projectId = c.req.valid("param").projectId;
        const metadata = c.req.valid("query");
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, metadata.workspaceId);
        await writeRateLimit(c, "upload", actor.userId);
        const body = c.req.raw.body;
        if (!body)
          throw new ValidationError({
            code: "FILE_BODY_REQUIRED",
            message: "A file body is required.",
          });
        const uploaded = await uploadProjectFile({
          actorUserId: actor.userId,
          body,
          contentLength: c.req.header("Content-Length"),
          contentType: c.req.header("Content-Type"),
          database: databaseBinding(c.env),
          files: filesBinding(c.env),
          ...(metadata.milestoneId ? { milestoneId: metadata.milestoneId } : {}),
          originalName: metadata.filename,
          projectId,
          reauthorize: async () => {
            await requireOwnerWorkspace(databaseBinding(c.env), actor, metadata.workspaceId);
          },
          workspaceId: metadata.workspaceId,
        });
        await notifyProject(c, {
          actorUserId: actor.userId,
          audience: "OPPOSITE_PARTY",
          eventId: uploaded.id,
          projectId,
          template: "FILE_UPLOADED",
          workspaceId: metadata.workspaceId,
        });
        return c.json(uploaded, 201);
      },
    )
    .get(
      "/projects/:projectId/files/:fileId/download",
      validator("param", parse(projectIdParam.merge(fileIdParam))),
      validator("query", parse(workspaceIdQuery)),
      async (c) => {
        const params = c.req.valid("param");
        const { workspaceId } = c.req.valid("query");
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, workspaceId);
        const { object, row } = await downloadProjectFile({
          database: databaseBinding(c.env),
          fileId: params.fileId,
          files: filesBinding(c.env),
          projectId: params.projectId,
          reauthorize: async () => {
            await requireOwnerWorkspace(databaseBinding(c.env), actor, workspaceId);
          },
          workspaceId,
        });
        return c.body(object.body, 200, {
          "Cache-Control": "private, no-store",
          "Content-Disposition": attachmentContentDisposition(row.original_name),
          "Content-Length": String(row.size),
          "Content-Type": row.content_type,
          ETag: object.httpEtag,
          "X-Content-Type-Options": "nosniff",
        });
      },
    )
    .post(
      "/projects/:projectId/milestones",
      validator("param", parse(projectIdParam)),
      validator("json", parse(milestoneCommand)),
      async (c) => {
        const command = c.req.valid("json");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), command.workspaceId);
        return c.json(
          await createMilestone({
            ...command,
            actorUserId: principal(c).userId,
            database: databaseBinding(c.env),
            projectId: c.req.valid("param").projectId,
          }),
          201,
        );
      },
    )
    .patch(
      "/projects/:projectId/milestones/:milestoneId",
      validator("param", parse(projectIdParam.merge(milestoneIdParam))),
      validator("json", parse(milestoneUpdateCommand)),
      async (c) => {
        const command = c.req.valid("json");
        const params = c.req.valid("param");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), command.workspaceId);
        return c.json(
          await updateMilestone({
            ...command,
            database: databaseBinding(c.env),
            projectId: params.projectId,
            milestoneId: params.milestoneId,
          }),
        );
      },
    )
    .post(
      "/projects/:projectId/milestones/:milestoneId/:action",
      validator("param", parse(projectIdParam.merge(milestoneIdParam).passthrough())),
      validator("json", parse(projectAction)),
      async (c) => {
        const command = c.req.valid("json");
        const params = c.req.valid("param");
        const action = c.req.param("action");
        if (action !== "start" && action !== "ready") throw new NotFound();
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, command.workspaceId);
        const result = await transitionMilestone({
          action,
          actorUserId: actor.userId,
          database: databaseBinding(c.env),
          projectId: params.projectId,
          milestoneId: params.milestoneId,
          workspaceId: command.workspaceId,
        });
        const readyAt = result.find(
          (milestone) => milestone.id === params.milestoneId,
        )?.readyForReviewAt;
        if (action === "ready")
          await notifyProject(c, {
            actorUserId: actor.userId,
            audience: "CLIENTS",
            // Each review round is a distinct notification, not a retry of the first one.
            eventId: `${params.milestoneId}:ready:${readyAt ?? Date.now()}`,
            projectId: params.projectId,
            template: "MILESTONE_READY",
            workspaceId: command.workspaceId,
          });
        return c.json(result);
      },
    )
    .get(
      "/projects/:projectId/comments",
      validator("param", parse(projectIdParam)),
      validator("query", parse(workspaceIdQuery)),
      async (c) => {
        const { workspaceId } = c.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), workspaceId);
        return c.json(
          await listComments({
            database: databaseBinding(c.env),
            projectId: c.req.valid("param").projectId,
            workspaceId,
          }),
        );
      },
    )
    .post(
      "/projects/:projectId/comments",
      validator("param", parse(projectIdParam)),
      validator("json", parse(feedbackCommand.and(projectAction))),
      async (c) => {
        const command = c.req.valid("json");
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, command.workspaceId);
        await writeRateLimit(c, "comment", actor.userId);
        const result = await createComment({
          ...command,
          actorUserId: actor.userId,
          database: databaseBinding(c.env),
          projectId: c.req.valid("param").projectId,
        });
        await notifyProject(c, {
          actorUserId: actor.userId,
          audience: "OPPOSITE_PARTY",
          eventId: result.commentId,
          projectId: c.req.valid("param").projectId,
          template: "COMMENT_CREATED",
          workspaceId: command.workspaceId,
        });
        return c.json(result.comments, 201);
      },
    )
    .patch(
      "/projects/:projectId/comments/:commentId",
      validator("param", parse(projectIdParam.merge(commentIdParam))),
      validator("json", parse(commentUpdateCommand.and(projectAction))),
      async (c) => {
        const command = c.req.valid("json");
        const params = c.req.valid("param");
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, command.workspaceId);
        await writeRateLimit(c, "comment", actor.userId);
        return c.json(
          await updateComment({
            actorUserId: actor.userId,
            commentId: params.commentId,
            content: command.content,
            database: databaseBinding(c.env),
            projectId: params.projectId,
            workspaceId: command.workspaceId,
          }),
        );
      },
    )
    .delete(
      "/projects/:projectId/comments/:commentId",
      validator("param", parse(projectIdParam.merge(commentIdParam))),
      validator("query", parse(workspaceIdQuery)),
      async (c) => {
        const { workspaceId } = c.req.valid("query");
        const params = c.req.valid("param");
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, workspaceId);
        await writeRateLimit(c, "comment", actor.userId);
        return c.json(
          await deleteComment({
            actorUserId: actor.userId,
            commentId: params.commentId,
            database: databaseBinding(c.env),
            projectId: params.projectId,
            workspaceId,
          }),
        );
      },
    )
    .get(
      "/projects/:projectId/activity",
      validator("param", parse(projectIdParam)),
      validator("query", parse(cursorQuery.and(workspaceIdQuery))),
      async (c) => {
        const query = c.req.valid("query");
        await requireOwnerWorkspace(databaseBinding(c.env), principal(c), query.workspaceId);
        return c.json(
          await listActivity({
            database: databaseBinding(c.env),
            projectId: c.req.valid("param").projectId,
            workspaceId: query.workspaceId,
            ...(query.cursor ? { cursor: query.cursor } : {}),
            limit: query.limit,
          }),
        );
      },
    )
    .post(
      "/projects/:projectId/:action",
      validator("param", parse(projectIdParam.passthrough())),
      validator("json", parse(projectAction)),
      async (c) => {
        const command = c.req.valid("json");
        const action = c.req.param("action");
        if (action !== "activate" && action !== "deliver" && action !== "complete")
          throw new NotFound();
        const actor = principal(c);
        await requireOwnerWorkspace(databaseBinding(c.env), actor, command.workspaceId);
        const result = await transitionProject({
          action,
          actorUserId: actor.userId,
          database: databaseBinding(c.env),
          projectId: c.req.valid("param").projectId,
          workspaceId: command.workspaceId,
        });
        if (action === "complete")
          await notifyProject(c, {
            actorUserId: actor.userId,
            audience: "CLIENTS",
            eventId: `${c.req.valid("param").projectId}:complete`,
            projectId: c.req.valid("param").projectId,
            template: "PROJECT_COMPLETED",
            workspaceId: command.workspaceId,
          });
        return c.json(result);
      },
    );
}
