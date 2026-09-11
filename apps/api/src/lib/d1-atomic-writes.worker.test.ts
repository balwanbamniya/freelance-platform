import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

const timestamp = 1_767_225_600_000;
const db = env.DB;

if (!db) {
  throw new Error("Workers test environment is missing the DB binding");
}

const count = async (
  table: "auth_sessions" | "magic_link_tokens" | "users" | "workspaces" | "workspace_members",
) => {
  const row = await db.prepare(`SELECT count(*) AS count FROM ${table}`).first<{
    count: number;
  }>();
  return row?.count ?? 0;
};

beforeEach(async () => {
  await db.batch([
    db.prepare("DELETE FROM auth_sessions"),
    db.prepare("DELETE FROM magic_link_tokens"),
    db.prepare("DELETE FROM workspace_members"),
    db.prepare("DELETE FROM workspaces"),
    db.prepare("DELETE FROM users"),
  ]);
});

describe("D1 atomic-write foundation", () => {
  it("commits a related user, workspace, and membership as one batch", async () => {
    const userId = "10000000-0000-4000-8000-000000000001";
    const workspaceId = "10000000-0000-4000-8000-000000000101";

    const results = await db.batch([
      db
        .prepare(
          "INSERT INTO users (id, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(userId, "atomic-owner@clientflow.test", "Atomic Owner", timestamp, timestamp),
      db
        .prepare(
          "INSERT INTO workspaces (id, owner_user_id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(workspaceId, userId, "Atomic Workspace", "atomic-workspace", timestamp, timestamp),
      db
        .prepare(
          "INSERT INTO workspace_members (workspace_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(workspaceId, userId, "OWNER", timestamp, timestamp),
    ]);

    expect(results.map((result) => result.meta.changes)).toEqual([1, 1, 1]);
    await expect(count("users")).resolves.toBe(1);
    await expect(count("workspaces")).resolves.toBe(1);
    await expect(count("workspace_members")).resolves.toBe(1);
  });

  it("rolls back every statement when a relational constraint fails", async () => {
    const userId = "20000000-0000-4000-8000-000000000001";

    await expect(
      db.batch([
        db
          .prepare(
            "INSERT INTO users (id, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(userId, "rollback@clientflow.test", "Rollback Probe", timestamp, timestamp),
        db
          .prepare(
            "INSERT INTO workspaces (id, owner_user_id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            "20000000-0000-4000-8000-000000000101",
            "20000000-0000-4000-8000-000000000099",
            "Invalid Workspace",
            "invalid-workspace",
            timestamp,
            timestamp,
          ),
      ]),
    ).rejects.toThrow();

    await expect(count("users")).resolves.toBe(0);
    await expect(count("workspaces")).resolves.toBe(0);
    await expect(count("workspace_members")).resolves.toBe(0);
  });

  it("lets exactly one concurrent batch win a unique identity", async () => {
    const createCandidate = (candidate: "a" | "b") => {
      const userId = `30000000-0000-4000-8000-00000000000${candidate === "a" ? "1" : "2"}`;
      const workspaceId = `30000000-0000-4000-8000-00000000010${candidate === "a" ? "1" : "2"}`;

      return db.batch([
        db
          .prepare(
            "INSERT INTO users (id, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(
            userId,
            "contended@clientflow.test",
            `Candidate ${candidate}`,
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            "INSERT INTO workspaces (id, owner_user_id, name, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            workspaceId,
            userId,
            `Contended ${candidate}`,
            "contended-workspace",
            timestamp,
            timestamp,
          ),
        db
          .prepare(
            "INSERT INTO workspace_members (workspace_id, user_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(workspaceId, userId, "OWNER", timestamp, timestamp),
      ]);
    };

    const attempts = await Promise.allSettled([createCandidate("a"), createCandidate("b")]);

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
    await expect(count("users")).resolves.toBe(1);
    await expect(count("workspaces")).resolves.toBe(1);
    await expect(count("workspace_members")).resolves.toBe(1);
  });

  it("uses guarded writes and affected-row metadata to identify one winner", async () => {
    const userId = "40000000-0000-4000-8000-000000000001";
    await db
      .prepare("INSERT INTO users (id, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, "guarded@clientflow.test", "PENDING", timestamp, timestamp)
      .run();

    const claim = (candidate: "a" | "b") => {
      const claimedName = `CLAIMED_${candidate.toUpperCase()}`;
      return db.batch([
        db
          .prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ? AND name = 'PENDING'")
          .bind(claimedName, timestamp + 1, userId),
        db
          .prepare(
            "INSERT INTO workspaces (id, owner_user_id, name, slug, created_at, updated_at) SELECT ?, id, ?, ?, ?, ? FROM users WHERE id = ? AND name = ?",
          )
          .bind(
            `40000000-0000-4000-8000-00000000010${candidate === "a" ? "1" : "2"}`,
            `Guarded ${candidate}`,
            `guarded-${candidate}`,
            timestamp,
            timestamp,
            userId,
            claimedName,
          ),
      ]);
    };

    const results = await Promise.all([claim("a"), claim("b")]);
    const changedRows = results.map((result) => result[0]?.meta.changes ?? -1).sort();

    expect(changedRows).toEqual([0, 1]);
    expect(results.flat().every((entry) => entry.success)).toBe(true);
    await expect(count("workspaces")).resolves.toBe(1);
  });
});
