import type {
  ClientCommand,
  ClientUpdateCommand,
  FeedbackCommand,
  MilestoneCommand,
  ProjectCommand,
  ProjectUpdateCommand,
} from "@clientflow/validators";
import { Conflict, NotFound, ValidationError } from "../lib/errors";
import { serializeActivityMetadata } from "./inquiry.service";

type ProjectStatus = "DRAFT" | "ACTIVE" | "DELIVERED" | "COMPLETED" | "ARCHIVED";
type MilestoneStatus =
  | "PLANNED"
  | "IN_PROGRESS"
  | "READY_FOR_REVIEW"
  | "CHANGES_REQUESTED"
  | "APPROVED";

type ProjectRow = {
  client_id: string;
  completed_at: number | null;
  delivery_url: string | null;
  description: string | null;
  id: string;
  name: string;
  preview_url: string | null;
  status: ProjectStatus;
  target_date: number | null;
  workspace_id: string;
};

type MilestoneRow = {
  approved_at: number | null;
  description: string | null;
  due_date: number | null;
  id: string;
  position: number;
  preview_url: string | null;
  ready_for_review_at: number | null;
  status: MilestoneStatus;
  title: string;
};

const projectColumns = `projects.id, projects.workspace_id, projects.client_id, projects.name,
 projects.description, projects.status, projects.target_date, projects.preview_url, projects.delivery_url,
 projects.completed_at`;

