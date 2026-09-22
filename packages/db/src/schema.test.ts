import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  activityActorTypes,
  activityEventTypes,
  createId,
  inquiryComplexities,
  inquiryEngagements,
  inquiryStatuses,
  magicLinkPurposes,
  type NewUser,
  type NewWorkspace,
  type NewWorkspaceMember,
  workspaceMemberRoles,
} from "./index";

const migrationSql = [
  "0000_baseline_identity.sql",
  "0001_auth_access.sql",
  "0002_add_inquiries.sql",
  "0003_serious_microchip.sql",
  "0004_add_client_access.sql",
  "0005_project_operations.sql",
  "0006_long_luke_cage.sql",
  "0007_transition-fences.sql",
  "0008_p3_proposal_authoring.sql",
  "0009_p3_proposal_delivery.sql",
  "0010_p3_acceptance_conversion.sql",
  "0012_add_project_files.sql",
]
  .map((name) => readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8"))
  .join("\n");

const withDatabase = (assertions: (database: DatabaseSync) => void) => {
  const database = new DatabaseSync(":memory:");

  try {
    database.exec("PRAGMA foreign_keys = ON;");
    database.exec(migrationSql);
    assertions(database);
  } finally {
    database.close();
  }
};

const insertUser = (database: DatabaseSync, id: string, email: string) => {
  database
    .prepare("INSERT INTO users (id, email, name) VALUES (?, ?, ?)")
    .run(id, email, "Synthetic User");
};

const insertWorkspace = (database: DatabaseSync, id: string, ownerUserId: string, slug: string) => {
  database
    .prepare("INSERT INTO workspaces (id, owner_user_id, name, slug) VALUES (?, ?, ?, ?)")
    .run(id, ownerUserId, "Synthetic Workspace", slug);
};

const insertMembership = (
  database: DatabaseSync,
  workspaceId: string,
  userId: string,
  role: string,
) => {
  database
    .prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)")
    .run(workspaceId, userId, role);
};

