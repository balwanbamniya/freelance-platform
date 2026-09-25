import {
  allowedFileTypesLabel,
  maxFileBytes,
  normalizeFileContentType,
} from "@clientflow/validators";
import { decodeCursor, encodeCursor } from "../lib/cursor";
import { Conflict, NotFound, PayloadTooLarge, ValidationError } from "../lib/errors";
import { serializeActivityMetadata } from "./inquiry.service";

export const MAX_FILE_SIZE_BYTES = maxFileBytes;

type FileRow = {
  content_type: string;
  id: string;
  original_name: string;
  r2_key: string;
  size: number;
};

function contentType(value: string | undefined) {
  const normalized = normalizeFileContentType(value);
  if (!normalized) {
    throw new ValidationError({
      code: "UNSUPPORTED_FILE_TYPE",
      message: `This file type is not supported. Allowed: ${allowedFileTypesLabel}.`,
    });
  }
  return normalized;
}

function contentLength(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) {
    throw new ValidationError({
      code: "CONTENT_LENGTH_REQUIRED",
      message: "A known file size is required.",
    });
  }
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new ValidationError({ code: "INVALID_FILE_SIZE", message: "The file size is invalid." });
  }
  if (size > MAX_FILE_SIZE_BYTES) {
    throw new PayloadTooLarge({
      code: "FILE_TOO_LARGE",
      message: "This file is larger than the 25 MB limit.",
    });
  }
  return size;
}

async function validateMilestone(
  database: D1Database,
  projectId: string,
  milestoneId: string | undefined,
) {
  if (!milestoneId) return;
  const milestone = await database
    .prepare("SELECT id FROM milestones WHERE id = ? AND project_id = ?")
    .bind(milestoneId, projectId)
    .first();
  if (!milestone) throw new NotFound();
}

async function removePendingFile(database: D1Database, files: R2Bucket, id: string, key: string) {
  try {
    await files.delete(key);
    await database
      .prepare("DELETE FROM files WHERE id = ? AND availability_state = 'PENDING_UPLOAD'")
      .bind(id)
      .run();
  } catch {
    // The pending record intentionally remains for bounded, explicit operator recovery.
  }
}