function encodeCursor(createdAt: number, id: string) {
  return btoa(JSON.stringify([createdAt, id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeCursor(cursor: string) {
  try {
    const normalized = cursor.replaceAll("-", "+").replaceAll("_", "/");
    const value: unknown = JSON.parse(
      atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")),
    );
    if (Array.isArray(value) && Number.isSafeInteger(value[0]) && typeof value[1] === "string")
      return { createdAt: value[0] as number, id: value[1] };
  } catch {}
  throw new ValidationError({
    code: "INVALID_CURSOR",
    message: "The pagination cursor is invalid.",
  });
}

function milestoneDto(row: MilestoneRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    position: row.position,
    dueDate: row.due_date,
    previewUrl: row.preview_url,
    readyForReviewAt: row.ready_for_review_at,
    approvedAt: row.approved_at,
  };
}

async function milestonesFor(database: D1Database, projectId: string) {
  const result = await database
    .prepare(
      `SELECT id, title, description, status, position, due_date, preview_url,
       ready_for_review_at, approved_at FROM milestones WHERE project_id = ? ORDER BY position ASC, id ASC`,
    )
    .bind(projectId)
    .all<MilestoneRow>();
  return result.results;
}

function progress(rows: MilestoneRow[]) {
  const approved = rows.filter((row) => row.status === "APPROVED").length;
  return {
    approved,
    total: rows.length,
    percent: rows.length ? Math.round((approved / rows.length) * 100) : 0,
  };
}

function nextAction(status: ProjectStatus, rows: MilestoneRow[], role: "OWNER" | "CLIENT") {
  const pendingReview = rows.find((row) => row.status === "READY_FOR_REVIEW");
  if (status === "DRAFT") return role === "OWNER" ? "ACTIVATE_PROJECT" : "AWAIT_PROJECT_ACTIVATION";
  if (status === "ACTIVE") {
    if (role === "CLIENT") return pendingReview ? "REVIEW_MILESTONE" : "AWAIT_OWNER";
    if (!rows.length) return "ADD_MILESTONE";
    if (pendingReview) return "AWAIT_CLIENT_REVIEW";
    if (rows.every((row) => row.status === "APPROVED")) return "DELIVER_PROJECT";
    return "ADVANCE_MILESTONE";
  }
  if (status === "DELIVERED") return role === "OWNER" ? "COMPLETE_PROJECT" : "REVIEW_DELIVERY";
  return "NONE";
}

async function projectDto(database: D1Database, row: ProjectRow, role: "OWNER" | "CLIENT") {
  const rows = await milestonesFor(database, row.id);
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    clientId: row.client_id,
    name: row.name,
    description: row.description,
    status: row.status,
    targetDate: row.target_date,
    previewUrl: row.preview_url,
    deliveryUrl: row.delivery_url,
    completedAt: row.completed_at,
    progress: progress(rows),
    nextAction: nextAction(row.status, rows, role),
  };
}

async function loadProject(database: D1Database, projectId: string, workspaceId?: string) {
  const row = await database
    .prepare(
      `SELECT ${projectColumns} FROM projects WHERE id = ? ${workspaceId ? "AND workspace_id = ?" : ""}`,
    )
    .bind(projectId, ...(workspaceId ? [workspaceId] : []))
    .first<ProjectRow>();
  if (!row) throw new NotFound();
  return row;
}

export async function listClients(input: { database: D1Database; workspaceId: string }) {
  const result = await input.database
    .prepare(
      `SELECT id, name, primary_email, company, status, created_at, updated_at
       FROM clients WHERE workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT 100`,
    )
    .bind(input.workspaceId)
    .all();
  return result.results.map((row) => ({
    id: row.id,
    name: row.name,
    primaryEmail: row.primary_email,
    company: row.company,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function createClient(input: ClientCommand & { database: D1Database; now?: number }) {
  const now = input.now ?? Date.now();
  const id = crypto.randomUUID();
  await input.database
    .prepare(
      `INSERT INTO clients (id, workspace_id, name, primary_email, company, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, input.workspaceId, input.name, input.primaryEmail, input.company ?? null, now, now)
    .run();
  return getClient({ database: input.database, workspaceId: input.workspaceId, clientId: id });
}

export async function getClient(input: {
  database: D1Database;
  workspaceId: string;
  clientId: string;
}) {
  const client = await input.database
    .prepare(
      `SELECT id, name, primary_email, company, status, created_at, updated_at
       FROM clients WHERE id = ? AND workspace_id = ?`,
    )
    .bind(input.clientId, input.workspaceId)
    .first();
  if (!client) throw new NotFound();
  const projects = await input.database
    .prepare(
      `SELECT id, name, status FROM projects WHERE client_id = ? AND workspace_id = ? ORDER BY created_at DESC`,
    )
    .bind(input.clientId, input.workspaceId)
    .all();
  return {
    id: client.id,
    name: client.name,
    primaryEmail: client.primary_email,
    company: client.company,
    status: client.status,
    createdAt: client.created_at,
    updatedAt: client.updated_at,
    projects: projects.results.map((project) => ({
      id: project.id,
      name: project.name,
      status: project.status,
    })),
  };
}

export async function updateClient(
  input: ClientUpdateCommand & { database: D1Database; clientId: string; now?: number },
) {
  const now = input.now ?? Date.now();
  const result = await input.database
    .prepare(
      `UPDATE clients SET name = ?, primary_email = ?, company = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
    )
    .bind(
      input.name,
      input.primaryEmail,
      input.company ?? null,
      now,
      input.clientId,
      input.workspaceId,
    )
    .run();
  if (result.meta.changes !== 1) throw new NotFound();
  return getClient(input);
}

export async function listProjects(input: {
  database: D1Database;
  workspaceId: string;
  clientId?: string;
  cursor?: string;
  limit: number;
  role?: "OWNER" | "CLIENT";
}) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const clauses = ["projects.workspace_id = ?"];
  const bindings: unknown[] = [input.workspaceId];
  if (input.clientId) {
    clauses.push("projects.client_id = ?");
    bindings.push(input.clientId);
  }
  if (cursor) {
    clauses.push("(projects.created_at < ? OR (projects.created_at = ? AND projects.id < ?))");
    bindings.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }
  const rows = await input.database
    .prepare(
      `SELECT ${projectColumns}, projects.created_at FROM projects WHERE ${clauses.join(" AND ")}
       ORDER BY projects.created_at DESC, projects.id DESC LIMIT ?`,
    )
    .bind(...bindings, input.limit + 1)
    .all<ProjectRow & { created_at: number }>();
  const hasMore = rows.results.length > input.limit;
  const items = rows.results.slice(0, input.limit);
  const last = items.at(-1);
  return {
    items: await Promise.all(
      items.map((row) => projectDto(input.database, row, input.role ?? "OWNER")),
    ),
    nextCursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

export async function createProject(
  input: ProjectCommand & { database: D1Database; actorUserId: string; now?: number },
) {
  const now = input.now ?? Date.now();
  const id = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const results = await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO projects (id, workspace_id, client_id, name, description, target_date, preview_url, delivery_url, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
           SELECT 1 FROM clients WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE'
         )`,
      )
      .bind(
        id,
        input.workspaceId,
        input.clientId,
        input.name,
        input.description ?? null,
        input.targetDate ?? null,
        input.previewUrl ?? null,
        input.deliveryUrl ?? null,
        now,
        now,
        input.clientId,
        input.workspaceId,
      ),
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at)
         SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROJECT_CREATED', '{}', ? WHERE EXISTS (
           SELECT 1 FROM projects WHERE id = ? AND workspace_id = ?
         )`,
      )
      .bind(eventId, input.workspaceId, id, input.actorUserId, now, id, input.workspaceId),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) throw new NotFound();
  return getProject({
    database: input.database,
    projectId: id,
    workspaceId: input.workspaceId,
    role: "OWNER",
  });
}

export async function getProject(input: {
  database: D1Database;
  projectId: string;
  workspaceId?: string;
  role: "OWNER" | "CLIENT";
}) {
  return projectDto(
    input.database,
    await loadProject(input.database, input.projectId, input.workspaceId),
    input.role,
  );
}

export async function updateProject(
  input: ProjectUpdateCommand & { database: D1Database; projectId: string; now?: number },
) {
  const now = input.now ?? Date.now();
  const result = await input.database
    .prepare(
      `UPDATE projects SET name = ?, description = ?, target_date = ?, preview_url = ?, delivery_url = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ? AND status IN ('DRAFT', 'ACTIVE')`,
    )
    .bind(
      input.name,
      input.description ?? null,
      input.targetDate ?? null,
      input.previewUrl ?? null,
      input.deliveryUrl ?? null,
      now,
      input.projectId,
      input.workspaceId,
    )
    .run();
  if (result.meta.changes !== 1)
    throw new Conflict({
      code: "PROJECT_LOCKED",
      message: "This project can no longer be edited.",
    });
  return getProject({
    database: input.database,
    projectId: input.projectId,
    workspaceId: input.workspaceId,
    role: "OWNER",
  });
}

export async function transitionProject(input: {
  action: "activate" | "deliver" | "complete";
  actorUserId: string;
  database: D1Database;
  projectId: string;
  workspaceId: string;
  now?: number;
}) {
  const row = await loadProject(input.database, input.projectId, input.workspaceId);
  const rows = await milestonesFor(input.database, row.id);
  const now = input.now ?? Date.now();
  if (input.action === "activate") {
    if (row.status !== "DRAFT") throw new Conflict({ code: "ILLEGAL_PROJECT_TRANSITION" });
    const result = await input.database
      .prepare(
        "UPDATE projects SET status = 'ACTIVE', updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'DRAFT'",
      )
      .bind(now, row.id, row.workspace_id)
      .run();
    if (result.meta.changes !== 1) throw new Conflict({ code: "ILLEGAL_PROJECT_TRANSITION" });
  } else if (input.action === "deliver") {
    if (
      row.status !== "ACTIVE" ||
      !row.delivery_url ||
      !rows.length ||
      rows.some((item) => item.status !== "APPROVED")
    )
      throw new Conflict({
        code: "PROJECT_NOT_READY_FOR_DELIVERY",
        message: "Approve every milestone and add a delivery URL before delivery.",
      });
    const result = await input.database
      .prepare(
        "UPDATE projects SET status = 'DELIVERED', updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE'",
      )
      .bind(now, row.id, row.workspace_id)
      .run();
    if (result.meta.changes !== 1) throw new Conflict({ code: "ILLEGAL_PROJECT_TRANSITION" });
  } else {
    if (row.status !== "DELIVERED") throw new Conflict({ code: "ILLEGAL_PROJECT_TRANSITION" });
    const results = await input.database.batch([
      input.database
        .prepare(
          "UPDATE projects SET status = 'COMPLETED', completed_at = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'DELIVERED'",
        )
        .bind(now, now, row.id, row.workspace_id),
      input.database
        .prepare(
          "INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROJECT_COMPLETED', '{}', ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ? AND status = 'COMPLETED')",
        )
        .bind(
          crypto.randomUUID(),
          row.workspace_id,
          row.id,
          input.actorUserId,
          now,
          row.id,
          row.workspace_id,
        ),
    ]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
      throw new Conflict({ code: "ILLEGAL_PROJECT_TRANSITION" });
  }
  return getProject({
    database: input.database,
    projectId: row.id,
    workspaceId: row.workspace_id,
    role: "OWNER",
  });
}

export async function createMilestone(
  input: MilestoneCommand & { database: D1Database; projectId: string; now?: number },
) {
  const now = input.now ?? Date.now();
  const result = await input.database
    .prepare(
      `INSERT INTO milestones (id, project_id, title, description, position, due_date, preview_url, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ? AND status IN ('DRAFT', 'ACTIVE'))`,
    )
    .bind(
      crypto.randomUUID(),
      input.projectId,
      input.title,
      input.description ?? null,
      input.position,
      input.dueDate ?? null,
      input.previewUrl ?? null,
      now,
      now,
      input.projectId,
      input.workspaceId,
    )
    .run();
  if (result.meta.changes !== 1) throw new Conflict({ code: "PROJECT_LOCKED" });
  return listMilestones({ database: input.database, projectId: input.projectId });
}

export async function updateMilestone(
  input: MilestoneCommand & {
    database: D1Database;
    milestoneId: string;
    projectId: string;
    now?: number;
  },
) {
  const now = input.now ?? Date.now();
  const result = await input.database
    .prepare(
      `UPDATE milestones SET title = ?, description = ?, position = ?, due_date = ?, preview_url = ?, updated_at = ? WHERE id = ? AND project_id = ? AND status IN ('PLANNED', 'IN_PROGRESS', 'CHANGES_REQUESTED')`,
    )
    .bind(
      input.title,
      input.description ?? null,
      input.position,
      input.dueDate ?? null,
      input.previewUrl ?? null,
      now,
      input.milestoneId,
      input.projectId,
    )
    .run();
  if (result.meta.changes !== 1) throw new Conflict({ code: "MILESTONE_LOCKED" });
  return listMilestones({ database: input.database, projectId: input.projectId });
}

export async function listMilestones(input: {
  database: D1Database;
  projectId: string;
  workspaceId?: string;
}) {
  if (input.workspaceId) await loadProject(input.database, input.projectId, input.workspaceId);
  return (await milestonesFor(input.database, input.projectId)).map(milestoneDto);
}

export async function transitionMilestone(input: {
  action: "start" | "ready" | "approve" | "request-changes";
  actorUserId: string;
  content?: string;
  database: D1Database;
  milestoneId: string;
  projectId: string;
  workspaceId: string;
  now?: number;
}) {
  await loadProject(input.database, input.projectId, input.workspaceId);
  const now = input.now ?? Date.now();
  const current = await input.database
    .prepare("SELECT status, preview_url FROM milestones WHERE id = ? AND project_id = ?")
    .bind(input.milestoneId, input.projectId)
    .first<{ status: MilestoneStatus; preview_url: string | null }>();
  if (!current) throw new NotFound();
  const target =
    input.action === "start"
      ? "IN_PROGRESS"
      : input.action === "ready"
        ? "READY_FOR_REVIEW"
        : input.action === "approve"
          ? "APPROVED"
          : "CHANGES_REQUESTED";
  const sources =
    input.action === "start"
      ? ["PLANNED"]
      : input.action === "ready"
        ? ["IN_PROGRESS", "CHANGES_REQUESTED"]
        : ["READY_FOR_REVIEW"];
  if (!sources.includes(current.status) || (input.action === "ready" && !current.preview_url))
    throw new Conflict({ code: "ILLEGAL_MILESTONE_TRANSITION" });
  const eventType =
    input.action === "start"
      ? "MILESTONE_STARTED"
      : input.action === "ready"
        ? "MILESTONE_READY_FOR_REVIEW"
        : input.action === "approve"
          ? "MILESTONE_APPROVED"
          : "MILESTONE_CHANGES_REQUESTED";
  const placeholders = sources.map(() => "?").join(", ");
  const statements: D1PreparedStatement[] = [];
  if (input.action === "request-changes")
    statements.push(
      input.database
        .prepare(
          `INSERT INTO comments (id, project_id, milestone_id, author_user_id, kind, content, created_at, updated_at) VALUES (?, ?, ?, ?, 'CHANGE_REQUEST', ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          input.projectId,
          input.milestoneId,
          input.actorUserId,
          input.content,
          now,
          now,
        ),
    );
  statements.push(
    input.database
      .prepare(
        `UPDATE milestones SET status = ?, ready_for_review_at = CASE WHEN ? = 'READY_FOR_REVIEW' THEN ? ELSE ready_for_review_at END, approved_at = CASE WHEN ? = 'APPROVED' THEN ? ELSE approved_at END, updated_at = ? WHERE id = ? AND project_id = ? AND status IN (${placeholders})`,
      )
      .bind(target, target, now, target, now, now, input.milestoneId, input.projectId, ...sources),
  );
  statements.push(
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', ?, ?, ? WHERE EXISTS (SELECT 1 FROM milestones WHERE id = ? AND project_id = ? AND status = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        input.projectId,
        input.actorUserId,
        eventType,
        serializeActivityMetadata({ milestoneId: input.milestoneId }),
        now,
        input.milestoneId,
        input.projectId,
        target,
      ),
  );
  const results = await input.database.batch(statements);
  const updateIndex = input.action === "request-changes" ? 1 : 0;
  if (results[updateIndex]?.meta.changes !== 1 || results.at(-1)?.meta.changes !== 1)
    throw new Conflict({ code: "ILLEGAL_MILESTONE_TRANSITION" });
  return listMilestones({ database: input.database, projectId: input.projectId });
}

export async function listComments(input: {
  database: D1Database;
  projectId: string;
  workspaceId?: string;
}) {
  if (input.workspaceId) await loadProject(input.database, input.projectId, input.workspaceId);
  const rows = await input.database
    .prepare(
      `SELECT comments.id, comments.milestone_id, comments.kind, comments.content, comments.created_at, users.name AS author_name FROM comments INNER JOIN users ON users.id = comments.author_user_id WHERE comments.project_id = ? ORDER BY comments.created_at ASC, comments.id ASC LIMIT 100`,
    )
    .bind(input.projectId)
    .all();
  return rows.results.map((row) => ({
    id: row.id,
    milestoneId: row.milestone_id,
    kind: row.kind,
    content: row.content,
    createdAt: row.created_at,
    authorName: row.author_name,
  }));
}

export async function createComment(
  input: FeedbackCommand & {
    actorUserId: string;
    database: D1Database;
    projectId: string;
    workspaceId: string;
    now?: number;
  },
) {
  await loadProject(input.database, input.projectId, input.workspaceId);
  const now = input.now ?? Date.now();
  const results = await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO comments (id, project_id, milestone_id, author_user_id, kind, content, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM milestones WHERE id = ? AND project_id = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.projectId,
        input.milestoneId ?? null,
        input.actorUserId,
        input.kind,
        input.content,
        now,
        now,
        input.milestoneId ?? null,
        input.milestoneId ?? null,
        input.projectId,
      ),
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) VALUES (?, ?, ?, ?, 'AUTHENTICATED', 'COMMENT_CREATED', '{}', ?)`,
      )
      .bind(crypto.randomUUID(), input.workspaceId, input.projectId, input.actorUserId, now),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) throw new NotFound();
  return listComments({ database: input.database, projectId: input.projectId });
}

export async function listActivity(input: {
  database: D1Database;
  projectId: string;
  workspaceId?: string;
  cursor?: string;
  limit: number;
}) {
  if (input.workspaceId) await loadProject(input.database, input.projectId, input.workspaceId);
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const result = await input.database
    .prepare(
      `SELECT id, event_type, metadata_json, created_at FROM activity_events WHERE project_id = ? ${cursor ? "AND (created_at < ? OR (created_at = ? AND id < ?))" : ""} ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .bind(
      input.projectId,
      ...(cursor ? [cursor.createdAt, cursor.createdAt, cursor.id] : []),
      input.limit + 1,
    )
    .all<{ id: string; event_type: string; metadata_json: string; created_at: number }>();
  const rows = result.results.slice(0, input.limit);
  const last = rows.at(-1);
  return {
    items: rows.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      createdAt: row.created_at,
    })),
    nextCursor:
      result.results.length > input.limit && last ? encodeCursor(last.created_at, last.id) : null,
  };
}
