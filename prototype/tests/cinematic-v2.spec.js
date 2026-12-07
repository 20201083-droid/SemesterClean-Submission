import { test, expect } from "./prototype-fixture.js";
const URL = "/experiments/cinematic-3d-v2/";
const ready = async (page) => {
  await page.waitForFunction(
    () => window.archiveV2 && !window.archiveV2.snapshot().busy,
  );
};
test.describe("Reference-led archive v2", () => {
  test.setTimeout(120000);
  test("연속 조형물, 실제 카메라 진입, 24개 곡면 갤러리와 직접 선택", async ({
    page,
  }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL);
    await ready(page);
    const initial = await page.evaluate(() => window.archiveV2.snapshot());
    expect(initial.metrics.seamGap).toBeLessThan(0.0001);
    expect(initial.metrics.covers).toBe(0);
    await expect(page.locator("#world canvas")).toBeVisible();
    await page.locator("#enter").click();
    await expect(page.locator("body")).toHaveAttribute("data-busy", "true");
    await page
      .locator('#collections [data-collection="school"]')
      .evaluate((el) => {
        el.click();
        el.click();
      });
    await ready(page);
    let snap = await page.evaluate(() => window.archiveV2.snapshot());
    expect(snap.collection).toBeNull();
    expect(snap.metrics.covers).toBe(24);
    expect(snap.metrics.camera[2]).toBeLessThan(initial.metrics.camera[2] - 15);
    await page.mouse.move(900, 450);
    await page.mouse.down();
    await page.mouse.move(740, 450, { steps: 15 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    snap = await page.evaluate(() => window.archiveV2.snapshot());
    const savedPan = snap.metrics.pan;
    const p = snap.metrics.projected.find(
      (x) => x.x > 400 && x.x < 1000 && x.y > 330 && x.y < 570,
    );
    expect(p).toBeTruthy();
    await page.mouse.move(p.x, p.y);
    await expect(page.locator("#hover-tip")).not.toHaveText("");
    await page.mouse.click(p.x, p.y);
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute("data-phase", "focus");
    await expect(page.locator("#document-panel")).toBeVisible();
    await page.locator("#document-panel .related").first().click();
    await ready(page);
    await page.locator("#back").click();
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute("data-phase", "gallery");
    expect(
      await page.evaluate(() => window.archiveV2.snapshot().metrics.pan),
    ).toBeCloseTo(savedPan, 1);
    await page.locator('#crumbs [data-phase="intro"]').click();
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute("data-phase", "intro");
    expect(errors).toEqual([]);
  });
  test("드래그·휠, 카테고리, 검색·미발견, 이동 중단", async ({ page }) => {
    await page.goto(URL);
    await ready(page);
    await page.locator("#scatter").click();
    await page.locator("#stop").click();
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute(
      "data-phase",
      "overview",
    );
    await page.locator('#collections [data-collection="school"]').click();
    await ready(page);
    await page.mouse.move(800, 450);
    await page.mouse.down();
    await page.mouse.move(560, 490, { steps: 15 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    expect(
      Math.abs(
        await page.evaluate(() => window.archiveV2.snapshot().metrics.pan),
      ),
    ).toBeGreaterThan(0.05);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(500);
    expect(
      await page.evaluate(() => window.archiveV2.snapshot().metrics.vertical),
    ).toBeGreaterThan(0.3);
    await page.locator("#list-toggle").click();
    await page
      .getByRole("textbox", { name: "카테고리 또는 자료 검색" })
      .fill("데이터베이스");
    await page.locator("#search-form").getByRole("button").click();
    await page.locator('#finder-list [data-doc="db"]').click();
    await ready(page);
    await expect(page.locator("#document-panel")).toContainText(
      "데이터베이스 보안",
    );
    await expect(page.locator("#document-panel .original")).toHaveAttribute(
      "href",
      "/#detail/db",
    );
    await page.locator("#back").click();
    await ready(page);
    expect(
      await page.evaluate(() => window.archiveV2.snapshot().collection),
    ).toBe("school");
    await page.locator("#list-toggle").click();
    await page.locator("#search-input").fill("존재하지않는자료XYZ");
    await expect(page.locator("#finder-list")).toContainText("없습니다");
    await page.keyboard.press("Escape");
    await expect(page.locator("#finder")).not.toBeVisible();
  });
  test("10·100·1000개 유한 렌더, 페이지 교체, 환경 옵션, 반응형", async ({
    page,
  }) => {
    await page.goto(URL);
    await ready(page);
    await page.locator("#settings-toggle").click();
    await page.locator("#reduced").check();
    await page.locator('[data-close="settings"]').click();
    for (const size of ["10", "100", "1000"]) {
      await page.locator("#settings-toggle").click();
      await page.locator("#dataset").selectOption(size);
      await ready(page);
      await page.locator("#enter").click();
      await ready(page);
      const m = await page.evaluate(() => window.archiveV2.snapshot().metrics);
      expect(m.covers).toBe(Math.min(24, Number(size)));
      expect(m.geometries).toBeLessThanOrEqual(60);
      expect(m.textures).toBeLessThanOrEqual(29);
      if (size !== "10") {
        const ids = await page.evaluate(
          () => window.archiveV2.snapshot().visibleIds,
        );
        await page.locator("#next-page").click();
        await ready(page);
        expect(
          await page.evaluate(() => window.archiveV2.snapshot().visibleIds),
        ).not.toEqual(ids);
        expect(
          (await page.evaluate(() => window.archiveV2.snapshot().metrics))
            .textures,
        ).toBeLessThanOrEqual(29);
      }
    }
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      await page.locator("#list-toggle").click();
      await expect(page.locator("#finder")).toBeVisible();
      await page.locator('[data-close="finder"]').click();
    }
    await page.locator("#settings-toggle").click();
    await page.locator("#quality").selectOption("low");
    expect(
      (await page.evaluate(() => window.archiveV2.snapshot().metrics)).quality,
    ).toBe("low");
    await page.locator("#quality").selectOption("high");
    expect(
      (await page.evaluate(() => window.archiveV2.snapshot().metrics)).quality,
    ).toBe("high");
  });
  test("표지에 문서 제목·본문·출처를 표시하고 미확보 자료를 구분", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.coverPaintedText = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        if (this.canvas.width === 640 && this.canvas.height === 800)
          window.coverPaintedText.push(String(value));
        return original.call(this, value, ...args);
      };
    });
    await page.goto(URL);
    await ready(page);
    await page.locator("#settings-toggle").click();
    await page.locator("#reduced").check();
    await page.locator("#dataset").selectOption("10");
    await ready(page);
    await page.locator("#enter").click();
    await ready(page);
    const painted = await page.evaluate(() =>
      window.coverPaintedText.join("\n"),
    );
    for (const content of [
      "데이터베이스 보안",
      "최소 권한",
      "150,000원",
      "대여 신청",
      "새벽의 바람",
      "업로드 보관",
      "연결 폴더",
      "대표 이미지 미확보",
      "원본 이미지 없음",
      "샘플 재현",
    ])
      expect(painted).toContain(content);
    expect(painted).not.toContain("WAYS OF SEEING");
    const genericSheet = await page.evaluate(async () => {
      const { drawPreview } =
        await import("/experiments/cinematic-3d-v2/preview.js");
      window.coverPaintedText = [];
      drawPreview({
        id: "generic-sheet",
        title: "리서치 목록.xlsx",
        type: "XLSX",
        cat: "학교",
        collection: "school",
        text: ["리서치 참고 목록입니다."],
        tags: ["리서치"],
        date: "2026-12-07",
        source: "copy",
      });
      return window.coverPaintedText.join("\n");
    });
    expect(genericSheet).toContain("기록 목록");
    expect(genericSheet).not.toContain("예산 집행");
    await expect(page.locator("#count-label")).toContainText(
      "10개 자료 중 10개 표시",
    );
    await page.locator("#list-toggle").click();
    await page.locator("#search-input").fill("데이터베이스");
    await page.locator('#finder-list [data-doc="db"]').click();
    await ready(page);
    await expect(page.locator("#document-panel")).toContainText("연결 폴더");
    await expect(page.locator("#document-panel")).toContainText(
      "실제 파일 변환 결과가 아닙니다",
    );
  });
  test("WebGL 비지원 대체 탐색, 사용자 저장소 비침범", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("semesterclean.prototype.v1", "untouched-sentinel");
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return String(type).includes("webgl")
          ? null
          : get.call(this, type, ...rest);
      };
    });
    await page.goto(URL);
    await ready(page);
    await expect(page.locator("#fallback")).toBeVisible();
    await page.locator("#fallback-list").click();
    await page.locator("#search-input").fill("데이터베이스");
    await page.locator('#finder-list [data-doc="db"]').click();
    await ready(page);
    await expect(page.locator("#document-panel")).toContainText(
      "데이터베이스 보안",
    );
    expect(
      await page.evaluate(() =>
        localStorage.getItem("semesterclean.prototype.v1"),
      ),
    ).toBe("untouched-sentinel");
    await expect(page.locator("#fallback")).not.toBeVisible();
  });
});
