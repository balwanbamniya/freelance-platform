import type { ProposalCreateCommand, ProposalUpdateCommand } from "@clientflow/validators";
import { decodeCursor, encodeCursor } from "../lib/cursor";
import { Conflict, InternalError, NotFound, ValidationError } from "../lib/errors";
import { issueMagicLink } from "./auth.service";
import type { EmailService } from "./email.service";
import { serializeActivityMetadata } from "./inquiry.service";
import {
  appendCreatedDateFilters,
  type CollectionFilters,
  literalSearchPattern,
} from "./owner-collection";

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
  public_token_hash: string | null;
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
  workspace_id: string;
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
 proposals.public_token_hash, proposals.accepted_at, proposals.revoked_at, proposals.converted_project_id, proposals.created_at,
 proposals.updated_at, inquiries.contact_name, inquiries.contact_email`;

function parseStringArray(value: string) {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((entry) => typeof entry === "string")) return parsed;
  } catch {}
  throw new InternalError();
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

export async function listProposals(
  input: CollectionFilters & {
    cursor?: string;
    database: D1Database;
    limit: number;
    workspaceId: string;
    status?: string;
  },
) {
  const cursor = input.cursor ? decodeCursor(input.cursor) : undefined;
  const clauses = ["proposals.workspace_id = ?"];
  const bindings: unknown[] = [input.workspaceId];
  if (input.status) {
    clauses.push("proposals.status = ?");
    bindings.push(input.status);
  }
  if (input.search) {
    clauses.push(
      "(lower(proposals.title) LIKE ? ESCAPE '!' OR lower(inquiries.contact_name) LIKE ? ESCAPE '!' OR lower(inquiries.company) LIKE ? ESCAPE '!')",
    );
    const pattern = literalSearchPattern(input.search);
    bindings.push(pattern, pattern, pattern);
  }
  appendCreatedDateFilters("proposals.created_at", input, clauses, bindings);
  if (cursor) {
    clauses.push("(proposals.created_at < ? OR (proposals.created_at = ? AND proposals.id < ?))");
    bindings.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }
  const result = await input.database
    .prepare(
      `SELECT ${selectColumns} FROM proposals
     INNER JOIN inquiries ON inquiries.id = proposals.inquiry_id
      AND inquiries.workspace_id = proposals.workspace_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY proposals.created_at DESC, proposals.id DESC LIMIT ?`,
    )
    .bind(...bindings, input.limit + 1)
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
       SELECT ?, ?, id, (
         SELECT COALESCE(MAX(revision_number), 0) + 1 FROM proposals
         WHERE workspace_id = inquiries.workspace_id AND inquiry_id = inquiries.id
       ), 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM inquiries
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

export function generateProposalToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export async function hashProposalToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Delivery = {
  proposal: Awaited<ReturnType<typeof getProposal>>;
  recipient: string;
  token: string;
};

function proposalUnavailable(): never {
  throw new NotFound({ code: "PROPOSAL_UNAVAILABLE", message: "This proposal is unavailable." });
}

async function deliverableProposal(database: D1Database, workspaceId: string, proposalId: string) {
  const row = await loadProposal(database, workspaceId, proposalId);
  return row;
}

export async function sendProposal(input: {
  actorUserId: string;
  database: D1Database;
  now?: number;
  proposalId: string;
  workspaceId: string;
}): Promise<Delivery> {
  const now = input.now ?? Date.now();
  const current = await deliverableProposal(input.database, input.workspaceId, input.proposalId);
  if (current.status !== "DRAFT" || current.valid_until <= now) {
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "Only valid drafts can be sent.",
    });
  }
  const token = generateProposalToken();
  const hash = await hashProposalToken(token);
  const statements: D1PreparedStatement[] = [
    input.database
      .prepare(
        `UPDATE proposals SET status='SENT', public_token_hash=?, sent_at=?, updated_at=?
       WHERE id=? AND workspace_id=? AND status='DRAFT' AND valid_until > ?`,
      )
      .bind(hash, now, now, input.proposalId, input.workspaceId, now),
    input.database
      .prepare(
        `UPDATE inquiries SET status='PROPOSAL_SENT', updated_at=? WHERE id=? AND workspace_id=?
       AND status IN ('QUALIFIED','DISCOVERY','PROPOSAL_SENT')`,
      )
      .bind(now, current.inquiry_id, input.workspaceId),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_user_id,actor_type,event_type,metadata_json,created_at)
       SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROPOSAL_SENT', '{}', ?
       WHERE EXISTS (SELECT 1 FROM proposals WHERE id=? AND workspace_id=? AND status='SENT')`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        current.inquiry_id,
        input.actorUserId,
        now,
        input.proposalId,
        input.workspaceId,
      ),
  ];
  // One live proposal per lead: the winning send supersedes every other sent revision.
  statements.push(
    input.database
      .prepare(
        `UPDATE proposals SET status='REVOKED', revoked_at=?, updated_at=?
       WHERE workspace_id=? AND inquiry_id=? AND id<>? AND status IN ('SENT','CHANGES_REQUESTED')
         AND EXISTS (SELECT 1 FROM proposals WHERE id=? AND status='SENT' AND public_token_hash=?)`,
      )
      .bind(
        now,
        now,
        input.workspaceId,
        current.inquiry_id,
        input.proposalId,
        input.proposalId,
        hash,
      ),
  );
  const result = await input.database.batch(statements);
  if (
    result[0]?.meta.changes !== 1 ||
    result[1]?.meta.changes !== 1 ||
    result[2]?.meta.changes !== 1
  ) {
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "The proposal changed before it could be sent.",
    });
  }
  return {
    proposal: await getProposal({
      database: input.database,
      proposalId: input.proposalId,
      workspaceId: input.workspaceId,
    }),
    recipient: current.contact_email,
    token,
  };
}

