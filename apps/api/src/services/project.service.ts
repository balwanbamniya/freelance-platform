import type {
  ClientCommand,
  ClientUpdateCommand,
  FeedbackCommand,
  MilestoneCommand,
  ProjectCommand,
  ProjectUpdateCommand,
} from "@clientflow/validators";
import { Conflict, conflictOnDuplicate, NotFound, ValidationError } from "../lib/errors";

const duplicateClientEmail = {
  code: "DUPLICATE_CLIENT_EMAIL",
  message: "A client with this email already exists.",
};
const duplicateMilestonePosition = {
  code: "DUPLICATE_MILESTONE_POSITION",
  message: "Another milestone already uses this position.",
};

import { decodeCursor, encodeCursor } from "../lib/cursor";
import { serializeActivityMetadata } from "./inquiry.service";
import {
  appendCreatedDateFilters,
  type CollectionFilters,
  literalSearchPattern,
} from "./owner-collection";

type ProjectStatus = "DRAFT" | "ACTIVE" | "DELIVERED" | "COMPLETED" | "ARCHIVED";
type MilestoneStatus =
  | "PLANNED"
  | "IN_PROGRESS"
  | "READY_FOR_REVIEW"
  | "CHANGES_REQUESTED"
  | "APPROVED";

const projectActivityEventTypes = [
  "PROJECT_CREATED",
  "PROJECT_ACTIVATED",
  "PROJECT_DELIVERED",
  "MILESTONE_CREATED",
  "MILESTONE_STARTED",
  "MILESTONE_READY_FOR_REVIEW",
  "MILESTONE_CHANGES_REQUESTED",
  "MILESTONE_APPROVED",
  "FILE_UPLOADED",
  "COMMENT_CREATED",
  "PROJECT_COMPLETED",
] as const;
type ProjectActivityEventType = (typeof projectActivityEventTypes)[number];

