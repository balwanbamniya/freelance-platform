import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";
import { phase2Ids, phase2Tokens } from "../fixtures/local-phase2";
import {
  phase3,
  readCapturedUrl,
  readStagingOwnerEmail,
  readStagingProposalId,
} from "../fixtures/local-phase3";

test.skip(
  e2eTarget !== "local" && process.env.RUN_GUARDED_REMOTE_E2E !== "true",
  "Remote release acceptance requires the explicit guarded operator flag.",
);

test("inquiry converts through proposal acceptance and the milestone review loop", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const localRun = `${Date.now()}-${test.info().retry}`;
  const contactName =
    e2eTarget === "staging" ? "Phase 4 Staging Client" : `${phase3.contactName} ${localRun}`;
  const clientEmail =
    e2eTarget === "staging"
      ? "phase4-staging-client@example.test"
      : `phase3-client-${localRun}@example.test`;
  const proposalTitle =
    e2eTarget === "local" ? `${phase3.proposalTitle} ${localRun}` : phase3.proposalTitle;
  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  if (e2eTarget === "local") {
    await ownerContext.addCookies([
      { name: "clientflow_session", value: phase2Tokens.owner, url: targets.api },
    ]);
  } else {
    const ownerEmail = readStagingOwnerEmail();
    await owner.goto(`${targets.client}/login`);
    await owner.getByLabel("Email address").fill(ownerEmail);
    await owner.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(owner.getByText(/check your email/i)).toBeVisible();
    await owner.goto(readCapturedUrl(ownerEmail, "magic-link"));
    await owner.getByRole("link", { name: "Open owner console" }).click();
    await expect(owner.getByRole("heading", { name: "Run your client workflow" })).toBeVisible();
  }
  const prospectContext = await browser.newContext();
  const prospect = await prospectContext.newPage();

  await prospect.goto(`${targets.start}/inquiry`);
  if (e2eTarget === "staging") {
    // The guarded staging inquiry is submitted in an interactive browser so the
    // real Turnstile widget can complete before this deterministic continuation.
  } else {
    await prospect.getByRole("button", { name: "Web application" }).click();
    await prospect.getByRole("button", { name: "Continue" }).click();
    await prospect.getByRole("button", { name: "User accounts" }).click();
    await prospect.getByRole("button", { name: "Continue" }).click();
    await prospect.getByRole("radio", { name: "Ready to build" }).click();
    await prospect.getByLabel("Working budget").selectOption("5k-10k");
    await prospect.getByLabel("Ideal timeline").selectOption("one-to-two-months");
    await prospect.getByRole("button", { name: "Continue" }).click();
    await prospect.getByLabel("Your name").fill(contactName);
    await prospect.getByLabel("Email").fill(clientEmail);
    await prospect
      .getByLabel("What would make this project successful?")
      .fill("A production-ready client handoff with secure review and approval workflows.");
    await prospect.getByRole("button", { name: "Continue" }).click();
    const submit = prospect.getByRole("button", { name: "Continue to next steps" });
    await expect(submit).toBeEnabled({ timeout: 20_000 });
    await submit.click();
    await expect(prospect.getByRole("heading", { name: `Thanks, ${contactName}.` })).toBeVisible();
  }

  if (e2eTarget === "local") {
    await owner.goto(`${targets.client}/admin/leads`);
    await owner.getByRole("link", { name: new RegExp(contactName) }).click();
    await owner.getByRole("button", { name: "Qualify", exact: true }).click();
    await expect(owner.getByText("QUALIFIED", { exact: true })).toBeVisible();
    await owner.goto(`${targets.client}/admin/proposals`);
    await owner
      .getByLabel("Qualified or discovery lead")
      .selectOption({ label: `${contactName} · QUALIFIED` });
    await owner.getByLabel("Proposal title").fill(proposalTitle);
    await owner.getByLabel("Scope").fill("Build and validate the secure ClientFlow handoff.");
    await owner.getByLabel("Deliverables").fill("Client portal\nMilestone review workflow");
    await owner.getByLabel("Assumptions").fill("Prompt synthetic feedback");
    await owner.getByLabel("Timeline").fill("Four weeks");
    await owner.getByLabel("Amount in minor units").fill("250000");
    await owner.getByLabel("Currency").fill("USD");
    await owner.getByLabel("Revision terms").fill("Two rounds");
    await owner.getByLabel("Support terms").fill("Thirty days");
    await owner.getByLabel("Valid until").fill("2096-10-02");
    await owner.getByLabel("Milestone 1 title").fill("Launch review");
    await owner.getByLabel("Description").last().fill("Review the delivered work.");
    await owner.getByLabel("Due date").fill("2096-10-02");
    await owner.getByRole("button", { name: "Create draft" }).click();
    await expect(owner.getByRole("heading", { name: proposalTitle })).toBeVisible();
    await owner.getByRole("button", { name: "Send proposal" }).click();
    await expect(owner.getByText(/SENT · Revision 1/)).toBeVisible();
  } else {
    await owner.goto(`${targets.client}/admin/proposals/${readStagingProposalId(proposalTitle)}`);
    await expect(owner.getByRole("heading", { name: proposalTitle })).toBeVisible();
  }

  if (e2eTarget === "local") {
    await prospect.goto(readCapturedUrl(clientEmail, "proposal-ready"));
    await expect(prospect.getByRole("heading", { name: proposalTitle })).toBeVisible();
    expect(
      (
        await new AxeBuilder({ page: prospect })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    const accept = prospect.getByRole("button", { name: "Accept proposal" });
    await expect(accept).toBeEnabled({ timeout: 20_000 });
    await accept.click();
    await expect(prospect.getByText(/Check your email to sign in/i)).toBeVisible();
  } else {
    await prospect.goto(`${targets.client}/login`);
    await prospect.getByLabel("Email address").fill(clientEmail);
    await prospect.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(prospect.getByText(/check your email/i)).toBeVisible();
  }
  await prospect.goto(readCapturedUrl(clientEmail, "magic-link"));
  if (e2eTarget === "staging") {
    const openPortal = prospect.getByRole("link", { name: "Open client portal" });
    if (await openPortal.isVisible()) await openPortal.click();
  }
  await expect(prospect.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await prospect.getByRole("link", { name: new RegExp(proposalTitle) }).click();
  await expect(prospect).toHaveURL(/\/projects\/[0-9a-f-]{36}(?:\/.*)?$/);
  const projectId = new URL(prospect.url()).pathname.split("/").filter(Boolean).at(-1);
  if (!projectId) throw new Error("Converted project ID was not exposed by the client route");
  await prospect.getByRole("link", { name: "Milestones" }).click();

  await owner.goto(`${targets.client}/admin/projects`);
  await owner.getByRole("link", { name: new RegExp(proposalTitle) }).click();
  await owner.getByRole("button", { name: "Activate project" }).click();
  await expect(owner.getByText(/ACTIVE · 0% complete/)).toBeVisible();
  await owner.getByRole("button", { name: "Start" }).click();
  await expect(owner.getByText(/Launch review · IN_PROGRESS/)).toBeVisible();
  await owner
    .getByLabel("Preview URL", { exact: true })
    .last()
    .fill("https://preview.example.test/phase3");
  await Promise.all([
    owner.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().includes("/api/admin/projects/") &&
        response.url().includes("/milestones/"),
    ),
    owner.getByRole("button", { name: "Save milestone" }).click(),
  ]);
  await owner.getByRole("button", { name: "Ready for review" }).click();
  await expect(owner.getByText(/Launch review · READY_FOR_REVIEW/)).toBeVisible();

  const clientGetRequests: string[] = [];
  if (e2eTarget === "local") {
    prospect.on("request", (request) => {
      if (request.method() === "GET" && request.url().includes(`/api/projects/${projectId}/`)) {
        clientGetRequests.push(request.url());
      }
    });
  }
  await prospect.reload();
  await expect(prospect.getByLabel("Feedback for Launch review")).toBeVisible();
  if (e2eTarget === "local") {
    expect(clientGetRequests.filter((url) => url.endsWith("/milestones"))).toHaveLength(1);
    expect(
      (
        await new AxeBuilder({ page: prospect })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await prospect
    .getByLabel("Feedback for Launch review")
    .fill("Please make the mobile handoff notes clearer.");
  await prospect.getByRole("button", { name: "Request changes" }).click();
  await expect(prospect.getByText("CHANGES_REQUESTED", { exact: true })).toBeVisible();
  await owner.reload();
  await expect(owner.getByText(/Launch review · CHANGES_REQUESTED/)).toBeVisible();
  await owner.getByRole("button", { name: "Ready for review" }).click();
  await expect(owner.getByText(/Launch review · READY_FOR_REVIEW/)).toBeVisible();
  await prospect.reload();
  await prospect.getByRole("button", { name: "Approve" }).click();
  await expect(prospect.getByText("APPROVED", { exact: true })).toBeVisible();

  await owner.reload();
  await expect(owner.getByText(/Launch review · APPROVED/)).toBeVisible();
  await owner
    .getByLabel("Delivery URL", { exact: true })
    .fill("https://delivery.example.test/phase3");
  await Promise.all([
    owner.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" && response.url().includes("/api/admin/projects/"),
    ),
    owner.getByRole("button", { name: "Save project" }).click(),
  ]);
  await Promise.all([
    owner.waitForResponse(
      (response) =>
        response.request().method() === "POST" && response.url().includes("/api/admin/projects/"),
    ),
    owner.getByRole("button", { name: "Deliver project" }).click(),
  ]);
  await owner.reload();
  await expect(owner.getByText(/DELIVERED · 100% complete/)).toBeVisible();
  await owner.getByLabel("Choose a file").setInputFiles({
    name: "phase4-final-handoff.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("controlled synthetic Phase 4 delivery"),
  });
  await owner.getByLabel("Milestone (optional)").selectOption({ label: "Launch review" });
  await owner.getByRole("button", { name: "Upload file" }).click();
  await expect(owner.getByText("phase4-final-handoff.pdf")).toBeVisible();
  await owner.getByRole("button", { name: "Complete project" }).click();
  await expect(owner.getByText(/COMPLETED · 100% complete/)).toBeVisible();

  clientGetRequests.length = 0;
  await prospect.goto(`${targets.client}/projects/${projectId}/files`);
  await expect(prospect.getByText("phase4-final-handoff.pdf", { exact: true })).toBeVisible();
  if (e2eTarget === "local") {
    expect(clientGetRequests.filter((url) => url.includes("/files"))).toHaveLength(1);
    expect(
      (
        await new AxeBuilder({ page: prospect })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  const download = prospect.waitForEvent("download");
  await prospect.getByRole("button", { name: "Download phase4-final-handoff.pdf" }).click();
  await (await download).cancel();
  await prospect.goto(`${targets.client}/projects/${projectId}/feedback`);
  await prospect.getByLabel("Add feedback").fill("Phase 4 delivery verified in the browser.");
  await Promise.all([
    prospect.waitForResponse(
      (response) => response.request().method() === "POST" && response.url().endsWith("/comments"),
    ),
    prospect.getByRole("button", { name: "Send feedback" }).click(),
  ]);
  await expect(prospect.getByText("Phase 4 delivery verified in the browser.")).toBeVisible();

  await prospect.goto(`${targets.client}/projects/${projectId}/activity`);
  await expect(prospect.getByText("Project completed")).toBeVisible();
  await expect(prospect.getByText("File uploaded")).toBeVisible();
  await expect(prospect.getByText("Feedback added")).toBeVisible();
  await expect(prospect.getByText("Milestone approved")).toBeVisible();
  await expect(prospect.getByText("Changes requested")).toBeVisible();
  const foreignStatus = await prospect.evaluate(
    async ({ api, foreignProject }) =>
      fetch(`${api}/api/projects/${foreignProject}`, { credentials: "include" }).then(
        (response) => response.status,
      ),
    {
      api: targets.api,
      foreignProject:
        e2eTarget === "local" ? phase2Ids.foreignProject : "71000000-0000-4000-8000-000000000099",
    },
  );
  expect(foreignStatus).toBe(404);

  await owner.goto(`${targets.client}/admin/notifications`);
  await expect(
    owner.getByRole("heading", { name: "FILE UPLOADED", exact: true }).first(),
  ).toBeVisible();
  await expect(
    owner.getByRole("heading", { name: "COMMENT CREATED", exact: true }).first(),
  ).toBeVisible();
  await expect(
    owner.getByRole("heading", { name: "PROJECT COMPLETED", exact: true }).first(),
  ).toBeVisible();

  await ownerContext.close();
  await prospectContext.close();
});
