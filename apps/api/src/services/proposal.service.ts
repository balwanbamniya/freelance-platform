import type { ProposalCreateCommand, ProposalUpdateCommand } from "@clientflow/validators";
import { Conflict, InternalError, NotFound, ValidationError } from "../lib/errors";

type ProposalRow = {
  accepted_at: number | null;
  amount_minor: number;
  assumptions_json: string;
  contact_email: string;
  contact_name: string;
  converted_project_id: string | null;
  created_at: number;
  currency: string;
  deliverables_json: string;
  id: string;
  inquiry_id: string;
  revision_number: number;
  revision_of_id: string | null;
  revision_terms: string;
  revoked_at: number | null;
  scope: string;
  sent_at: number | null;
  status: string;
  support_terms: string;
  timeline: string;
  title: string;
  updated_at: number;
  valid_until: number;
};

type ProposalMilestoneRow = {
  description: string | null;
  due_date: number | null;
  id: string;
  position: number;
  title: string;
};

const selectColumns = `proposals.id, proposals.workspace_id, proposals.inquiry_id, proposals.revision_of_id,
 proposals.revision_number, proposals.status, proposals.title, proposals.scope, proposals.deliverables_json,
 proposals.assumptions_json, proposals.timeline, proposals.amount_minor, proposals.currency,
 proposals.revision_terms, proposals.support_terms, proposals.valid_until, proposals.sent_at,
 proposals.accepted_at, proposals.revoked_at, proposals.converted_project_id, proposals.created_at,
 proposals.updated_at, inquiries.contact_name, inquiries.contact_email`;

