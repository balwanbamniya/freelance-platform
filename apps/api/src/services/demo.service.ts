import { InternalError, NotFound } from "../lib/errors";

export type DemoOverview = {
  workspace: { name: string; ownerName: string };
  client: { name: string; company: string | null };
  project: { name: string; description: string | null; status: string };
  proposal: {
    title: string;
    status: string;
    timeline: string;
    amountMinor: number;
    currency: string;
  };
  conversion: { completedAt: number };
  milestones: Array<{ title: string; status: string }>;
  files: Array<{ name: string; contentType: string; size: number }>;
  activity: Array<{ eventType: string; createdAt: number }>;
};

type OverviewRow = {
  workspace_name: string;
  owner_name: string;
  client_name: string;
  client_company: string | null;
  project_name: string;
  project_description: string | null;
  project_status: string;
  proposal_title: string;
  proposal_status: string;
  proposal_timeline: string;
  proposal_amount_minor: number;
  proposal_currency: string;
  conversion_created_at: number;
};

function workspaceId(env: Cloudflare.Env) {
  if (!env.DEMO_WORKSPACE_ID || !/^[0-9a-f-]{36}$/i.test(env.DEMO_WORKSPACE_ID)) {
    throw new InternalError();
  }
  return env.DEMO_WORKSPACE_ID;
}

/** Deliberately returns a public DTO rather than a database-shaped row. */
export async function getDemoOverview(input: { database: D1Database; env: Cloudflare.Env }) {
  const demoWorkspaceId = workspaceId(input.env);
  const overview = await input.database
    .prepare(
      `SELECT workspaces.name AS workspace_name, owner.name AS owner_name,
        clients.name AS client_name, clients.company AS client_company,
        projects.name AS project_name, projects.description AS project_description,
        projects.status AS project_status, proposals.title AS proposal_title,
        proposals.status AS proposal_status, proposals.timeline AS proposal_timeline,
        proposals.amount_minor AS proposal_amount_minor, proposals.currency AS proposal_currency,
        proposal_conversions.created_at AS conversion_created_at
       FROM workspaces
       INNER JOIN users AS owner ON owner.id = workspaces.owner_user_id
       INNER JOIN clients ON clients.workspace_id = workspaces.id
       INNER JOIN projects ON projects.workspace_id = workspaces.id AND projects.client_id = clients.id
       INNER JOIN proposals ON proposals.workspace_id = workspaces.id AND proposals.converted_project_id = projects.id
       INNER JOIN proposal_conversions ON proposal_conversions.proposal_id = proposals.id
       WHERE workspaces.id = ? LIMIT 1`,
    )
    .bind(demoWorkspaceId)
    .first<OverviewRow>();

  if (!overview) throw new NotFound();

  const [milestones, files, activity] = await input.database.batch([
    input.database
      .prepare(
        `SELECT title, status FROM milestones
         WHERE project_id = (SELECT converted_project_id FROM proposals WHERE workspace_id = ? LIMIT 1)
         ORDER BY position ASC`,
      )
      .bind(demoWorkspaceId),
    input.database
      .prepare(
        `SELECT original_name AS name, content_type AS contentType, size FROM files
         WHERE workspace_id = ? AND availability_state = 'AVAILABLE' ORDER BY created_at ASC`,
      )
      .bind(demoWorkspaceId),
    input.database
      .prepare(
        `SELECT event_type AS eventType, created_at AS createdAt FROM activity_events
         WHERE workspace_id = ? ORDER BY created_at ASC, id ASC LIMIT 20`,
      )
      .bind(demoWorkspaceId),
  ]);

  return {
    workspace: { name: overview.workspace_name, ownerName: overview.owner_name },
    client: { name: overview.client_name, company: overview.client_company },
    project: {
      name: overview.project_name,
      description: overview.project_description,
      status: overview.project_status,
    },
    proposal: {
      title: overview.proposal_title,
      status: overview.proposal_status,
      timeline: overview.proposal_timeline,
      amountMinor: overview.proposal_amount_minor,
      currency: overview.proposal_currency,
    },
    conversion: { completedAt: overview.conversion_created_at },
    milestones: (milestones?.results ?? []) as DemoOverview["milestones"],
    files: (files?.results ?? []) as DemoOverview["files"],
    activity: (activity?.results ?? []) as DemoOverview["activity"],
  } satisfies DemoOverview;
}
