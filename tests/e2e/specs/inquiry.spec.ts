import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";

test.skip(e2eTarget !== "local", "The controlled Turnstile journey runs against local test keys.");

for (const device of [
  { name: "desktop", viewport: { height: 900, width: 1_280 } },
  { name: "mobile", viewport: { height: 844, width: 390 } },
] as const) {
  test(`submits a protected inquiry on ${device.name}`, async ({ page }) => {
    await page.setViewportSize(device.viewport);
    let submitted: unknown;
    await page.route(`${targets.api}/api/inquiries`, async (route) => {
      if (route.request().method() === "OPTIONS") {
        await route.fulfill({
          headers: {
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Origin": targets.start,
          },
          status: 204,
        });
        return;
      }

      submitted = route.request().postDataJSON();
      await route.fulfill({
        body: JSON.stringify({ accepted: true }),
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": targets.start },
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
    await page.getByLabel("Email").fill("ADA@EXAMPLE.COM");
    await page
      .getByLabel("What would make this project successful?")
      .fill("A focused dashboard that makes the daily client workflow faster.");
    await page.getByRole("button", { name: "Continue" }).click();

    const submit = page.getByRole("button", { name: "Continue to next steps" });
    await expect(submit).toBeEnabled({ timeout: 20_000 });
    await submit.click();

    await expect(page.getByRole("heading", { name: "Thanks, Ada Lovelace." })).toBeVisible();
    expect(submitted).toMatchObject({
      brief: {
        contactName: "Ada Lovelace",
        email: "ada@example.com",
        projectType: "web-application",
        requirements: ["user-accounts"],
      },
      turnstileToken: expect.any(String),
    });
  });
}
