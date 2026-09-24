import { inquiryStatuses } from "@clientflow/db";

export async function ownerSummary(input: { database: D1Database; workspaceId: string }) {
  const [leads, projects, reviews] = await Promise.all([
    input.database
      .prepare(
        "SELECT status, COUNT(*) AS total FROM inquiries WHERE workspace_id = ? GROUP BY status",
      )
      .bind(input.workspaceId)
      .all<{ status: string; total: number }>(),
    input.database
      .prepare(
        "SELECT COUNT(*) AS total FROM projects WHERE workspace_id = ? AND status = 'ACTIVE'",
      )
      .bind(input.workspaceId)
      .first<{ total: number }>(),
    input.database
      .prepare(
        `SELECT COUNT(*) AS total FROM milestones
       INNER JOIN projects ON projects.id = milestones.project_id
       WHERE projects.workspace_id = ? AND projects.status = 'ACTIVE'
         AND milestones.status = 'READY_FOR_REVIEW'`,
      )
      .bind(input.workspaceId)
      .first<{ total: number }>(),
  ]);
  const leadStatuses = Object.fromEntries(inquiryStatuses.map((status) => [status, 0])) as Record<
    (typeof inquiryStatuses)[number],
    number
  >;
  for (const row of leads.results) {
    if (row.status in leadStatuses)
      leadStatuses[row.status as keyof typeof leadStatuses] = Number(row.total);
  }
  const total = Object.values(leadStatuses).reduce((sum, count) => sum + count, 0);
  const converted = leadStatuses.CLIENT_CREATED;
  return {
    leadStatuses,
    conversion: { total, converted, percent: total ? Math.round((converted / total) * 100) : 0 },
    activeProjects: Number(projects?.total ?? 0),
    pendingMilestoneReviews: Number(reviews?.total ?? 0),
  };
}
