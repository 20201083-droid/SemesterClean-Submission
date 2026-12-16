import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const phase = process.argv[2] || "after";
if (!["before", "after"].includes(phase)) throw Error("Use before or after");
const dir = `qa/screenshots/readability-2/${phase}`;
await mkdir(dir, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  for (const [name, route] of [
    ["01-dashboard", "home"],
    ["02-library", "library"],
    ["03-search", "search"],
    ["04-detail", "detail/db"],
  ]) {
    await page.goto("http://127.0.0.1:5173/#" + route, {
      waitUntil: "networkidle",
    });
    await expect(page.locator("h1")).toBeVisible();
    if (route === "search") {
      await page
        .getByRole("textbox", { name: "자료 통합 검색" })
        .fill("예전에 저장한 데이터베이스 보안 자료");
      await page.getByRole("button", { name: "검색 실행" }).click();
      await expect(page.locator(".result").first()).toBeVisible();
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      scrollTo(0, 0);
    });
    await page.screenshot({ path: `${dir}/${name}.png` });
    await page.screenshot({ path: `${dir}/${name}-full.png`, fullPage: true });
    console.log(phase, name);
  }
} finally {
  await browser.close();
}
