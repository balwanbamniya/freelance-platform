import type { LeadStatus } from "@clientflow/validators";
import { Conflict, InternalError, NotFound, ValidationError } from "../lib/errors";
import { serializeActivityMetadata } from "./inquiry.service";

const transitions: Record<LeadStatus, readonly LeadStatus[]> = {
  INQUIRY: ["QUALIFIED", "DISQUALIFIED", "LOST"],
  QUALIFIED: ["DISCOVERY", "LOST"],
  DISCOVERY: ["LOST"],
  PROPOSAL_SENT: [],
  DECLINED: [],
  DISQUALIFIED: [],
  LOST: [],
};

const eventByStatus = {
  QUALIFIED: "LEAD_QUALIFIED",
  DISCOVERY: "LEAD_DISCOVERY_STARTED",
  DISQUALIFIED: "LEAD_DISQUALIFIED",
  LOST: "LEAD_LOST",
} as const;

type LeadRow = {
  budget_range: string;
  company: string | null;
  contact_email: string;
  contact_name: string;
  created_at: number;
  design_readiness: string;
  existing_url: string | null;
  id: string;
  integrations_json: string;
  project_summary: string;
  project_type: string;
  reference_urls_json: string;
  requirements_json: string;
  requires_authentication: number;
  requires_payments: number;
  score_complexity: "LOW" | "MEDIUM" | "HIGH";
  score_engagement: "2-3 weeks" | "4-6 weeks" | "discovery required";
  score_points: number;
  score_reasons_json: string;
  status: LeadStatus;
  timeline: string;
  updated_at: number;
};

type ActivityRow = {
  actor_type: "PUBLIC" | "AUTHENTICATED" | "SYSTEM";
  created_at: number;
  event_type: string;
  id: string;
  metadata_json: string;
};

function parseArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((entry) => typeof entry === "string")) return parsed;
  } catch {}
  throw new InternalError();
}

