import { screen as searchScreen, installSearch } from "./search-rag.js";
import {
  controls,
  menu,
  extras,
  pageFeatures,
  install,
} from "./service-features.js";
import "./style.css";
import "./service.css";
import {
  createIcons,
  Layers2,
  Plus,
  Home,
  Library,
  Search,
  FolderSync,
  Network,
  Settings2,
  FileText,
} from "lucide";
const icons = {
  Layers2,
  Plus,
  Home,
  Library,
  Search,
  FolderSync,
  Network,
  Settings2,
  FileText,
};
const app = document.querySelector("#app");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (n) => `<i data-lucide="${n}" aria-hidden="true"></i>`;
const menus = [
  ["home", "home", "홈"],
  ["library", "library", "자료 보관함"],
  ["relations", "network", "관련 자료 탐색"],
  ["search", "search", "자연어 검색"],
  ["folders", "folder-sync", "연결된 폴더"],
];
let saved = {};
try {
  saved = JSON.parse(sessionStorage.getItem("semesterclean.real.view") || "{}");
} catch {}
let query = saved.query || "",
  kind = saved.kind || "",
  offset = 0,
  generation = 0,
  jobs = [],
  uploading = false;
let pending = [];
let cancelQueued = false;
let category = saved.category || "",
  sort = saved.sort || "relevance",
  view = saved.view || "grid";
const drafts = new Map();
const status = {
  ready: "본문 추출 완료",
  no_text: "본문 없음 · OCR 미지원",
  password_required: "암호 해제 필요",
  failed: "본문 추출 실패",
  missing: "원본 이동 · 삭제 / 오프라인",
};
function remember() {
  sessionStorage.setItem(
    "semesterclean.real.view",
    JSON.stringify({
      query,
      kind,
      category,
      sort,
      view,
      returnRoute: saved.returnRoute,
    }),
  );
}
async function api(url, options) {
  const r = await fetch("/api" + url, options);
  let data;
  try {
    data = await r.json();
  } catch {
    throw Error("백엔드 응답을 확인할 수 없습니다. 실행 상태를 확인하세요.");
  }
  if (!r.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : JSON.stringify(data.detail),
    );
  return data;
}
function toast(message) {
  document.querySelector("#toast").textContent = message;
  document.querySelector("#toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(
    () => document.querySelector("#toast").classList.remove("show"),
    5000,
  );
}
function searchForm() {
  return `<form class="search-form large" id="real-search"><input name="q" aria-label="자료 찾기" maxlength="300" placeholder="파일명이나 기억나는 내용을 자연스럽게 입력하세요" value="${esc(query)}"><button class="primary" type="submit">검색</button></form>`;
}
const fileCard = (d) =>
  `<article class="doc-card">${menu(d)}<a class="card-main" href="#detail/${d.id}"><span class="file-icon">${icon("file-text")}<small>${esc(d.type)}</small></span><div class="card-title" title="${esc(d.filename)}">${esc(d.filename)}</div><p>${esc(d.excerpt || d.error || "본문이 없습니다.")}</p></a><p class="source-info">${esc(d.source === "linked" ? "연결 폴더 · " + d.source_path : d.source === "url" ? "URL · " + (d.source_url || "본문 스냅샷") : "업로드 사본 · 앱 보관소 / originals / " + d.stored_name)}</p><div class="card-foot"><span>${esc(status[d.status])}</span><span>${esc(d.created.slice(0, 10))}</span></div></article>`;
