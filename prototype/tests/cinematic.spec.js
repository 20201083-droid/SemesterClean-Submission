import { test, expect } from "./prototype-fixture.js";
const URL = "/experiments/cinematic-3d/";
test.describe("Cinematic independent 3D exploration", () => {
  test.setTimeout(120000);
  const ready = async (page) => {
    await page.waitForFunction(
      () => window.cinematicDemo && !window.cinematicDemo.snapshot().busy,
    );
  };
  test("조형물·분산·실제 카메라 이동·문서 포커스·반복 클릭·중단", async ({
    page,
  }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL);
    await ready(page);
    await expect(page.locator("#stage canvas")).toBeVisible();
    const intro = await page.evaluate(
      () => window.cinematicDemo.snapshot().metrics.camera,
    );
    await page.locator("#begin").click();
    await expect(page.locator("body")).toHaveAttribute("data-busy", "true");
    await page
      .locator('#category-list [data-category="school"]')
      .evaluate((el) => {
        el.click();
        el.click();
      });
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute(
      "data-phase",
      "overview",
    );
    const overview = await page.evaluate(
      () => window.cinematicDemo.snapshot().metrics.camera,
    );
    expect(overview).not.toEqual(intro);
    // Click a projected category artifact, above its label, using the actual raycast path.
    const label = page.locator('.world-label[data-category="school"]');
    await expect(label).toBeVisible();
    const r = await label.boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y - 35);
    await expect(page.locator("#hover-tip")).toContainText("학교");
    await page.mouse.click(r.x + r.width / 2, r.y - 35);
    await expect(page.locator("body")).toHaveAttribute("data-busy", "true");
    await page.locator("#stop").click();
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute("data-phase", "gallery");
    expect(
      await page.evaluate(() => window.cinematicDemo.snapshot().metrics.camera),
    ).not.toEqual(overview);
    expect(
      await page.evaluate(
        () => window.cinematicDemo.snapshot().metrics.renderedDocuments,
      ),
    ).toBe(4);
    await page.locator('#document-list [data-doc="db"]').click();
    await ready(page);
    await expect(page.locator("#info-panel")).toContainText(
      "데이터베이스 보안과 접근 제어.pdf",
    );
    await expect(page.locator("body")).toHaveAttribute("data-phase", "focus");
    await page.locator("#info-panel .related").first().click();
    await ready(page);
    await expect(page.locator("#info-panel")).toContainText(
      "서비스 디자인 강의자료",
    );
    await page.locator("#back").click();
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute("data-phase", "gallery");
    await page.locator("#back").click();
    await ready(page);
    await expect(page.locator("body")).toHaveAttribute(
      "data-phase",
      "overview",
    );
    expect(errors).toEqual([]);
  });
  test("10·100·1000개 집계, 하위 주제·페이지, 검색, GPU 자원 상한", async ({
    page,
  }) => {
    await page.goto(URL);
    await ready(page);
    await page.locator("#reduced").check();
    for (const size of ["10", "100", "1000"]) {
      await page.locator("#dataset").selectOption(size);
      await ready(page);
      await expect(page.locator("#runtime-status")).toContainText(
        Number(size).toLocaleString("en-US"),
      );
      await page.locator("#begin").click();
      await ready(page);
      expect(
        await page.locator("#category-list .category-button").count(),
      ).toBe(6);
      expect(
        await page.evaluate(
          () => window.cinematicDemo.snapshot().metrics.renderedDocuments,
        ),
      ).toBe(0);
      await page.locator('#category-list [data-category="school"]').click();
      await ready(page);
      expect(
        await page.evaluate(
          () => window.cinematicDemo.snapshot().metrics.renderedDocuments,
        ),
      ).toBeLessThanOrEqual(6);
      if (size !== "10") {
        const before = await page.evaluate(
          () => window.cinematicDemo.snapshot().ids,
        );
        await page.locator("#next-page").click();
        await ready(page);
        expect(
          await page.evaluate(() => window.cinematicDemo.snapshot().ids),
        ).not.toEqual(before);
        await page.locator("#topics [data-topic]").nth(1).click();
        await ready(page);
        const m = await page.evaluate(
          () => window.cinematicDemo.snapshot().metrics,
        );
        expect(m.geometries).toBeLessThanOrEqual(80);
        expect(m.textures).toBeLessThanOrEqual(10);
      }
    }
    await page
      .getByRole("textbox", { name: "카테고리 또는 문서 검색" })
      .fill("창업");
    await page.getByRole("button", { name: "공간 검색" }).click();
    await ready(page);
    expect(
      await page.evaluate(() => window.cinematicDemo.snapshot().collection),
    ).toBe("startup");
    await page
      .getByRole("textbox", { name: "카테고리 또는 문서 검색" })
      .fill("데이터베이스");
    await page.getByRole("button", { name: "공간 검색" }).click();
    await page.locator('#search-matches [data-doc="db"]').click();
    await ready(page);
    await expect(page.locator("#info-panel")).toContainText(
      "데이터베이스 보안",
    );
    await expect(page.locator("#info-panel a")).toHaveAttribute(
      "href",
      "/#detail/db",
    );
    await page.locator("#back").click();
    await ready(page);
    await page.locator("#topics [data-topic]").nth(2).click();
    await ready(page);
    const origin = await page.evaluate(() => ({
      topic: window.cinematicDemo.snapshot().topic,
      page: window.cinematicDemo.snapshot().page,
    }));
    await page.locator("#document-list .document-button").first().click();
    await ready(page);
    await page.locator("#back").click();
    await ready(page);
    expect(
      await page.evaluate(() => ({
        topic: window.cinematicDemo.snapshot().topic,
        page: window.cinematicDemo.snapshot().page,
      })),
    ).toEqual(origin);
    await page
      .getByRole("textbox", { name: "카테고리 또는 문서 검색" })
      .fill("일치하지않는자료XYZ");
    await page.getByRole("button", { name: "공간 검색" }).click();
    await expect(page.locator("#search-matches")).toContainText("없습니다");
  });
  test("데스크톱·작은 화면 접근, 품질과 움직임 옵션, 라벨 겹침", async ({
    page,
  }) => {
    await page.goto(URL);
    await ready(page);
    await page.locator("#reduced").check();
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1280, height: 720 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page
        .locator("#home")
        .click({ force: true })
        .catch(() => {});
      await ready(page);
      await page.locator('#category-list [data-category="school"]').click();
      await ready(page);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      await expect(page.locator("#breadcrumbs")).toContainText("학교");
      await expect(
        page.locator("#document-list .document-button").first(),
      ).toBeVisible();
      await page.locator("#home").click();
      await ready(page);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator("#quality").selectOption("high");
    expect(
      await page.evaluate(
        () => window.cinematicDemo.snapshot().metrics.quality,
      ),
    ).toBe("high");
    await page.locator("#quality").selectOption("low");
    await page.locator("#begin").click();
    await ready(page);
    await page.waitForTimeout(400);
    const boxes = await page.locator(".world-label").evaluateAll((els) =>
      els
        .filter(
          (e) =>
            getComputedStyle(e).visibility !== "hidden" &&
            e.getBoundingClientRect().width > 0,
        )
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        }),
    );
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        expect(
          a.right <= b.x ||
            b.right <= a.x ||
            a.bottom <= b.y ||
            b.bottom <= a.y,
        ).toBe(true);
      }
  });
  test("WebGL 실패 시 동일한 목록·검색·문서 접근", async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return String(type).includes("webgl")
          ? null
          : get.call(this, type, ...args);
      };
    });
    await page.goto(URL);
    await ready(page);
    await expect(page.locator("#fallback")).toBeVisible();
    await page.locator('#category-list [data-category="school"]').click();
    await ready(page);
    await page.locator('#document-list [data-doc="db"]').click();
    await ready(page);
    await expect(page.locator("#info-panel")).toContainText(
      "데이터베이스 보안",
    );
    await expect(page.locator("#info-panel a")).toHaveAttribute(
      "href",
      "/#detail/db",
    );
  });
});
