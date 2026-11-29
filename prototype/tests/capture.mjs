import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
await mkdir("qa-output", { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-webgl"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
for (const route of [
  "home",
  "add",
  "library",
  "search",
  "detail/db",
  "folders",
  "map",
  "settings",
]) {
  await page.goto("http://127.0.0.1:5173/#" + route);
  await page.waitForTimeout(route === "map" ? 1200 : 250);
  await page.screenshot({
    path: "qa-output/" + route.replace("/", "-") + ".png",
    fullPage: true,
  });
  console.log(
    route,
    await page.title(),
    await page.locator("h1").first().textContent(),
  );
}
await page.setViewportSize({ width: 1280, height: 720 });
await page.goto("http://127.0.0.1:5173/#home");
await page.screenshot({ path: "qa-output/desktop-720.png", fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.screenshot({ path: "qa-output/mobile.png", fullPage: true });
console.log("JavaScript errors:", JSON.stringify(errors));
await browser.close();
