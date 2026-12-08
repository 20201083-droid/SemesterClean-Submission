import { test, expect } from "@playwright/test";
test.use({ baseURL: "http://127.0.0.1:5175" });

test("실제 카테고리 갤러리·문서·관계·상세·복귀·이름 변경·삭제 반영", async ({
  page,
}) => {
  const stamp = Date.now(),
    ids = [];
  let category;
  try {
    category = await (
      await page.request.post("/api/categories", {
        data: { name: "탐색수업" + stamp },
      })
    ).json();
    for (const [name, content] of [
      ["13주차", "IoT MQTT 프로토콜 발행 구독 QoS 센서 통신"],
      ["실습", "IoT MQTT 프로토콜 발행 구독 QoS 실습 broker 클라이언트"],
    ]) {
      const doc = (
        await (
          await page.request.post("/api/documents", {
            multipart: {
              file: {
                name: name + stamp + ".txt",
                mimeType: "text/plain",
                buffer: Buffer.from(content),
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
    await page.goto("/#explore");
    await expect(page.locator(".category-gallery")).toBeVisible();
    await page
      .locator(`.category-tile[href="#explore/category/${category.id}"]`)
      .click();
    await expect(page.locator(".explore-document")).toHaveCount(2);
    await page
      .locator(`.explore-document[href^="#explore/document/${ids[0]}"]`)
      .click();
    await expect(page.locator(".relation-base")).toContainText("13주차");
    await expect(page.locator(".connection-reasons").first()).toContainText(
      "본문 문자열",
    );
    await page.locator(`a[href="#explore/document/${ids[1]}"]`).click();
    await expect(page.locator(".relation-base")).toContainText("실습");
    await page.locator("[data-context-back]").click();
    await expect(page.locator(".relation-base")).toContainText("13주차");
    await page
      .getByRole("link", { name: "문서 상세 · 메모", exact: true })
      .click();
    await expect(page.locator("h1")).toContainText("13주차");
    await page.getByRole("link", { name: "자료 탐색으로 돌아가기" }).click();
    await expect(page.locator(".relation-base")).toContainText("13주차");
    await page.goto("/#explore/category/" + category.id);
    await page.locator("[data-manage-categories]").click();
    const row = page.locator(`[data-category-row="${category.id}"]`);
    await row.locator("input").fill("탐색이름수정" + stamp);
    await row.getByRole("button", { name: "이름 저장" }).click();
    await expect(
      page.locator(`[data-category-row="${category.id}"] input`),
    ).toHaveValue("탐색이름수정" + stamp);
    await page.getByRole("button", { name: "카테고리 관리 닫기" }).click();
    await expect(page.locator(".category-heading h2")).toHaveText(
      "탐색이름수정" + stamp,
    );
    await page.request.delete("/api/categories/" + category.id);
    await page.reload();
    await expect(page.locator("main")).toContainText(
      "이 카테고리는 삭제되었습니다",
    );
    await page.goto("/#explore/category/uncategorized");
    await expect(
      page.locator(".explore-document").filter({ hasText: "13주차" + stamp }),
    ).toHaveCount(1);
  } finally {
    for (const id of ids)
      await page.request.delete("/api/documents/" + id + "?confirm=true");
    if (category) await page.request.delete("/api/categories/" + category.id);
  }
});

test("승인하지 않으면 새 자동 질문·기존 우회 경로 모두 외부 전송 차단", async ({
  page,
}) => {
  await page.request.put("/api/ai/transmission", { data: { enabled: false } });
  const response = await page.request.post("/api/rag/ask", {
    data: { question: "13주차 요약해줘" },
  });
  expect(response.status()).toBe(403);
  const legacy = await page.request.post("/api/rag/answer", {
    data: {
      question: "13주차 요약해줘",
      evidence_token: "not-valid",
      consent_doc_ids: ["test"],
    },
  });
  expect(legacy.status()).toBe(403);
  await page.goto("/#library");
  await page.getByRole("tab", { name: "내 자료에 질문", exact: true }).click();
  await page
    .locator("#rag-question")
    .fill("13주차 자료의 주요 내용을 요약해줘");
  await page.locator("#rag-ask button.primary").click();
  await expect(page.locator("#ai-permission-dialog")).toBeVisible();
  await page.locator("[data-permission-deny]").click();
  await expect(page.locator("main")).toContainText("외부 호출하지 않았습니다");
  await page.getByRole("tab", { name: "문서 검색", exact: true }).click();
  await expect(page.locator("#real-search")).toBeVisible();
});
