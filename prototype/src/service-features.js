import { confirmDocument } from "./confirm-document.js";
import { categoryOptions } from "./category-ui.js";
import { localDate } from "./service-state.js";
export function controls({ category, sort, view, esc, ask = false }) {
  return `<label>카테고리 <select id="real-category"><option value="">전체</option>${categoryOptions(esc, category)}</select></label><button data-manage-categories>카테고리 관리</button>${
    ask
      ? ""
      : `<label>정렬 <select id="real-sort">${[
          ["new", "최신순"],
          ["relevance", "관련도순"],
          ["old", "오래된순"],
          ["name", "이름순"],
        ]
          .map(
            ([v, t]) =>
              `<option value="${v}" ${sort === v ? "selected" : ""}>${t}</option>`,
          )
          .join(
            "",
          )}</select></label><button data-view="${view === "list" ? "grid" : "list"}">${view === "list" ? "카드 보기" : "목록 보기"}</button>`
  }`;
}
export function menu(d) {
  return `<details class="doc-menu"><summary aria-label="문서 작업 메뉴">⋯</summary><div><a href="#detail/${d.id}">문서 열기</a><button data-remove-doc="${d.id}">보관함에서 제거</button></div></details>`;
}
export async function extras(d, { api, esc }) {
  const cfg = await api("/ai/config");
  return `<section class="panel ai-summary"><h2>AI 요약</h2>${
    d.summary
      ? `<p>${esc(d.summary)}</p><div class="card-tags">${JSON.parse(
          d.tags || "[]",
        )
          .map((t) => `<span class="tag">#${esc(t)}</span>`)
          .join(
            "",
          )}</div><small>${esc(d.ai_provider)} / ${esc(d.ai_model)} · ${esc(localDate(d.ai_at, true))}</small>`
      : "<p>아직 AI 요약이 없습니다. 아래에서 전송 내용을 확인하고 동의한 뒤 분석하세요.</p>"
  }${d.ai_error ? `<p role="status">${esc(d.ai_error)}</p>` : ""}<details class="analysis-options"><summary>AI 분석 / 재분석 · ${esc(!cfg.configured || !cfg.model ? "AI 설정 필요" : d.ai_status === "ready" ? "분석 완료" : "동의 후 실행")}</summary><p>${esc(cfg.provider)} / ${esc(cfg.model || "모델 미설정")}에 파일명과 본문 앞 최대 ${cfg.max_content_chars.toLocaleString()}자를 전송합니다. 메모·경로는 전송하지 않습니다.</p><details><summary>실제 전송 본문 확인</summary><pre class="transmission-paper">${esc(d.content.slice(0, 12000))}</pre></details><label><input type="checkbox" id="ai-consent"> 이 문서 내용의 외부 전송에 동의합니다.</label><button class="primary" data-analyze="${d.id}" ${!cfg.configured || !cfg.model || !d.content ? "disabled" : ""}>AI 분석 / 재분석</button><a href="#settings">AI 설정 안내</a></details></section>`;
}
export async function pageFeatures(page, id, { api, esc }) {
  if (page === "folders") {
    const list = await api("/folders");
    return `<h1>연결된 폴더</h1><p>2초 주기 실제 폴더 비교 · 두 번의 안정성 확인 후 색인합니다. 원본은 수정하지 않습니다.</p><section class="panel"><form id="folder-connect"><label>실제 절대 폴더 경로<input name="path" required placeholder="C:\\Users\\사용자\\Documents\\학교 자료"></label><button class="primary">폴더 연결</button></form></section><button data-refresh>상태 새로고침</button>${list.map((f) => `<section class="panel"><h2 class="path" title="${esc(f.path)}">${esc(f.path)}</h2><p>${esc(f.status)} · ${esc(localDate(f.last_scan, true))} (한국 시간)</p><p>${esc(f.error)}</p><button data-folder-remove="${f.id}">연결 해제 · 원본 보존</button><button data-folder-restore="${f.id}">제외한 자료 다시 포함</button></section>`).join("") || "<p>연결된 폴더가 없습니다.</p>"}`;
  }
  if (page === "relations") {
    if (!id)
      return '<h1>관련 자료 탐색</h1><p>보관함에서 문서를 선택하고 상세의 관련 자료 보기를 눌러주세요.</p><a href="#library">자료 보관함 열기</a>';
    const [d, r] = await Promise.all([
      api("/documents/" + id),
      api("/documents/" + id + "/related"),
    ]);
    return `<h1>관련 자료 탐색</h1><section class="panel relation-base"><span class="eyebrow">현재 기준 문서</span><div class="detail-heading"><div><span class="tag">${esc(d.type)}</span><h2 title="${esc(d.filename)}">${esc(d.filename)}</h2></div><a class="button" href="#detail/${id}">기준 문서 상세</a></div><p>${esc(d.summary || d.content.slice(0, 200))}</p><details><summary>연결 계산 범위</summary><p>${esc(r.method)} · 최대 ${r.limit}개 중 ${r.evaluated}개 비교. 같은 카테고리만으로 추천하지 않습니다.</p></details></section><div class="result-heading"><h2>연결 근거가 있는 자료 ${r.items.length}개</h2></div><div class="related-cards">${r.items.map((x) => `<article class="panel related-card"><span class="tag">${esc(x.type)}</span><h2><a href="#detail/${x.id}" title="${esc(x.filename)}">${esc(x.filename)}</a></h2><p class="related-excerpt">${esc(x.excerpt)}</p><div class="connection-reasons"><strong>연결 이유</strong><ul>${x.reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul></div><div class="actions"><a class="primary" href="#detail/${x.id}">문서 열기</a><a class="button" href="#relations/${x.id}">이 문서 기준으로 탐색</a></div></article>`).join("") || '<section class="empty"><h2>확인 가능한 연결 근거가 없습니다.</h2><p>현재 문서와 태그·폴더·본문 표현·명시적 참조를 공유하는 자료가 없습니다. 다른 문서를 선택해보세요.</p><a href="#library">자료 보관함 열기</a></section>'}</div>`;
  }
  const cfg = await api("/ai/config");
  return `<h1>설정 · 실행 안내</h1><section class="panel"><h2>서비스 실행</h2><p>프로젝트 루트: <code>.\\start-backend.ps1</code><br>프론트엔드: <code>cd prototype</code> → <code>npm run dev</code></p><a href="#folders">연결된 폴더 관리 →</a></section><section class="panel"><h2>외부 AI 설정</h2><p>현재 키: ${cfg.configured ? "서버에 설정됨" : "설정 필요"} · 외부 전송은 문서별 동의 전까지 실행하지 않습니다.</p>${cfg.local_key_error ? `<p role="status">${esc(cfg.local_key_error)}</p>` : ""}<form id="ai-config"><label>제공자<select name="provider"><option value="groq" ${cfg.provider === "groq" ? "selected" : ""}>Groq</option><option value="openai" ${cfg.provider === "openai" ? "selected" : ""}>OpenAI</option></select></label><label>현재 제공자가 지원하는 모델 ID<input name="model" maxlength="120" value="${esc(cfg.model)}"></label><button class="primary">설정 저장</button></form><details class="setup-details"><summary>API 키를 안전하게 설정하는 방법</summary><p>Groq 키는 프로젝트 루트 터미널에서 .venv\\Scripts\\python.exe -m backend.local_settings --set-groq 명령으로 한 번 숨김 입력하세요. Windows 사용자 계정으로 암호화해 로컬에 저장하고 백엔드 재시작 때 읽습니다. 기존 GROQ_API_KEY / OPENAI_API_KEY 환경 변수도 지원하며 환경 변수가 우선합니다. 키는 브라우저에 입력하거나 Git에 기록하지 않습니다. 모델 지원·요금·한도는 제공자 설정에서 확인하세요.</p></details></section><section class="panel"><h2>로컬 저장 및 구현 상태</h2><p>SQLite·원본 사본·폴더 원본 참조·메모·관련 자료·본문 키워드 검색 사용 가능.</p><p>자연어 검색에서 로컬 의미 임베딩·키워드 결합 검색과 문서 근거 RAG를 제공합니다. OCR은 미구현입니다. 외부 AI는 키·모델 설정과 별도 문서별 전송 동의가 필요합니다.</p></section>`;
}
export function install(app, { api, toast, render, onRemoved }) {
  app.addEventListener("click", async (e) => {
    const remove = e.target.closest("[data-remove-doc]");
    const folder = e.target.closest("[data-folder-remove]");
    const restore = e.target.closest("[data-folder-restore]");
    const analyze = e.target.closest("[data-analyze]");
    try {
      if (remove) {
        e.preventDefault();
        e.stopPropagation();
        const doc = await api("/documents/" + remove.dataset.removeDoc);
        if (!(await confirmDocument(doc))) return;
        remove.disabled = true;
        await api("/documents/" + remove.dataset.removeDoc + "?confirm=true", {
          method: "DELETE",
        });
        onRemoved?.(remove.dataset.removeDoc);
        toast("등록 정보와 검색 색인을 제거했습니다. PC 원본은 보존했습니다.");
        if (location.hash.startsWith("#detail/")) location.hash = "library";
        else render();
      }
      if (
        folder &&
        confirm("폴더 연결을 해제할까요? PC 원본은 그대로 보존합니다.")
      ) {
        await api("/folders/" + folder.dataset.folderRemove, {
          method: "DELETE",
        });
        render();
      }
      if (restore && confirm("명시적으로 제외한 자료를 다시 색인할까요?")) {
        await api(
          "/folders/" + restore.dataset.folderRestore + "/reset-exclusions",
          { method: "POST" },
        );
        toast("제외 설정을 해제했습니다. 다음 검사에서 반영됩니다.");
      }
      if (analyze) {
        if (!app.querySelector("#ai-consent")?.checked) {
          toast("먼저 이 문서의 외부 전송에 동의하세요.");
          return;
        }
        analyze.disabled = true;
        const analysisRoute = location.hash;
        analyze.textContent = "AI 분석 중 · 로컬 검색은 사용 가능";
        await api("/documents/" + analyze.dataset.analyze + "/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent: true }),
        });
        if (location.hash === analysisRoute) await render();
        else toast("AI 분석을 저장했습니다. 문서 상세에서 확인하세요.");
      }
      if (e.target.closest("[data-refresh]")) render();
    } catch (error) {
      toast(error.message);
      if (remove) remove.disabled = false;
      if (analyze) {
        analyze.disabled = false;
        analyze.textContent = "실패 · 재시도";
      }
    }
  });
  app.addEventListener("submit", async (e) => {
    if (!["folder-connect", "ai-config", "url-create"].includes(e.target.id))
      return;
    e.preventDefault();
    const button = e.target.querySelector("button");
    button.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(e.target));
      await api(
        e.target.id === "folder-connect"
          ? "/folders"
          : e.target.id === "url-create"
            ? "/urls"
            : "/ai/config",
        {
          method: e.target.id !== "ai-config" ? "POST" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
      );
      toast(
        e.target.id === "url-create"
          ? "공개 페이지 본문을 로컬 스냅샷으로 저장했습니다."
          : "설정을 저장했습니다.",
      );
      render();
    } catch (error) {
      toast(error.message);
      button.disabled = false;
    }
  });
  setInterval(() => {
    if (location.hash === "#folders" && !app.querySelector("input:focus"))
      render();
  }, 5000);
}
