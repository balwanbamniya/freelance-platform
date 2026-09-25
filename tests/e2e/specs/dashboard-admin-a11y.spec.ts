import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { targets } from "../fixtures/foundation";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const clientSession = {
  authenticated: true,
  expiresAt: 4_000_000_000_000,
  kind: "CLIENT",
  user: { id: "client-user", email: "client@test.invalid", name: "Client" },
  clientProjects: [{ id: "project-a", name: "Project A" }],
};

const ownerSession = {
  authenticated: true,
  expiresAt: 4_000_000_000_000,
  kind: "OWNER",
  user: { id: "owner-user", email: "owner@test.invalid", name: "Owner" },
  workspaces: [{ id: "workspace-a", name: "Workspace A", slug: "a", role: "OWNER" }],
};

const projectSummary = {
  id: "project-a",
  name: "Project A",
  status: "ACTIVE",
  description: "A synthetic engagement",
  startDate: 1,
  targetDate: null,
  completedAt: null,
  progress: { approved: 1, total: 3, percent: 33 },
  nextAction: "REVIEW_MILESTONE",
  previewUrl: null,
  deliveryUrl: null,
  awaitingReview: 1,
  nextMilestone: {
    id: "milestone-a",
    title: "Discovery",
    status: "READY_FOR_REVIEW",
    dueDate: null,
  },
};

const milestone = {
  id: "milestone-a",
  position: 0,
  title: "Discovery",
  description: "Initial scoping",
  status: "READY_FOR_REVIEW",
  dueDate: null,
  readyForReviewAt: Date.now(),
  approvedAt: null,
  previewUrl: null,
};

test("client dashboard and a project subpage pass automated AA checks", async ({ page }) => {
  await page.route(`${targets.api}/api/auth/session`, (route) =>
    route.fulfill({ body: JSON.stringify(clientSession), contentType: "application/json" }),
  );
  await page.route(`${targets.api}/api/projects?**`, (route) =>
    route.fulfill({
      body: JSON.stringify({ items: [projectSummary], nextCursor: null }),
      contentType: "application/json",
    }),
  );
  await page.route(`${targets.api}/api/projects/project-a/milestones`, (route) =>
    route.fulfill({ body: JSON.stringify([milestone]), contentType: "application/json" }),
  );
  await page.route(`${targets.api}/api/projects/project-a`, (route) =>
    route.fulfill({ body: JSON.stringify(projectSummary), contentType: "application/json" }),
  );

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 850 });

    await page.goto(`${targets.client}/dashboard`);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    let result = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(result.violations, `/dashboard at ${width}px`).toEqual([]);
    expect(
      await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"),
      `/dashboard must not scroll horizontally at ${width}px`,
    ).toBe(true);

    await page.goto(`${targets.client}/projects/project-a/milestones`);
    await expect(page.getByRole("heading", { name: "Milestones" })).toBeVisible();
    result = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(result.violations, `/projects/:id/milestones at ${width}px`).toEqual([]);
  }
});

const lead = {
  id: "lead-a",
  contactName: "Ada Lovelace",
  company: "Synthetic Studio",
  projectType: "website",
  score: { complexity: "LOW" },
  status: "QUALIFIED",
};

test("owner console leads table passes automated AA checks and exposes scoped headers", async ({
  page,
}) => {
  await page.route(`${targets.api}/api/auth/session`, (route) =>
    route.fulfill({ body: JSON.stringify(ownerSession), contentType: "application/json" }),
  );
  await page.route(`${targets.api}/api/admin/leads?**`, (route) =>
    route.fulfill({
      body: JSON.stringify({ items: [lead], nextCursor: null }),
      contentType: "application/json",
    }),
  );

  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(`${targets.client}/admin/leads`);
    await expect(page.getByRole("heading", { name: "Leads", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ada Lovelace/ })).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(result.violations, `/admin/leads at ${width}px`).toEqual([]);
    expect(
      await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"),
      `/admin/leads must not scroll horizontally at ${width}px`,
    ).toBe(true);
  }

  const headerScopes = await page
    .locator("table.responsive-table th")
    .evaluateAll((headers) => headers.map((header) => header.getAttribute("scope")));
  expect(headerScopes.length).toBeGreaterThan(0);
  expect(headerScopes.every((scope) => scope === "col")).toBe(true);
});

test("owner console empty leads collection passes automated AA checks", async ({ page }) => {
  await page.route(`${targets.api}/api/auth/session`, (route) =>
    route.fulfill({ body: JSON.stringify(ownerSession), contentType: "application/json" }),
  );
  await page.route(`${targets.api}/api/admin/leads?**`, (route) =>
    route.fulfill({
      body: JSON.stringify({ items: [], nextCursor: null }),
      contentType: "application/json",
    }),
  );

  await page.goto(`${targets.client}/admin/leads`);
  await expect(page.getByRole("heading", { name: "Leads", exact: true })).toBeVisible();
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
});
