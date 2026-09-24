import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";

test.skip(e2eTarget !== "local", "Uses deterministic synthetic browser fixtures.");

test("owner summary and filtered lead pages stay in the authenticated product", async ({
  page,
}) => {
  const requests: URL[] = [];
  await page.route(`${targets.api}/api/auth/session`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: true,
        expiresAt: 4_000_000_000_000,
        kind: "OWNER",
        clientProjects: [],
        user: { id: "owner", name: "Owner", email: "owner@example.test" },
        workspaces: [{ id: "workspace-a", name: "Studio", slug: "studio", role: "OWNER" }],
      }),
    }),
  );
  await page.route(`${targets.api}/api/admin/summary?**`, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        conversion: { total: 2, converted: 1, percent: 50 },
        activeProjects: 1,
        pendingMilestoneReviews: 1,
        leadStatuses: { INQUIRY: 1, CLIENT_CREATED: 1 },
      }),
    }),
  );
  await page.route(`${targets.api}/api/admin/leads?**`, (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const filtered = url.searchParams.get("search") === "Ada";
    const secondPage = url.searchParams.has("cursor");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        items: secondPage
          ? []
          : [
              {
                id: "lead-a",
                contactName: "Ada",
                company: "Synthetic Studio",
                projectType: "website",
                score: { complexity: "LOW" },
                status: "QUALIFIED",
              },
            ],
        nextCursor: filtered || secondPage ? null : "next-page",
      }),
    });
  });

  await page.goto(`${targets.client}/admin`);
  await expect(page.getByText("Lead conversion: 1 of 2 inquiries (50%)")).toBeVisible();
  await expect(page.getByText("Milestones awaiting review: 1")).toBeVisible();
  await page.goto(`${targets.client}/admin/leads`);
  await expect(page.getByRole("link", { name: /Ada/ })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Page 2")).toBeVisible();
  await page.getByLabel("Search leads").fill("Ada");
  await page.getByLabel("Status").selectOption("QUALIFIED");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("Page 1")).toBeVisible();
  await expect.poll(() => requests.at(-1)?.searchParams.get("search")).toBe("Ada");
  expect(requests.at(-1)?.searchParams.get("status")).toBe("QUALIFIED");
  expect(requests.at(-1)?.searchParams.has("cursor")).toBe(false);
});