type ProjectRow = {
  client_id: string;
  completed_at: number | null;
  delivery_url: string | null;
  description: string | null;
  id: string;
  name: string;
  preview_url: string | null;
  start_date: number | null;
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

type ClientRow = {
  company: string | null;
  created_at: number;
  id: string;
  name: string;
  primary_email: string;
  status: "ACTIVE" | "ARCHIVED";
  updated_at: number;
};

type CommentRow = {
  author_name: string;
  author_role: "OWNER" | "CLIENT";
  author_user_id: string;
  content: string | null;
  created_at: number;
  deleted_at: number | null;
  edited_at: number | null;
  id: string;
  kind: "GENERAL" | "REVIEW_FEEDBACK" | "CHANGE_REQUEST";
  milestone_id: string | null;
  parent_id: string | null;
};

const projectColumns = `projects.id, projects.workspace_id, projects.client_id, projects.name,
 projects.description, projects.status, projects.start_date, projects.target_date, projects.preview_url, projects.delivery_url,
 projects.completed_at`;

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

type MilestoneCounts = { approved: number; review: number; total: number };

function nextActionFor(status: ProjectStatus, counts: MilestoneCounts, role: "OWNER" | "CLIENT") {
  if (status === "DRAFT") return role === "OWNER" ? "ACTIVATE_PROJECT" : "AWAIT_PROJECT_ACTIVATION";
  if (status === "ACTIVE") {
    if (role === "CLIENT") return counts.review ? "REVIEW_MILESTONE" : "AWAIT_OWNER";
    if (!counts.total) return "ADD_MILESTONE";
    if (counts.review) return "AWAIT_CLIENT_REVIEW";
    if (counts.approved === counts.total) return "DELIVER_PROJECT";
    return "ADVANCE_MILESTONE";
  }
  if (status === "DELIVERED") return role === "OWNER" ? "COMPLETE_PROJECT" : "REVIEW_DELIVERY";
  return "NONE";
}

function nextAction(status: ProjectStatus, rows: MilestoneRow[], role: "OWNER" | "CLIENT") {
  return nextActionFor(
    status,
    {
      approved: rows.filter((row) => row.status === "APPROVED").length,
      review: rows.filter((row) => row.status === "READY_FOR_REVIEW").length,
      total: rows.length,
    },
    role,
  );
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
    startDate: row.start_date,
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

export async function listClients(
  input: CollectionFilters & {
    database: D1Database;
    workspaceId: string;
    cursor?: string | undefined;
    limit?: number;
    status?: "ACTIVE" | "ARCHIVED" | undefined;
  },
) {
  const limit = input.limit ?? 20;
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const clauses = ["workspace_id = ?"];
  const bindings: unknown[] = [input.workspaceId];
  if (input.status) {
    clauses.push("status = ?");
    bindings.push(input.status);
  }
  if (input.search) {
    clauses.push("(lower(name) LIKE ? ESCAPE '!' OR lower(company) LIKE ? ESCAPE '!')");
    const pattern = literalSearchPattern(input.search);
    bindings.push(pattern, pattern);
  }
  appendCreatedDateFilters("created_at", input, clauses, bindings);
  if (cursor) {
    clauses.push("(created_at < ? OR (created_at = ? AND id < ?))");
    bindings.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }
  const result = await input.database
    .prepare(
      `SELECT id, name, primary_email, company, status, created_at, updated_at
       FROM clients WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .bind(...bindings, limit + 1)
    .all<ClientRow>();
  const rows = result.results.slice(0, limit);
  const last = rows.at(-1);
  return {
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      primaryEmail: row.primary_email,
      company: row.company,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    nextCursor:
      result.results.length > limit && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

export async function createClient(
  input: ClientCommand & { actorUserId: string; database: D1Database; now?: number },
) {
  const now = input.now ?? Date.now();
  const id = crypto.randomUUID();
  const batch = input.database.batch([
    input.database
      .prepare(
        `INSERT INTO clients (id, workspace_id, name, primary_email, company, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, input.workspaceId, input.name, input.primaryEmail, input.company ?? null, now, now),
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, actor_user_id, actor_type, event_type, metadata_json, created_at)
       SELECT ?, ?, ?, 'AUTHENTICATED', 'CLIENT_CREATED', ?, ? WHERE EXISTS (
         SELECT 1 FROM clients WHERE id = ? AND workspace_id = ?
       )`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        input.actorUserId,
        serializeActivityMetadata({ clientId: id }),
        now,
        id,
        input.workspaceId,
      ),
  ]);
  const results = await conflictOnDuplicate(batch, duplicateClientEmail);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) throw new NotFound();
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
    .first<ClientRow>();
  if (!client) throw new NotFound();
  const projects = await input.database
    .prepare(
      `SELECT id, name, status FROM projects WHERE client_id = ? AND workspace_id = ? ORDER BY created_at DESC`,
    )
    .bind(input.clientId, input.workspaceId)
    .all<{ id: string; name: string; status: ProjectStatus }>();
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
  const result = await conflictOnDuplicate(
    input.database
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
      .run(),
    duplicateClientEmail,
  );
  if (result.meta.changes !== 1) throw new NotFound();
  return getClient(input);
}

export async function listProjects(
  input: CollectionFilters & {
    database: D1Database;
    workspaceId: string;
    clientId?: string;
    cursor?: string;
    limit: number;
    role?: "OWNER" | "CLIENT";
    status?: ProjectStatus;
  },
) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const clauses = ["projects.workspace_id = ?"];
  const bindings: unknown[] = [input.workspaceId];
  if (input.clientId) {
    clauses.push("projects.client_id = ?");
    bindings.push(input.clientId);
  }
  if (input.status) {
    clauses.push("projects.status = ?");
    bindings.push(input.status);
  }
  if (input.search) {
    clauses.push("lower(projects.name) LIKE ? ESCAPE '!'");
    bindings.push(literalSearchPattern(input.search));
  }
  appendCreatedDateFilters("projects.created_at", input, clauses, bindings);
  if (cursor) {
    clauses.push("(projects.created_at < ? OR (projects.created_at = ? AND projects.id < ?))");
    bindings.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }
  const rows = await input.database
    .prepare(
      `WITH page AS (
       SELECT ${projectColumns}, projects.created_at FROM projects WHERE ${clauses.join(" AND ")}
       ORDER BY projects.created_at DESC, projects.id DESC LIMIT ?
       ) SELECT page.*,
       COUNT(milestones.id) AS milestone_total,
       COALESCE(SUM(CASE WHEN milestones.status = 'APPROVED' THEN 1 ELSE 0 END), 0) AS approved_total,
       COALESCE(SUM(CASE WHEN milestones.status = 'READY_FOR_REVIEW' THEN 1 ELSE 0 END), 0) AS review_total
       FROM page LEFT JOIN milestones ON milestones.project_id = page.id
       GROUP BY page.id ORDER BY page.created_at DESC, page.id DESC`,
    )
    .bind(...bindings, input.limit + 1)
    .all<
      ProjectRow & {
        created_at: number;
        milestone_total: number;
        approved_total: number;
        review_total: number;
      }
    >();
  const hasMore = rows.results.length > input.limit;
  const items = rows.results.slice(0, input.limit);
  const last = items.at(-1);
  return {
    items: items.map((row) => {
      const total = Number(row.milestone_total);
      const approved = Number(row.approved_total);
      const review = Number(row.review_total);
      const nextAction = nextActionFor(
        row.status,
        { approved, review, total },
        input.role ?? "OWNER",
      );
      return {
        id: row.id,
        workspaceId: row.workspace_id,
        clientId: row.client_id,
        name: row.name,
        description: row.description,
        status: row.status,
        startDate: row.start_date,
        targetDate: row.target_date,
        previewUrl: row.preview_url,
        deliveryUrl: row.delivery_url,
        completedAt: row.completed_at,
        progress: { approved, total, percent: total ? Math.round((approved / total) * 100) : 0 },
        nextAction,
      };
    }),
    nextCursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

/** The first not-yet-approved milestone of each project, by delivery order. */
async function openMilestonesByProject(database: D1Database, projectIds: string[]) {
  const next = new Map<
    string,
    { dueDate: number | null; id: string; status: MilestoneStatus; title: string }
  >();
  if (!projectIds.length) return next;
  const result = await database
    .prepare(
      `SELECT project_id, id, title, status, due_date FROM milestones
       WHERE project_id IN (${projectIds.map(() => "?").join(", ")}) AND status <> 'APPROVED'
       ORDER BY project_id, position ASC, id ASC`,
    )
    .bind(...projectIds)
    .all<{
      due_date: number | null;
      id: string;
      project_id: string;
      status: MilestoneStatus;
      title: string;
    }>();
  for (const row of result.results) {
    if (!next.has(row.project_id))
      next.set(row.project_id, {
        dueDate: row.due_date,
        id: row.id,
        status: row.status,
        title: row.title,
      });
  }
  return next;
}

export async function listClientProjects(input: {
  cursor?: string;
  database: D1Database;
  limit: number;
  userId: string;
}) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const cursorClause = cursor
    ? "AND (projects.created_at < ? OR (projects.created_at = ? AND projects.id < ?))"
    : "";
  const rows = await input.database
    .prepare(
      `SELECT ${projectColumns}, projects.created_at,
       COUNT(milestones.id) AS milestone_total,
       COALESCE(SUM(CASE WHEN milestones.status = 'APPROVED' THEN 1 ELSE 0 END), 0) AS approved_total,
       COALESCE(SUM(CASE WHEN milestones.status = 'READY_FOR_REVIEW' THEN 1 ELSE 0 END), 0) AS review_total
       FROM projects
       INNER JOIN clients ON clients.id = projects.client_id
       INNER JOIN client_users
         ON client_users.client_id = projects.client_id
        AND client_users.user_id = ?
        AND client_users.revoked_at IS NULL
       INNER JOIN project_members
         ON project_members.project_id = projects.id
        AND project_members.client_id = projects.client_id
        AND project_members.user_id = client_users.user_id
        AND project_members.revoked_at IS NULL
       LEFT JOIN milestones ON milestones.project_id = projects.id
       WHERE clients.status = 'ACTIVE' ${cursorClause}
       GROUP BY projects.id
       ORDER BY projects.created_at DESC, projects.id DESC LIMIT ?`,
    )
    .bind(
      input.userId,
      ...(cursor ? [cursor.createdAt, cursor.createdAt, cursor.id] : []),
      input.limit + 1,
    )
    .all<
      ProjectRow & {
        approved_total: number;
        created_at: number;
        milestone_total: number;
        review_total: number;
      }
    >();
  const hasMore = rows.results.length > input.limit;
  const items = rows.results.slice(0, input.limit);
  const last = items.at(-1);
  const nextMilestones = await openMilestonesByProject(
    input.database,
    items.map((row) => row.id),
  );
  return {
    items: items.map((row) => {
      const total = Number(row.milestone_total);
      const approved = Number(row.approved_total);
      const review = Number(row.review_total);
      return {
        id: row.id,
        workspaceId: row.workspace_id,
        clientId: row.client_id,
        name: row.name,
        description: row.description,
        status: row.status,
        startDate: row.start_date,
        targetDate: row.target_date,
        previewUrl: row.preview_url,
        deliveryUrl: row.delivery_url,
        completedAt: row.completed_at,
        progress: {
          approved,
          total,
          percent: total ? Math.round((approved / total) * 100) : 0,
        },
        nextAction: nextActionFor(row.status, { approved, review, total }, "CLIENT"),
        awaitingReview: review,
        nextMilestone: nextMilestones.get(row.id) ?? null,
      };
    }),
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

function illegalProjectTransition(from: string, to: string) {
  return new Conflict({
    code: "ILLEGAL_PROJECT_TRANSITION",
    message: `This project is ${from.toLowerCase()} and can't move to ${to.toLowerCase()}.`,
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
  const transitionId = crypto.randomUUID();
  if (input.action === "activate") {
    if (row.status !== "DRAFT") throw illegalProjectTransition(row.status, "ACTIVE");
    const results = await input.database.batch([
      input.database
        .prepare(
          "UPDATE projects SET status = 'ACTIVE', start_date = ?, last_transition_id = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'DRAFT'",
        )
        .bind(now, transitionId, now, row.id, row.workspace_id),
      input.database
        .prepare(
          "INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROJECT_ACTIVATED', '{}', ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE' AND last_transition_id = ?)",
        )
        .bind(
          crypto.randomUUID(),
          row.workspace_id,
          row.id,
          input.actorUserId,
          now,
          row.id,
          row.workspace_id,
          transitionId,
        ),
    ]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
      throw new Conflict({
        code: "ILLEGAL_PROJECT_TRANSITION",
        message: "The project changed while this action ran. Refresh and try again.",
      });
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
    const results = await input.database.batch([
      input.database
        .prepare(
          "UPDATE projects SET status = 'DELIVERED', last_transition_id = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM milestones WHERE project_id = projects.id AND status <> 'APPROVED')",
        )
        .bind(transitionId, now, row.id, row.workspace_id),
      input.database
        .prepare(
          "INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROJECT_DELIVERED', '{}', ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ? AND status = 'DELIVERED' AND last_transition_id = ?)",
        )
        .bind(
          crypto.randomUUID(),
          row.workspace_id,
          row.id,
          input.actorUserId,
          now,
          row.id,
          row.workspace_id,
          transitionId,
        ),
    ]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
      throw new Conflict({
        code: "ILLEGAL_PROJECT_TRANSITION",
        message: "The project changed while this action ran. Refresh and try again.",
      });
  } else {
    if (row.status !== "DELIVERED") throw illegalProjectTransition(row.status, "COMPLETED");
    const results = await input.database.batch([
      input.database
        .prepare(
          "UPDATE projects SET status = 'COMPLETED', completed_at = ?, last_transition_id = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND status = 'DELIVERED'",
        )
        .bind(now, transitionId, now, row.id, row.workspace_id),
      input.database
        .prepare(
          "INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROJECT_COMPLETED', '{}', ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ? AND status = 'COMPLETED' AND last_transition_id = ?)",
        )
        .bind(
          crypto.randomUUID(),
          row.workspace_id,
          row.id,
          input.actorUserId,
          now,
          row.id,
          row.workspace_id,
          transitionId,
        ),
    ]);
    if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
      throw new Conflict({
        code: "ILLEGAL_PROJECT_TRANSITION",
        message: "The project changed while this action ran. Refresh and try again.",
      });
  }
  return getProject({
    database: input.database,
    projectId: row.id,
    workspaceId: row.workspace_id,
    role: "OWNER",
  });
}

export async function createMilestone(
  input: MilestoneCommand & {
    actorUserId: string;
    database: D1Database;
    projectId: string;
    now?: number;
  },
) {
  const now = input.now ?? Date.now();
  const id = crypto.randomUUID();
  const batch = input.database.batch([
    input.database
      .prepare(
        `INSERT INTO milestones (id, project_id, title, description, position, due_date, preview_url, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM projects WHERE id = ? AND workspace_id = ? AND status IN ('DRAFT', 'ACTIVE'))`,
      )
      .bind(
        id,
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
      ),
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at)
       SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'MILESTONE_CREATED', ?, ? WHERE EXISTS (
         SELECT 1 FROM milestones WHERE id = ? AND project_id = ?
       )`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        input.projectId,
        input.actorUserId,
        serializeActivityMetadata({ milestoneId: id }),
        now,
        id,
        input.projectId,
      ),
  ]);
  const results = await conflictOnDuplicate(batch, duplicateMilestonePosition);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
    throw new Conflict({
      code: "PROJECT_LOCKED",
      message: "Milestones can only be added while the project is draft or active.",
    });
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
  const result = await conflictOnDuplicate(
    input.database
      .prepare(
        `UPDATE milestones SET title = ?, description = ?, position = ?, due_date = ?, preview_url = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND status IN ('PLANNED', 'IN_PROGRESS', 'CHANGES_REQUESTED')
         AND EXISTS (SELECT 1 FROM projects WHERE projects.id = milestones.project_id AND projects.workspace_id = ?)`,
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
        input.workspaceId,
      )
      .run(),
    duplicateMilestonePosition,
  );
  if (result.meta.changes !== 1)
    throw new Conflict({
      code: "MILESTONE_LOCKED",
      message: "Milestones can't be edited once they are ready for review or approved.",
    });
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

function illegalMilestoneTransition(from: MilestoneStatus, to: MilestoneStatus) {
  return new Conflict({
    code: "ILLEGAL_MILESTONE_TRANSITION",
    message: `This milestone is ${from.replaceAll("_", " ").toLowerCase()} and can't move to ${to.replaceAll("_", " ").toLowerCase()}. Refresh to see its latest status.`,
  });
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
  const project = await loadProject(input.database, input.projectId, input.workspaceId);
  const now = input.now ?? Date.now();
  const current = await input.database
    .prepare("SELECT status FROM milestones WHERE id = ? AND project_id = ?")
    .bind(input.milestoneId, input.projectId)
    .first<{ status: MilestoneStatus }>();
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
  if (project.status !== "ACTIVE")
    throw new Conflict({
      code: "PROJECT_NOT_ACTIVE",
      message: "Activate the project before changing milestone progress.",
    });
  if (!sources.includes(current.status)) throw illegalMilestoneTransition(current.status, target);
  const eventType =
    input.action === "start"
      ? "MILESTONE_STARTED"
      : input.action === "ready"
        ? "MILESTONE_READY_FOR_REVIEW"
        : input.action === "approve"
          ? "MILESTONE_APPROVED"
          : "MILESTONE_CHANGES_REQUESTED";
  const placeholders = sources.map(() => "?").join(", ");
  const transitionId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    input.database
      .prepare(
        `UPDATE milestones SET status = ?, last_transition_id = ?, ready_for_review_at = CASE WHEN ? = 'READY_FOR_REVIEW' THEN ? ELSE ready_for_review_at END, approved_at = CASE WHEN ? = 'APPROVED' THEN ? ELSE approved_at END, updated_at = ? WHERE id = ? AND project_id = ? AND status IN (${placeholders}) AND EXISTS (SELECT 1 FROM projects WHERE id = milestones.project_id AND status = 'ACTIVE')`,
      )
      .bind(
        target,
        transitionId,
        target,
        now,
        target,
        now,
        now,
        input.milestoneId,
        input.projectId,
        ...sources,
      ),
  ];
  if (input.action === "request-changes")
    statements.push(
      input.database
        .prepare(
          `INSERT INTO comments (id, project_id, milestone_id, author_user_id, kind, content, created_at, updated_at) SELECT ?, ?, ?, ?, 'CHANGE_REQUEST', ?, ?, ? WHERE EXISTS (SELECT 1 FROM milestones WHERE id = ? AND project_id = ? AND status = 'CHANGES_REQUESTED' AND last_transition_id = ?)`,
        )
        .bind(
          crypto.randomUUID(),
          input.projectId,
          input.milestoneId,
          input.actorUserId,
          input.content,
          now,
          now,
          input.milestoneId,
          input.projectId,
          transitionId,
        ),
    );
  statements.push(
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', ?, ?, ? WHERE EXISTS (SELECT 1 FROM milestones WHERE id = ? AND project_id = ? AND status = ? AND last_transition_id = ?)`,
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
        transitionId,
      ),
  );
  const results = await input.database.batch(statements);
  if (
    results[0]?.meta.changes !== 1 ||
    (input.action === "request-changes" && results[1]?.meta.changes !== 1) ||
    results.at(-1)?.meta.changes !== 1
  )
    throw illegalMilestoneTransition(current.status, target);
  return listMilestones({ database: input.database, projectId: input.projectId });
}

export async function listComments(input: {
  database: D1Database;
  projectId: string;
  workspaceId?: string;
}) {
  if (input.workspaceId) await loadProject(input.database, input.projectId, input.workspaceId);
  // Deleted comments never select their stored text.
  const rows = await input.database
    .prepare(
      `SELECT comments.id, comments.milestone_id, comments.parent_id, comments.kind,
              CASE WHEN comments.deleted_at IS NULL THEN comments.content END AS content,
              comments.created_at, comments.edited_at, comments.deleted_at,
              comments.author_user_id, users.name AS author_name,
              CASE WHEN workspace_members.user_id IS NULL THEN 'CLIENT' ELSE 'OWNER' END AS author_role
       FROM comments
       INNER JOIN users ON users.id = comments.author_user_id
       INNER JOIN projects ON projects.id = comments.project_id
       LEFT JOIN workspace_members ON workspace_members.workspace_id = projects.workspace_id
         AND workspace_members.user_id = comments.author_user_id
       WHERE comments.project_id = ?
       ORDER BY comments.created_at DESC, comments.id DESC LIMIT 100`,
    )
    .bind(input.projectId)
    .all<CommentRow>();
  // Show the latest 100 comments, oldest first.
  return rows.results.reverse().map((row) => ({
    id: row.id,
    milestoneId: row.milestone_id,
    parentId: row.parent_id,
    kind: row.kind,
    content: row.content ?? "",
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deletedAt: row.deleted_at,
    authorName: row.author_name,
    authorRole: row.author_role,
    authorUserId: row.author_user_id,
  }));
}

async function validateCommentParent(
  database: D1Database,
  projectId: string,
  parentId: string | undefined,
) {
  if (!parentId) return;
  const parent = await database
    .prepare("SELECT parent_id, deleted_at FROM comments WHERE id = ? AND project_id = ?")
    .bind(parentId, projectId)
    .first<{ deleted_at: number | null; parent_id: string | null }>();
  if (!parent || parent.deleted_at !== null || parent.parent_id !== null)
    throw new ValidationError({
      code: "INVALID_PARENT",
      message: "Replies can only be added to an existing top-level comment.",
    });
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
  await validateCommentParent(input.database, input.projectId, input.parentId);
  const now = input.now ?? Date.now();
  const commentId = crypto.randomUUID();
  const results = await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO comments (id, project_id, milestone_id, parent_id, author_user_id, kind, content, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (? IS NULL OR EXISTS (SELECT 1 FROM milestones WHERE id = ? AND project_id = ?))
           AND (? IS NULL OR EXISTS (SELECT 1 FROM comments WHERE id = ? AND project_id = ? AND parent_id IS NULL AND deleted_at IS NULL))`,
      )
      .bind(
        commentId,
        input.projectId,
        input.milestoneId ?? null,
        input.parentId ?? null,
        input.actorUserId,
        input.kind,
        input.content,
        now,
        now,
        input.milestoneId ?? null,
        input.milestoneId ?? null,
        input.projectId,
        input.parentId ?? null,
        input.parentId ?? null,
        input.projectId,
      ),
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, project_id, actor_user_id, actor_type, event_type, metadata_json, created_at) SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'COMMENT_CREATED', '{}', ? WHERE EXISTS (SELECT 1 FROM comments WHERE id = ? AND project_id = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        input.projectId,
        input.actorUserId,
        now,
        commentId,
        input.projectId,
      ),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) throw new NotFound();
  return {
    commentId,
    comments: await listComments({ database: input.database, projectId: input.projectId }),
  };
}

type CommentMutationInput = {
  actorUserId: string;
  commentId: string;
  database: D1Database;
  projectId: string;
  workspaceId: string;
  now?: number;
};

export async function updateComment(input: CommentMutationInput & { content: string }) {
  await loadProject(input.database, input.projectId, input.workspaceId);
  const now = input.now ?? Date.now();
  const result = await input.database
    .prepare(
      `UPDATE comments SET content = ?, edited_at = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND author_user_id = ? AND deleted_at IS NULL AND kind = 'GENERAL'`,
    )
    .bind(input.content, now, now, input.commentId, input.projectId, input.actorUserId)
    .run();
  if (result.meta.changes !== 1) throw new NotFound();
  return listComments({ database: input.database, projectId: input.projectId });
}

export async function deleteComment(input: CommentMutationInput) {
  await loadProject(input.database, input.projectId, input.workspaceId);
  const now = input.now ?? Date.now();
  const result = await input.database
    .prepare(
      `UPDATE comments SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND author_user_id = ? AND deleted_at IS NULL AND kind = 'GENERAL'`,
    )
    .bind(now, now, input.commentId, input.projectId, input.actorUserId)
    .run();
  if (result.meta.changes !== 1) throw new NotFound();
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
  const eventPlaceholders = projectActivityEventTypes.map(() => "?").join(", ");
  const result = await input.database
    .prepare(
      `SELECT activity_events.id, activity_events.event_type, activity_events.created_at,
       milestones.id AS milestone_id, milestones.title AS milestone_title,
       files.id AS file_id, files.original_name AS file_original_name, files.content_type AS file_content_type, files.size AS file_size
       FROM activity_events
       LEFT JOIN milestones
         ON milestones.project_id = activity_events.project_id
        AND milestones.id = json_extract(activity_events.metadata_json, '$.milestoneId')
       LEFT JOIN files ON files.project_id = activity_events.project_id
        AND files.id = json_extract(activity_events.metadata_json, '$.fileId')
       WHERE activity_events.project_id = ?
         AND activity_events.event_type IN (${eventPlaceholders})
         ${cursor ? "AND (activity_events.created_at < ? OR (activity_events.created_at = ? AND activity_events.id < ?))" : ""}
       ORDER BY activity_events.created_at DESC, activity_events.id DESC LIMIT ?`,
    )
    .bind(
      input.projectId,
      ...projectActivityEventTypes,
      ...(cursor ? [cursor.createdAt, cursor.createdAt, cursor.id] : []),
      input.limit + 1,
    )
    .all<{
      created_at: number;
      event_type: ProjectActivityEventType;
      id: string;
      milestone_id: string | null;
      milestone_title: string | null;
      file_id: string | null;
      file_original_name: string | null;
      file_content_type: string | null;
      file_size: number | null;
    }>();
  const rows = result.results.slice(0, input.limit);
  const last = rows.at(-1);
  return {
    items: rows.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      createdAt: row.created_at,
      milestone:
        row.milestone_id && row.milestone_title
          ? { id: row.milestone_id, title: row.milestone_title }
          : null,
      file:
        row.file_id && row.file_original_name && row.file_content_type && row.file_size !== null
          ? {
              id: row.file_id,
              originalName: row.file_original_name,
              contentType: row.file_content_type,
              size: row.file_size,
            }
          : null,
    })),
    nextCursor:
      result.results.length > input.limit && last ? encodeCursor(last.created_at, last.id) : null,
  };
}
