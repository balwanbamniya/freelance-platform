import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";
import { phase2Ids, phase2Tokens } from "../fixtures/local-phase2";

test.skip(
  e2eTarget !== "local",
  "The deterministic Phase 2 journey uses isolated local D1 sessions.",
);

test("owner and client complete a revision, approval, delivery, and completion journey", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const ownerContext = await browser.newContext();
  const clientContext = await browser.newContext();
  await ownerContext.addCookies([
    { name: "clientflow_session", value: phase2Tokens.owner, url: targets.api },
  ]);
  await clientContext.addCookies([
    { name: "clientflow_session", value: phase2Tokens.client, url: targets.api },
  ]);
  const owner = await ownerContext.newPage();
  const client = await clientContext.newPage();

  await owner.goto(`${targets.client}/admin/clients`);
  await owner.getByLabel("Client name").fill("Phase 2 Synthetic Client");
  await owner.getByLabel("Primary email").fill("phase2-client@example.test");
  await owner.getByLabel("Company").fill("Synthetic Studio");
  await owner.getByRole("button", { name: "Create client" }).click();
  await expect(owner.getByRole("link", { name: "Phase 2 Synthetic Client" })).toBeVisible();
  await owner.goto(`${targets.client}/admin/projects`);
  await owner.getByLabel("Client").selectOption({ label: "Phase 2 Synthetic Client" });
  await owner.getByLabel("Project name").fill("Phase 2 Synthetic Engagement");
  await owner.getByLabel("Description").fill("Synthetic production-topology review journey.");
  await owner.getByLabel("Target date").fill("2027-01-15");
  await owner.getByLabel("Preview URL").fill("https://preview.example.test/phase2");
  await owner.getByLabel("Delivery URL").fill("https://delivery.example.test/phase2");
  await owner.getByRole("button", { name: "Create project" }).click();
  const projectLink = owner.getByRole("link", { name: /Phase 2 Synthetic Engagement/ });
  await expect(projectLink).toBeVisible();
  const projectHref = await projectLink.getAttribute("href");
  const projectId = projectHref?.split("/").at(-1);
  if (!projectId) throw new Error("Created project ID was not exposed by the owner route");
  await projectLink.click();
  await owner.getByLabel("Client user name").fill("Phase 2 Client");
  await owner.getByLabel("Client user email").fill("phase2-client@example.test");
  await owner.getByRole("button", { name: "Send client sign-in link" }).click();
  await expect(
    owner.getByText("Client access was provisioned and the sign-in link was sent."),
  ).toBeVisible();
  await owner.getByLabel("Title", { exact: true }).fill("Design review");
  await owner
    .getByLabel("Description", { exact: true })
    .last()
    .fill("Review the responsive design.");
  await owner.getByLabel("Due date", { exact: true }).fill("2027-01-10");
  await owner
    .getByLabel("Preview URL", { exact: true })
    .last()
    .fill("https://preview.example.test/phase2-v1");
  await owner.getByRole("button", { name: "Add milestone" }).click();
  await expect(owner.getByText(/Design review · PLANNED/)).toBeVisible();
  await owner.getByRole("button", { name: "Activate project" }).click();
  await expect(owner.getByText(/ACTIVE · 0% complete/)).toBeVisible();
  await owner.getByRole("button", { name: "Start" }).click();
  await owner.getByRole("button", { name: "Ready for review" }).click();
  await expect(owner.getByText(/Design review · READY_FOR_REVIEW/)).toBeVisible();

  await client.goto(`${targets.client}/projects`);
  await client.getByRole("link", { name: /Phase 2 Synthetic Engagement/ }).click();
  await client.getByRole("link", { name: "Milestones" }).click();
  await client.getByLabel("Feedback for Design review").fill("Please tighten the mobile spacing.");
  await client.getByRole("button", { name: "Request changes" }).click();
  await expect(client.getByText("CHANGES_REQUESTED")).toBeVisible();

  await owner.reload();
  await owner.getByRole("button", { name: "Ready for review" }).click();
  await expect(owner.getByText(/Design review · READY_FOR_REVIEW/)).toBeVisible();
  await client.reload();
  await client.getByRole("button", { name: "Approve" }).click();
  await expect(client.getByText("APPROVED", { exact: true })).toBeVisible();

  await owner.reload();
  await owner.getByRole("button", { name: "Deliver project" }).click();
  await owner.getByLabel("Choose a file").setInputFiles({
    name: "final-handoff.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("synthetic final handoff"),
  });
  await owner.getByLabel("Milestone (optional)").selectOption({ label: "Design review" });
  await owner.getByRole("button", { name: "Upload file" }).click();
  await expect(owner.getByText("final-handoff.pdf")).toBeVisible();
  await expect(owner.getByText(/DELIVERED · 100% complete/)).toBeVisible();
  await client.goto(`${targets.client}/projects/${projectId}/files`);
  await expect(client.getByRole("heading", { name: "Final delivery" })).toBeVisible();
  const download = client.waitForEvent("download");
  await client.getByRole("button", { name: "Download final-handoff.pdf" }).click();
  await (await download).cancel();
  await owner.getByRole("button", { name: "Complete project" }).click();
  await expect(owner.getByText(/COMPLETED · 100% complete/)).toBeVisible();

  await client.goto(`${targets.client}/projects/${projectId}/feedback`);
  await client.getByLabel("Add feedback").fill("The final handoff file is ready to archive.");
  await Promise.all([
    client.waitForResponse(
      (response) => response.request().method() === "POST" && response.url().endsWith("/comments"),
    ),
    client.getByRole("button", { name: "Send feedback" }).click(),
  ]);
  await expect(client.getByText("The final handoff file is ready to archive.")).toBeVisible();

  await client.goto(`${targets.client}/projects/${projectId}/activity`);
  await expect(client.getByText("Project completed")).toBeVisible();
  await expect(client.getByText("Milestone approved")).toBeVisible();
  await expect(client.getByText("Changes requested")).toBeVisible();
  const foreignStatus = await client.evaluate(
    async ({ api, projectId }) =>
      fetch(`${api}/api/projects/${projectId}`, { credentials: "include" }).then(
        (response) => response.status,
      ),
    { api: targets.api, projectId: phase2Ids.foreignProject },
  );
  expect(foreignStatus).toBe(404);

  await owner.goto(`${targets.client}/admin/notifications`);
  await expect(owner.getByRole("heading", { name: "FILE UPLOADED" })).toBeVisible();
  await expect(owner.getByRole("heading", { name: "COMMENT CREATED" })).toBeVisible();
  await expect(owner.getByRole("heading", { name: "PROJECT COMPLETED" })).toBeVisible();

  await ownerContext.close();
  await clientContext.close();
});

test("project file controls remain keyboard reachable on mobile", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
  await context.addCookies([
    { name: "clientflow_session", value: phase2Tokens.owner, url: targets.api },
  ]);
  const page = await context.newPage();
  await page.goto(`${targets.client}/admin/projects/${phase2Ids.holdingProject}`);
  await expect(page.getByLabel("Choose a file")).toBeVisible();
  await page.getByLabel("Choose a file").focus();
  await expect(page.getByLabel("Choose a file")).toBeFocused();
  await expect(page.getByLabel("Milestone (optional)")).toBeVisible();
  await context.close();
});