function encodeCursor(createdAt: number, id: string) {
  return btoa(JSON.stringify([createdAt, id]))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeCursor(cursor: string) {
  try {
    const normalized = cursor.replaceAll("-", "+").replaceAll("_", "/");
    const parsed: unknown = JSON.parse(
      atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")),
    );
    if (
      Array.isArray(parsed) &&
      Number.isSafeInteger(parsed[0]) &&
      typeof parsed[1] === "string" &&
      parsed[1].length > 0
    ) {
      return { createdAt: parsed[0] as number, id: parsed[1] };
    }
  } catch {}
  throw new ValidationError({
    code: "INVALID_CURSOR",
    message: "The pagination cursor is invalid.",
  });
}

function summary(row: LeadRow) {
  return {
    id: row.id,
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    company: row.company,
    projectType: row.project_type,
    budgetRange: row.budget_range,
    timeline: row.timeline,
    score: {
      points: row.score_points,
      complexity: row.score_complexity,
      suggestedEngagement: row.score_engagement,
    },
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const leadColumns = `id, contact_name, contact_email, company, project_type, project_summary,
 requirements_json, integrations_json, design_readiness, requires_authentication, requires_payments,
 budget_range, timeline, existing_url, reference_urls_json, score_points, score_complexity,
 score_engagement, score_reasons_json, status, created_at, updated_at`;

export async function listLeads(input: {
  database: D1Database;
  workspaceId: string;
  limit: number;
  cursor?: string;
}) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const statement = input.database.prepare(
    `SELECT ${leadColumns} FROM inquiries WHERE workspace_id = ?
     ${cursor ? "AND (created_at < ? OR (created_at = ? AND id < ?))" : ""}
     ORDER BY created_at DESC, id DESC LIMIT ?`,
  );
  const result = cursor
    ? await statement
        .bind(input.workspaceId, cursor.createdAt, cursor.createdAt, cursor.id, input.limit + 1)
        .all<LeadRow>()
    : await statement.bind(input.workspaceId, input.limit + 1).all<LeadRow>();
  const hasMore = result.results.length > input.limit;
  const rows = result.results.slice(0, input.limit);
  const last = rows.at(-1);
  return {
    items: rows.map(summary),
    nextCursor: hasMore && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

export async function getLead(input: {
  database: D1Database;
  workspaceId: string;
  leadId: string;
}) {
  const row = await input.database
    .prepare(`SELECT ${leadColumns} FROM inquiries WHERE id = ? AND workspace_id = ? LIMIT 1`)
    .bind(input.leadId, input.workspaceId)
    .first<LeadRow>();
  if (!row) throw new NotFound();
  const events = await input.database
    .prepare(
      `SELECT id, actor_type, event_type, metadata_json, created_at FROM activity_events
     WHERE inquiry_id = ? AND workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT 50`,
    )
    .bind(input.leadId, input.workspaceId)
    .all<ActivityRow>();
  return {
    ...summary(row),
    brief: {
      projectSummary: row.project_summary,
      requirements: parseArray(row.requirements_json),
      integrations: parseArray(row.integrations_json),
      designReadiness: row.design_readiness,
      requiresAuthentication: Boolean(row.requires_authentication),
      requiresPayments: Boolean(row.requires_payments),
      existingUrl: row.existing_url,
      referenceUrls: parseArray(row.reference_urls_json),
    },
    score: { ...summary(row).score, reasons: parseArray(row.score_reasons_json) },
    allowedNextStatuses: transitions[row.status],
    activity: events.results.map((event) => ({
      id: event.id,
      actorType: event.actor_type,
      eventType: event.event_type,
      metadata: JSON.parse(event.metadata_json) as Record<string, unknown>,
      createdAt: event.created_at,
    })),
  };
}

export async function transitionLead(input: {
  actorUserId: string;
  database: D1Database;
  generateId?: () => string;
  leadId: string;
  now?: number;
  targetStatus: LeadStatus;
  workspaceId: string;
}) {
  const current = await input.database
    .prepare("SELECT status FROM inquiries WHERE id = ? AND workspace_id = ? LIMIT 1")
    .bind(input.leadId, input.workspaceId)
    .first<{ status: LeadStatus }>();
  if (!current) throw new NotFound();
  if (!transitions[current.status].includes(input.targetStatus))
    throw new Conflict({
      code: "ILLEGAL_LEAD_TRANSITION",
      message: "This lead can no longer make that transition.",
    });
  const eventType = eventByStatus[input.targetStatus as keyof typeof eventByStatus];
  if (!eventType)
    throw new Conflict({
      code: "ILLEGAL_LEAD_TRANSITION",
      message: "This lead transition is not available.",
    });
  const allowedSources = Object.entries(transitions)
    .filter(([, targets]) => targets.includes(input.targetStatus))
    .map(([status]) => status);
  const placeholders = allowedSources.map(() => "?").join(", ");
  const now = input.now ?? Date.now();
  const results = await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO activity_events (id, workspace_id, inquiry_id, actor_user_id, actor_type, event_type, metadata_json, created_at)
       SELECT ?, workspace_id, id, ?, 'AUTHENTICATED', ?, ?, ? FROM inquiries
       WHERE id = ? AND workspace_id = ? AND status IN (${placeholders})`,
      )
      .bind(
        input.generateId?.() ?? crypto.randomUUID(),
        input.actorUserId,
        eventType,
        serializeActivityMetadata({ fromStatus: current.status, toStatus: input.targetStatus }),
        now,
        input.leadId,
        input.workspaceId,
        ...allowedSources,
      ),
    input.database
      .prepare(
        `UPDATE inquiries SET status = ?, updated_at = ? WHERE id = ? AND workspace_id = ? AND status IN (${placeholders})`,
      )
      .bind(input.targetStatus, now, input.leadId, input.workspaceId, ...allowedSources),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
    throw new Conflict({
      code: "ILLEGAL_LEAD_TRANSITION",
      message: "This lead changed before the request completed.",
    });
  return getLead(input);
}
