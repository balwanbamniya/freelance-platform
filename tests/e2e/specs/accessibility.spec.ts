import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { e2eTarget, targets } from "../fixtures/foundation";

const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.skip(e2eTarget !== "local", "The full accessibility journey uses isolated local routes.");

test("prospect and login entry states pass automated AA checks at desktop and narrow widths", async ({
  page,
}) => {
  for (const width of [1280, 640, 390]) {
    await page.setViewportSize({ width, height: 850 });
    for (const url of [
      `${targets.start}/start`,
      `${targets.start}/inquiry`,
      `${targets.client}/login`,
    ]) {
      await page.goto(url);
      await expect(page.locator("h1")).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(tags).analyze();
      expect(result.violations, `${url} at ${width}px`).toEqual([]);
      expect(
        await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"),
        `${url} must not scroll horizontally at ${width}px`,
      ).toBe(true);
    }
  }
});

test("keyboard reaches wizard validation and focuses the first error", async ({ page }) => {
  await page.goto(`${targets.start}/inquiry`);
  await expect(page.getByRole("heading", { name: "Tell us what you are planning." })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toBeVisible();
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator(":focus")).toHaveAttribute("id", "inquiry-projectType");
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
});

test("prospect and login entries remain usable at 200% zoom", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const url of [
    `${targets.start}/start`,
    `${targets.start}/inquiry`,
    `${targets.client}/login`,
  ]) {
    await page.goto(url);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate("document.documentElement.style.zoom = '2'");
    expect(
      await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"),
      `${url} must not scroll horizontally at 200% zoom`,
    ).toBe(true);
    await expect(page.getByRole("main")).toBeVisible();
  }
});