export async function resendProposal(input: {
  actorUserId: string;
  database: D1Database;
  now?: number;
  proposalId: string;
  workspaceId: string;
}): Promise<Delivery> {
  const now = input.now ?? Date.now();
  const current = await deliverableProposal(input.database, input.workspaceId, input.proposalId);
  if (current.status !== "SENT" || current.valid_until <= now) {
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "Only active sent proposals can be resent.",
    });
  }
  const token = generateProposalToken();
  const hash = await hashProposalToken(token);
  const result = await input.database.batch([
    input.database
      .prepare(
        `UPDATE proposals SET public_token_hash=?, sent_at=?, updated_at=? WHERE id=? AND workspace_id=? AND status='SENT' AND valid_until > ?`,
      )
      .bind(hash, now, now, input.proposalId, input.workspaceId, now),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_user_id,actor_type,event_type,metadata_json,created_at) VALUES (?, ?, ?, ?, 'AUTHENTICATED', 'PROPOSAL_SENT', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        current.inquiry_id,
        input.actorUserId,
        serializeActivityMetadata({ resend: true }),
        now,
      ),
  ]);
  if (result.some((entry) => entry.meta.changes !== 1))
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "The proposal changed before it could be resent.",
    });
  return {
    proposal: await getProposal({
      database: input.database,
      proposalId: input.proposalId,
      workspaceId: input.workspaceId,
    }),
    recipient: current.contact_email,
    token,
  };
}

