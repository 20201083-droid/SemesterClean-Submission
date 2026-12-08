import { test, expect } from "@playwright/test";
test.use({ baseURL: "http://127.0.0.1:5175" });

test("통합 별칭·검색 결과 일관성·카테고리 실제 CRUD·문서 보존", async ({
  page,
}) => {
  const stamp = Date.now();
  const name = "직접분류" + stamp;
  const r = await page.request.post("/api/documents", {
    multipart: {
      file: {
        name: "분류문서" + stamp + ".txt",
        mimeType: "text/plain",
        buffer: Buffer.from("분류검증 접근 통제 최소 권한 " + stamp),
      },
    },
  });
  const doc = (await r.json()).document;
  let categoryId;
  try {
    await page.goto("/#home");
    await expect(page).toHaveURL(/#library$/);
    await expect(page.locator("nav a")).toHaveCount(2);
    await page.locator("[data-manage-categories]").click();
    await page.locator("#category-create input").fill(name);
    await page.locator("#category-create button").click();
    const row = page
      .locator("[data-category-row]")
      .filter({ has: page.locator(`input[value="${name}"]`) });
    await expect(row).toBeVisible();
    categoryId = await row.getAttribute("data-category-row");
    await row.locator("input").fill(name + "수정");
    await row.getByRole("button", { name: "이름 저장" }).click();
    await page.getByRole("button", { name: "카테고리 관리 닫기" }).click();
    await page.goto("/#detail/" + doc.id);
    await page.getByLabel("문서 카테고리").selectOption(categoryId);
    await expect(page.locator(".category-editor")).toContainText("직접 지정");
    await page.goto("/#library");
    await page.locator("#real-category").selectOption(name + "수정");
    await expect(page.locator(".doc-card")).toHaveCount(1);
    await page.locator("#real-search input").fill("접근 통제");
    await page.locator("#real-search button").click();
    const before = await page.locator(".result-heading h2").textContent();
    await page.goto("/#search");
    await expect(page.locator(".result-heading h2")).toHaveText(before);
    await page.locator("[data-manage-categories]").click();
    await page.locator(`[data-category-delete="${categoryId}"]`).click();
    await expect(page.locator("#category-delete-confirm")).toContainText(
      "문서 1개",
    );
    await page.locator("#category-delete-confirm .danger").click();
    await expect(
      page.locator(`[data-category-row="${categoryId}"]`),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "카테고리 관리 닫기" }).click();
    const current = await (
      await page.request.get("/api/documents/" + doc.id)
    ).json();
    expect(current.category_id).toBe("uncategorized");
    expect(current.content).toContain("접근 통제");
  } finally {
    if (categoryId) await page.request.delete("/api/categories/" + categoryId);
    await page.request.delete("/api/documents/" + doc.id + "?confirm=true");
  }
});

test("메모·자료 작성 초안 복귀와 새로고침·대상 파일 삭제 확인·빈 페이지", async ({
  page,
}) => {
  const stamp = Date.now();
  const r = await page.request.post("/api/documents", {
    multipart: {
      file: {
        name: "아주긴한글자료명_".repeat(10) + stamp + ".txt",
        mimeType: "text/plain",
        buffer: Buffer.from("초안보존 실제자료 " + stamp),
      },
    },
  });
  const doc = (await r.json()).document;
  try {
    await page.goto("/#detail/" + doc.id);
    await page.locator("#real-note").fill("저장하지 않은 메모 " + stamp);
    await page
      .getByRole("link", { name: "관련 자료 보기", exact: true })
      .click();
    await page.locator("[data-context-back]").click();
    await expect(page.locator("#real-note")).toHaveValue(
      "저장하지 않은 메모 " + stamp,
    );
    await page.reload();
    await expect(page.locator("#real-note")).toHaveValue(
      "저장하지 않은 메모 " + stamp,
    );
    await page.goto("/#add");
    await page.locator("#real-create-note input").fill("작성중 제목");
    await page.locator("#real-create-note textarea").fill("작성중 내용");
    await page.locator('nav a[href="#library"]').click();
    await page.locator(".add-main").click();
    await expect(page.locator("#real-create-note textarea")).toHaveValue(
      "작성중 내용",
    );
    await page.reload();
    await expect(page.locator("#real-create-note input")).toHaveValue(
      "작성중 제목",
    );
    await page.goto("/#detail/" + doc.id);
    await page.locator(".doc-menu summary").click();
    await page.locator("[data-remove-doc]").click();
    await expect(page.getByRole("dialog")).toContainText(doc.filename);
    await expect(
      page.getByRole("button", { name: "취소", exact: true }),
    ).toBeFocused();
    await page.getByRole("button", { name: "취소", exact: true }).click();
    expect((await page.request.get(doc.original_url)).status()).toBe(200);
    await page.goto("/#library");
    await page.locator("#real-search input").fill("zznonexistent" + stamp);
    await page.locator("#real-search button").click();
    // A type with no indexed documents guarantees a genuinely empty filtered scope.
    await page.locator("#real-kind").selectOption("JPG");
    await expect(page.locator(".pagination")).toContainText("0–0 / 0");
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  } finally {
    await page.request.delete("/api/documents/" + doc.id + "?confirm=true");
  }
});

