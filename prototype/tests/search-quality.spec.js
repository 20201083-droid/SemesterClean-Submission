import { test, expect } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:5175" });

test("짧은 검색의 무관 자료 제외·의역 검색·근거 부족 안내", async ({
  page,
}) => {
  test.setTimeout(120000);
  const ids = [];
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const category = await (
    await page.request.post("/api/categories", {
      data: { name: "검색검증" + Date.now() },
    })
  ).json();
  try {
    for (const [name, text] of [
      [
        "웹주소 안내",
        "URL은 웹 자원의 위치를 나타내는 주소이다. 프로토콜과 호스트, 경로로 구성된다.",
      ],
      [
        "센서 실습",
        "Qt MainWindow ui setupUi wiringPiSetupPhys 센서 GPIO 제어 프로그램을 작성한다.",
      ],
      [
        "보안 수업",
        "사용자에게 필요 이상의 데이터베이스 권한을 부여하면 보안 위험이 증가한다. 최소 권한 원칙을 적용한다.",
      ],
      ["요리 메모", "케이크에는 설탕과 버터를 넣어 오븐에서 굽는다."],
    ]) {
      const doc = (
        await (
          await page.request.post("/api/documents", {
            multipart: {
              file: {
                name: name + ".txt",
                mimeType: "text/plain",
                buffer: Buffer.from(text),
              },
            },
          })
        ).json()
      ).document;
      ids.push(doc.id);
      await page.request.patch("/api/documents/" + doc.id + "/category", {
        data: { category_id: category.id },
      });
    }
    await expect
      .poll(
        async () => {
          const state = await (
            await page.request.get("/api/semantic/status")
          ).json();
          return state.indexed === state.total;
        },
        { timeout: 120000 },
      )
      .toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#library");
    await page.locator("#real-category").selectOption(category.name);
    const submit = async (query) => {
      await page.getByRole("textbox", { name: "자료 찾기" }).fill(query);
      await page.getByRole("button", { name: "검색", exact: true }).click();
    };
    await submit("URL");
    await expect(page.locator(".doc-card")).toHaveCount(1);
    await expect(page.locator(".doc-card")).toContainText("웹주소 안내");
    await expect(page.locator("#real-kind")).toHaveValue("");
    await page.screenshot({
      path: "qa/screenshots/search-quality/01-url-1440.png",
      fullPage: true,
    });
    await submit("DB 접근 권한을 과하게 줬을 때 위험성");
    await expect(page.locator(".doc-card").first()).toContainText("보안 수업");
    await expect(page.locator(".search-match").first()).toContainText(
      "의미 관련성 재검사",
    );
    await page.screenshot({
      path: "qa/screenshots/search-quality/02-paraphrase-1440.png",
      fullPage: true,
    });
    await submit("양자중력");
    await expect(page.locator(".doc-card")).toHaveCount(0);
    await expect(page.locator(".search-notice")).toContainText(
      "관련성이 높은 자료를 찾지 못했습니다",
    );
    await page.screenshot({
      path: "qa/screenshots/search-quality/03-no-match-1440.png",
      fullPage: true,
    });
    expect(errors).toEqual([]);
  } finally {
    for (const id of ids)
      await page.request.delete("/api/documents/" + id + "?confirm=true");
    await page.request.delete("/api/categories/" + category.id);
  }
});