export async function revokeProposal(input: {
  actorUserId: string;
  database: D1Database;
  now?: number;
  proposalId: string;
  workspaceId: string;
}) {
  const now = input.now ?? Date.now();
  const current = await loadProposal(input.database, input.workspaceId, input.proposalId);
  const results = await input.database.batch([
    input.database
      .prepare(
        `UPDATE proposals SET status='REVOKED', revoked_at=?, updated_at=? WHERE id=? AND workspace_id=? AND status IN ('SENT','CHANGES_REQUESTED')`,
      )
      .bind(now, now, input.proposalId, input.workspaceId),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_user_id,actor_type,event_type,metadata_json,created_at)
       SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROPOSAL_REVOKED', ?, ? WHERE EXISTS (
         SELECT 1 FROM proposals WHERE id=? AND workspace_id=? AND status='REVOKED' AND revoked_at=?
       )`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        current.inquiry_id,
        input.actorUserId,
        serializeActivityMetadata({ proposalId: input.proposalId }),
        now,
        input.proposalId,
        input.workspaceId,
        now,
      ),
    input.database
      .prepare(
        `UPDATE inquiries SET status='DISCOVERY', updated_at=?
       WHERE id=? AND workspace_id=? AND status='PROPOSAL_SENT'
         AND NOT EXISTS (SELECT 1 FROM proposals WHERE inquiry_id=? AND workspace_id=? AND status='SENT')`,
      )
      .bind(now, current.inquiry_id, input.workspaceId, current.inquiry_id, input.workspaceId),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1)
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "Only active proposals can be revoked.",
    });
  return getProposal({
    database: input.database,
    proposalId: input.proposalId,
    workspaceId: input.workspaceId,
  });
}

export async function reissueProposal(input: {
  actorUserId: string;
  database: D1Database;
  now?: number;
  proposalId: string;
  workspaceId: string;
}) {
  const current = await deliverableProposal(input.database, input.workspaceId, input.proposalId);
  if (!["SENT", "CHANGES_REQUESTED"].includes(current.status))
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "Only sent or changed proposals can be reissued.",
    });
  const now = input.now ?? Date.now();
  const id = crypto.randomUUID();
  const milestones = await milestonesFor(input.database, input.proposalId);
  const result = await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO proposals (id,workspace_id,inquiry_id,revision_of_id,revision_number,status,title,scope,deliverables_json,assumptions_json,timeline,amount_minor,currency,revision_terms,support_terms,valid_until,created_at,updated_at)
         SELECT ?1,?2,?3,?4,COALESCE(MAX(revision_number),0)+1,'DRAFT',?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16
         FROM proposals WHERE workspace_id=?2 AND inquiry_id=?3`,
      )
      .bind(
        id,
        input.workspaceId,
        current.inquiry_id,
        input.proposalId,
        current.title,
        current.scope,
        current.deliverables_json,
        current.assumptions_json,
        current.timeline,
        current.amount_minor,
        current.currency,
        current.revision_terms,
        current.support_terms,
        current.valid_until,
        now,
        now,
      ),
    ...milestones.map((milestone) =>
      input.database
        .prepare(
          `INSERT INTO proposal_milestones (id,proposal_id,title,description,position,due_date,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`,
        )
        .bind(
          crypto.randomUUID(),
          id,
          milestone.title,
          milestone.description,
          milestone.position,
          milestone.due_date,
          now,
          now,
        ),
    ),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_user_id,actor_type,event_type,metadata_json,created_at)
       SELECT ?, ?, ?, ?, 'AUTHENTICATED', 'PROPOSAL_REISSUED', ?, ? WHERE EXISTS (
         SELECT 1 FROM proposals WHERE id=? AND workspace_id=? AND status='DRAFT'
       )`,
      )
      .bind(
        crypto.randomUUID(),
        input.workspaceId,
        current.inquiry_id,
        input.actorUserId,
        serializeActivityMetadata({ proposalId: id }),
        now,
        id,
        input.workspaceId,
      ),
  ]);
  if (result.some((entry) => entry.meta.changes !== 1))
    throw new Conflict({
      code: "ILLEGAL_PROPOSAL_TRANSITION",
      message: "The proposal changed before it could be reissued.",
    });
  return getProposal({ database: input.database, proposalId: id, workspaceId: input.workspaceId });
}

type PublicRow = ProposalRow;
async function publicProposal(database: D1Database, token: string) {
  const hash = await hashProposalToken(token);
  const row = await database
    .prepare(
      `SELECT ${selectColumns} FROM proposals INNER JOIN inquiries ON inquiries.id=proposals.inquiry_id AND inquiries.workspace_id=proposals.workspace_id WHERE proposals.public_token_hash=? LIMIT 1`,
    )
    .bind(hash)
    .first<PublicRow>();
  return { hash, row };
}

function publicDetail(row: PublicRow, milestones: ProposalMilestoneRow[]) {
  return {
    state: "ACTIVE" as const,
    title: row.title,
    scope: row.scope,
    deliverables: parseStringArray(row.deliverables_json),
    assumptions: parseStringArray(row.assumptions_json),
    timeline: row.timeline,
    amountMinor: row.amount_minor,
    currency: row.currency,
    revisionTerms: row.revision_terms,
    supportTerms: row.support_terms,
    validUntil: row.valid_until,
    milestones: milestones.map(({ title, description, position, due_date }) => ({
      title,
      description,
      position,
      dueDate: due_date,
    })),
  };
}

export async function getPublicProposal(input: {
  database: D1Database;
  now?: number;
  token: string;
}) {
  const { row } = await publicProposal(input.database, input.token);
  if (!row || row.status === "DRAFT" || row.status === "REVOKED")
    return { state: "UNAVAILABLE" as const };
  if (row.valid_until <= (input.now ?? Date.now())) return { state: "EXPIRED" as const };
  if (row.status === "CHANGES_REQUESTED") return { state: "CHANGES_REQUESTED" as const };
  if (row.status === "DECLINED") return { state: "DECLINED" as const };
  if (row.status !== "SENT") return { state: "UNAVAILABLE" as const };
  return publicDetail(row, await milestonesFor(input.database, row.id));
}

export async function requestPublicProposalChanges(input: {
  database: D1Database;
  note: string;
  now?: number;
  token: string;
}) {
  const now = input.now ?? Date.now();
  const { hash, row } = await publicProposal(input.database, input.token);
  if (row?.status !== "SENT" || row.valid_until <= now) proposalUnavailable();
  const result = await input.database.batch([
    input.database
      .prepare(
        `UPDATE proposals SET status='CHANGES_REQUESTED',updated_at=? WHERE public_token_hash=? AND status='SENT' AND valid_until > ?`,
      )
      .bind(now, hash, now),
    input.database
      .prepare(
        `UPDATE inquiries SET status='DISCOVERY',updated_at=? WHERE id=? AND workspace_id=? AND status='PROPOSAL_SENT'`,
      )
      .bind(now, row.inquiry_id, row.workspace_id),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_type,event_type,metadata_json,created_at) VALUES (?, ?, ?, 'PUBLIC', 'PROPOSAL_CHANGES_REQUESTED', ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        row.workspace_id,
        row.inquiry_id,
        serializeActivityMetadata({ note: input.note }),
        now,
      ),
  ]);
  if (result.some((entry) => entry.meta.changes !== 1)) proposalUnavailable();
  return { state: "CHANGES_REQUESTED" as const };
}

export async function declinePublicProposal(input: {
  database: D1Database;
  now?: number;
  token: string;
}) {
  const now = input.now ?? Date.now();
  const { hash, row } = await publicProposal(input.database, input.token);
  if (row?.status !== "SENT" || row.valid_until <= now) proposalUnavailable();
  const result = await input.database.batch([
    input.database
      .prepare(
        `UPDATE proposals SET status='DECLINED',updated_at=? WHERE public_token_hash=? AND status='SENT' AND valid_until > ?`,
      )
      .bind(now, hash, now),
    input.database
      .prepare(
        `UPDATE inquiries SET status='DECLINED',updated_at=? WHERE id=? AND workspace_id=? AND status='PROPOSAL_SENT'`,
      )
      .bind(now, row.inquiry_id, row.workspace_id),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,actor_type,event_type,metadata_json,created_at) VALUES (?, ?, ?, 'PUBLIC', 'PROPOSAL_DECLINED', '{}', ?)`,
      )
      .bind(crypto.randomUUID(), row.workspace_id, row.inquiry_id, now),
  ]);
  if (result.some((entry) => entry.meta.changes !== 1)) proposalUnavailable();
  return { state: "DECLINED" as const };
}

