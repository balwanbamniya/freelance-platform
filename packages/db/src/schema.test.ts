import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  createId,
  magicLinkPurposes,
  type NewUser,
  type NewWorkspace,
  type NewWorkspaceMember,
  workspaceMemberRoles,
} from "./index";

const migrationSql = ["0000_baseline_identity.sql", "0001_auth_access.sql"]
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
        "auth_sessions",
        "magic_link_tokens",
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
          "auth_sessions_user_expires_at_idx",
          "magic_link_tokens_token_hash_unique",
          "magic_link_tokens_user_purpose_created_at_idx",
          "workspaces_slug_unique",
          "workspaces_owner_user_id_idx",
          "workspace_members_user_role_idx",
        ]),
      );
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

      expect(magicLinkPurposes).toEqual(["OWNER_LOGIN"]);
      expect(() =>
        database
          .prepare(
            "INSERT INTO magic_link_tokens (id, user_id, token_hash, purpose, expires_at) VALUES (?, ?, ?, ?, ?)",
          )
          .run("invalid-purpose", "user-owner", "c".repeat(64), "CLIENT_LOGIN", expiresAt),
      ).toThrow();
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
});