export async function uploadProjectFile(input: {
  actorUserId: string;
  body: ReadableStream<Uint8Array>;
  contentLength: string | undefined;
  contentType: string | undefined;
  database: D1Database;
  files: R2Bucket;
  milestoneId?: string;
  originalName: string;
  projectId: string;
  reauthorize: () => Promise<void>;
  workspaceId: string;
}) {
  const size = contentLength(input.contentLength);
  const type = contentType(input.contentType);
  const project = await input.database
    .prepare("SELECT 1 AS found FROM projects WHERE id = ? AND workspace_id = ?")
    .bind(input.projectId, input.workspaceId)
    .first();
  if (!project) throw new NotFound();
  await validateMilestone(input.database, input.projectId, input.milestoneId);

  const id = crypto.randomUUID();
  const key = `workspaces/${input.workspaceId}/projects/${input.projectId}/files/${id}/object`;
  await input.database
    .prepare(
      `INSERT INTO files (id, workspace_id, project_id, milestone_id, uploaded_by_user_id, r2_key, original_name, content_type, size)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.workspaceId,
      input.projectId,
      input.milestoneId ?? null,
      input.actorUserId,
      key,
      input.originalName,
      type,
      size,
    )
    .run();

  try {
    const object = await input.files.put(key, input.body, { httpMetadata: { contentType: type } });
    if (!object || object.size !== size)
      throw new Error("R2 object size did not match declared size");
    await input.reauthorize();
    const results = await input.database.batch([
      input.database
        .prepare(
          `UPDATE files SET availability_state = 'AVAILABLE', updated_at = ?
           WHERE id = ? AND workspace_id = ? AND project_id = ? AND availability_state = 'PENDING_UPLOAD'`,
        )
        .bind(Date.now(), id, input.workspaceId, input.projectId),
      input.database
        .prepare(
          `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at)
           SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'FILE_UPLOADED', ?, ?
           WHERE EXISTS (
             SELECT 1 FROM files WHERE id = ? AND project_id = ? AND availability_state = 'AVAILABLE'
           )`,
        )
        .bind(
          crypto.randomUUID(),
          input.workspaceId,
          input.projectId,
          input.actorUserId,
          serializeActivityMetadata({ fileId: id, milestoneId: input.milestoneId }),
          Date.now(),
          id,
          input.projectId,
        ),
    ]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
      throw new Conflict({ code: "FILE_FINALIZATION_CONFLICT" });
    }
    return {
      id,
      milestoneId: input.milestoneId ?? null,
      originalName: input.originalName,
      contentType: type,
      size,
    };
  } catch (error) {
    await removePendingFile(input.database, input.files, id, key);
    throw error;
  }
}

export async function downloadProjectFile(input: {
  database: D1Database;
  fileId: string;
  files: R2Bucket;
  projectId: string;
  reauthorize: () => Promise<void>;
  workspaceId: string;
}) {
  const row = await input.database
    .prepare(
      `SELECT id, r2_key, original_name, content_type, size FROM files
       WHERE id = ? AND project_id = ? AND workspace_id = ? AND availability_state = 'AVAILABLE'`,
    )
    .bind(input.fileId, input.projectId, input.workspaceId)
    .first<FileRow>();
  if (!row) throw new NotFound();
  await input.reauthorize();
  const object = await input.files.get(row.r2_key);
  if (!object) throw new NotFound();
  return { object, row };
}

export async function listProjectFiles(input: {
  cursor?: string;
  database: D1Database;
  limit: number;
  projectId: string;
  workspaceId: string;
}) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const result = await input.database
    .prepare(
      `SELECT files.id, files.original_name, files.content_type, files.size, files.created_at,
              milestones.id AS milestone_id, milestones.title AS milestone_title,
              users.id AS uploader_id, users.name AS uploader_name,
              CASE WHEN workspace_members.user_id IS NULL THEN 'CLIENT' ELSE 'OWNER' END AS uploader_role
       FROM files JOIN users ON users.id = files.uploaded_by_user_id
       LEFT JOIN workspace_members ON workspace_members.workspace_id = files.workspace_id
         AND workspace_members.user_id = files.uploaded_by_user_id
       LEFT JOIN milestones ON milestones.id = files.milestone_id AND milestones.project_id = files.project_id
       WHERE files.workspace_id = ? AND files.project_id = ? AND files.availability_state = 'AVAILABLE'
         ${cursor ? "AND (files.created_at < ? OR (files.created_at = ? AND files.id < ?))" : ""}
       ORDER BY files.created_at DESC, files.id DESC LIMIT ?`,
    )
    .bind(
      input.workspaceId,
      input.projectId,
      ...(cursor ? [cursor.createdAt, cursor.createdAt, cursor.id] : []),
      input.limit + 1,
    )
    .all<{
      content_type: string;
      created_at: number;
      id: string;
      milestone_id: string | null;
      milestone_title: string | null;
      original_name: string;
      size: number;
      uploader_id: string;
      uploader_name: string | null;
      uploader_role: "OWNER" | "CLIENT";
    }>();
  const rows = result.results.slice(0, input.limit);
  const last = rows.at(-1);
  return {
    items: rows.map((row) => ({
      id: row.id,
      originalName: row.original_name,
      contentType: row.content_type,
      size: row.size,
      createdAt: row.created_at,
      uploader: { id: row.uploader_id, name: row.uploader_name, role: row.uploader_role },
      milestone:
        row.milestone_id && row.milestone_title
          ? { id: row.milestone_id, title: row.milestone_title }
          : null,
    })),
    nextCursor:
      result.results.length > input.limit && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

export function attachmentContentDisposition(originalName: string) {
  const fallback = originalName.replace(/[^\x20-\x7e]|["\\\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(originalName)}`;
}