type ConversionRow = {
  client_created: number;
  client_id: string;
  project_id: string;
  proposal_id: string;
};

const staleSendingAfterMs = 5 * 60 * 1_000;

type AcceptanceNotificationRow = { state: "PENDING" | "SENDING" | "SENT" | "FAILED" };

async function conversionFor(database: D1Database, proposalId: string) {
  return database
    .prepare(
      "SELECT proposal_id, client_id, project_id, client_created FROM proposal_conversions WHERE proposal_id = ?",
    )
    .bind(proposalId)
    .first<ConversionRow>();
}

function conversionResult(row: ConversionRow) {
  return {
    clientCreated: row.client_created === 1,
    projectId: row.project_id,
    proposalId: row.proposal_id,
    state: "CONVERTED" as const,
  };
}

/**
 * The conversion row is a durable idempotency claim. Its primary key makes one
 * contender win; a D1 batch rolls every prior write back if a later write fails.
 */
export async function acceptPublicProposal(input: {
  database: D1Database;
  now?: number;
  token: string;
  beforeCommitStatements?: (database: D1Database) => D1PreparedStatement[];
}) {
  const now = input.now ?? Date.now();
  const { hash, row } = await publicProposal(input.database, input.token);
  if (!row) proposalUnavailable();

  const existingConversion = await conversionFor(input.database, row.id);
  if (existingConversion && row.public_token_hash === hash && row.status === "CONVERTED") {
    return conversionResult(existingConversion);
  }
  if (row.status !== "SENT" || row.valid_until <= now || row.public_token_hash !== hash) {
    proposalUnavailable();
  }

  const existingClient = await input.database
    .prepare("SELECT id FROM clients WHERE workspace_id = ? AND primary_email = ? LIMIT 1")
    .bind(row.workspace_id, row.contact_email)
    .first<{ id: string }>();
  const clientId = existingClient?.id ?? crypto.randomUUID();
  const projectId = crypto.randomUUID();
  const candidateUserId = crypto.randomUUID();
  const milestones = await milestonesFor(input.database, row.id);
  const clientCreated = existingClient ? 0 : 1;
  const claim = input.database
    .prepare(
      `INSERT INTO proposal_conversions (proposal_id, client_id, project_id, client_created, created_at)
       SELECT ?, ?, ?, ?, ? FROM proposals
       WHERE id = ? AND workspace_id = ? AND public_token_hash = ? AND status = 'SENT' AND valid_until > ?
         AND EXISTS (SELECT 1 FROM inquiries WHERE id = ? AND workspace_id = ? AND status = 'PROPOSAL_SENT')`,
    )
    .bind(
      row.id,
      clientId,
      projectId,
      clientCreated,
      now,
      row.id,
      row.workspace_id,
      hash,
      now,
      row.inquiry_id,
      row.workspace_id,
    );
  const statements: D1PreparedStatement[] = [
    claim,
    input.database
      .prepare(
        `INSERT INTO clients (id,workspace_id,name,primary_email,company,status,created_at,updated_at)
         SELECT ?,?,?,?,?, 'ACTIVE',?,? WHERE ? = 1
           AND EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id = ?)`,
      )
      .bind(
        clientId,
        row.workspace_id,
        row.contact_name,
        row.contact_email,
        null,
        now,
        now,
        clientCreated,
        row.id,
      ),
    input.database
      .prepare(
        `INSERT INTO users (id,email,name,created_at,updated_at)
         SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)
         ON CONFLICT(email) DO NOTHING`,
      )
      .bind(candidateUserId, row.contact_email, row.contact_name, now, now, row.id),
    input.database
      .prepare(
        `INSERT INTO client_users (client_id,user_id,role,revoked_at,created_at,updated_at)
         SELECT conversion.client_id, users.id, 'CLIENT', NULL, ?, ?
         FROM proposal_conversions conversion INNER JOIN users ON users.email = ?
         WHERE conversion.proposal_id = ?
         ON CONFLICT(client_id,user_id) DO UPDATE SET revoked_at=NULL, updated_at=excluded.updated_at`,
      )
      .bind(now, now, row.contact_email, row.id),
    input.database
      .prepare(
        `INSERT INTO projects (id,workspace_id,client_id,name,description,status,created_at,updated_at)
         SELECT ?,?,?,?,?,'DRAFT',?,? FROM proposal_conversions
         WHERE proposal_id = ?`,
      )
      .bind(projectId, row.workspace_id, clientId, row.title, row.scope, now, now, row.id),
    ...milestones.map((milestone) =>
      input.database
        .prepare(
          `INSERT INTO milestones (id,project_id,title,description,status,position,due_date,created_at,updated_at)
           SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)`,
        )
        .bind(
          crypto.randomUUID(),
          projectId,
          milestone.title,
          milestone.description,
          "PLANNED",
          milestone.position,
          milestone.due_date,
          now,
          now,
          row.id,
        ),
    ),
    input.database
      .prepare(
        `INSERT INTO project_members (project_id,client_id,user_id,role,revoked_at,created_at,updated_at)
         SELECT ?, conversion.client_id, users.id, 'CLIENT', NULL, ?, ?
         FROM proposal_conversions conversion INNER JOIN users ON users.email = ?
         WHERE conversion.proposal_id = ?
         ON CONFLICT(project_id,user_id) DO UPDATE SET revoked_at=NULL, updated_at=excluded.updated_at`,
      )
      .bind(projectId, now, now, row.contact_email, row.id),
    input.database
      .prepare(
        `UPDATE proposals SET status='CONVERTED', accepted_at=?, converted_project_id=?, updated_at=?
         WHERE id=? AND workspace_id=? AND status='SENT' AND public_token_hash=?
           AND EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)`,
      )
      .bind(now, projectId, now, row.id, row.workspace_id, hash, row.id),
    input.database
      .prepare(
        `UPDATE inquiries SET status='CLIENT_CREATED', updated_at=?
         WHERE id=? AND workspace_id=? AND status='PROPOSAL_SENT'
           AND EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)`,
      )
      .bind(now, row.inquiry_id, row.workspace_id, row.id),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,project_id,actor_type,event_type,metadata_json,created_at)
         SELECT ?, ?, ?, ?, 'PUBLIC', 'PROPOSAL_ACCEPTED', '{}', ?
         WHERE EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)`,
      )
      .bind(crypto.randomUUID(), row.workspace_id, row.inquiry_id, projectId, now, row.id),
    input.database
      .prepare(
        `INSERT INTO activity_events (id,workspace_id,inquiry_id,project_id,actor_type,event_type,metadata_json,created_at)
         SELECT ?, ?, ?, ?, 'SYSTEM', 'PROJECT_CREATED', '{}', ?
         WHERE EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)`,
      )
      .bind(crypto.randomUUID(), row.workspace_id, row.inquiry_id, projectId, now, row.id),
    ...(clientCreated
      ? [
          input.database
            .prepare(
              `INSERT INTO activity_events (id,workspace_id,inquiry_id,project_id,actor_type,event_type,metadata_json,created_at)
               SELECT ?, ?, ?, ?, 'SYSTEM', 'CLIENT_CREATED', '{}', ?
               WHERE EXISTS (SELECT 1 FROM proposal_conversions WHERE proposal_id=?)`,
            )
            .bind(crypto.randomUUID(), row.workspace_id, row.inquiry_id, projectId, now, row.id),
        ]
      : []),
    input.database
      .prepare(
        `INSERT INTO proposal_acceptance_notifications
         (proposal_id,recipient_email,state,attempt_count,created_at,updated_at)
         SELECT ?,?,'PENDING',0,?,? WHERE EXISTS (
           SELECT 1 FROM proposal_conversions WHERE proposal_id=?
         )`,
      )
      .bind(row.id, row.contact_email, now, now, row.id),
    ...(input.beforeCommitStatements?.(input.database) ?? []),
  ];
  try {
    const result = await input.database.batch(statements);
    if (result[0]?.meta.changes !== 1 || result.find((entry) => !entry.success))
      proposalUnavailable();
  } catch (error) {
    // A concurrent contender may have completed after our initial read. Its
    // committed result is the correct idempotent response for this capability.
    const recovered = await conversionFor(input.database, row.id);
    if (recovered) return conversionResult(recovered);
    throw error;
  }
  const converted = await conversionFor(input.database, row.id);
  if (!converted) throw new InternalError();
  return conversionResult(converted);
}

export async function deliverProposalAcceptanceOnboarding(input: {
  clientOrigin: string;
  database: D1Database;
  emailService: EmailService;
  now: number;
  proposalId: string;
  secret: string;
}) {
  const notification = await input.database
    .prepare("SELECT state FROM proposal_acceptance_notifications WHERE proposal_id=?")
    .bind(input.proposalId)
    .first<AcceptanceNotificationRow>();
  if (!notification) throw new NotFound();
  if (notification.state === "SENT") return { state: "SENT" as const };
  const claim = await input.database
    .prepare(
      `UPDATE proposal_acceptance_notifications SET state='SENDING',attempt_count=attempt_count+1,last_attempt_at=?,updated_at=?
       WHERE proposal_id=? AND (state IN ('PENDING','FAILED') OR (state='SENDING' AND last_attempt_at <= ?))`,
    )
    .bind(input.now, input.now, input.proposalId, input.now - staleSendingAfterMs)
    .run();
  if (claim.meta.changes !== 1) return { state: "PENDING_RETRY" as const };
  const recipient = await input.database
    .prepare("SELECT recipient_email FROM proposal_acceptance_notifications WHERE proposal_id=?")
    .bind(input.proposalId)
    .first<{ recipient_email: string }>();
  if (!recipient) throw new NotFound();
  const delivered = await issueMagicLink({
    clientOrigin: input.clientOrigin,
    database: input.database,
    email: recipient.recipient_email,
    emailService: input.emailService,
    generateToken: generateProposalToken,
    now: input.now,
    secret: input.secret,
  });
  const state = delivered.deliveryFailed ? "FAILED" : "SENT";
  await input.database
    .prepare(
      "UPDATE proposal_acceptance_notifications SET state=?, sent_at=?, updated_at=? WHERE proposal_id=?",
    )
    .bind(state, delivered.deliveryFailed ? null : input.now, input.now, input.proposalId)
    .run();
  return { state: delivered.deliveryFailed ? ("PENDING_RETRY" as const) : ("SENT" as const) };
}
