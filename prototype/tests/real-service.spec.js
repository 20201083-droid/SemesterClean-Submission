import { test, expect } from "@playwright/test";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
test.use({ baseURL: "http://127.0.0.1:5175" });

test("URL 상세는 웹 원문을 새 탭으로 열고 저장한 본문은 별도 다운로드", async ({
  page,
  context,
}) => {
  const content = "공개 페이지 수집 본문 " + Date.now();
  const response = await page.request.post("/api/documents", {
    multipart: {
      file: {
        name: "public-page.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(content),
      },
    },
  });
  expect(response.ok()).toBe(true);
  const { document: doc } = await response.json();
  const sourceUrl = "https://example.com/article?topic=school&week=13";
  try {
    // Exercise the URL detail API contract without an external-site dependency.
    // The saved snapshot and download still use the isolated real backend.
    await page.route("**/api/documents/" + doc.id, (route) =>
      route.fulfill({
        json: { ...doc, source: "url", type: "URL", source_url: sourceUrl },
      }),
    );
    await context.route(sourceUrl, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<h1>Public source page</h1>",
      }),
    );
    await page.goto("/#detail/" + doc.id);
    const original = page.getByRole("link", { name: "원본 웹페이지 열기" });
    await expect(original).toHaveAttribute("href", sourceUrl);
    await expect(original).toHaveAttribute("target", "_blank");
    await expect(original).toHaveAttribute("rel", "noopener noreferrer");
    const [popup] = await Promise.all([
      page.waitForEvent("popup"),
      original.click(),
    ]);
    await expect(popup).toHaveURL(sourceUrl);
    await expect(popup.locator("h1")).toHaveText("Public source page");
    await popup.close();
    await page.getByText("자료 정보 · 저장 위치", { exact: true }).click();
    const snapshot = page.getByRole("link", { name: "저장한 본문 다운로드" });
    await expect(snapshot).toHaveAttribute("href", doc.original_url);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      snapshot.click(),
    ]);
    expect(await readFile(await download.path(), "utf8")).toBe(content);
  } finally {
    await page.request.delete("/api/documents/" + doc.id + "?confirm=true");
  }
});

test("실제 TXT 등록·본문 검색·원본 바이트·메모·새로고침", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mkdir("qa/screenshots/real-service", { recursive: true });
  const dir = await mkdtemp(path.join(os.tmpdir(), "semesterclean-e2e-"));
  const marker = "본문검증" + Date.now();
  const file = path.join(dir, "browser-document.txt");
  const content =
    "데이터베이스 보안의 핵심은 기밀성, 무결성, 가용성이다. " + marker;
  await writeFile(file, content);
  try {
    await page.goto("/#add");
    await page.locator("#real-files").setInputFiles(file);
    await page.locator("[data-upload-start]").click();
    const link = page
      .locator(".job")
      .filter({ hasText: "browser-document.txt" })
      .getByRole("link");
    await expect(link).toBeVisible();
    await expect(page.locator(".job").first()).toContainText("본문 추출 완료");
    await link.click();
    await expect(page.locator(".real-paper")).toContainText(marker);
    const detailUrl = page.url();
    const original = await page
      .getByRole("link", { name: "원본 열기 / 다운로드" })
      .getAttribute("href");
    const response = await page.request.get(original);
    expect(Buffer.compare(await response.body(), await readFile(file))).toBe(0);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "원본 열기 / 다운로드" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("browser-document.txt");
    expect(
      Buffer.compare(
        await readFile(await download.path()),
        await readFile(file),
      ),
    ).toBe(0);
    await page.locator("#real-note").fill("브라우저메모" + marker);
    await page.getByRole("button", { name: "메모 저장", exact: true }).click();
    await expect(page.locator("#toast")).toContainText("SQLite");
    await page.reload();
    await expect(page.locator("#real-note")).toHaveValue(
      "브라우저메모" + marker,
    );
    await page.locator('nav a[href="#library"]').click();
    await page.getByRole("textbox", { name: "자료 찾기" }).fill(marker);
    await page.getByRole("button", { name: "검색", exact: true }).click();
    await expect(page.locator(".doc-card").first()).toContainText(marker);
    await page.screenshot({
      path: "qa/screenshots/real-service/01-search.png",
      fullPage: true,
    });
    await page.locator(".card-main").first().click();
    await page.getByRole("link", { name: "보관함으로 돌아가기" }).click();
    await expect(page.getByRole("textbox", { name: "자료 찾기" })).toHaveValue(
      marker,
    );
    await page.goto("/#relations");
    await expect(page.locator("h1")).toHaveText("자료 탐색");
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(detailUrl);
      await expect(page.locator(".real-paper")).toContainText(marker);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      if (viewport.width !== 1280)
        await page.screenshot({
          path: `qa/screenshots/real-service/detail-${viewport.width}.png`,
          fullPage: true,
        });
    }
    expect(errors).toEqual([]);
  } finally {
    if (
      path.dirname(path.resolve(dir)) !== path.resolve(os.tmpdir()) ||
      !path.basename(dir).startsWith("semesterclean-e2e-")
    )
      throw Error("Unexpected test cleanup target");
    await rm(dir, { recursive: true, force: true });
  }
});
