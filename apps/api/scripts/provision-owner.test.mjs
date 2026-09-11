import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { generateProvisioningSql } from "./provision-owner.mjs";

const migrations = ["0000_baseline_identity.sql", "0001_auth_access.sql"].map((name) =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8"),
);

const input = {
  email: "owner@clientflow.test",
  ownerName: "Synthetic Owner",
  workspaceName: "Synthetic Workspace",
  workspaceSlug: "synthetic-workspace",
};

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const migration of migrations) {
    db.exec(migration);
  }
  return db;
}

describe("trusted owner provisioning", () => {
  it("creates exactly one owner relationship and exposes no role input", () => {
    const db = database();

    try {
      db.exec(generateProvisioningSql(input, "owner-id", "workspace-id"));
      expect(
        db
          .prepare(
            "SELECT users.email, workspace_members.role FROM users INNER JOIN workspace_members ON workspace_members.user_id = users.id",
          )
          .get(),
      ).toEqual({ email: input.email, role: "OWNER" });
      expect(generateProvisioningSql.length).toBe(3);
    } finally {
      db.close();
    }
  });

  it("refuses repeat or competing provisioning without partial records", () => {
    const db = database();

    try {
      db.exec(generateProvisioningSql(input, "owner-id", "workspace-id"));
      expect(() =>
        db.exec(
          generateProvisioningSql(
            { ...input, email: "other@clientflow.test", workspaceSlug: "other" },
            "other-owner",
            "other-workspace",
          ),
        ),
      ).toThrow();
      expect(db.prepare("SELECT count(*) AS count FROM users").get()).toEqual({ count: 1 });
      expect(db.prepare("SELECT count(*) AS count FROM workspaces").get()).toEqual({ count: 1 });
    } finally {
      db.close();
    }
  });
});
