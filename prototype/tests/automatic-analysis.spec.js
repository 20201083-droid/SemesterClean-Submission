import { test, expect } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:5175" });

test("자동 분석 범위 안내·기존 자료 기본 제외·취소·키 미설정 차단", async ({
  page,
}) => {
  const previous = await (
    await page.request.get("/api/ai/transmission")
  ).json();
  const doc = (
    await (
      await page.request.post("/api/documents", {
        multipart: {
          file: {
            name: "auto-public.txt",
            mimeType: "text/plain",
            buffer: Buffer.from("자동 분석 공개 UI 검증 자료"),
          },
        },
      })
    ).json()
  ).document;
  try {
    await page.goto("/#detail/" + doc.id);
    await expect(page.locator(".category-editor")).toContainText(
      "AI 분석 미실행",
    );
    await expect(page.locator(".category-editor")).not.toContainText(
      "자동 분류 대기",
    );
    await page.goto("/#settings");
    await expect(page.locator(".automatic-settings")).toContainText("꺼짐");
    await page
      .getByRole("button", { name: "자동 분석 설정", exact: true })
      .click();
    if (!previous.enabled)
      await page.locator("[data-permission-accept]").click();
    await expect(page.locator("#automatic-dialog")).toContainText(
      "새 자료·수정 자료",
    );
    await expect(page.locator("#automatic-dialog")).toContainText("12,000");
    await expect(page.locator("#auto-include-existing")).not.toBeChecked();
    await page.locator("[data-auto-cancel]").click();
    expect(
      (await (await page.request.get("/api/ai/automatic")).json()).enabled,
    ).toBe(false);
    await page
      .getByRole("button", { name: "자동 분석 설정", exact: true })
      .click();
    await page.locator("[data-auto-accept]").click();
    // This isolated browser server deliberately has no external provider key.
    await expect(page.locator("#auto-error")).toContainText("키와 모델을 설정");
    expect(
      (await (await page.request.get("/api/ai/automatic")).json()).enabled,
    ).toBe(false);
    await page.locator("[data-auto-cancel]").click();
  } finally {
    await page.request.delete("/api/documents/" + doc.id + "?confirm=true");
    await page.request.put("/api/ai/transmission", {
      data: {
        enabled: previous.enabled,
        provider: previous.provider,
        acknowledged_version: previous.version,
      },
    });
  }
});
