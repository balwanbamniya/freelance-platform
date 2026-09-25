import {
  changeRequestCommand,
  commentIdParam,
  commentUpdateCommand,
  cursorQuery,
  feedbackCommand,
  fileIdParam,
  fileUploadMetadataQuery,
  milestoneIdParam,
  projectIdParam,
} from "@clientflow/validators";
import { Hono } from "hono";
import { validator } from "hono/validator";
import type { AppEnv } from "../env";
import { runAfterResponse } from "../lib/background";
import { databaseBinding, filesBinding } from "../lib/bindings";
import { AuthenticationRequired, NotFound, ValidationError } from "../lib/errors";
import { parseJson } from "../lib/request-validation";
import { requireAuthenticated, sessionAuthentication } from "../middleware/session-auth";
import { requireClientProject } from "../services/auth.service";
import { createConfiguredEmailService } from "../services/email.service";
import {
  attachmentContentDisposition,
  downloadProjectFile,
  listProjectFiles,
  uploadProjectFile,
} from "../services/file.service";
import { emitWorkflowNotifications } from "../services/notification.service";
import {
  createComment,
  deleteComment,
  getProject,
  listActivity,
  listClientProjects,
  listComments,
  listMilestones,
  transitionMilestone,
  updateComment,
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

async function clientAccess(
  context: { env: AppEnv["Bindings"]; get(key: "principal"): AppEnv["Variables"]["principal"] },
  projectId: string,
) {
  const value = principal(context);
  if (value.kind !== "CLIENT") throw new NotFound();
  const access = value.clientProjectAccess.find((item) => item.projectId === projectId);
  if (!access) throw new NotFound();
  await requireClientProject(databaseBinding(context.env), value, access);
  return access;
}

export function createProjectRoutes(writeRateLimit: WriteRateLimit = enforceWriteRateLimit) {
  return new Hono<AppEnv>()
    .use("*", sessionAuthentication, requireAuthenticated)
    .get("/", validator("query", parse(cursorQuery)), async (c) => {
      const value = principal(c);
      if (value.kind !== "CLIENT") return c.json({ items: [], nextCursor: null });
      const query = c.req.valid("query");
      return c.json(
        await listClientProjects({
          database: databaseBinding(c.env),
          userId: value.userId,
          ...(query.cursor ? { cursor: query.cursor } : {}),
          limit: query.limit,
        }),
      );
    })
    .get("/:projectId", validator("param", parse(projectIdParam)), async (c) => {
      const projectId = c.req.valid("param").projectId;
      const access = await clientAccess(c, projectId);
      return c.json(
        await getProject({
          database: databaseBinding(c.env),
          projectId,
          workspaceId: access.workspaceId,
          role: "CLIENT",
        }),
      );
    })
    .get("/:projectId/milestones", validator("param", parse(projectIdParam)), async (c) => {
      const projectId = c.req.valid("param").projectId;
      const access = await clientAccess(c, projectId);
      return c.json(
        await listMilestones({
          database: databaseBinding(c.env),
          projectId,
          workspaceId: access.workspaceId,
        }),
      );
    })
    .get(
      "/:projectId/files",
      validator("param", parse(projectIdParam)),
      validator("query", parse(cursorQuery)),
      async (c) => {
        const projectId = c.req.valid("param").projectId;
        const access = await clientAccess(c, projectId);
        const query = c.req.valid("query");
        return c.json(
          await listProjectFiles({
            database: databaseBinding(c.env),
            projectId,
            workspaceId: access.workspaceId,
            limit: query.limit,
            ...(query.cursor ? { cursor: query.cursor } : {}),
          }),
        );
      },
    )
    .post(
      "/:projectId/files",
      validator("param", parse(projectIdParam)),
      validator("query", parse(fileUploadMetadataQuery)),
      async (c) => {
        const projectId = c.req.valid("param").projectId;
        const access = await clientAccess(c, projectId);
        const actor = principal(c);
        await writeRateLimit(c, "upload", actor.userId);
        const body = c.req.raw.body;
        if (!body)
          throw new ValidationError({
            code: "FILE_BODY_REQUIRED",
            message: "A file body is required.",
          });
        const metadata = c.req.valid("query");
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
            await clientAccess(c, projectId);
          },
          workspaceId: access.workspaceId,
        });
        await runAfterResponse(c, () =>
          emitWorkflowNotifications({
            actorUserId: actor.userId,
            audience: "OPPOSITE_PARTY",
            database: databaseBinding(c.env),
            emailService: createConfiguredEmailService(c.env, databaseBinding(c.env)),
            eventId: uploaded.id,
            projectId,
            resourceUrl: new URL(
              `/admin/projects/${projectId}`,
              c.env.CLIENT_APP_ORIGIN,
            ).toString(),
            template: "FILE_UPLOADED",
            workspaceId: access.workspaceId,
          }),
        );
        return c.json(uploaded, 201);
      },
    )
    .get(
      "/:projectId/files/:fileId/download",
      validator("param", parse(projectIdParam.merge(fileIdParam))),
      async (c) => {
        const params = c.req.valid("param");
        const access = await clientAccess(c, params.projectId);
        const { object, row } = await downloadProjectFile({
          database: databaseBinding(c.env),
          fileId: params.fileId,
          files: filesBinding(c.env),
          projectId: params.projectId,
          reauthorize: async () => {
            await clientAccess(c, params.projectId);
          },
          workspaceId: access.workspaceId,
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
      "/:projectId/milestones/:milestoneId/:action",
      validator("param", parse(projectIdParam.merge(milestoneIdParam).passthrough())),
      async (c) => {
        const params = c.req.valid("param");
        const access = await clientAccess(c, params.projectId);
        const action = c.req.param("action");
        if (action === "request-changes") {
          const validated = await parseJson(c.req.raw, changeRequestCommand);
          return c.json(
            await transitionMilestone({
              action,
              actorUserId: principal(c).userId,
              content: validated.content,
              database: databaseBinding(c.env),
              milestoneId: params.milestoneId,
              projectId: params.projectId,
              workspaceId: access.workspaceId,
            }),
          );
        }
        if (action !== "approve") throw new NotFound();
        return c.json(
          await transitionMilestone({
            action,
            actorUserId: principal(c).userId,
            database: databaseBinding(c.env),
            milestoneId: params.milestoneId,
            projectId: params.projectId,
            workspaceId: access.workspaceId,
          }),
        );
      },
    )
    .get("/:projectId/comments", validator("param", parse(projectIdParam)), async (c) => {
      const projectId = c.req.valid("param").projectId;
      const access = await clientAccess(c, projectId);
      return c.json(
        await listComments({
          database: databaseBinding(c.env),
          projectId,
          workspaceId: access.workspaceId,
        }),
      );
    })
    .post(
      "/:projectId/comments",
      validator("param", parse(projectIdParam)),
      validator("json", parse(feedbackCommand)),
      async (c) => {
        const projectId = c.req.valid("param").projectId;
        const access = await clientAccess(c, projectId);
        const actor = principal(c);
        await writeRateLimit(c, "comment", actor.userId);
        const result = await createComment({
          ...c.req.valid("json"),
          actorUserId: actor.userId,
          database: databaseBinding(c.env),
          projectId,
          workspaceId: access.workspaceId,
        });
        await runAfterResponse(c, () =>
          emitWorkflowNotifications({
            actorUserId: actor.userId,
            audience: "OPPOSITE_PARTY",
            database: databaseBinding(c.env),
            emailService: createConfiguredEmailService(c.env, databaseBinding(c.env)),
            eventId: result.commentId,
            projectId,
            resourceUrl: new URL(
              `/admin/projects/${projectId}`,
              c.env.CLIENT_APP_ORIGIN,
            ).toString(),
            template: "COMMENT_CREATED",
            workspaceId: access.workspaceId,
          }),
        );
        return c.json(result.comments, 201);
      },
    )
    .patch(
      "/:projectId/comments/:commentId",
      validator("param", parse(projectIdParam.merge(commentIdParam))),
      validator("json", parse(commentUpdateCommand)),
      async (c) => {
        const params = c.req.valid("param");
        const access = await clientAccess(c, params.projectId);
        const actor = principal(c);
        await writeRateLimit(c, "comment", actor.userId);
        return c.json(
          await updateComment({
            ...c.req.valid("json"),
            actorUserId: actor.userId,
            commentId: params.commentId,
            database: databaseBinding(c.env),
            projectId: params.projectId,
            workspaceId: access.workspaceId,
          }),
        );
      },
    )
    .delete(
      "/:projectId/comments/:commentId",
      validator("param", parse(projectIdParam.merge(commentIdParam))),
      async (c) => {
        const params = c.req.valid("param");
        const access = await clientAccess(c, params.projectId);
        const actor = principal(c);
        await writeRateLimit(c, "comment", actor.userId);
        return c.json(
          await deleteComment({
            actorUserId: actor.userId,
            commentId: params.commentId,
            database: databaseBinding(c.env),
            projectId: params.projectId,
            workspaceId: access.workspaceId,
          }),
        );
      },
    )
    .get(
      "/:projectId/activity",
      validator("param", parse(projectIdParam)),
      validator("query", parse(cursorQuery)),
      async (c) => {
        const projectId = c.req.valid("param").projectId;
        const access = await clientAccess(c, projectId);
        const query = c.req.valid("query");
        return c.json(
          await listActivity({
            database: databaseBinding(c.env),
            projectId,
            workspaceId: access.workspaceId,
            ...(query.cursor ? { cursor: query.cursor } : {}),
            limit: query.limit,
          }),
        );
      },
    );
}
