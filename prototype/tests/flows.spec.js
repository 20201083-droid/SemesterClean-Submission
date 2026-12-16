import { test, expect } from "./prototype-fixture.js";
test("중복 UI 제거와 공통 진입점 보존", async ({ page }) => {
  await page.goto("/#home");
  await expect(page.locator(".sidebar .category-nav")).toHaveCount(0);
  await expect(page.locator(".quick-actions")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "빠르게 자료 남기기" }),
  ).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "자료 통합 검색" })
    .fill("데이터베이스 보안");
  await page.getByRole("button", { name: "검색 실행" }).click();
  await expect(page).toHaveURL(/#search$/);
  await expect(page.locator(".result").first()).toContainText(
    "데이터베이스 보안",
  );
  await page.locator('nav a[href="#library"]').click();
  await expect(page.locator("main [data-search]")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "자료 추가", exact: true }),
  ).toHaveCount(1);
  await page.locator('[data-action="filter-cat"][data-value="학교"]').click();
  await expect(page.locator(".doc-card")).toHaveCount(4);
  await page.locator(".add-main").click();
  await expect(page).toHaveURL(/#add$/);
  await page.goto("/#settings");
  await expect(
    page.locator(
      '[data-action="connect"], [data-action="disconnect"], .folder-card',
    ),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "연결 폴더 관리" }).click();
  await expect(page).toHaveURL(/#folders$/);
  await expect(
    page.getByRole("button", { name: "폴더 연결하기", exact: true }),
  ).toBeVisible();
});
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});
test("8개 화면, 자연어 검색 3개, 메모 유지와 원문 이동", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(
    page.getByRole("heading", { name: "흩어진 자료를, 하나의 기억으로." }),
  ).toBeVisible();
  for (const [query, title] of [
    [
      "작년에 만든 해커톤 최종 발표자료 찾아줘",
      "2025 해커톤 최종 발표자료.pptx",
    ],
    [
      "예전에 저장한 데이터베이스 보안 자료",
      "데이터베이스 보안과 접근 제어.pdf",
    ],
    ["AI를 활용한 창업 아이디어 관련 문서", "AI 기반 창업 아이디어 정리.docx"],
  ]) {
    await page.locator('nav a[href="#search"]').click();
    await page.getByRole("textbox", { name: "자료 통합 검색" }).fill(query);
    await page.getByRole("button", { name: "검색 실행" }).click();
    await expect(page.locator(".result").first()).toContainText(title);
  }
  await page.locator(".result-heading button").first().click();
  await expect(
    page.getByRole("heading", { name: "추출형 요약" }),
  ).toBeVisible();
  await page.locator("[data-note]").fill("검증 메모 — 화면 이동 후 유지");
  await page.getByRole("button", { name: "메모 저장", exact: true }).click();
  await page.getByRole("button", { name: "원문 보기", exact: true }).click();
  await expect(page.locator("#original-preview")).toBeInViewport();
  await page.getByRole("button", { name: "이전 화면으로" }).click();
  await expect(
    page.getByRole("textbox", { name: "자료 통합 검색" }),
  ).toHaveValue("AI를 활용한 창업 아이디어 관련 문서");
  await page.locator(".result-heading button").first().click();
  await expect(page.locator("[data-note]")).toHaveValue(
    "검증 메모 — 화면 이동 후 유지",
  );
  await page.reload();
  await expect(page.locator("[data-note]")).toHaveValue(
    "검증 메모 — 화면 이동 후 유지",
  );
  for (const route of [
    "home",
    "add",
    "library",
    "search",
    "folders",
    "map",
    "settings",
  ]) {
    await page.goto("/#" + route);
    await expect(page.locator("main")).not.toBeEmpty();
  }
  expect(errors).toEqual([]);
});
test("자료 접수 진행·완료·실패·재시도, 파일명만 접수, 메모와 URL", async ({
  page,
}) => {
  await page.locator(".add-main").click();
  await page.getByRole("button", { name: "샘플 파일 3개 추가" }).click();
  await expect(page.locator(".job").first()).toContainText("분석 중");
  await expect(page.locator(".job").first()).toContainText("완료", {
    timeout: 7000,
  });
  await page.getByRole("button", { name: "분석 실패 예시" }).click();
  await expect(page.locator(".job").first()).toContainText("실패", {
    timeout: 7000,
  });
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.locator(".job").first()).toContainText("완료", {
    timeout: 7000,
  });
  await page.locator("#file-input").setInputFiles({
    name: "테스트 문서.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("THIS_FILE_BODY_MUST_NOT_BE_READ"),
  });
  await expect(page.locator(".job").first()).toContainText("완료", {
    timeout: 7000,
  });
  expect(
    await page.evaluate(() =>
      localStorage.getItem("semesterclean.prototype.v1"),
    ),
  ).not.toContain("THIS_FILE_BODY_MUST_NOT_BE_READ");
  await page.getByRole("button", { name: "텍스트 · 메모" }).click();
  await page.locator('[data-draft="title"]').fill("새 아이디어");
  await page
    .locator('[data-draft="body"]')
    .fill("개인 검색 서비스를 검토한다.");
  await page.locator('nav a[href="#library"]').click();
  await page.locator(".add-main").click();
  await expect(page.locator('[data-draft="body"]')).toHaveValue(
    "개인 검색 서비스를 검토한다.",
  );
  await page.getByRole("button", { name: "메모 저장", exact: true }).click();
  await expect(page.locator(".job").first()).toContainText("완료", {
    timeout: 7000,
  });
  await page
    .getByRole("button", { name: "URL 저장", exact: true })
    .first()
    .click();
  await page.locator("#url-input").fill("javascript:alert(1)");
  await page
    .locator(".add-body")
    .getByRole("button", { name: "URL 저장", exact: true })
    .click();
  await expect(page.locator("#toast")).toContainText("올바른 URL");
  await page.locator("#url-input").fill("https://example.com/demo");
  await page
    .locator(".add-body")
    .getByRole("button", { name: "URL 저장", exact: true })
    .click();
  await page.locator('nav a[href="#library"]').click();
  await expect(page.locator(".cards")).toContainText("새 아이디어.md");
  await expect(page.locator(".cards")).toContainText("example.com 링크");
});
test("필터·정렬·목록·빈 상태·검색 결과 없음", async ({ page }) => {
  await page.locator('nav a[href="#library"]').click();
  await page.locator('[data-filter="type"]').selectOption("HWPX");
  await expect(
    page.getByRole("heading", { name: "아직 자료가 없어요" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "필터 초기화" }).click();
  await page.getByRole("button", { name: "목록 보기", exact: true }).click();
  await expect(page.locator(".doc-list .doc-card")).toHaveCount(10);
  await page.locator('[data-filter="sort"]').selectOption("old");
  await expect(page.locator(".doc-list .doc-card").first()).toContainText(
    "2025 해커톤",
  );
  await page.locator('nav a[href="#search"]').click();
  await page
    .getByRole("textbox", { name: "자료 통합 검색" })
    .fill("존재하지않는자료XYZ");
  await page.getByRole("button", { name: "검색 실행" }).click();
  await expect(
    page.getByRole("heading", { name: "일치하는 자료를 찾지 못했어요" }),
  ).toBeVisible();
});
test("폴더 연결·스캔·발견·수정·오프라인·중지·해제", async ({ page }) => {
  await page.goto("/#folders");
  await page
    .getByRole("button", { name: "폴더 연결하기", exact: true })
    .click();
  await page.getByRole("button", { name: "연결하고 스캔" }).click();
  await expect(page.locator(".folder-card").last()).toContainText("스캔 중");
  await expect(
    page.locator(".folder-card").last().locator(".status-pill"),
  ).toHaveText("감시 중", { timeout: 7000 });
  const f = page.locator(".folder-card").last();
  await f.getByRole("button", { name: "새 파일 발견 체험" }).click();
  await expect(f).toContainText("재분석 중");
  await expect(f).toContainText("연결 자료 1개", { timeout: 9000 });
  await f.getByRole("button", { name: "수정 재분석 체험" }).click();
  await expect(f.locator(".status-pill")).toHaveText("감시 중", {
    timeout: 7000,
  });
  await f.getByRole("button", { name: "오프라인 체험" }).click();
  await expect(f.locator(".status-pill")).toHaveText("오프라인");
  await f.getByRole("button", { name: "오프라인 체험" }).click();
  await f.getByRole("button", { name: "감시 일시 중지" }).click();
  await expect(f.locator(".status-pill")).toHaveText("일시 중지");
  await f.getByRole("button", { name: "감시 재개" }).click();
  await f.getByRole("button", { name: "연결 해제", exact: true }).click();
  await page
    .locator("dialog")
    .getByRole("button", { name: "연결 해제", exact: true })
    .click();
  await expect(page.locator(".folder-card")).toHaveCount(1);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("semesterclean.prototype.v1")).docs
          .length,
    ),
  ).toBe(10);
});
test("3D 캔버스·실제 노드 클릭·카메라 회전 확대·선택·상세·복귀", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#map");
  const canvas = page.locator("#map-canvas canvas");
  await expect(canvas).toBeVisible();
  await expect(page.locator(".map-node-label")).toHaveCount(10);
  await page.waitForTimeout(500);
  // Click the projected label center offset down to the actual sphere position.
  const label = page
    .locator(".map-node-label")
    .filter({ hasText: "데이터베이스 보안" });
  const box = await label.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 13);
  await expect(page.locator("#map-selection")).toContainText(
    "데이터베이스 보안과 접근 제어.pdf",
  );
  const before = await label.getAttribute("style");
  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + rect.width * 0.35, rect.y + rect.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width * 0.45,
    rect.y + rect.height * 0.7,
    { steps: 12 },
  );
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await label.getAttribute("style")).not.toEqual(before);
  await page.getByRole("button", { name: "지도 확대", exact: true }).click();
  await page.getByRole("button", { name: "이전 시점", exact: true }).click();
  await page.getByRole("button", { name: "자동 회전 켜기" }).click();
  await expect(
    page.getByRole("button", { name: "자동 회전 켜기" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-map-doc="hack"]').click();
  await page.getByRole("button", { name: "문서 상세 열기" }).click();
  await expect(
    page.getByRole("heading", { name: "2025 해커톤 최종 발표자료.pptx" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "이전 화면으로" }).click();
  await expect(canvas).toBeVisible();
  await page.locator('[data-action="map-cat"][data-value="학교"]').click();
  await expect(page.locator(".map-node-label")).toHaveCount(4);
  await page.getByRole("button", { name: "전체 보기", exact: true }).click();
  await expect(page.locator(".map-node-label")).toHaveCount(10);
  expect(errors).toEqual([]);
});
test("1280×720 및 작은 화면, 설정과 초기화", async ({ page }) => {
  for (const size of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    for (const r of [
      "home",
      "add",
      "library",
      "search",
      "detail/db",
      "folders",
      "map",
      "settings",
    ]) {
      await page.goto("/#" + r);
      await expect(page.locator("h1").first()).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
    }
  }
  await page.locator("#reduced").check();
  await page.reload();
  await expect(page.locator("#reduced")).toBeChecked();
  await page.getByRole("button", { name: "데모 초기화" }).click();
  await page
    .locator("dialog")
    .getByRole("button", { name: "초기화", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "흩어진 자료를, 하나의 기억으로." }),
  ).toBeVisible();
});
test("WebGL 미지원 대체 목록 및 외부 통신 없음", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return String(type).includes("webgl")
        ? null
        : get.call(this, type, ...args);
    };
  });
  const external = [];
  page.on("request", (r) => {
    if (
      !r.url().startsWith("http://127.0.0.1:5173") &&
      !r.url().startsWith("data:")
    )
      external.push(r.url());
  });
  await page.goto("/#map");
  await page.reload();
  await expect(page.locator(".webgl-error")).toBeVisible();
  await page.locator('[data-map-doc="db"]').click();
  await page.getByRole("button", { name: "문서 상세 열기" }).click();
  await expect(
    page.getByRole("heading", { name: "데이터베이스 보안과 접근 제어.pdf" }),
  ).toBeVisible();
  expect(external).toEqual([]);
});
test("폴더 연결 취소·중복 방지와 실제 드롭 이벤트", async ({ page }) => {
  await page.goto("/#folders");
  await page
    .getByRole("button", { name: "폴더 연결하기", exact: true })
    .click();
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await expect(page.locator("dialog")).not.toBeVisible();
  await expect(page.locator(".folder-card")).toHaveCount(1);
  await page
    .getByRole("button", { name: "폴더 연결하기", exact: true })
    .click();
  await page.getByRole("button", { name: "연결하고 스캔" }).click();
  await expect(page.locator(".folder-card")).toHaveCount(2);
  await page
    .getByRole("button", { name: "폴더 연결하기", exact: true })
    .click();
  await page.getByRole("button", { name: "연결하고 스캔" }).click();
  await expect(page.locator("#toast")).toContainText("이미 연결");
  await expect(page.locator(".folder-card")).toHaveCount(2);
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await page.locator(".add-main").click();
  await page.locator("#dropzone").evaluate((el) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File(["PRIVATE_BODY_SENTINEL"], "드롭 테스트.txt", {
        type: "text/plain",
      }),
    );
    el.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
  });
  await expect(page.locator(".job").first()).toContainText("완료", {
    timeout: 7000,
  });
  expect(
    await page.evaluate(() =>
      localStorage.getItem("semesterclean.prototype.v1"),
    ),
  ).not.toContain("PRIVATE_BODY_SENTINEL");
});
