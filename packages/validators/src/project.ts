import { z } from "zod";
import { normalizedEmail, normalizedHttpUrl } from "./contact";
import { ownerCollectionFields, validCreatedRange } from "./owner-collection";
import { optionalText, requiredText } from "./text";

export const entityId = z.string().uuid();
export const workspaceIdQuery = z.object({ workspaceId: entityId }).strict();
export const projectIdParam = z.object({ projectId: entityId }).strict();
export const clientIdParam = z.object({ clientId: entityId }).strict();
export const milestoneIdParam = z.object({ milestoneId: entityId }).strict();
export const fileIdParam = z.object({ fileId: entityId }).strict();
export const cursorQuery = z
  .object({
    cursor: z.string().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export const clientListQuery = z
  .object({
    ...ownerCollectionFields,
    status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  })
  .strict()
  .refine(validCreatedRange, { path: ["createdTo"] });
export const projectListQuery = z
  .object({
    ...ownerCollectionFields,
    status: z.enum(["DRAFT", "ACTIVE", "DELIVERED", "COMPLETED", "ARCHIVED"]).optional(),
    clientId: entityId.optional(),
  })
  .strict()
  .refine(validCreatedRange, { path: ["createdTo"] });

const optionalUrl = normalizedHttpUrl.optional();
const optionalDate = z.number().int().positive().optional();

export const clientCommand = z
  .object({
    workspaceId: entityId,
    name: requiredText({ maxLength: 120 }),
    primaryEmail: normalizedEmail,
    company: optionalText({ maxLength: 120 }),
  })
  .strict();
export const clientUpdateCommand = clientCommand.omit({ workspaceId: true }).extend({
  workspaceId: entityId,
});

export const projectCommand = z
  .object({
    workspaceId: entityId,
    clientId: entityId,
    name: requiredText({ maxLength: 160 }),
    description: optionalText({ maxLength: 4000 }),
    targetDate: optionalDate,
    previewUrl: optionalUrl,
    deliveryUrl: optionalUrl,
  })
  .strict();
export const projectUpdateCommand = projectCommand.omit({ clientId: true }).strict();
export const projectAction = z.object({ workspaceId: entityId }).strict();

export const milestoneCommand = z
  .object({
    workspaceId: entityId,
    title: requiredText({ maxLength: 160 }),
    description: optionalText({ maxLength: 4000 }),
    position: z.number().int().min(0),
    dueDate: optionalDate,
    previewUrl: optionalUrl,
  })
  .strict();
export const milestoneUpdateCommand = milestoneCommand;
export const feedbackCommand = z
  .object({
    content: requiredText({ maxLength: 4000 }),
    milestoneId: entityId.optional(),
    parentId: entityId.optional(),
    kind: z.enum(["GENERAL", "REVIEW_FEEDBACK"]).default("GENERAL"),
  })
  .strict();
export const commentUpdateCommand = z
  .object({ content: requiredText({ maxLength: 4000 }) })
  .strict();
export const commentIdParam = z.object({ commentId: entityId }).strict();
export const changeRequestCommand = z
  .object({ content: requiredText({ maxLength: 4000 }) })
  .strict();

const safeFileName = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (value) =>
      [...value].every(
        (character) =>
          character !== "/" &&
          character !== "\\" &&
          character.charCodeAt(0) >= 32 &&
          character.charCodeAt(0) !== 127,
      ),
    "Invalid file name",
  )
  .transform((value) => value.normalize("NFC").trim())
  .refine((value) => value.length > 0, "Invalid file name");

export const fileUploadMetadataQuery = z
  .object({ filename: safeFileName, milestoneId: entityId.optional() })
  .strict();

export type ClientCommand = z.output<typeof clientCommand>;
export type ClientUpdateCommand = z.output<typeof clientUpdateCommand>;
export type ProjectCommand = z.output<typeof projectCommand>;
export type ProjectUpdateCommand = z.output<typeof projectUpdateCommand>;
export type MilestoneCommand = z.output<typeof milestoneCommand>;
export type FeedbackCommand = z.output<typeof feedbackCommand>;
export type CommentUpdateCommand = z.output<typeof commentUpdateCommand>;
export type FileUploadMetadataQuery = z.output<typeof fileUploadMetadataQuery>;