test("AI 질문의 제어 분리·30분 캐시와 동의 발췌 비저장·만료", async ({
  page,
}) => {
  // This is a browser storage-policy test, not evidence of a live AI call.
  await page.goto("/#library");
  await page.getByRole("tab", { name: "내 자료에 질문", exact: true }).click();
  await expect(page.locator("#real-sort")).toHaveCount(0);
  await expect(page.locator("[data-view]")).toHaveCount(0);
  await page.locator("#rag-question").fill("자료에 관한 임시 질문");
  await page.reload();
  await expect(page.locator("#rag-question")).toHaveValue(
    "자료에 관한 임시 질문",
  );
  const storage = await page.evaluate(() =>
    sessionStorage.getItem("semesterclean.rag"),
  );
  expect(storage).not.toContain("evidence_token");
  expect(storage).not.toContain("consent_doc_ids");
  await page.evaluate(() => {
    const v = JSON.parse(sessionStorage.getItem("semesterclean.rag"));
    v.expires = Date.now() - 1;
    sessionStorage.setItem("semesterclean.rag", JSON.stringify(v));
  });
  await page.reload();
  await page.getByRole("tab", { name: "내 자료에 질문", exact: true }).click();
  await expect(page.locator("#rag-question")).toHaveValue("");
});

test("긴 한글 자료의 카드·목록·날짜·활성 검색 버튼 대비와 해상도", async ({
  page,
}) => {
  const stamp = Date.now();
  const filename = "긴한글파일명_".repeat(12) + stamp + ".txt";
  const response = await page.request.post("/api/documents", {
    multipart: {
      file: {
        name: filename,
        mimeType: "text/plain",
        buffer: Buffer.from(
          "접근통제 보안 관련 긴 본문입니다. ".repeat(60) + stamp,
        ),
      },
    },
  });
  const doc = (await response.json()).document;
  try {
    await page.goto("/#library");
    await page.locator("#real-search input").fill(String(stamp));
    await page.locator("#real-search button").click();
    await expect(page.locator(".result-heading h2")).toHaveText(
      "검색 결과 1개",
    );
    await page.waitForLoadState("networkidle");
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      for (const mode of ["list", "grid"]) {
        const target = page.locator(`[data-view="${mode}"]`);
        if (await target.count()) {
          await target.click();
          await expect(
            page.locator(`[data-view="${mode === "list" ? "grid" : "list"}"]`),
          ).toBeVisible();
          await page.waitForLoadState("networkidle");
        }
        await expect(
          page.locator(".card-title").filter({ hasText: filename }),
        ).toHaveAttribute("title", filename);
        const box = await page
          .locator(".doc-card")
          .filter({ hasText: filename })
          .boundingBox();
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      }
    }
    const contrast = await page
      .locator("#real-search button")
      .evaluate((el) => {
        const s = getComputedStyle(el);
        const lum = (color) => {
          const rgb = color
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number)
            .map((n) => {
              n /= 255;
              return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
            });
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        };
        const a = lum(s.color),
          b = lum(s.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await expect(
      page.locator(".doc-card").filter({ hasText: filename }).locator("time"),
    ).toHaveAttribute("datetime", doc.created);
  } finally {
    await page.request.delete("/api/documents/" + doc.id + "?confirm=true");
  }
});
