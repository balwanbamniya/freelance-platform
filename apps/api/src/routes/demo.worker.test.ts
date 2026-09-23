import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app";

const database = env.DB;
const ids = {
  client: "50000000-0000-4000-8000-000000000201",
  file: "50000000-0000-4000-8000-000000000801",
  inquiry: "50000000-0000-4000-8000-000000000501",
  owner: "50000000-0000-4000-8000-000000000001",
  project: "50000000-0000-4000-8000-000000000301",
  proposal: "50000000-0000-4000-8000-000000000401",
  workspace: "50000000-0000-4000-8000-000000000101",
};
const demoOrigin = "https://clientflow-start-demo.balwanbstudio.workers.dev";

const demoEnv = {
  ...env,
  APP_ORIGINS: demoOrigin,
  DEMO_MODE: "read-only",
  DEMO_WORKSPACE_ID: ids.workspace,
  EMAIL_DELIVERY_MODE: "disabled",
} as Cloudflare.Env;

async function seed() {
  await database.batch([
    database.prepare("DELETE FROM activity_events"),
    database.prepare("DELETE FROM files"),
    database.prepare("DELETE FROM proposal_conversions"),
    database.prepare("DELETE FROM proposal_milestones"),
    database.prepare("DELETE FROM proposals"),
    database.prepare("DELETE FROM milestones"),
    database.prepare("DELETE FROM project_members"),
    database.prepare("DELETE FROM client_users"),
    database.prepare("DELETE FROM projects"),
    database.prepare("DELETE FROM clients"),
    database.prepare("DELETE FROM inquiries"),
    database.prepare("DELETE FROM workspace_members"),
    database.prepare("DELETE FROM workspaces"),
    database.prepare("DELETE FROM users"),
  ]);
  await database.batch([
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind(ids.owner, "owner@example.test", "Avery Morgan"),
    database
      .prepare("INSERT INTO users (id,email,name) VALUES (?,?,?)")
      .bind("50000000-0000-4000-8000-000000000002", "client@example.test", "River Chen"),
    database
      .prepare("INSERT INTO workspaces (id,owner_user_id,name,slug) VALUES (?,?,?,?)")
      .bind(ids.workspace, ids.owner, "Synthetic Workspace", "synthetic-workspace"),
    database
      .prepare(
        "INSERT INTO clients (id,workspace_id,name,primary_email,company,status) VALUES (?,?,?,?,?,'ACTIVE')",
      )
      .bind(ids.client, ids.workspace, "River Chen", "client@example.test", "Harbor & Pine"),
    database
      .prepare(
        "INSERT INTO projects (id,workspace_id,client_id,name,description,status) VALUES (?,?,?,?,?,'ACTIVE')",
      )
      .bind(ids.project, ids.workspace, ids.client, "Synthetic portal", "Synthetic project"),
    database
      .prepare(
        `INSERT INTO inquiries (id,workspace_id,contact_name,contact_email,project_type,project_summary,requirements_json,integrations_json,design_readiness,requires_authentication,requires_payments,budget_range,timeline,reference_urls_json,score_points,score_complexity,score_engagement,score_reasons_json,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'CLIENT_CREATED')`,
      )
      .bind(
        ids.inquiry,
        ids.workspace,
        "River Chen",
        "client@example.test",
        "web-application",
        "A sufficiently long synthetic summary for a safe demo fixture.",
        "[]",
        "[]",
        "ready",
        0,
        0,
        "5k-10k",
        "one-to-two-months",
        "[]",
        6,
        "MEDIUM",
        "4-6 weeks",
        "[]",
      ),
    database
      .prepare(
        `INSERT INTO proposals (id,workspace_id,inquiry_id,revision_number,status,title,scope,deliverables_json,assumptions_json,timeline,amount_minor,currency,revision_terms,support_terms,valid_until,converted_project_id) VALUES (?,?,?,1,'CONVERTED',?,'Synthetic scope','[]','[]','4-6 weeks',780000,'USD','Synthetic revisions','Synthetic support',4000000000000,?)`,
      )
      .bind(ids.proposal, ids.workspace, ids.inquiry, "Synthetic proposal", ids.project),
    database
      .prepare(
        "INSERT INTO proposal_conversions (proposal_id,client_id,project_id,client_created,created_at) VALUES (?,?,?,?,?)",
      )
      .bind(ids.proposal, ids.client, ids.project, 1, 1768089600000),
    database
      .prepare(
        "INSERT INTO milestones (id,project_id,title,status,position,ready_for_review_at) VALUES (?,?,?,'READY_FOR_REVIEW',0,?)",
      )
      .bind("50000000-0000-4000-8000-000000000601", ids.project, "Synthetic review", 1769904000000),
    database
      .prepare(
        "INSERT INTO files (id,workspace_id,project_id,uploaded_by_user_id,r2_key,original_name,content_type,size,availability_state) VALUES (?,?,?,?,?,?,?,?,'AVAILABLE')",
      )
      .bind(
        ids.file,
        ids.workspace,
        ids.project,
        ids.owner,
        "private/demo-object",
        "synthetic-notes.txt",
        "text/plain",
        24,
      ),
    database
      .prepare(
        "INSERT INTO activity_events (id,workspace_id,project_id,actor_type,event_type,metadata_json,created_at) VALUES (?,?,?,'SYSTEM','PROJECT_CREATED','{}',?)",
      )
      .bind("50000000-0000-4000-8000-000000000901", ids.workspace, ids.project, 1768089600000),
  ]);
}

beforeEach(seed);

describe("public demo isolation", () => {
  it("returns a complete redacted overview only to the demo origin", async () => {
    const response = await createApp().request(
      "/api/demo/overview",
      { headers: { Origin: demoOrigin } },
      demoEnv,
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain("Synthetic portal");
    expect(text).toContain("synthetic-notes.txt");
    expect(text).not.toContain("client@example.test");
    expect(text).not.toContain("private/demo-object");
    expect(text).not.toContain(ids.project);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rejects a foreign browser origin before revealing demo data", async () => {
    const response = await createApp().request(
      "/api/demo/overview",
      { headers: { Origin: "https://foreign.example" } },
      demoEnv,
    );
    expect(response.status).toBe(403);
  });

  it("conceals every business route and mutation in demo mode", async () => {
    const app = createApp();
    for (const request of [
      new Request("https://demo.test/api/auth/request", { method: "POST" }),
      new Request("https://demo.test/api/inquiries", { method: "POST" }),
      new Request("https://demo.test/api/public/proposals/known-token"),
      new Request(`https://demo.test/api/projects/${ids.project}`),
      new Request(`https://demo.test/api/projects/${ids.project}/files/${ids.file}/download`),
    ]) {
      const response = await app.request(request, undefined, demoEnv);
      expect(response.status).toBe(404);
    }
    expect(
      await database
        .prepare("SELECT count(*) AS count FROM e2e_email_outbox")
        .first<{ count: number }>(),
    ).toEqual({ count: 0 });
  });
});
