import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";

test.skip(
  e2eTarget !== "local",
  "This deterministic cross-app journey uses synthetic local API fixtures.",
);

test("submits an inquiry and qualifies it in the owner console", async ({ page }) => {
  let submittedBrief: Record<string, unknown> = {};
  await page.route(`${targets.api}/api/inquiries`, async (route) => {
    submittedBrief = route.request().postDataJSON().brief;
    await route.fulfill({
      body: JSON.stringify({ accepted: true }),
      contentType: "application/json",
      status: 201,
    });
  });

  await page.goto(`${targets.start}/inquiry`);
  await page.getByRole("button", { name: "Web application" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "User accounts" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: "Ready to build" }).click();
  await page.getByLabel("Working budget").selectOption("2k-5k");
  await page.getByLabel("Ideal timeline").selectOption("flexible");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Your name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.com");
  await page
    .getByLabel("What would make this project successful?")
    .fill("A focused dashboard that makes the daily client workflow faster.");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue to next steps" }).click();
  await expect(page.getByRole("heading", { name: "Thanks, Ada Lovelace." })).toBeVisible();

  let status = "INQUIRY";
  const detail = () => ({
    id: "lead-e2e",
    contactName: submittedBrief.contactName,
    contactEmail: submittedBrief.email,
    company: null,
    projectType: submittedBrief.projectType,
    budgetRange: submittedBrief.budgetRange,
    timeline: submittedBrief.timeline,
    status,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    score: {
      points: 1,
      complexity: "LOW",
      suggestedEngagement: "2-3 weeks",
      reasons: ["Authentication adds account and access-control work."],
    },
    brief: {
      projectSummary: submittedBrief.projectSummary,
      requirements: submittedBrief.requirements,
      integrations: submittedBrief.integrations,
      designReadiness: submittedBrief.designReadiness,
      requiresAuthentication: submittedBrief.requiresAuthentication,
      requiresPayments: submittedBrief.requiresPayments,
      existingUrl: null,
      referenceUrls: [],
    },
    allowedNextStatuses:
      status === "INQUIRY" ? ["QUALIFIED", "DISQUALIFIED", "LOST"] : ["DISCOVERY", "LOST"],
    activity: [
      {
        id: "created",
        actorType: "PUBLIC",
        eventType: "INQUIRY_CREATED",
        metadata: {},
        createdAt: Date.now(),
      },
      ...(status === "QUALIFIED"
        ? [
            {
              id: "qualified",
              actorType: "AUTHENTICATED",
              eventType: "LEAD_QUALIFIED",
              metadata: { fromStatus: "INQUIRY", toStatus: "QUALIFIED" },
              createdAt: Date.now(),
            },
          ]
        : []),
    ],
  });

  await page.route(`${targets.api}/api/auth/session`, (route) =>
    route.fulfill({
      body: JSON.stringify({
        authenticated: true,
        expiresAt: 4_000_000_000_000,
        kind: "OWNER",
        user: { id: "owner", email: "owner@test.invalid", name: "Owner" },
        workspaces: [{ id: "workspace-a", name: "Workspace A", slug: "a", role: "OWNER" }],
      }),
      contentType: "application/json",
    }),
  );
  await page.route(`${targets.api}/api/admin/leads?**`, (route) =>
    route.fulfill({
      body: JSON.stringify({ items: [detail()], nextCursor: null }),
      contentType: "application/json",
    }),
  );
  await page.route(`${targets.api}/api/admin/leads/lead-e2e?**`, (route) =>
    route.fulfill({ body: JSON.stringify(detail()), contentType: "application/json" }),
  );
  await page.route(`${targets.api}/api/admin/leads/lead-e2e/activity?**`, (route) =>
    route.fulfill({
      body: JSON.stringify({
        items: detail().activity.map(({ metadata: _metadata, ...event }) => event),
        nextCursor: null,
      }),
      contentType: "application/json",
    }),
  );
  await page.route(`${targets.api}/api/admin/leads/lead-e2e/status`, async (route) => {
    status = route.request().postDataJSON().status;
    await route.fulfill({ body: JSON.stringify(detail()), contentType: "application/json" });
  });

  await page.goto(`${targets.client}/admin/leads`);
  await page.getByRole("link", { name: /Ada Lovelace/ }).click();
  await expect(page.getByRole("heading", { name: "Ada Lovelace" })).toBeVisible();
  await expect(page.getByText("1/10 · LOW")).toBeVisible();
  await page.getByRole("button", { name: "Qualify", exact: true }).click();
  await expect(page.getByText("QUALIFIED", { exact: true })).toBeVisible();
  await expect(page.getByText("LEAD QUALIFIED")).toBeVisible();
});
