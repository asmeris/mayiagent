/* Smoke test: load the runway homepage, start the demo collection, and capture the 3D show. */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.SMOKE_BASE ?? "http://localhost:3000";
const outputDir = process.env.SMOKE_OUTPUT_DIR ?? "research/video";
await mkdir(outputDir, { recursive: true });
const screenshotPath = (fileName) => join(outputDir, fileName);

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("console", (message) => {
  if (message.type() === "error") console.log("[console.error]", message.text().slice(0, 300));
});
page.on("pageerror", (error) => console.log("[pageerror]", String(error).slice(0, 400)));

await page.goto(`${base}/`, { waitUntil: "networkidle" });
await page.screenshot({ path: screenshotPath("runway-gate.png") });
console.log("gate captured");

await page.getByRole("button", { name: /watch the demo collection/i }).click();
await page.waitForSelector(".runway-hud", { timeout: 150000 });
console.log("show started");
await page.waitForTimeout(4000); // mid-walk of look 01
await page.screenshot({ path: screenshotPath("runway-walk.png") });
await page.waitForTimeout(3500); // pose with hologram
await page.screenshot({ path: screenshotPath("runway-pose.png") });
await page.getByRole("button", { name: /look 03: dji osmo pocket 3/i }).click();
await page.locator(".runway-product-media--loaded").waitFor({ timeout: 30000 }).catch(() => undefined);
await page.waitForTimeout(800);
await page.screenshot({ path: screenshotPath("runway-product-media.png") });
await page.getByRole("button", { name: /explore sellers by country/i }).click();
await page.getByRole("dialog", { name: /where can i buy/i }).waitFor();
await page.waitForTimeout(800);
await page.screenshot({ path: screenshotPath("runway-market-map.png") });
await page.getByRole("button", { name: /close country seller explorer/i }).click();
// jump to finale
await page.getByRole("button", { name: /skip to the finale/i }).click();
await page.waitForTimeout(3500);
await page.screenshot({ path: screenshotPath("runway-finale.png") });
console.log("done");
await browser.close();
