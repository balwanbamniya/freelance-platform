import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";

test.describe("public demo showcase", () => {
  test.skip(e2eTarget !== "demo", "The isolated public demo is checked only with E2E_TARGET=demo.");

  test("serves the guided tour while concealing all mutable product routes", async ({
    page,
    request,
  }) => {
    await page.goto(`${targets.start}/demo`);
    await expect(
      page.getByRole("heading", { name: "A safe, read-only ClientFlow journey." }),
    ).toBeVisible();
    await expect(
      page.getByText(
        /actions, email, sign-in, downloads and production access are deliberately disabled/i,
      ),
    ).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);

    const overview = await request.get(`${targets.api}/api/demo/overview`, {
      headers: { Origin: targets.start },
    });
    expect(overview.status()).toBe(200);
    const body = await overview.text();
    expect(body).not.toContain("@example.test");
    expect(body).not.toContain("r2_key");

    for (const path of [
      "/api/auth/request",
      "/api/inquiries",
      "/api/public/proposals/not-a-token",
    ]) {
      expect((await request.post(`${targets.api}${path}`)).status()).toBe(404);
    }
    expect((await request.get(`${targets.api}/api/projects/not-a-project`)).status()).toBe(404);
  });
});
