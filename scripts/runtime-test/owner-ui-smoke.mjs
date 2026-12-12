import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(repoRoot, "artifacts", "owner-app", "package.json"));
const { chromium } = require("playwright");
const evidenceDir = path.join(repoRoot, "tmp", "bidwar-runtime-test");
const ownerUrl = process.env.BIDWAR_TEST_OWNER_URL ?? "http://127.0.0.1:5174/owner-app/";
const browser = await chromium.launch({
  headless: true,
  channel: process.env.BIDWAR_TEST_BROWSER_CHANNEL ?? "chrome",
});

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto(ownerUrl, { waitUntil: "networkidle", timeout: 30_000 });
  if (!response || response.status() !== 200) {
    throw new Error(`Owner UI returned HTTP ${response?.status() ?? "no response"}`);
  }

  await page.getByText("Open your owner link to join an auction.", { exact: true }).waitFor({
    state: "visible",
    timeout: 15_000,
  });
  const joinButton = page.getByRole("button", { name: "Join with mobile number" });
  if (!(await joinButton.isVisible())) throw new Error("Owner join button is not visible");

  const apiHealth = await page.evaluate(async () => {
    const result = await fetch("/api/healthz");
    return { status: result.status, body: await result.json() };
  });
  if (apiHealth.status !== 200 || apiHealth.body?.status !== "ok") {
    throw new Error(`Same-origin API health proxy failed: HTTP ${apiHealth.status}`);
  }
  if (pageErrors.length) throw new Error(`Browser page errors: ${pageErrors.join("; ")}`);

  await mkdir(evidenceDir, { recursive: true });
  const screenshotPath = path.join(evidenceDir, "owner-ui.png");
  const reportPath = path.join(evidenceDir, "owner-ui-smoke.json");
  await page.screenshot({ path: screenshotPath, fullPage: true });

  const report = {
    result: "passed",
    ownerUrl,
    ownerHttpStatus: response.status(),
    pageTitle: await page.title(),
    visibleControl: "Join with mobile number",
    apiHealthStatus: apiHealth.status,
    apiHealthBody: apiHealth.body,
    pageErrors,
    screenshotPath,
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
