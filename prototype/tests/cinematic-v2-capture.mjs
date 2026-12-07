import { chromium } from "@playwright/test";
import { mkdir, writeFile, rename } from "node:fs/promises";
const ROOT = "qa/screenshots/cinematic-v2",
  VIDEO = "qa/videos/cinematic-v2",
  record = process.argv.includes("--video");
await mkdir(ROOT, { recursive: true });
if (record) await mkdir(VIDEO, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-webgl"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  ...(record
    ? { recordVideo: { dir: VIDEO, size: { width: 1440, height: 900 } } }
    : {}),
});
const page = await context.newPage(),
  video = page.video(),
  errors = [],
  measurements = {};
page.on("pageerror", (e) => errors.push(e.message));
const settle = async () => {
  await page.waitForFunction(
    () => window.archiveV2 && !window.archiveV2.snapshot().busy,
  );
  await page.waitForTimeout(record ? 2000 : 500);
};
async function shot(name) {
  await page.mouse.move(15, 88);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${ROOT}/${name}.png`, timeout: 60000 });
  const m = await page.evaluate(() => window.archiveV2.snapshot().metrics);
  const { projected, ...rest } = m;
  measurements[name] = rest;
  console.log(
    name,
    JSON.stringify({
      phase: m.phase,
      covers: m.covers,
      fps: m.approxFPS,
      drawCalls: m.drawCalls,
    }),
  );
}
try {
  await page.goto("http://127.0.0.1:5173/experiments/cinematic-3d-v2/");
  await settle();
  await shot("01-hero");
  await page.waitForTimeout(record ? 2500 : 100);
  await page.locator("#enter").click();
  await settle();
  await shot("02-gallery");
  await page.mouse.move(1000, 450);
  await page.mouse.down();
  await page.mouse.move(710, 495, { steps: 40 });
  await page.mouse.up();
  await page.waitForTimeout(1100);
  await shot("03-panorama");
  await page.locator("#reset").click();
  await page.waitForTimeout(900);
  await page.locator("#list-toggle").click();
  await page
    .locator("#search-input")
    .pressSequentially("데이터베이스", { delay: record ? 90 : 0 });
  await page.locator('#finder-list [data-doc="db"]').click();
  await settle();
  await shot("04-focus");
  await page.waitForTimeout(record ? 1800 : 100);
  await page.locator("#back").click();
  await settle();
  await page.locator("#back").click();
  await settle();
  await shot("05-categories");
  await page.locator('#collections [data-collection="school"]').click();
  await settle();
  await shot("06-school");
  await page.locator("#settings-toggle").click();
  await page.locator("#dataset").selectOption("1000");
  await settle();
  await page.locator("#enter").click();
  await settle();
  await shot("07-thousand");
  await page.locator('#crumbs [data-phase="intro"]').click();
  await settle();
} finally {
  await context.close();
}
if (record)
  await rename(await video.path(), `${VIDEO}/SemesterClean-reference-v2.webm`);
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
try {
  await mobile.goto("http://127.0.0.1:5173/experiments/cinematic-3d-v2/");
  await mobile.waitForFunction(() => window.archiveV2);
  await mobile.screenshot({
    path: `ROOT/08-mobile-hero.png`.replace("ROOT", ROOT),
    timeout: 60000,
  });
} finally {
  await mobile.close();
  await browser.close();
}
await writeFile(
  `${ROOT}/metrics.json`,
  JSON.stringify({ measurements, errors }, null, 2),
);
console.log("JavaScript errors", errors);
