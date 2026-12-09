import { test, expect } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:5175" });

test("서버 원문 근거·유니코드 위치·출처 복귀·발췌 비저장·AI 근거 부족 안내", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const prefix = "소개 😀 𝑟\n";
  const evidence =
    "13주차 MQTT 실습. 센서 값 𝑟를 발행하고 구독한다.\n원문근거캐시금지표현";
  const doc = (
    await (
      await page.request.post("/api/documents", {
        multipart: {
          file: {
            name: "public-evidence-13주차.txt",
            mimeType: "text/plain",
            buffer: Buffer.from(prefix + evidence + "\n후기"),
          },
        },
      })
    ).json()
  ).document;
  const previous = await (
    await page.request.get("/api/ai/transmission")
  ).json();
  const policy = await (
    await page.request.put("/api/ai/transmission", {
      data: {
        enabled: true,
        provider: previous.provider,
        acknowledged_version: previous.version,
      },
    })
  ).json();
  const start = Array.from(prefix).length;
  const end = start + Array.from(evidence).length;
  let calls = 0;
  let abstain = false;
  try {
    // UI response contract only. Actual Groq calls are verified separately.
    await page.route("**/api/rag/ask", (route) => {
      calls++;
      return route.fulfill({
        json: abstain
          ? {
              status: "insufficient_evidence",
              answer: "원문 근거가 부족합니다.",
              citations: [],
              references: [],
              generation_attempted: true,
            }
          : {
              status: "answered",
              answer: "MQTT 발행과 구독을 학습합니다.",
              provider: policy.provider,
              model: "ui-contract",
              generation_attempted: true,
              policy_revision: policy.revision,
              citations: [
                {
                  id: doc.id,
                  filename: doc.filename,
                  sha256: doc.sha256,
                  start,
                  end,
                  quote: evidence,
                  quote_start: start,
                  quote_end: end,
                },
              ],
              references: [
                {
                  id: doc.id,
                  filename: doc.filename,
                  sha256: doc.sha256,
                  start,
                  end,
                },
              ],
            },
      });
    });
    await page.goto("/#library");
    await page
      .getByRole("tab", { name: "내 자료에 질문", exact: true })
      .click();
    await page.locator("#rag-question").fill("13주차 자료를 요약해줘");
    await page.getByRole("button", { name: "질문하기", exact: true }).click();
    await expect(page.locator("#rag-result .answer-text")).toContainText(
      "MQTT",
    );
    await page.locator(".citation summary").click();
    await expect(page.locator(".citation blockquote")).toHaveText(evidence);
    await page.reload();
    await expect(page.locator("#rag-result .answer-text")).toContainText(
      "MQTT",
    );
    const cached = await page.evaluate(() =>
      sessionStorage.getItem("semesterclean.rag"),
    );
    expect(cached).not.toContain("원문근거캐시금지표현");
    expect(JSON.parse(cached).data.answer.citations[0].quote).toBeUndefined();
    await page.locator(".citation a").click();
    await expect(page.locator(".real-paper")).toContainText(
      "원문근거캐시금지표현",
    );
    await page.getByRole("link", { name: "보관함으로 돌아가기" }).click();
    await expect(page.locator("#rag-result")).toContainText("MQTT");
    expect(calls).toBe(1);
    abstain = true;
    await page.locator("#rag-question").fill("다른 설명도 가능한가요?");
    await page.getByRole("button", { name: "질문하기", exact: true }).click();
    await expect(page.locator("#rag-result h2")).toHaveText(
      "답변 근거가 부족합니다",
    );
    await expect(page.locator("#rag-result")).toContainText(
      "AI가 제공된 자료에서 충분한 근거를 제시하지 못했습니다",
    );
    await expect(page.locator("#rag-result")).not.toContainText(
      "외부 AI를 호출하지 않았습니다",
    );
    expect(errors).toEqual([]);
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
