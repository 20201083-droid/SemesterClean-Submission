let mode = "find",
  question = "",
  preview = null,
  answer = null,
  busy = false,
  message = "";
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
  if (preview && (preview.kind !== kind || preview.category !== category)) {
    preview = null;
    answer = null;
  }
  const status = await api("/semantic/status");
  const tabs = `<div class="tabs"><button data-search-tab="find" class="${mode === "find" ? "selected" : ""}">자료 찾기</button><button data-search-tab="ask" class="${mode === "ask" ? "selected" : ""}">AI에게 질문하기</button></div>`;
  const info = `<div class="notice">로컬 다국어 E5 의미 검색 + SQLite 키워드 검색 · 색인 ${status.indexed}/${status.total}개 ${status.indexing ? "처리 중" : ""}<br>${esc(status.error || "")} ${status.failures.length ? "실패 " + status.failures.length + "건" : ""}${!status.installed ? "<p>최초 모델 설치 필요: 프로젝트 루트에서 .venv\\Scripts\\python.exe -m backend.semantic --download (약 140MB). 모델 없이도 키워드 검색은 동작합니다.</p>" : ""}<button data-index-retry>색인 상태 갱신 / 실패 재시도</button></div>`;
  const filters = `<div class="filter-bar"><label>형식<select id="real-kind"><option value="">전체</option>${["PDF", "DOCX", "TXT", "MD", "PPTX", "XLSX", "PNG", "JPG", "URL"].map((k) => `<option ${kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>${controls({ category, sort, view, esc })}</div>`;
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
    return `<h1>자연어 자료 검색</h1>${tabs}${info}${searchForm()}${filters}<p>${r.total}개 결과 · ${r.elapsed_ms ?? 0}ms ${r.mode === "keyword" ? "키워드 대체 검색" : sort === "relevance" ? "하이브리드 관련도순" : "하이브리드 후보 · 선택한 정렬"}</p><p role="status">${esc(r.warning || "")}${r.index?.pending ? " · 아직 색인되지 않은 자료 " + r.index.pending + "개는 키워드로 먼저 검색됩니다." : ""}</p><div class="${view === "list" ? "doc-list" : "cards"}">${r.items.map((d) => `<div class="search-result">` + fileCard(d) + `<p class="muted">${esc((d.reasons || []).join(" · "))}${d.start !== undefined ? " · 본문 문자 " + d.start + "–" + d.end : ""}</p></div>`).join("") || "<p>일치하는 자료가 없습니다.</p>"}</div><div class="actions"><button data-page="${Math.max(0, offset - 24)}" ${offset === 0 ? "disabled" : ""}>이전</button><span>${r.items.length ? offset + 1 : 0}–${offset + r.items.length} / ${r.total} · 후보 방식별 최대 100개</span><button data-page="${offset + 24}" ${offset + 24 >= r.total ? "disabled" : ""}>다음</button></div>`;
  }
  return `<h1>저장된 자료에 질문하기</h1>${tabs}${info}${filters}<form id="rag-prepare"><label>질문<textarea id="rag-question" required maxlength="1000" rows="3" ${busy ? "disabled" : ""}>${esc(question)}</textarea></label><button class="primary" ${busy ? "disabled" : ""}>근거 자료 찾기 · 아직 외부 전송 안 함</button></form><p role="status">${esc(message)}</p>${preview ? `<section class="panel" id="rag-preview"><h2>전송할 자료와 범위 확인</h2><p>제공자 ${esc(preview.provider)} / ${esc(preview.model || "모델 미설정")}에 질문과 아래에서 선택한 파일명·발췌문만 전송합니다. 기존 요약 동의는 사용하지 않습니다.</p>${preview.sources.map((s) => `<section><label><input type="checkbox" data-rag-consent="${s.id}"> 이 자료의 아래 발췌 전송에 동의</label><a href="#detail/${s.id}">${esc(s.filename)}</a><small>본문 문자 ${s.start}–${s.end}</small><blockquote>${esc(s.text)}</blockquote></section>`).join("") || "<p>저장된 자료에서 충분한 근거를 찾지 못했습니다. 외부 호출하지 않습니다.</p>"}<button id="rag-answer" class="primary" ${busy || !preview.sources.length || !preview.configured || !preview.model ? "disabled" : ""}>선택한 자료만 전송하여 답변 생성</button>${!preview.configured || !preview.model ? "<p>AI 설정 필요 · 키와 모델을 설정하세요.</p>" : ""}</section>` : ""}${answer ? `<section class="panel" id="rag-result"><h2>문서 근거 답변</h2><p style="white-space:pre-wrap">${esc(answer.answer)}</p>${(answer.citations || []).map((s) => `<p><a href="#detail/${s.id}">${esc(s.filename)}</a> · 본문 문자 ${s.start}–${s.end}</p><blockquote>${esc(s.quote)}</blockquote>`).join("")}<small>AI 답변은 원문과 비교하세요. 인용 검증이 답변의 모든 의미를 보장하지는 않습니다.</small></section>` : ""}`;
}

export function installSearch(app, { api, render, toast, scope }) {
  app.addEventListener("input", (e) => {
    if (e.target.id === "rag-question") {
      question = e.target.value;
      preview = null;
      answer = null;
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
        answer = await api("/rag/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question,
            kind: preview.kind,
            category: preview.category,
            evidence_token: preview.evidence_token,
            consent_doc_ids: ids,
          }),
        });
        message =
          answer.status === "answered"
            ? "답변과 인용 근거를 확인하세요."
            : "근거가 충분하지 않습니다.";
      } catch (error) {
        message = "답변 생성 실패 · " + error.message;
      } finally {
        busy = false;
        render();
      }
    }
  });
}