function parseStringArray(value: string) {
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
    const parsed: unknown = JSON.parse(
      atob(
        cursor
          .replaceAll("-", "+")
          .replaceAll("_", "/")
          .padEnd(Math.ceil(cursor.length / 4) * 4, "="),
      ),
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

function summary(row: ProposalRow) {
  return {
    id: row.id,
    inquiryId: row.inquiry_id,
    revisionNumber: row.revision_number,
    status: row.status,
    title: row.title,
    amountMinor: row.amount_minor,
    currency: row.currency,
    validUntil: row.valid_until,
    lead: { contactName: row.contact_name, contactEmail: row.contact_email },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function detail(row: ProposalRow, milestones: ProposalMilestoneRow[]) {
  return {
    ...summary(row),
    revisionOfId: row.revision_of_id,
    scope: row.scope,
    deliverables: parseStringArray(row.deliverables_json),
    assumptions: parseStringArray(row.assumptions_json),
    timeline: row.timeline,
    revisionTerms: row.revision_terms,
    supportTerms: row.support_terms,
    sentAt: row.sent_at,
    acceptedAt: row.accepted_at,
    revokedAt: row.revoked_at,
    convertedProjectId: row.converted_project_id,
    milestones: milestones.map((milestone) => ({
      id: milestone.id,
      title: milestone.title,
      description: milestone.description,
      position: milestone.position,
      dueDate: milestone.due_date,
    })),
  };
}

async function loadProposal(database: D1Database, workspaceId: string, proposalId: string) {
  const row = await database
    .prepare(
      `SELECT ${selectColumns} FROM proposals
       INNER JOIN inquiries ON inquiries.id = proposals.inquiry_id
        AND inquiries.workspace_id = proposals.workspace_id
       WHERE proposals.id = ? AND proposals.workspace_id = ? LIMIT 1`,
    )
    .bind(proposalId, workspaceId)
    .first<ProposalRow>();
  if (!row) throw new NotFound();
  return row;
}

async function milestonesFor(database: D1Database, proposalId: string) {
  const rows = await database
    .prepare(
      `SELECT id, title, description, position, due_date FROM proposal_milestones
       WHERE proposal_id = ? ORDER BY position ASC, id ASC`,
    )
    .bind(proposalId)
    .all<ProposalMilestoneRow>();
  return rows.results;
}

function validateValidity(validUntil: number, now: number) {
  if (validUntil <= now) {
    throw new ValidationError({
      code: "INVALID_PROPOSAL_VALIDITY",
      message: "Proposal validity must be in the future.",
    });
  }
}

function milestoneStatements(
  database: D1Database,
  proposalId: string,
  milestones: ProposalCreateCommand["milestones"],
  now: number,
) {
  return milestones.map((milestone) =>
    database
      .prepare(
        `INSERT INTO proposal_milestones
         (id, proposal_id, title, description, position, due_date, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
           SELECT 1 FROM proposals WHERE id = ? AND status = 'DRAFT'
         )`,
      )
      .bind(
        crypto.randomUUID(),
        proposalId,
        milestone.title,
        milestone.description ?? null,
        milestone.position,
        milestone.dueDate ?? null,
        now,
        now,
        proposalId,
      ),
  );
}

export async function listProposals(input: {
  cursor?: string;
  database: D1Database;
  limit: number;
  workspaceId: string;
}) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const result = cursor
    ? await input.database
        .prepare(
          `SELECT ${selectColumns} FROM proposals
           INNER JOIN inquiries ON inquiries.id = proposals.inquiry_id
            AND inquiries.workspace_id = proposals.workspace_id
           WHERE proposals.workspace_id = ?
             AND (proposals.created_at < ? OR (proposals.created_at = ? AND proposals.id < ?))
           ORDER BY proposals.created_at DESC, proposals.id DESC LIMIT ?`,
        )
        .bind(input.workspaceId, cursor.createdAt, cursor.createdAt, cursor.id, input.limit + 1)
        .all<ProposalRow>()
    : await input.database
        .prepare(
          `SELECT ${selectColumns} FROM proposals
           INNER JOIN inquiries ON inquiries.id = proposals.inquiry_id
            AND inquiries.workspace_id = proposals.workspace_id
           WHERE proposals.workspace_id = ? ORDER BY proposals.created_at DESC, proposals.id DESC LIMIT ?`,
        )
        .bind(input.workspaceId, input.limit + 1)
        .all<ProposalRow>();
  const rows = result.results.slice(0, input.limit);
  const last = rows.at(-1);
  return {
    items: rows.map(summary),
    nextCursor:
      result.results.length > input.limit && last ? encodeCursor(last.created_at, last.id) : null,
  };
}

export async function getProposal(input: {
  database: D1Database;
  proposalId: string;
  workspaceId: string;
}) {
  const row = await loadProposal(input.database, input.workspaceId, input.proposalId);
  return detail(row, await milestonesFor(input.database, input.proposalId));
}

export async function createProposal(
  input: ProposalCreateCommand & { database: D1Database; now?: number },
) {
  const now = input.now ?? Date.now();
  validateValidity(input.validUntil, now);
  const id = crypto.randomUUID();
  const insert = input.database
    .prepare(
      `INSERT INTO proposals
       (id, workspace_id, inquiry_id, revision_number, status, title, scope, deliverables_json,
        assumptions_json, timeline, amount_minor, currency, revision_terms, support_terms, valid_until,
        created_at, updated_at)
       SELECT ?, ?, id, 1, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM inquiries
       WHERE id = ? AND workspace_id = ? AND status IN ('QUALIFIED', 'DISCOVERY')`,
    )
    .bind(
      id,
      input.workspaceId,
      input.title,
      input.scope,
      JSON.stringify(input.deliverables),
      JSON.stringify(input.assumptions),
      input.timeline,
      input.amountMinor,
      input.currency,
      input.revisionTerms,
      input.supportTerms,
      input.validUntil,
      now,
      now,
      input.inquiryId,
      input.workspaceId,
    );
  const results = await input.database.batch([
    insert,
    ...milestoneStatements(input.database, id, input.milestones, now),
  ]);
  if (results.some((result) => result.meta.changes !== 1)) {
    throw new Conflict({
      code: "INELIGIBLE_PROPOSAL_LEAD",
      message:
        "A proposal can only be created for a qualified or discovery lead in this workspace.",
    });
  }
  return getProposal({ database: input.database, proposalId: id, workspaceId: input.workspaceId });
}

export async function updateProposal(
  input: ProposalUpdateCommand & { database: D1Database; now?: number; proposalId: string },
) {
  const now = input.now ?? Date.now();
  validateValidity(input.validUntil, now);
  const current = await loadProposal(input.database, input.workspaceId, input.proposalId);
  if (current.status !== "DRAFT") {
    throw new Conflict({
      code: "IMMUTABLE_PROPOSAL",
      message: "Only draft proposals can be edited.",
    });
  }
  const update = input.database
    .prepare(
      `UPDATE proposals SET title = ?, scope = ?, deliverables_json = ?, assumptions_json = ?, timeline = ?,
       amount_minor = ?, currency = ?, revision_terms = ?, support_terms = ?, valid_until = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ? AND status = 'DRAFT'`,
    )
    .bind(
      input.title,
      input.scope,
      JSON.stringify(input.deliverables),
      JSON.stringify(input.assumptions),
      input.timeline,
      input.amountMinor,
      input.currency,
      input.revisionTerms,
      input.supportTerms,
      input.validUntil,
      now,
      input.proposalId,
      input.workspaceId,
    );
  const deleteMilestones = input.database
    .prepare(
      `DELETE FROM proposal_milestones WHERE proposal_id = ? AND EXISTS (
        SELECT 1 FROM proposals WHERE id = ? AND workspace_id = ? AND status = 'DRAFT'
      )`,
    )
    .bind(input.proposalId, input.proposalId, input.workspaceId);
  const results = await input.database.batch([
    update,
    deleteMilestones,
    ...milestoneStatements(input.database, input.proposalId, input.milestones, now),
  ]);
  if (
    results[0]?.meta.changes !== 1 ||
    results.some((result, index) => index > 1 && result.meta.changes !== 1)
  ) {
    throw new Conflict({
      code: "IMMUTABLE_PROPOSAL",
      message: "Only draft proposals can be edited.",
    });
  }
  return getProposal({
    database: input.database,
    proposalId: input.proposalId,
    workspaceId: input.workspaceId,
  });
}
