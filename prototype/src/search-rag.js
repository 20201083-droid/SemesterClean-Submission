import { readSession, writeSession } from "./service-state.js";
const restored = readSession("semesterclean.rag", {});
let mode = restored.mode || "find",
  question = restored.question || "",
  preview = null,
  answer = restored.answer || null,
  busy = false,
  message = restored.answer
    ? "이 탭의 최근 답변을 복원했습니다. 자동 외부 전송은 하지 않습니다."
    : "";
let completed = restored.completed || null;
function persist() {
  // Never cache evidence tokens, checkboxes or full source excerpts.
  writeSession("semesterclean.rag", { mode, question, answer, completed });
}
export async function screen(ctx) {
  const {
    api,
    esc,
    query,
    kind,
    category,
    offset,
    searchForm,
    controls,
    fileCard,
    view,
    sort,
  } = ctx;
  if (
    (preview && (preview.kind !== kind || preview.category !== category)) ||
    (answer?.scope &&
      (answer.scope.kind !== kind || answer.scope.category !== category))
  ) {
    preview = null;
    answer = null;
    completed = null;
    persist();
  }
  if (answer?.expires <= Date.now()) {
    answer = null;
    completed = null;
    persist();
  }
  if (answer && mode === "ask") {
    for (const source of answer.citations || []) {
      try {
        const doc = await api("/documents/" + source.id);
        if (doc.sha256 !== source.sha256 || !doc.content.includes(source.quote))
          throw Error("변경됨");
      } catch {
        answer = null;
        completed = null;
        message =
          "근거 문서가 변경·삭제되어 이전 답변을 제거했습니다. 다시 질문하세요.";
        persist();
        break;
      }
    }
  }
  const status = await api("/semantic/status");
  const tabs = `<div class="tabs search-tabs" role="tablist" aria-label="보관함 작업"><button role="tab" aria-selected="${mode === "find"}" data-search-tab="find" class="${mode === "find" ? "selected" : ""}">문서 검색</button><button role="tab" aria-selected="${mode === "ask"}" data-search-tab="ask" class="${mode === "ask" ? "selected" : ""}">내 자료에 질문</button></div>`;
  const info = `<details class="search-status"><summary>로컬 검색 색인 ${status.indexed}/${status.total}개 ${status.indexing ? "· 처리 중" : ""}${status.error ? " · 확인 필요" : ""}</summary><p>키워드 + 다국어 E5 의미 검색 · ${esc(status.error || "본문을 외부로 전송하지 않습니다.")}</p>${!status.installed ? "<p>모델 설치 필요: .venv\\Scripts\\python.exe -m backend.semantic --download. 설치 전에도 키워드 검색은 가능합니다.</p>" : ""}<button data-index-retry>색인 상태 갱신 / 실패 재시도</button></details>`;
  const filters = `<div class="filter-bar"><label>파일 형식<select id="real-kind"><option value="">전체</option>${["PDF", "DOCX", "TXT", "MD", "PPTX", "XLSX", "PNG", "JPG", "URL"].map((k) => `<option ${kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>${controls({ category, sort, view, esc, ask: mode === "ask" })}${query || kind || category ? "<button data-clear-filters>검색·필터 초기화</button>" : ""}</div>`;
  const header = `<div class="page-heading"><div><h1>자료 보관함</h1><p>${mode === "find" ? "파일명·본문·메모에서 원하는 문서를 찾으세요." : "저장한 자료의 근거를 확인하고, 동의한 발췌로 AI 답변을 받으세요."}</p></div></div>${tabs}`;
  if (mode === "find") {
    const r = await api(
      "/search?" +
        new URLSearchParams({
          q: query,
          kind,
          category,
          sort,
          offset: String(offset),
          limit: "24",
        }),
    );
    const overview = await api("/overview");
    const recent = overview.recent.slice(0, 3);
    return `${header}${searchForm()}${filters}<div class="result-heading"><h2>${query ? "검색 결과" : "전체 자료"} ${r.total}개</h2><span>${query ? (r.mode === "keyword" ? "키워드 검색" : "키워드 + 의미 검색") : "최신 자료를 한곳에서"} · ${esc(sort === "new" ? "최신순" : sort === "relevance" ? "관련도순" : sort === "name" ? "이름순" : "오래된순")}</span></div>${r.warning ? `<p role="status">${esc(r.warning)}</p>` : ""}${r.items.length ? `<div class="${view === "list" ? (query ? "doc-list search-doc-list" : "doc-list") : "cards"}">${r.items.map((d) => fileCard(d)).join("")}</div>` : '<section class="empty"><h2>일치하는 자료가 없습니다.</h2><p>검색어를 줄이거나 카테고리·파일 형식을 변경해보세요.</p><button data-clear-filters>검색·필터 초기화</button><a href="#add">자료 추가</a></section>'}<div class="actions pagination"><button data-page="${Math.max(0, offset - 24)}" ${offset === 0 ? "disabled" : ""}>이전</button><span>${r.items.length ? offset + 1 : 0}–${offset + r.items.length} / ${r.total}</span><button data-page="${offset + 24}" ${offset + 24 >= r.total ? "disabled" : ""}>다음</button></div><details class="workspace-status"><summary>최근 확인 문서 · 연결 폴더 ${overview.folders.length}개 · AI 분석 완료 ${overview.ai_states.ready || 0}개</summary><div class="recent-docs">${recent.map((d) => `<a href="#detail/${d.id}" title="${esc(d.filename)}">${esc(d.filename)}</a>`).join("") || "<p>아직 확인한 문서가 없습니다.</p>"}</div><a href="#folders">폴더 및 감시 상태 확인</a><p>AI 미요청 ${overview.ai_states.not_requested || 0} · AI 실패 ${overview.ai_states.failed || 0} · 추출 실패 ${overview.states.failed || 0}</p></details>${info}${query ? '<small class="muted">검색 후보는 키워드·의미 방식별 최대 100개입니다. 검색어를 구체화하면 더 정확하게 찾을 수 있습니다.</small>' : ""}`;
  }
  const result = answer
    ? `<section class="panel" id="rag-result"><div class="result-heading"><h2>문서 근거 답변</h2><button data-clear-rag>질문·답변 지우기</button></div><p class="answer-text">${esc(answer.answer)}</p>${(answer.citations || []).map((s) => `<div class="citation"><a href="#detail/${s.id}">${esc(s.filename)}</a><small>본문 문자 ${s.start}–${s.end}</small><blockquote>${esc(s.quote)}</blockquote></div>`).join("")}<small>AI 답변은 원문과 비교하세요. 인용 검증이 답변의 모든 의미를 보장하지는 않습니다. 답변은 이 탭에서 최대 30분 임시 보존합니다.</small>${completed ? `<details class="transmission-record"><summary>전송 완료 기록 · ${esc(completed.provider)} / ${esc(completed.model)} · ${completed.documents.length}개 자료</summary><p>전송한 질문과 선택한 발췌만 사용했습니다. 재질문 시 새로 동의해야 합니다.</p>${completed.documents.map((d) => `<p>${esc(d.filename)} · 본문 문자 ${d.start}–${d.end}</p>`).join("")}</details>` : ""}</section>`
    : "";
  return `${header}${filters}${result}<form id="rag-prepare"><label>내 자료에 질문<textarea id="rag-question" required maxlength="1000" rows="3" ${busy ? "disabled" : ""} placeholder="예: DB 권한을 너무 많이 주면 왜 위험한가요?">${esc(question)}</textarea></label><div class="actions"><button class="primary" ${busy ? "disabled" : ""}>근거 자료 찾기 · 아직 외부 전송 안 함</button>${!answer ? '<button type="button" data-clear-rag>질문 지우기</button>' : ""}</div></form><p role="status">${esc(message)}</p>${preview && !answer ? `<section class="panel" id="rag-preview"><h2>전송할 자료와 범위 확인</h2><p>${esc(preview.provider)} / ${esc(preview.model || "모델 미설정")}에 질문과 아래에서 선택한 파일명·발췌문만 전송합니다. 요약 동의와 별개로 매번 동의가 필요합니다.</p>${preview.sources.map((s) => `<section><a href="#detail/${s.id}">${esc(s.filename)}</a><small>본문 문자 ${s.start}–${s.end}</small><blockquote>${esc(s.text)}</blockquote><label><input type="checkbox" data-rag-consent="${s.id}"> 이 자료의 위 발췌 전송에 동의</label></section>`).join("") || "<p>저장된 자료에서 충분한 근거를 찾지 못했습니다. 외부 호출하지 않습니다.</p>"}<button id="rag-answer" class="primary" ${busy || !preview.sources.length || !preview.configured || !preview.model ? "disabled" : ""}>선택한 자료만 전송하여 답변 생성</button>${!preview.configured || !preview.model ? "<p>AI 설정 필요 · 키와 모델을 설정하세요.</p>" : ""}</section>` : ""}${info}`;
}

export function installSearch(app, { api, render, toast, scope }) {
  app.addEventListener("input", (e) => {
    if (e.target.id === "rag-question") {
      question = e.target.value;
      preview = null;
      answer = null;
      completed = null;
      persist();
      app.querySelector("#rag-preview")?.setAttribute("hidden", "");
      app.querySelector("#rag-result")?.setAttribute("hidden", "");
    }
  });
  app.addEventListener("submit", async (e) => {
    if (e.target.id !== "rag-prepare") return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    preview = null;
    answer = null;
    completed = null;
    persist();
    message = "관련 자료 검색 중";
    render();
    try {
      const filters = scope();
      preview = {
        ...(await api("/rag/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question,
            kind: filters.kind,
            category: filters.category,
          }),
        })),
        kind: filters.kind,
        category: filters.category,
      };
      answer = null;
      message = preview.sources.length
        ? "전송 내용을 확인하고 문서별로 동의하세요."
        : "근거 부족: 외부 AI를 호출하지 않았습니다.";
    } catch (e) {
      message = "검색 실패 · " + e.message;
    } finally {
      busy = false;
      render();
    }
  });
  app.addEventListener("click", async (e) => {
    const tab = e.target.closest("[data-search-tab]");
    if (tab) {
      mode = tab.dataset.searchTab;
      persist();
      render();
    }
    if (e.target.closest("[data-clear-rag]")) {
      question = "";
      preview = null;
      answer = null;
      completed = null;
      message = "";
      sessionStorage.removeItem("semesterclean.rag");
      render();
    }
    if (e.target.closest("[data-index-retry]")) {
      try {
        await api("/semantic/retry", { method: "POST" });
        render();
      } catch (error) {
        toast(error.message);
      }
    }
    if (e.target.id === "rag-answer") {
      if (!preview || busy) return;
      const sending = preview;
      const sentQuestion = question;
      const ids = [...app.querySelectorAll("[data-rag-consent]:checked")].map(
        (el) => el.dataset.ragConsent,
      );
      if (!ids.length) {
        toast("전송할 문서에 별도로 동의하세요.");
        return;
      }
      busy = true;
      message = "동의한 근거로 답변 생성 중";
      render();
      try {
        const response = await api("/rag/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: sentQuestion,
            kind: sending.kind,
            category: sending.category,
            evidence_token: sending.evidence_token,
            consent_doc_ids: ids,
          }),
        });
        const currentScope = scope();
        if (
          currentScope.kind !== sending.kind ||
          currentScope.category !== sending.category ||
          question !== sentQuestion
        ) {
          preview = null;
          answer = null;
          completed = null;
          persist();
          message =
            "질문 범위가 바뀌어 이전 요청의 답변을 표시하지 않았습니다. 현재 범위에서 다시 질문하세요.";
          return;
        }
        answer = {
          expires: Date.now() + 30 * 60 * 1000,
          scope: { kind: sending.kind, category: sending.category },
          status: response.status,
          answer: response.answer,
          citations: (response.citations || []).map(
            ({ id, filename, start, end, quote, sha256 }) => ({
              id,
              filename,
              start,
              end,
              quote,
              sha256,
            }),
          ),
        };
        completed = {
          provider: sending.provider,
          model: sending.model,
          documents: sending.sources
            .filter((s) => ids.includes(s.id))
            .map(({ filename, start, end }) => ({ filename, start, end })),
        };
        preview = null;
        persist();
        message =
          answer.status === "answered"
            ? "답변과 인용 근거를 확인하세요."
            : "근거가 충분하지 않습니다.";
      } catch (error) {
        message = "답변 생성 실패 · " + error.message;
      } finally {
        busy = false;
        await render();
        if (answer)
          app
            .querySelector("#rag-result")
            ?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    }
  });
}
