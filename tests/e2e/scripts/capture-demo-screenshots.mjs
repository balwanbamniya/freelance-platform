import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const outputDirectory = resolve(import.meta.dirname, "../../../docs/assets/demo");
const demoUrl = "https://clientflow-start-demo.balwanbstudio.workers.dev/demo";

await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  await page.goto(demoUrl, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "A safe, read-only ClientFlow journey." }).waitFor();
  await page.screenshot({ path: resolve(outputDirectory, "guided-workflow.png"), fullPage: true });
} finally {
  await browser.close();
}
