import { test, expect } from "@playwright/test";
test.use({ baseURL: "http://127.0.0.1:5175" });
test("실제 의미 검색·최초 승인 거부/허용·키 누락·설정 해제", async ({
  page,
}) => {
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
    await page.locator("#rag-ask button.primary").click();
    await expect(page.locator("#ai-permission-dialog")).toContainText(
      "AI 외부 전송 사용 설정",
    );
    await page.locator("[data-permission-deny]").click();
    await expect(page.locator("main")).toContainText(
      "외부 호출하지 않았습니다",
    );
    expect(
      (await (await page.request.get("/api/ai/transmission")).json()).enabled,
    ).toBe(false);
    await page.locator("#rag-ask button.primary").click();
    await page.locator("[data-permission-accept]").click();
    await expect(page.locator("main")).toContainText("AI 설정 필요");
    await expect(page.locator("[data-rag-consent]")).toHaveCount(0);
    await expect(page.locator("#rag-question")).toHaveValue(
      "데이터베이스에 권한을 너무 많이 주면 어떤 문제가 생기나요?",
    );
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
      await expect(page.locator("#rag-ask button.primary")).toBeVisible();
    }
    await page.goto("/#settings");
    await page.locator("[data-disable-ai]").click();
    await expect(page.locator(".ai-permission-settings")).toContainText(
      "허용 안 함",
    );
    expect(errors).toEqual([]);
  } finally {
    for (const id of ids)
      await page.request.delete("/api/documents/" + id + "?confirm=true");
  }
});
