import { test, expect } from "@playwright/test";
import { mkdtemp, writeFile, readFile, rm, rename } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
test.use({ baseURL: "http://127.0.0.1:5175" });
test("진행 중 요청은 완료시키고 남은 업로드는 서버 전송 전에 취소", async ({
  page,
}) => {
  let release,
    requests = 0;
  await page.route("**/api/documents", async (route) => {
    if (route.request().method() === "POST") {
      requests++;
      if (requests === 1)
        await new Promise((resolve) => {
          release = resolve;
        });
    }
    await route.continue();
  });
  try {
    await page.goto("/#add");
    await page.locator("#real-files").setInputFiles([
      {
        name: "first-cancel.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("처리중취소검증" + Date.now()),
      },
      {
        name: "second-cancel.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("전송전취소대상" + Date.now()),
      },
    ]);
    await page.locator("[data-upload-start]").click();
    await expect.poll(() => Boolean(release)).toBe(true);
    await page.locator("[data-upload-stop]").click();
    release();
    await expect(
      page.locator(".job").filter({ hasText: "second-cancel.txt" }),
    ).toContainText("서버 전송 전에 취소됨");
    await expect(
      page.locator(".job").filter({ hasText: "first-cancel.txt" }),
    ).toContainText("본문 추출 완료");
    expect(requests).toBe(1);
  } finally {
    release?.();
  }
});
async function cleanup(dir) {
  if (
    path.dirname(path.resolve(dir)) !== path.resolve(os.tmpdir()) ||
    !path.basename(dir).startsWith("semesterclean-manage-")
  )
    throw Error("Unexpected cleanup target");
  await rm(dir, { recursive: true, force: true });
}

test("선택 취소·실제 관련 자료 이동·근거·메뉴 제거·원본 보존", async ({
  page,
}) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "semesterclean-manage-"));
  const stamp = Date.now(),
    a = `권한강의-${stamp}.txt`,
    b = `권한정리-${stamp}.md`;
  const text = `접근통제 역할권한 보안원칙 인증정책 최소권한 공통자료묶음${stamp} `;
  await writeFile(path.join(dir, a), text + `삭제전용${stamp}`);
  await writeFile(path.join(dir, b), text + "보완설명");
  try {
    await page.goto("/#add");
    await page
      .locator("#real-files")
      .setInputFiles([path.join(dir, a), path.join(dir, b)]);
    await page.locator('[data-pending-remove="1"]').click();
    await expect(page.locator(".selected-files")).not.toContainText(b);
    await page.locator("[data-pending-clear]").click();
    await expect(page.locator("[data-upload-start]")).toHaveCount(0);
    await page
      .locator("#real-files")
      .setInputFiles([path.join(dir, a), path.join(dir, b)]);
    await page.locator("[data-upload-start]").click();
    const job = page.locator(".job").filter({ hasText: a });
    await expect(job).toContainText("본문 추출 완료");
    await expect(page.locator(".job").filter({ hasText: b })).toContainText(
      "본문 추출 완료",
    );
    await job.getByRole("link").click();
    await expect(page.locator("main")).toContainText("AI 설정 필요");
    await expect(page.locator("#ai-consent")).not.toBeChecked();
    await page.getByRole("link", { name: /관련 자료 보기/ }).click();
    await expect(page.locator("main")).toContainText("본문 문자열 유사도");
    await page.getByRole("link", { name: b, exact: true }).click();
    await expect(page.locator("h1")).toHaveText(b);
    await page.getByRole("link", { name: "관련 자료로 돌아가기" }).click();
    await expect(page.locator("h1")).toHaveText("관련 자료 탐색");
    await page.locator('nav a[href="#library"]').click();
    const card = page.locator(".doc-card").filter({ hasText: a });
    await card.locator("summary").click();
    await expect(page).toHaveURL(/#library$/);
    await card.getByRole("button", { name: "보관함에서 제거" }).click();
    await expect(page.getByRole("dialog")).toContainText(a);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "보관함에서 제거", exact: true })
      .click();
    await expect(card).toHaveCount(0);
    expect(
      (
        await (
          await page.request.get(
            "/api/documents?q=" + encodeURIComponent("삭제전용" + stamp),
          )
        ).json()
      ).total,
    ).toBe(0);
    await page.reload();
    await expect(page.locator(".doc-card").filter({ hasText: a })).toHaveCount(
      0,
    );
    expect(await readFile(path.join(dir, a), "utf8")).toBe(
      text + `삭제전용${stamp}`,
    );
  } finally {
    await cleanup(dir);
  }
});

test("실제 PC 폴더 연결 후 생성·수정·이름 변경 자동 반영과 원본 보존", async ({
  page,
}) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "semesterclean-manage-"));
  const marker = "폴더자동검증" + Date.now();
  let folderId;
  try {
    await page.goto("/#folders");
    await page.locator("#folder-connect input").fill(dir);
    await page.locator("#folder-connect button").click();
    await expect(page.locator("main")).toContainText(dir);
    const folders = await (await page.request.get("/api/folders")).json();
    folderId = folders.find((f) => f.path === dir).id;
    const file = path.join(dir, "new.txt");
    await writeFile(file, marker);
    const lookup = async (q) =>
      await (
        await page.request.get("/api/documents?q=" + encodeURIComponent(q))
      ).json();
    await expect
      .poll(async () => (await lookup(marker)).total, { timeout: 15000 })
      .toBe(1);
    await writeFile(file, marker + "수정됨");
    await expect
      .poll(async () => (await lookup(marker + "수정됨")).total, {
        timeout: 15000,
      })
      .toBe(1);
    const moved = path.join(dir, "renamed.txt");
    await rename(file, moved);
    await expect
      .poll(async () => (await lookup(marker)).items[0]?.filename, {
        timeout: 15000,
      })
      .toBe("renamed.txt");
    const d = (await lookup(marker)).items[0];
    await page.goto("/#detail/" + d.id);
    await expect(page.locator("main")).toContainText(
      "연결 폴더 · 원본 위치 참조",
    );
    expect((await page.request.get(d.original_url)).body).toBeDefined();
    const response = await page.request.get(d.original_url);
    expect(Buffer.compare(await response.body(), await readFile(moved))).toBe(
      0,
    );
    await page.goto("/#folders");
    const panel = page.locator(".panel").filter({ hasText: dir });
    page.once("dialog", (d) => d.accept());
    await panel.getByRole("button", { name: "연결 해제 · 원본 보존" }).click();
    await expect.poll(async () => (await lookup(marker)).total).toBe(0);
    expect(await readFile(moved, "utf8")).toBe(marker + "수정됨");
    folderId = null;
  } finally {
    if (folderId) await page.request.delete("/api/folders/" + folderId);
    await cleanup(dir);
  }
});
