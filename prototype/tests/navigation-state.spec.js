import { test, expect } from "@playwright/test";
test.use({ baseURL: "http://127.0.0.1:5175" });
test("화면 전환 응답 대기 중 입력한 검색어를 보존한다", async ({ page }) => {
  const marker = "화면전환검색어검증" + Date.now();
  const uploaded = await page.request.post("/api/documents", {
    multipart: {
      file: {
        name: "navigation.txt",
        mimeType: "text/plain",
        buffer: Buffer.from(marker),
      },
    },
  });
  const doc = (await uploaded.json()).document;
  let release;
  try {
    await page.goto("/#library");
    await expect(page.locator("h1")).toHaveText("자료 보관함");
    await expect(page.locator("#real-search input")).toBeVisible();
    await page.route(
      "**/api/overview",
      async (route) => {
        await new Promise((resolve) => {
          release = resolve;
        });
        await route.continue();
      },
      { times: 1 },
    );
    await page.locator("[data-view]").click();
    await expect.poll(() => Boolean(release)).toBe(true);
    await page.locator("#real-search input").fill(marker);
    release();
    await expect(page.locator("h1")).toHaveText("자료 보관함");
    await expect(page.locator("#real-search input")).toHaveValue(marker);
    await page.locator("#real-search button").click();
    await expect(page.locator(".doc-card").first()).toContainText(
      "navigation.txt",
    );
  } finally {
    release?.();
    await page.unrouteAll({ behavior: "wait" });
    await page.request.delete("/api/documents/" + doc.id + "?confirm=true");
  }
});
