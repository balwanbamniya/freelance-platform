import { type InquirySubmission, inquirySubmission, scoreInquiry } from "@clientflow/validators";
import { InternalError } from "../lib/errors";

const activityMetadataMaxBytes = 2_048;

type OwnerWorkspace = { id: string };

export type CreateInquiryInput = {
  brief: InquirySubmission;
  database: D1Database;
  generateId?: () => string;
  now?: number;
};

export function serializeActivityMetadata(metadata: Record<string, unknown>) {
  const serialized = JSON.stringify(metadata);

  if (new TextEncoder().encode(serialized).byteLength > activityMetadataMaxBytes) {
    throw new InternalError();
  }

  return serialized;
}

async function resolveOwnerWorkspace(database: D1Database) {
  const result = await database
    .prepare(
      `SELECT workspaces.id
       FROM workspaces
       INNER JOIN workspace_members
         ON workspace_members.workspace_id = workspaces.id
        AND workspace_members.user_id = workspaces.owner_user_id
        AND workspace_members.role = 'OWNER'
       ORDER BY workspaces.created_at, workspaces.id
       LIMIT 2`,
    )
    .all<OwnerWorkspace>();

  if (result.results.length !== 1 || !result.results[0]) {
    throw new InternalError();
  }

  return result.results[0].id;
}

export async function createInquiry(input: CreateInquiryInput) {
  const brief = inquirySubmission.parse(input.brief);
  const workspaceId = await resolveOwnerWorkspace(input.database);
  const score = scoreInquiry(brief);
  const generateId = input.generateId ?? (() => crypto.randomUUID());
  const inquiryId = generateId();
  const activityId = generateId();
  const now = input.now ?? Date.now();
  const metadataJson = serializeActivityMetadata({});

  const results = await input.database.batch([
    input.database
      .prepare(
        `INSERT INTO inquiries
          (id, workspace_id, contact_name, contact_email, company, project_type,
           project_summary, requirements_json, integrations_json, design_readiness,
           requires_authentication, requires_payments, budget_range, timeline,
           existing_url, reference_urls_json, score_points, score_complexity,
           score_engagement, score_reasons_json, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INQUIRY', ?, ?)`,
      )
      .bind(
        inquiryId,
        workspaceId,
        brief.contactName,
        brief.email,
        brief.company ?? null,
        brief.projectType,
        brief.projectSummary,
        JSON.stringify(brief.requirements),
        JSON.stringify(brief.integrations),
        brief.designReadiness,
        Number(brief.requiresAuthentication),
        Number(brief.requiresPayments),
        brief.budgetRange,
        brief.timeline,
        brief.existingUrl ?? null,
        JSON.stringify(brief.referenceUrls),
        score.points,
        score.complexity,
        score.suggestedEngagement,
        JSON.stringify(score.reasons),
        now,
        now,
      ),
    input.database
      .prepare(
        `INSERT INTO activity_events
          (id, workspace_id, inquiry_id, actor_user_id, actor_type, event_type,
           metadata_json, created_at)
         VALUES (?, ?, ?, NULL, 'PUBLIC', 'INQUIRY_CREATED', ?, ?)`,
      )
      .bind(activityId, workspaceId, inquiryId, metadataJson, now),
  ]);

  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
    throw new InternalError();
  }
  return { inquiryId, workspaceId };
}