function shell(page, body) {
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#home"><span class="brand-mark">${icon("layers-2")}</span><span>SemesterClean<small>나의 자료, 하나의 공간</small></span></a><a class="primary add-main" href="#add">${icon("plus")} 자료 추가</a><div class="nav-label">워크스페이스</div><nav>${menus.map(([id, i, t]) => `<a href="#${id}" class="${id === page ? "active" : ""}">${icon(i)}${t}</a>`).join("")}</nav><div class="sidebar-bottom"><div class="local-card">로컬 실제 파일 서비스</div><a class="settings-link" href="#settings">${icon("settings-2")} 설정 · 실행 안내</a></div></aside><div class="workspace"><header class="topbar"><span>워크스페이스 / ${esc(menus.find((m) => m[0] === page)?.[2] || { detail: "문서 상세", add: "자료 추가", settings: "설정" }[page] || "홈")}</span><span class="tag">LOCAL MVP · 실제 저장</span></header><main id="main">${body}</main><footer>SemesterClean · AI는 문서별 동의 후에만 전송 · 로컬 의미 검색 · RAG는 별도 전송 동의 필요</footer></div>`;
  // A pending request may have built its HTML before the latest keystroke.
  const searchInput = app.querySelector("#real-search input");
  if (searchInput) searchInput.value = query;
  createIcons({ icons });
}
async function render() {
  const ticket = ++generation;
  const route = location.hash.slice(1) || "home",
    [page, id] = route.split("/");
  try {
    let body = "";
    if (page === "detail") {
      const d = await api("/documents/" + encodeURIComponent(id));
      body = `<a class="back-button" href="#${saved.returnRoute || saved.returnPage || "library"}">← 목록으로 돌아가기</a><div class="detail-heading"><h1>${esc(d.filename)}</h1><a class="primary" href="${d.original_url}" target="_blank" rel="noopener">원본 열기 / 다운로드</a></div><div class="notice">${esc(status[d.status])}${d.error ? " · " + esc(d.error) : ""}</div><div class="detail-grid"><div><section class="panel"><h2>실제 추출 본문</h2><p class="muted">생성형 AI 요약이 아닙니다.</p><pre class="real-paper">${esc(d.content || "확보된 본문이 없습니다.")}</pre></section></div><aside><section class="panel meta"><h2>자료 정보</h2><label>형식</label><p>${esc(d.type)}</p><label>출처</label><p>${d.source === "linked" ? "연결 폴더 · 원본 위치 참조" : d.source === "url" ? "URL · 수집 시점 본문 스냅샷" : "직접 업로드 · 원본 사본 보관"}</p><label>로컬 저장 위치</label><p class="path">${esc(d.source === "linked" ? d.source_path : "local-data / originals / " + d.stored_name)}</p>${d.source_url ? `<label>원래 웹페이지</label><a href="${esc(d.source_url)}" target="_blank" rel="noopener noreferrer">웹 원문 열기 ↗</a>` : ""}<label>업로드 시각</label><p>${esc(d.created)}</p><label>SHA-256</label><p class="path">${esc(d.sha256)}</p></section><section class="panel notes"><h2>내 메모</h2><textarea id="real-note" rows="6" aria-label="문서 메모">${esc(drafts.get(id) ?? d.note)}</textarea><button class="primary" data-save-note="${id}">메모 저장</button><p class="muted">저장 버튼을 누르면 SQLite에 보관됩니다.</p></section>${await extras(d, { api, esc })}</aside></div>`;
    } else if (page === "search") {
      body = await searchScreen({
        api,
        esc,
        query,
        kind,
        category,
        sort,
        view,
        offset,
        searchForm,
        controls,
        fileCard,
      });
    } else if (["home", "library"].includes(page)) {
      const params = new URLSearchParams({
        q: page === "home" ? "" : query,
        kind,
        category,
        sort,
        offset: String(page === "home" ? 0 : offset),
        limit: page === "home" ? "8" : "24",
      });
      const result = await api("/documents?" + params);
      body = `<div class="page-heading"><div><h1>${page === "home" ? "나의 자료, 한곳에서." : page === "search" ? "본문 키워드 검색" : "자료 보관함"}</h1><p>실제 등록한 파일만 표시합니다.</p></div></div>${searchForm()}<div class="notice">PDF · DOCX · TXT · MD · PPTX · XLSX · 이미지 지원. 본문 키워드 검색입니다. AI는 설정과 문서별 전송 동의가 필요합니다. 자연어 검색에서 로컬 의미 검색을 제공합니다. OCR은 미구현입니다.</div><div class="filter-bar"><label>파일 형식 <select id="real-kind"><option value="">전체</option>${["PDF", "DOCX", "TXT", "MD", "PPTX", "XLSX", "PNG", "JPG", "URL"].map((k) => `<option ${kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>${controls({ category, sort, view, esc })}</div><div class="section-title"><h2>${page === "home" ? "최근 자료" : "검색 대상"} ${result.total}개</h2><span>업로드 사본과 연결 원본을 함께 표시합니다.</span></div>${result.items.length ? `<div class="${view === "list" ? "doc-list" : "cards"}">${result.items.map(fileCard).join("")}</div>` : '<div class="empty"><h2>표시할 자료가 없습니다.</h2><p>파일을 등록하거나 검색어와 필터를 변경하세요.</p></div>'}${page !== "home" ? `<div class="actions"><button data-page="${Math.max(0, offset - 24)}" ${offset === 0 ? "disabled" : ""}>이전</button><span>${offset + 1}–${offset + result.items.length} / ${result.total}</span><button data-page="${offset + 24}" ${offset + 24 >= result.total ? "disabled" : ""}>다음</button></div>` : ""}`;
      if (page === "home") {
        const info = await api("/overview");
        body += `<section class="panel"><h2>최근 확인한 문서</h2>${info.recent.map((d) => `<p><a href="#detail/${d.id}">${esc(d.filename)}</a></p>`).join("") || "<p>아직 확인한 문서가 없습니다.</p>"}<h2>연결된 폴더 ${info.folders.length}개</h2>${info.folders.map((f) => `<p>${esc(f.path)} · ${esc(f.status)}</p>`).join("")}<a href="#folders">폴더 관리</a><p>AI 미요청(동의 전) ${info.ai_states.not_requested || 0} · AI 실패 ${info.ai_states.failed || 0} · AI 설정 필요 ${info.ai_states.configuration_required || 0} · 추출 실패 ${info.states.failed || 0} · 본문 없음 ${info.states.no_text || 0} · 원본 미확인 ${info.states.missing || 0}</p></section>`;
      }
    } else if (page === "add") {
      body = `<h1>자료 추가</h1><p>원본은 수정하지 않고 로컬 보관소에 사본을 저장합니다.</p><section class="panel"><div class="dropzone" id="real-drop" tabindex="0" role="button" aria-label="파일 드롭 영역"><h2>파일을 여기에 놓아주세요</h2><p>PDF · DOCX · TXT · MD · PPTX · XLSX · PNG · JPG / 최대 50MB</p><label class="primary file-label">파일 선택<input type="file" id="real-files" multiple accept=".pdf,.docx,.txt,.md,.pptx,.xlsx,.png,.jpg,.jpeg"></label></div><div class="selected-files">${pending.map((file, i) => `<p>${esc(file.name)} <button data-pending-remove="${i}">선택 취소</button></p>`).join("")}${pending.length ? `<button data-pending-clear>전체 선택 취소</button><button class="primary" data-upload-start ${uploading ? "disabled" : ""}>선택한 ${pending.length}개 업로드</button>` : ""}</div><div class="notice">동일 바이트의 파일은 SHA-256으로 중복 감지합니다. OCR은 미구현입니다. AI는 설정 및 문서별 동의 후 상세에서 실행합니다.</div></section><section class="panel"><h2>직접 메모 남기기</h2><form id="real-create-note"><label>제목<input name="title" required maxlength="150"></label><label>내용<textarea name="body" required rows="4"></textarea></label><button class="primary" ${uploading ? "disabled" : ""}>MD 문서로 저장</button></form></section><section class="panel"><h2>URL 자료 수집</h2><p>공개 웹 페이지의 텍스트를 가져와 로컬 스냅샷으로 저장합니다. 인증 페이지·내부 주소·자바스크립트 전용 페이지는 지원하지 않습니다.</p><form id="url-create"><input type="url" name="url" required placeholder="https://example.com/article" aria-label="수집할 공개 URL"><button class="primary">페이지 본문 수집</button></form></section><section class="panel queue"><h2>처리 현황</h2>${uploading ? `<p>현재 서버 처리 건은 중단할 수 없습니다. 남은 파일은 전송 전에 취소할 수 있습니다.</p><button data-upload-stop ${cancelQueued ? "disabled" : ""}>현재 처리 후 남은 업로드 취소</button>` : ""}${jobs.map((j) => `<div class="job"><span><strong>${esc(j.name)}</strong><small>${esc(j.message)}</small></span>${j.id ? `<a href="#detail/${j.id}">문서 확인 ↗</a><button data-remove-doc="${j.id}">보관함에서 제거</button>` : ""}</div>`).join("") || "<p>파일을 추가하면 실제 처리 결과가 표시됩니다.</p>"}</section>`;
    } else {
      body = await pageFeatures(page, id, { api, esc });
    }
    if (ticket === generation) shell(page, body);
  } catch (e) {
    if (ticket === generation)
      shell(
        page,
        `<section class="panel" role="alert"><h1>자료를 불러오지 못했습니다.</h1><p>${esc(e.message)}</p><p>백엔드를 실행한 뒤 다시 시도하세요. 샘플 데이터로 대체하지 않습니다.</p><button data-retry>다시 시도</button></section>`,
      );
  }
}
async function upload(files) {
  if (uploading) {
    toast("현재 파일 처리가 끝난 뒤 다시 추가하세요.");
    return;
  }
  uploading = true;
  cancelQueued = false;
  try {
    for (const file of Array.from(files)) {
      if (cancelQueued) {
        jobs.unshift({ name: file.name, message: "서버 전송 전에 취소됨" });
        continue;
      }
      const job = {
        name: file.name,
        message:
          "업로드·본문 추출 중 · 서버 처리 시작 후 취소 불가 / 완료 후 제거 가능",
      };
      jobs.unshift(job);
      await render();
      try {
        const body = new FormData();
        body.append("file", file);
        const result = await api("/documents", { method: "POST", body });
        job.id = result.document.id;
        job.message =
          (result.duplicate ? "이미 등록된 동일 파일 · " : "") +
          status[result.document.status] +
          (result.document.error ? " · " + result.document.error : "");
      } catch (e) {
        job.message = "실패 · " + e.message;
      }
      await render();
    }
  } finally {
    uploading = false;
    await render();
  }
}
app.addEventListener("submit", (e) => {
  e.preventDefault();
  if (e.target.id === "real-search") {
    query = new FormData(e.target).get("q").trim();
    offset = 0;
    remember();
    if (location.hash === "#search") render();
    else location.hash = "search";
  }
  if (e.target.id === "real-create-note") {
    const f = new FormData(e.target);
    upload([
      new File(
        [f.get("body")],
        f.get("title").replace(/[<>:"/\\|?*]/g, "_") + ".md",
        { type: "text/markdown" },
      ),
    ]);
  }
});
app.addEventListener("change", (e) => {
  if (e.target.id === "real-files") {
    pending.push(...Array.from(e.target.files));
    render();
  }
  if (e.target.id === "real-category") {
    category = e.target.value;
    offset = 0;
    remember();
    render();
  }
  if (e.target.id === "real-sort") {
    sort = e.target.value;
    offset = 0;
    remember();
    render();
  }
  if (e.target.id === "real-kind") {
    kind = e.target.value;
    offset = 0;
    remember();
    render();
  }
});
app.addEventListener("input", (e) => {
  if (e.target.matches("#real-search input")) {
    query = e.target.value;
    remember();
  }
  if (e.target.id === "real-note")
    drafts.set(location.hash.split("/")[1], e.target.value);
});
app.addEventListener("click", async (e) => {
  const save = e.target.closest("[data-save-note]");
  if (save) {
    save.disabled = true;
    try {
      await api("/documents/" + save.dataset.saveNote + "/note", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: document.querySelector("#real-note").value,
        }),
      });
      drafts.delete(save.dataset.saveNote);
      toast("메모를 SQLite에 저장했습니다.");
    } catch (error) {
      toast("저장 실패 · " + error.message);
    } finally {
      save.disabled = false;
    }
  }
  if (e.target.closest("[data-upload-stop]")) {
    cancelQueued = true;
    toast("현재 처리 완료 후 나머지 파일은 전송하지 않습니다.");
    render();
  }
  const removePending = e.target.closest("[data-pending-remove]");
  if (removePending) {
    pending.splice(Number(removePending.dataset.pendingRemove), 1);
    render();
  }
  if (e.target.closest("[data-pending-clear]")) {
    pending = [];
    render();
  }
  if (e.target.closest("[data-upload-start]")) {
    const files = pending;
    pending = [];
    upload(files);
  }
  if (e.target.closest("[data-view]")) {
    view = e.target.closest("[data-view]").dataset.view;
    remember();
    render();
  }
  const pg = e.target.closest("[data-page]");
  if (pg) {
    offset = Number(pg.dataset.page);
    render();
  }
  if (e.target.closest("[data-retry]")) render();
  const link = e.target.closest('a[href^="#detail/"]');
  if (link) {
    saved.returnRoute = location.hash.slice(1) || "home";
    remember();
    saved.returnPage = (location.hash.slice(1) || "home").split("/")[0];
  }
});
app.addEventListener("dragover", (e) => {
  if (e.target.closest("#real-drop")) e.preventDefault();
});
app.addEventListener("drop", (e) => {
  if (e.target.closest("#real-drop")) {
    e.preventDefault();
    pending.push(...Array.from(e.dataTransfer.files));
    render();
  }
});
app.addEventListener("keydown", (e) => {
  if (e.target.id === "real-drop" && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    document.querySelector("#real-files").click();
  }
});
install(app, {
  api,
  toast,
  render,
  onRemoved: (id) => {
    jobs.forEach((j) => {
      if (j.id === id) {
        j.id = null;
        j.message = "보관함에서 제거 완료";
      }
    });
  },
});
installSearch(app, { api, render, toast, scope: () => ({ kind, category }) });
addEventListener("hashchange", render);
render();
