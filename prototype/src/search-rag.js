import { readSession, writeSession, sourceSlice } from "./service-state.js";
import { ensurePermission } from "./ai-permission.js";
const restored = readSession("semesterclean.rag", {});
let mode = restored.mode || "find",
  question = restored.question || "",
  answer = restored.answer || null,
  previousQuestion = restored.previousQuestion || "",
  busy = false,
  message = "";
function persist() {
  // Store only source positions/hashes. Restore original evidence from the
  // local API rather than persisting complete selected excerpts in the tab.
  const savedAnswer = answer
    ? {
        ...answer,
        citations: answer.citations.map(({ quote, ...source }) => source),
      }
    : null;
  writeSession("semesterclean.rag", {
    mode,
    question,
    answer: savedAnswer,
    previousQuestion,
  });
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
  const policy = await api("/ai/transmission");
  if (
    answer &&
    (!policy.enabled ||
      answer.policyRevision !== policy.revision ||
      answer.expires <= Date.now() ||
      answer.scope.kind !== kind ||
      answer.scope.category !== category)
  ) {
    answer = null;
    persist();
  }
  if (answer?.status === "answered" && mode === "ask") {
    for (const source of answer.citations) {
      try {
        const d = await api("/documents/" + source.id);
        if (
          d.sha256 !== source.sha256 ||
          !Number.isInteger(source.start) ||
          !Number.isInteger(source.end) ||
          source.start < 0 ||
          source.end > d.content.length ||
          source.end <= source.start ||
          source.end - source.start > 600
        )
          throw Error("changed");
        let start = source.quoteStart ?? source.start;
        let end = source.quoteEnd ?? source.end;
        const excerpt = sourceSlice(d.content, source.start, source.end);
        if (Array.from(excerpt).length !== source.end - source.start)
          throw Error("changed");
        // Older cached results may only have a short literal quote.
        if (source.quote && source.quoteStart == null) {
          const offset = excerpt.indexOf(source.quote);
          if (offset < 0) throw Error("changed");
          start = source.start + Array.from(excerpt.slice(0, offset)).length;
          end = start + Array.from(source.quote).length;
        }
        if (
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          start < source.start ||
          end > source.end ||
          end <= start
        )
          throw Error("changed");
        const quote = sourceSlice(d.content, start, end);
        if (source.quote && source.quote !== quote) throw Error("changed");
        source.quote = quote;
        source.quoteStart = start;
        source.quoteEnd = end;
      } catch {
        answer = null;
        message =
          "근거 자료가 변경·삭제되어 이전 답변을 지웠습니다. 다시 질문하세요.";
        persist();
        break;
      }
    }
    persist();
  }
  const status = await api("/semantic/status");
  const tabs = `<div class="tabs search-tabs" role="tablist" aria-label="보관함 작업"><button role="tab" aria-selected="${mode === "find"}" data-search-tab="find" class="${mode === "find" ? "selected" : ""}">문서 검색</button><button role="tab" aria-selected="${mode === "ask"}" data-search-tab="ask" class="${mode === "ask" ? "selected" : ""}">내 자료에 질문</button></div>`;
  const info = `<details class="search-status"><summary>로컬 검색 색인 ${status.indexed}/${status.total}개 ${status.indexing ? "· 처리 중" : ""}${status.error ? " · 확인 필요" : ""}</summary><p>키워드 + 다국어 E5 의미 검색 · ${esc(status.error || "본문을 외부로 전송하지 않습니다.")}</p>${!status.installed ? "<p>모델 설치 필요: .venv\\Scripts\\python.exe -m backend.semantic --download. 설치 전에도 키워드 검색은 가능합니다.</p>" : ""}${!status.relevance?.installed ? "<p>관련성 재검사 모델 설치: .venv\\Scripts\\python.exe -m backend.rerank --download. 설치 전에는 정확히 일치하는 자료를 표시합니다.</p>" : "<p>로컬 관련성 재검사 사용 중 · 검색어와 실제 본문을 함께 비교합니다.</p>"}<button data-index-retry>색인 상태 갱신 / 실패 재시도</button></details>`;
  const filters = `<div class="filter-bar"><label>파일 형식<select id="real-kind"><option value="">전체</option>${["PDF", "DOCX", "TXT", "MD", "PPTX", "XLSX", "PNG", "JPG", "URL"].map((k) => `<option ${kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>${controls({ category, sort, view, esc, ask: mode === "ask" })}${query || kind || category ? "<button data-clear-filters>검색·필터 초기화</button>" : ""}</div>`;
  const header = `<div class="page-heading"><div><h1>자료 보관함</h1><p>${mode === "find" ? "파일명·본문·메모에서 원하는 문서를 찾으세요." : "질문하면 관련 문서를 자동으로 찾아 AI가 근거와 함께 답변합니다."}</p></div></div>${tabs}`;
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
    return `${header}${searchForm()}${filters}<div class="result-heading"><h2>${query ? "검색 결과" : "전체 자료"} ${r.total}개</h2><span>${query ? (r.mode === "keyword" ? "키워드 검색" : "키워드 + 의미 검색") : "최신 자료를 한곳에서"} · ${esc(sort === "new" ? "최신순" : sort === "relevance" ? "관련도순" : sort === "name" ? "이름순" : "오래된순")}</span></div>${r.warning ? `<p role="status">${esc(r.warning)}</p>` : ""}${r.items.length ? `<div class="${view === "list" ? (query ? "doc-list search-doc-list" : "doc-list") : "cards"}">${r.items.map((d) => fileCard(d)).join("")}</div>` : `<section class="empty"><h2>일치하는 자료가 없습니다.</h2><p class="search-notice">${esc(r.notice || "기억나는 주제나 상황을 덧붙이거나 카테고리·파일 형식을 확인해보세요.")}</p><button data-clear-filters>검색·필터 초기화</button><a href="#add">자료 추가</a></section>`}<div class="actions pagination"><button data-page="${Math.max(0, offset - 24)}" ${offset === 0 ? "disabled" : ""}>이전</button><span>${r.items.length ? offset + 1 : 0}–${offset + r.items.length} / ${r.total}</span><button data-page="${offset + 24}" ${offset + 24 >= r.total ? "disabled" : ""}>다음</button></div><details class="workspace-status"><summary>최근 확인 문서 · 연결 폴더 ${overview.folders.length}개 · AI 분석 완료 ${overview.ai_states.ready || 0}개</summary><div class="recent-docs">${recent.map((d) => `<a href="#detail/${d.id}" title="${esc(d.filename)}">${esc(d.filename)}</a>`).join("") || "<p>아직 확인한 문서가 없습니다.</p>"}</div><a href="#folders">폴더 및 감시 상태 확인</a><p>AI 미요청 ${overview.ai_states.not_requested || 0} · AI 실패 ${overview.ai_states.failed || 0} · 추출 실패 ${overview.states.failed || 0}</p></details>${info}${query ? '<small class="muted">검색 후보는 방식별 최대 100개, 본문 관련성 재검사는 상위 40개입니다. 관련성이 약한 의미 검색 결과는 제외합니다.</small>' : ""}`;
  }

  const cfg = await api("/ai/config");
  const references = answer?.references || [];
  const result = answer
    ? `<section class="panel" id="rag-result"><div class="result-heading"><h2>${answer.status === "answered" ? "AI 답변" : answer.generationAttempted ? "답변 근거가 부족합니다" : "관련 자료를 찾지 못했습니다"}</h2><button data-clear-rag>질문·답변 지우기</button></div><p class="asked-question">${esc(answer.question)}</p><p class="answer-text">${esc(answer.answer)}</p>${
        answer.status === "answered"
          ? `<h3>근거 출처</h3>${[...new Set(answer.citations.map((c) => c.id))]
              .map((id) => {
                const cites = answer.citations.filter((c) => c.id === id);
                return `<div class="citation"><a href="#detail/${id}">${esc(cites[0].filename)}</a><details><summary>원문 근거 ${cites.length}개 보기</summary>${cites.map((c) => `<blockquote>${esc(c.quote)}</blockquote>`).join("")}</details></div>`;
              })
              .join(
                "",
              )}<details class="rag-references"><summary>참고 문서 ${references.length}개 · 참고 근거 자세히 보기</summary>${references.map((s) => `<section><a href="#detail/${s.id}">${esc(s.filename)}</a><small>본문 문자 ${s.start}–${s.end}</small><details data-reference="${s.id}" data-start="${s.start}" data-end="${s.end}" data-sha="${s.sha256}"><summary>이 자료의 발췌 보기</summary><blockquote>열면 로컬 원문에서 발췌를 확인합니다.</blockquote></details></section>`).join("")}</details><small>${esc(answer.provider)} / ${esc(answer.model)} · 출처와 원문 근거를 확인했습니다. 답변 내용도 원문과 비교하세요. 이 탭에서 최대 30분 임시 보존합니다.</small><div class="actions"><button data-followup>이 답변에 추가 질문</button><button data-ask-again>다시 질문하기</button></div>`
          : `<p>${answer.generationAttempted ? "AI가 제공된 자료에서 충분한 근거를 제시하지 못했습니다. 질문을 구체화하거나 원문을 확인하세요." : "외부 AI를 호출하지 않았습니다. 검색 범위·주차·자료 등록 여부를 확인하세요."}</p>`
      }</section>`
    : "";
  return `${header}${filters}${result}<form id="rag-ask"><label>내 자료에 질문<textarea id="rag-question" required maxlength="1000" rows="3" ${busy ? "disabled" : ""} placeholder="예: 13주차 자료의 주요 내용을 요약해줘">${esc(question)}</textarea></label>${previousQuestion ? `<p class="muted">이전 질문의 주제를 함께 사용합니다: ${esc(previousQuestion)} <button type="button" data-new-question>새 주제로 질문</button></p>` : ""}<div class="actions"><button class="primary" ${busy ? "disabled" : ""}>${busy ? "답변 생성 중…" : "질문하기"}</button><button type="button" data-clear-rag ${busy ? "disabled" : ""}>질문 지우기</button></div></form>${busy ? '<div class="rag-loading" role="status"><span aria-hidden="true"></span>실제 문서에서 근거를 찾고 AI 답변을 생성하고 있습니다.</div>' : `<p role="status">${esc(message)}</p>`}<div class="ai-usage-note"><p>${policy.enabled ? `${esc(policy.provider)} AI 사용 허용됨 · 관련 문서 최대 5개, 자료당 600자 이내 발췌만 자동 전송합니다.` : "AI 사용 허용 전에는 문서 내용을 외부로 보내지 않습니다. 첫 질문 시 한 번 안내·승인을 받습니다."} <a href="#settings">AI 사용 설정</a></p>${!cfg.configured || !cfg.model ? "<p>AI 설정 필요 · API 키 등록 및 모델을 설정하세요. 로컬 문서 검색은 계속 사용할 수 있습니다.</p>" : ""}</div>${info}`;
}
export function installSearch(app, { api, esc, render, toast, scope }) {
  addEventListener("ai-permission-revoked", () => {
    answer = null;
    previousQuestion = "";
    persist();
  });
  app.addEventListener("input", (e) => {
    if (e.target.id === "rag-question") {
      question = e.target.value;
      persist();
    }
  });
  app.addEventListener(
    "toggle",
    async (e) => {
      const el = e.target;
      if (
        !el.matches("details[data-reference]") ||
        !el.open ||
        el.dataset.loaded
      )
        return;
      try {
        const doc = await api("/documents/" + el.dataset.reference);
        el.querySelector("blockquote").textContent =
          doc.sha256 === el.dataset.sha
            ? sourceSlice(
                doc.content,
                Number(el.dataset.start),
                Number(el.dataset.end),
              )
            : "이후 문서가 변경되었습니다. 현재 원문을 다시 확인하세요.";
        el.dataset.loaded = "true";
      } catch {
        el.querySelector("blockquote").textContent =
          "원문을 불러올 수 없습니다.";
      }
    },
    true,
  );
  async function submit() {
    if (busy || !question.trim()) return;
    const sentQuestion = question.trim(),
      context = previousQuestion;
    if (!(await ensurePermission({ api, esc }))) {
      message =
        "AI 사용을 허용하지 않아 외부 호출하지 않았습니다. 문서 검색은 계속 사용할 수 있습니다.";
      await render();
      return;
    }
    if (busy) return;
    const filters = scope();
    busy = true;
    answer = null;
    message = "";
    persist();
    await render();
    try {
      const response = await api("/rag/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: sentQuestion,
          previous_question: context,
          ...filters,
        }),
      });
      const current = scope();
      if (
        current.kind !== filters.kind ||
        current.category !== filters.category ||
        question.trim() !== sentQuestion
      ) {
        message = "질문 범위가 바뀌었습니다. 현재 범위에서 다시 질문하세요.";
        return;
      }
      const currentPolicy = await api("/ai/transmission");
      if (
        !currentPolicy.enabled ||
        (response.policy_revision &&
          response.policy_revision !== currentPolicy.revision)
      ) {
        message = "AI 사용 설정이 변경되어 답변을 표시하지 않았습니다.";
        return;
      }
      answer = {
        status: response.status,
        generationAttempted: response.generation_attempted === true,
        answer: response.answer,
        question: sentQuestion,
        provider: response.provider,
        model: response.model,
        scope: filters,
        policyRevision: currentPolicy.revision,
        expires: Date.now() + 30 * 60 * 1000,
        citations: (response.citations || []).map(
          ({
            id,
            filename,
            start,
            end,
            quote,
            sha256,
            quote_start,
            quote_end,
          }) => ({
            id,
            filename,
            start,
            end,
            quote,
            sha256,
            quoteStart: quote_start,
            quoteEnd: quote_end,
          }),
        ),
        references: (response.references || []).map(
          ({ id, filename, start, end, sha256 }) => ({
            id,
            filename,
            start,
            end,
            sha256,
          }),
        ),
      };
      persist();
    } catch (err) {
      message = "답변 생성 실패 · " + err.message;
    } finally {
      busy = false;
      await render();
      app
        .querySelector("#rag-result")
        ?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }
  app.addEventListener("submit", (e) => {
    if (e.target.id !== "rag-ask") return;
    e.preventDefault();
    submit().catch((e) => toast(e.message));
  });
  app.addEventListener("click", async (e) => {
    const tab = e.target.closest("[data-search-tab]");
    if (tab) {
      mode = tab.dataset.searchTab;
      persist();
      await render();
    }
    if (e.target.closest("[data-clear-rag]")) {
      if (busy) return;
      question = "";
      answer = null;
      previousQuestion = "";
      message = "";
      sessionStorage.removeItem("semesterclean.rag");
      await render();
    }
    if (e.target.closest("[data-followup]") && answer) {
      previousQuestion = answer.question;
      question = "";
      persist();
      await render();
      app.querySelector("#rag-question")?.focus();
    }
    if (e.target.closest("[data-new-question]")) {
      previousQuestion = "";
      persist();
      await render();
    }
    if (e.target.closest("[data-ask-again]") && answer) {
      question = answer.question;
      previousQuestion = "";
      await submit();
    }
    if (e.target.closest("[data-index-retry]")) {
      try {
        await api("/semantic/retry", { method: "POST" });
        await render();
      } catch (err) {
        toast(err.message);
      }
    }
  });
}
