import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile, rename } from "node:fs/promises";
const root = "qa/screenshots/cinematic";
await mkdir(root, { recursive: true });
const video = process.argv.includes("--video");
if (video) await mkdir("qa/videos/cinematic", { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-webgl"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  ...(video
    ? {
        recordVideo: {
          dir: "qa/videos/cinematic",
          size: { width: 1440, height: 900 },
        },
      }
    : {}),
});
const page = await context.newPage();
const recording = page.video(),
  errors = [],
  metrics = {};
page.on("pageerror", (e) => errors.push(e.message));
async function settle() {
  await page.waitForFunction(
    () => window.cinematicDemo && !window.cinematicDemo.snapshot().busy,
  );
  await page.waitForTimeout(video ? 2200 : 600);
}
async function shot(name) {
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${root}/${name}.png`, timeout: 60000 });
  metrics[name] = await page.evaluate(
    () => window.cinematicDemo.snapshot().metrics,
  );
  console.log(name, JSON.stringify(metrics[name]));
}
try {
  await page.goto("http://127.0.0.1:5173/experiments/cinematic-3d/", {
    waitUntil: "networkidle",
  });
  await settle();
  await shot("01-sculpture");
  await page.locator("#begin").click();
  await settle();
  await shot("02-collections");
  await page.locator('#category-list [data-category="school"]').click();
  await settle();
  await shot("03-document-gallery");
  await page.locator('#document-list [data-doc="db"]').click();
  await settle();
  await shot("04-document-focus");
  await page.locator("#back").click();
  await settle();
  await page.locator("#dataset").selectOption("1000");
  await settle();
  await page.locator("#begin").click();
  await settle();
  await shot("05-thousand-collections");
  await page.locator('#category-list [data-category="school"]').click();
  await settle();
  await page.locator("#topics [data-topic]").nth(1).click();
  await settle();
  await shot("06-thousand-gallery");
  await page.locator("#home").click();
  await settle();
  console.log("page errors", errors);
  await writeFile(
    root + "/metrics.json",
    JSON.stringify({ metrics, errors }, null, 2),
  );
} finally {
  await context.close();
  await browser.close();
}
if (video)
  await rename(
    await recording.path(),
    "qa/videos/cinematic/SemesterClean-cinematic.webm",
  );
