import { test, expect } from "@playwright/test";
test.use({ baseURL: "http://127.0.0.1:5175" });
test("실제 의미 검색과 RAG 발췌 동의·설정 필요·출처 복귀", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const stamp = Date.now();
  const ids = [];
  try {
    for (const [name, text] of [
      [
        "보안",
        "사용자에게 필요 이상의 데이터베이스 권한을 부여하면 보안 위험이 증가한다. 최소 권한 원칙을 적용한다.",
      ],
      ["요리", "케이크에는 버터와 설탕을 사용한다."],
      ["일정", "토요일 오전에는 공원에서 산책을 한다."],
    ]) {
      const r = await page.request.post("/api/documents", {
        multipart: {
          file: {
            name: name + stamp + ".txt",
            mimeType: "text/plain",
            buffer: Buffer.from(text),
          },
        },
      });
      ids.push((await r.json()).document.id);
    }
    await expect
      .poll(
        async () => {
          const s = await (
            await page.request.get("/api/semantic/status")
          ).json();
          return s.indexed === s.total;
        },
        { timeout: 120000 },
      )
      .toBe(true);
    await page.goto("/#search");
    await page
      .getByRole("textbox", { name: "자료 찾기" })
      .fill("DB 접근 권한을 과하게 줬을 때 위험성");
    await page.getByRole("button", { name: "검색", exact: true }).click();
    await expect(page.locator("#real-sort")).toHaveValue("relevance");
    await expect(page.locator(".doc-card").first()).toContainText("보안");
    await page.locator('[data-view="list"]').click();
    await expect(
      page.locator(".search-doc-list .card-copy p").first(),
    ).toBeVisible();
    await expect(page.locator(".search-match").first()).toContainText("의미");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({
      path: "qa/screenshots/semantic-search-1440.png",
      fullPage: true,
    });
    await page
      .getByRole("tab", { name: "내 자료에 질문", exact: true })
      .click();
    await page
      .locator("#rag-question")
      .fill("데이터베이스에 권한을 너무 많이 주면 어떤 문제가 생기나요?");
    await page.locator("#rag-prepare button.primary").click();
    await expect(page.locator("#rag-preview")).toContainText(
      "전송할 자료와 범위 확인",
    );
    await expect(page.locator("[data-rag-consent]").first()).not.toBeChecked();
    await expect(page.locator("#rag-preview")).toContainText("AI 설정 필요");
    await expect(page.locator("#rag-answer")).toBeDisabled();
    await page.screenshot({
      path: "qa/screenshots/rag-consent-1440.png",
      fullPage: true,
    });
    for (const [width, height] of [
      [1280, 720],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(page.locator("#rag-prepare button.primary")).toBeVisible();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator("#rag-preview a").first().click();
    await expect(page.locator(".real-paper")).toBeVisible();
    await page.getByRole("link", { name: "보관함으로 돌아가기" }).click();
    await expect(page.locator("#rag-question")).toHaveValue(
      "데이터베이스에 권한을 너무 많이 주면 어떤 문제가 생기나요?",
    );
    await expect(page.locator("#rag-preview")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    for (const id of ids)
      await page.request.delete("/api/documents/" + id + "?confirm=true");
  }
});
