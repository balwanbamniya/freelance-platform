import { expect, test } from "@playwright/test";
import { targets } from "../fixtures/foundation";

const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test("start shell renders its start, inquiry, and SPA fallback routes", async ({ page }) => {
  await page.goto(targets.start);
  await expect(
    page.getByRole("heading", { name: "A clear first step for your next project." }),
  ).toBeVisible();
  await expect(page.locator("header")).toContainText("ClientFlow");

  const inquiryResponse = await page.goto(`${targets.start}/inquiry`);
  expect(inquiryResponse?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Tell us what you are planning." })).toBeVisible();

  const fallbackResponse = await page.goto(`${targets.start}/synthetic-missing-route`);
  expect(fallbackResponse?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
});

test("client shell renders its root and protects authenticated SPA deep links", async ({
  page,
}) => {
  await page.goto(targets.client);
  await expect(page.getByRole("heading", { name: "Sign in to ClientFlow" })).toBeVisible();
  await expect(page.locator("header")).toContainText("ClientFlow");

  const fallbackResponse = await page.goto(`${targets.client}/projects/synthetic-project`);
  expect(fallbackResponse?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Sign in to ClientFlow" })).toBeVisible();

  const projectsResponse = await page.goto(`${targets.client}/projects`);
  expect(projectsResponse?.status()).toBe(200);
  await expect(page).toHaveURL(`${targets.client}/login`);
  await expect(page.getByRole("heading", { name: "Sign in to ClientFlow" })).toBeVisible();
});

for (const frontend of ["start", "client"] as const) {
  test(`${frontend} browser origin can call the API health route`, async ({ page }) => {
    await page.goto(targets[frontend]);

    const result = await page.evaluate(async (apiUrl) => {
      const response = await fetch(`${apiUrl}/health`, { credentials: "include" });
      return {
        body: await response.json(),
        requestId: response.headers.get("X-Request-ID"),
        status: response.status,
      };
    }, targets.api);

    expect(result.status).toBe(200);
    expect(result.body).toEqual({ status: "ok" });
    expect(result.requestId).toMatch(requestIdPattern);
  });
}

test("API exposes safe health and not-found contracts", async ({ request }) => {
  const health = await request.get(`${targets.api}/health`, {
    headers: { Origin: targets.start },
  });
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
  expect(health.headers()["access-control-allow-origin"]).toBe(targets.start);

  const missing = await request.get(`${targets.api}/synthetic-missing-route`, {
    headers: { Origin: targets.client },
  });
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({
    error: {
      code: "NOT_FOUND",
      message: "The requested resource was not found.",
    },
  });
  expect(missing.headers()["x-request-id"]).toMatch(requestIdPattern);
});
