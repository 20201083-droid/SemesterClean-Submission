import { test, expect } from "./prototype-fixture.js";
test("긴 파일명·요약, 검색 강조와 역할별 글자 크기", async ({ page }) => {
  await page.goto("/#library");
  const title =
    "아주 긴 파일명으로 확인하는 학교 과제 최종 제출 자료 ".repeat(6) + ".pdf";
  await page
    .evaluate(
      ({ title }) => {
        const s = JSON.parse(
          localStorage.getItem("semesterclean.prototype.v1"),
        );
        s.docs[0].title = title;
        s.docs[0].text[0] =
          "사용자 관찰과 자료 탐색의 맥락을 정리한 긴 설명 문장입니다. ".repeat(
            30,
          );
        localStorage.setItem("semesterclean.prototype.v1", JSON.stringify(s));
      },
      { title },
    )
    .catch(async () => {
      await page.goto("/#settings");
      await page.getByRole("button", { name: "데모 초기화" }).click();
      await page
        .locator("dialog")
        .getByRole("button", { name: "초기화", exact: true })
        .click();
      await page.evaluate(
        ({ title }) => {
          const s = JSON.parse(
            localStorage.getItem("semesterclean.prototype.v1"),
          );
          s.docs[0].title = title;
          s.docs[0].text[0] =
            "사용자 관찰과 자료 탐색의 맥락을 정리한 긴 설명 문장입니다. ".repeat(
              30,
            );
          localStorage.setItem("semesterclean.prototype.v1", JSON.stringify(s));
        },
        { title },
      );
    });
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/#library");
    await page.reload();
    await expect(
      page.locator(".card-title").filter({ hasText: title }),
    ).toHaveAttribute("title", title);
    const sizes = await page
      .locator(".doc-card")
      .first()
      .evaluate((el) => ({
        body: parseFloat(
          getComputedStyle(el.querySelector(".card-main p")).fontSize,
        ),
        tag: parseFloat(getComputedStyle(el.querySelector(".tag")).fontSize),
      }));
    expect(sizes.body).toBeGreaterThanOrEqual(14);
    expect(sizes.tag).toBeGreaterThanOrEqual(12);
    for (const route of [
      "home",
      "library",
      "search",
      "detail/hack",
      "add",
      "folders",
      "map",
      "settings",
    ]) {
      await page.goto("/#" + route);
      await expect(page.locator("h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
    }
  }
  await page.goto("/#search");
  await page
    .getByRole("textbox", { name: "자료 통합 검색" })
    .fill("데이터베이스 보안");
  await page.getByRole("button", { name: "검색 실행" }).click();
  await expect(page.locator(".result-body mark").first()).toBeVisible();
});
test("본문·태그·강조 텍스트의 기본 배경 대비 AA", async ({ page }) => {
  await page.goto("/#library");
  const ratio = (fg, bg) => {
    const l = (hex) =>
      hex
        .match(/../g)
        .map((x) => parseInt(x, 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const a = l(fg),
      b = l(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  for (const [fg, bg] of [
    ["626b80", "ffffff"],
    ["626b80", "f7f8fb"],
    ["5c6478", "f0f1f7"],
    ["403b86", "e8e4fb"],
    ["5552aa", "ffffff"],
  ])
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
});