describe("database identity conventions", () => {
  it("generates unique UUID v4 identifiers", () => {
    const firstId = createId();
    const secondId = createId();

    expect(firstId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(secondId).not.toBe(firstId);
  });

  it("exports the constrained workspace role vocabulary and optional generated fields", () => {
    const user: NewUser = { email: "owner@example.test", name: "Synthetic Owner" };
    const workspace: NewWorkspace = {
      name: "Synthetic Workspace",
      ownerUserId: createId(),
      slug: "synthetic-workspace",
    };
    const membership: NewWorkspaceMember = {
      role: "OWNER",
      userId: createId(),
      workspaceId: createId(),
    };

    expect(workspaceMemberRoles).toEqual(["OWNER", "FREELANCER"]);
    expect(user.id).toBeUndefined();
    expect(workspace.createdAt).toBeUndefined();
    expect(membership.updatedAt).toBeUndefined();
  });
});

describe("baseline identity migration", () => {
  it("applies to an empty database with the expected tables, indexes, and timestamps", () => {
    withDatabase((database) => {
      const tables = database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .all()
        .map((row) => row.name);

      expect(tables).toEqual([
        "activity_events",
        "auth_sessions",
        "client_users",
        "clients",
        "comments",
        "files",
        "inquiries",
        "magic_link_tokens",
        "milestones",
        "project_members",
        "projects",
        "proposal_acceptance_notifications",
        "proposal_conversions",
        "proposal_milestones",
        "proposals",
        "users",
        "workspace_members",
        "workspaces",
      ]);

      insertUser(database, "user-owner", "owner@example.test");
      const user = database
        .prepare("SELECT created_at, updated_at FROM users WHERE id = ?")
        .get("user-owner");

      expect(user?.created_at).toEqual(expect.any(Number));
      expect(user?.updated_at).toEqual(expect.any(Number));

      const indexes = database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'")
        .all()
        .map((row) => row.name);

      expect(indexes).toEqual(
        expect.arrayContaining([
          "users_email_unique",
          "auth_sessions_token_hash_unique",
          "activity_events_inquiry_created_at_id_idx",
          "activity_events_workspace_created_at_id_idx",
          "auth_sessions_user_expires_at_idx",
          "magic_link_tokens_token_hash_unique",
          "magic_link_tokens_user_purpose_created_at_idx",
          "inquiries_workspace_email_created_at_idx",
          "inquiries_workspace_status_created_at_idx",
          "files_project_availability_created_at_idx",
          "files_r2_key_unique",
          "workspaces_slug_unique",
          "workspaces_owner_user_id_idx",
          "workspace_members_user_role_idx",
        ]),
      );
    });
  });

  it("constrains inquiry ownership, workflow state, JSON, and activity actors", () => {
    withDatabase((database) => {
      insertUser(database, "user-owner", "owner@example.test");
      insertWorkspace(database, "workspace-main", "user-owner", "main");
      insertMembership(database, "workspace-main", "user-owner", "OWNER");

      const insertInquiry = database.prepare(
        `INSERT INTO inquiries
          (id, workspace_id, contact_name, contact_email, project_type, project_summary,
           requirements_json, integrations_json, design_readiness, requires_authentication,
           requires_payments, budget_range, timeline, reference_urls_json, score_points,
           score_complexity, score_engagement, score_reasons_json, status)
         VALUES (?, ?, 'Ada Lovelace', 'ada@example.test', 'website',
          'A sufficiently detailed synthetic project brief.', '["marketing-site"]', '[]',
          'ready', 0, 0, '2k-5k', 'flexible', '[]', 0, 'LOW', '2-3 weeks',
          '["The brief has a focused initial scope."]', ?)`,
      );

      insertInquiry.run("inquiry-main", "workspace-main", "INQUIRY");
      insertInquiry.run("inquiry-status", "workspace-main", "QUALIFIED");
      insertInquiry.run("inquiry-proposal", "workspace-main", "PROPOSAL_SENT");
      insertInquiry.run("inquiry-client", "workspace-main", "CLIENT_CREATED");
      expect(() =>
        database
          .prepare("UPDATE inquiries SET contact_email = ? WHERE id = ?")
          .run(" ADA@EXAMPLE.TEST ", "inquiry-main"),
      ).toThrow();

      database
        .prepare(
          `INSERT INTO activity_events
            (id, workspace_id, inquiry_id, actor_type, event_type, metadata_json)
           VALUES (?, ?, ?, 'PUBLIC', 'INQUIRY_CREATED', '{}')`,
        )
        .run("activity-main", "workspace-main", "inquiry-main");
      expect(() =>
        database
          .prepare(
            `INSERT INTO activity_events
              (id, workspace_id, inquiry_id, actor_type, event_type, metadata_json)
             VALUES (?, ?, ?, 'AUTHENTICATED', 'INQUIRY_CREATED', '{}')`,
          )
          .run("activity-missing-user", "workspace-main", "inquiry-main"),
      ).toThrow();
      expect(() =>
        database
          .prepare(
            `INSERT INTO activity_events
              (id, workspace_id, inquiry_id, actor_type, event_type, metadata_json)
             VALUES (?, ?, ?, 'PUBLIC', 'INQUIRY_CREATED', ?)`,
          )
          .run(
            "activity-large",
            "workspace-main",
            "inquiry-main",
            JSON.stringify({ value: "x".repeat(2_049) }),
          ),
      ).toThrow();

      expect(inquiryStatuses).toEqual([
        "INQUIRY",
        "QUALIFIED",
        "DISCOVERY",
        "PROPOSAL_SENT",
        "CLIENT_CREATED",
        "DECLINED",
        "DISQUALIFIED",
        "LOST",
      ]);
      expect(inquiryComplexities).toEqual(["LOW", "MEDIUM", "HIGH"]);
      expect(inquiryEngagements).toContain("discovery required");
      expect(activityActorTypes).toEqual(["PUBLIC", "AUTHENTICATED", "SYSTEM"]);
      expect(activityEventTypes).toContain("INQUIRY_CREATED");
      expect(activityEventTypes).toContain("LEAD_DISCOVERY_STARTED");
      expect(activityEventTypes).toContain("FILE_UPLOADED");
    });
  });

  it("enforces proposal tenant lineage, public lookup uniqueness, project uniqueness, and ordered milestones", () => {
    withDatabase((database) => {
      insertUser(database, "user-owner", "owner@example.test");
      insertWorkspace(database, "workspace-main", "user-owner", "main");
      insertMembership(database, "workspace-main", "user-owner", "OWNER");
      database
        .prepare(
          `INSERT INTO inquiries
           (id, workspace_id, contact_name, contact_email, project_type, project_summary,
            requirements_json, integrations_json, design_readiness, requires_authentication,
            requires_payments, budget_range, timeline, reference_urls_json, score_points,
            score_complexity, score_engagement, score_reasons_json, status)
           VALUES ('inquiry-main', 'workspace-main', 'Ada', 'ada@example.test', 'website',
            'A sufficiently detailed synthetic project brief.', '[]', '[]', 'ready', 0, 0,
            '2k-5k', 'flexible', '[]', 1, 'LOW', '2-3 weeks', '[]', 'QUALIFIED')`,
        )
        .run();
      const proposal = database.prepare(
        `INSERT INTO proposals
         (id, workspace_id, inquiry_id, title, scope, deliverables_json, assumptions_json, timeline,
          amount_minor, currency, revision_terms, support_terms, valid_until, public_token_hash)
         VALUES (?, 'workspace-main', 'inquiry-main', 'Proposal', 'A bounded scope.', '["Build"]',
          '["Feedback"]', 'Four weeks', 100000, 'INR', 'Two revisions', 'Thirty day support',
          1800000000000, ?)`,
      );
      proposal.run("proposal-main", "token-hash");
      expect(() => proposal.run("proposal-duplicate-token", "token-hash")).toThrow();
      database
        .prepare(
          `INSERT INTO clients (id, workspace_id, name, primary_email)
           VALUES ('client-main', 'workspace-main', 'Ada', 'ada@example.test')`,
        )
        .run();
      database
        .prepare(
          `INSERT INTO projects (id, workspace_id, client_id, name)
           VALUES ('project-main', 'workspace-main', 'client-main', 'Converted project')`,
        )
        .run();
      database
        .prepare(
          "UPDATE proposals SET converted_project_id='project-main' WHERE id='proposal-main'",
        )
        .run();
      expect(() =>
        database
          .prepare(
            `INSERT INTO proposals
             (id, workspace_id, inquiry_id, revision_number, title, scope, deliverables_json,
              assumptions_json, timeline, amount_minor, currency, revision_terms, support_terms,
              valid_until, converted_project_id)
             VALUES ('proposal-same-project', 'workspace-main', 'inquiry-main', 2, 'Revision',
              'A bounded scope.', '["Build"]', '["Feedback"]', 'Four weeks', 100000, 'INR',
              'Two revisions', 'Thirty day support', 1800000000000, 'project-main')`,
          )
          .run(),
      ).toThrow();
      database
        .prepare(
          `INSERT INTO proposal_milestones (id, proposal_id, title, position)
           VALUES ('proposal-milestone', 'proposal-main', 'Build', 0)`,
        )
        .run();
      expect(() =>
        database
          .prepare(
            `INSERT INTO proposal_milestones (id, proposal_id, title, position)
             VALUES ('proposal-milestone-duplicate', 'proposal-main', 'Launch', 0)`,
          )
          .run(),
      ).toThrow();
      expect(() =>
        database
          .prepare(
            `INSERT INTO proposals
             (id, workspace_id, inquiry_id, title, scope, deliverables_json, assumptions_json, timeline,
              amount_minor, currency, revision_terms, support_terms, valid_until)
             VALUES ('proposal-foreign', 'workspace-main', 'missing', 'Proposal', 'A bounded scope.',
              '["Build"]', '["Feedback"]', 'Four weeks', 100000, 'INR', 'Two revisions',
              'Thirty day support', 1800000000000)`,
          )
          .run(),
      ).toThrow();
    });
  });

  it("enforces normalized uniqueness, membership roles, and foreign keys", () => {
    withDatabase((database) => {
      insertUser(database, "user-owner", "owner@example.test");

      expect(() => insertUser(database, "user-duplicate", "owner@example.test")).toThrow();
      expect(() => insertUser(database, "user-not-normalized", " Owner@example.test ")).toThrow();
      expect(() =>
        insertWorkspace(database, "workspace-orphan", "missing-user", "orphan"),
      ).toThrow();

      insertWorkspace(database, "workspace-main", "user-owner", "main");
      expect(() =>
        insertWorkspace(database, "workspace-duplicate", "user-owner", "main"),
      ).toThrow();

      insertMembership(database, "workspace-main", "user-owner", "OWNER");
      expect(() => insertMembership(database, "workspace-main", "user-owner", "OWNER")).toThrow();
      expect(() => insertMembership(database, "workspace-main", "user-owner", "CLIENT")).toThrow();
      expect(() =>
        insertMembership(database, "missing-workspace", "user-owner", "OWNER"),
      ).toThrow();
    });
  });

  it("restricts owner deletion and cascades membership deletion", () => {
    withDatabase((database) => {
      insertUser(database, "user-owner", "owner@example.test");
      insertUser(database, "user-member", "member@example.test");
      insertWorkspace(database, "workspace-main", "user-owner", "main");
      insertMembership(database, "workspace-main", "user-owner", "OWNER");
      insertMembership(database, "workspace-main", "user-member", "FREELANCER");

      expect(() => database.prepare("DELETE FROM users WHERE id = ?").run("user-owner")).toThrow();

      database.prepare("DELETE FROM users WHERE id = ?").run("user-member");
      expect(
        database
          .prepare("SELECT count(*) AS count FROM workspace_members WHERE user_id = ?")
          .get("user-member")?.count,
      ).toBe(0);

      database.prepare("DELETE FROM workspaces WHERE id = ?").run("workspace-main");
      expect(database.prepare("SELECT count(*) AS count FROM workspace_members").get()?.count).toBe(
        0,
      );
      expect(() =>
        database.prepare("DELETE FROM users WHERE id = ?").run("user-owner"),
      ).not.toThrow();
    });
  });

  it("enforces the authentication token and session lifecycle constraints", () => {
    withDatabase((database) => {
      insertUser(database, "user-owner", "owner@example.test");
      const createdAt = 1_767_225_600_000;
      const expiresAt = createdAt + 60_000;
      const tokenHash = "a".repeat(64);
      const sessionHash = "b".repeat(64);

      database
        .prepare(
          "INSERT INTO magic_link_tokens (id, user_id, token_hash, purpose, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run("magic-link", "user-owner", tokenHash, "OWNER_LOGIN", expiresAt, createdAt, createdAt);
      database
        .prepare(
          "INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run("session", "user-owner", sessionHash, expiresAt, createdAt, createdAt);

      expect(magicLinkPurposes).toEqual(["OWNER_LOGIN", "CLIENT_LOGIN"]);
      expect(() =>
        database
          .prepare(
            "INSERT INTO auth_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)",
          )
          .run("short-hash", "user-owner", "short", expiresAt),
      ).toThrow();
      expect(() =>
        database
          .prepare("UPDATE magic_link_tokens SET consumed_at = ? WHERE id = ?")
          .run(createdAt + 1, "magic-link"),
      ).toThrow();

      database.prepare("DELETE FROM users WHERE id = ?").run("user-owner");
      expect(database.prepare("SELECT count(*) AS count FROM auth_sessions").get()).toEqual({
        count: 0,
      });
      expect(database.prepare("SELECT count(*) AS count FROM magic_link_tokens").get()).toEqual({
        count: 0,
      });
    });
  });

  it("enforces client, project, and user membership tenant relationships", () => {
    withDatabase((database) => {
      insertUser(database, "owner-a", "owner-a@example.test");
      insertUser(database, "owner-b", "owner-b@example.test");
      insertUser(database, "client-user", "client@example.test");
      insertWorkspace(database, "workspace-a", "owner-a", "a");
      insertWorkspace(database, "workspace-b", "owner-b", "b");
      database
        .prepare("INSERT INTO clients (id, workspace_id, name, primary_email) VALUES (?, ?, ?, ?)")
        .run("client-a", "workspace-a", "Client A", "client@example.test");
      database
        .prepare("INSERT INTO clients (id, workspace_id, name, primary_email) VALUES (?, ?, ?, ?)")
        .run("client-b", "workspace-b", "Client B", "client-b@example.test");
      database
        .prepare("INSERT INTO projects (id, workspace_id, client_id, name) VALUES (?, ?, ?, ?)")
        .run("project-a", "workspace-a", "client-a", "Project A");
      database
        .prepare("INSERT INTO projects (id, workspace_id, client_id, name) VALUES (?, ?, ?, ?)")
        .run("project-b", "workspace-b", "client-b", "Project B");
      expect(() =>
        database
          .prepare("INSERT INTO projects (id, workspace_id, client_id, name) VALUES (?, ?, ?, ?)")
          .run("project-invalid", "workspace-b", "client-a", "Invalid"),
      ).toThrow();
      database
        .prepare("INSERT INTO milestones (id, project_id, title, position) VALUES (?, ?, ?, ?)")
        .run("milestone-a", "project-a", "Review", 0);
      expect(() =>
        database
          .prepare(
            "INSERT INTO comments (id, project_id, milestone_id, author_user_id, content) VALUES (?, ?, ?, ?, ?)",
          )
          .run("comment-wrong-project", "project-b", "milestone-a", "client-user", "No"),
      ).toThrow();
      expect(
        database.prepare("SELECT last_transition_id FROM projects WHERE id = ?").get("project-a"),
      ).toEqual({ last_transition_id: null });
      expect(
        database
          .prepare("SELECT last_transition_id FROM milestones WHERE id = ?")
          .get("milestone-a"),
      ).toEqual({ last_transition_id: null });
      database
        .prepare("INSERT INTO client_users (client_id, user_id) VALUES (?, ?)")
        .run("client-a", "client-user");
      database
        .prepare("INSERT INTO project_members (project_id, client_id, user_id) VALUES (?, ?, ?)")
        .run("project-a", "client-a", "client-user");
      expect(() =>
        database
          .prepare("INSERT INTO project_members (project_id, client_id, user_id) VALUES (?, ?, ?)")
          .run("project-a", "client-b", "client-user"),
      ).toThrow();
      database
        .prepare("DELETE FROM client_users WHERE client_id = ? AND user_id = ?")
        .run("client-a", "client-user");
      expect(database.prepare("SELECT count(*) AS count FROM project_members").get()).toEqual({
        count: 0,
      });
    });
  });
});
