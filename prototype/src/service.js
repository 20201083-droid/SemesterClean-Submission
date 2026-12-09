import { installAutomatic } from "./automatic-analysis.js";
import { exploration } from "./exploration.js";
import { installPermission } from "./ai-permission.js";
import { editor, loadCategories, installCategories } from "./category-ui.js";
import { readSession, writeSession, localDate } from "./service-state.js";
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
  ["library", "library", "자료 보관함"],
  ["explore", "network", "자료 탐색"],
  ["folders", "folder-sync", "연결된 폴더"],
];
let saved = {};
try {
  saved = JSON.parse(sessionStorage.getItem("semesterclean.real.view") || "{}");
} catch {}
let query = saved.query || "",
  kind = saved.kind || "",
  offset = saved.offset || 0,
  generation = 0,
  jobs = [],
  uploading = false;
let pending = [];
let cancelQueued = false;
let category = saved.category || "",
  sort = saved.sort || "new",
  view = saved.view || "grid";
const drafts = new Map(Object.entries(readSession("semesterclean.drafts", {})));
let noteDraft = readSession("semesterclean.create-note", {
  title: "",
  body: "",
});
const positions = new Map();
let displayedRoute = "";
let expectedNavigation = null;
const trail = readSession("semesterclean.trail", []);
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
      offset,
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
  `<article class="doc-card">${menu(d)}<a class="card-main" href="#detail/${d.id}"><span class="file-icon">${icon("file-text")}<small>${esc(d.type)}</small></span><div class="card-copy"><div class="card-title" title="${esc(d.filename)}">${esc(d.filename)}</div><p>${esc(d.excerpt || d.error || "본문이 없습니다.")}</p>${query && d.reasons?.length ? `<small class="search-match">${esc(d.reasons.join(" · "))}</small>` : ""}</div></a><div class="card-tags"><span class="tag">${esc(d.category || "미분류")}</span>${JSON.parse(
    d.tags || "[]",
  )
    .slice(0, 3)
    .map((t) => `<span class="tag">#${esc(t)}</span>`)
    .join(
      "",
    )}</div><p class="source-info" title="${esc(d.source === "linked" ? d.source_path : d.source_url || "로컬 보관소에 원본 사본 저장")}">${d.source === "linked" ? "연결 폴더 · 원본 참조" : d.source === "url" ? "웹페이지 스냅샷" : "직접 등록 · 사본 보관"}</p><div class="card-foot"><span>${esc(status[d.status])}</span><time datetime="${esc(d.created)}" title="${esc(localDate(d.created, true))}">${esc(localDate(d.created))}</time></div></article>`;
function shell(page, body) {
  const activePage =
    page === "relations" ||
    (page === "detail" && trail.at(-1)?.route.startsWith("explore"))
      ? "explore"
      : page === "detail"
        ? "library"
        : page;
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#library"><span class="brand-mark">${icon("layers-2")}</span><span>SemesterClean<small>나의 자료, 하나의 공간</small></span></a><a class="primary add-main" href="#add">${icon("plus")} 자료 추가</a><div class="nav-label">워크스페이스</div><nav>${menus.map(([id, i, t]) => `<a href="#${id}" class="${id === activePage ? "active" : ""}">${icon(i)}${t}</a>`).join("")}</nav><div class="sidebar-bottom"><div class="local-card">로컬 실제 파일 서비스</div><a class="settings-link" href="#settings">${icon("settings-2")} 설정 · 실행 안내</a></div></aside><div class="workspace"><header class="topbar"><span>워크스페이스 / ${esc(menus.find((m) => m[0] === page)?.[2] || { detail: "문서 상세", add: "자료 추가", settings: "설정", relations: "관련 자료 탐색" }[page] || "홈")}</span><span class="tag">LOCAL MVP · 실제 저장</span></header><main id="main">${body}</main><footer>SemesterClean · AI 사용 승인 후 관련 본문 전송 · 로컬 의미 검색 · 설정에서 허용 해제 가능 <a class="mobile-settings" href="#settings">설정 · 실행 안내</a></footer></div>`;
  // A pending request may have built its HTML before the latest keystroke.
  const searchInput = app.querySelector("#real-search input");
  if (searchInput) searchInput.value = query;
  createIcons({ icons });
  const noteForm = app.querySelector("#real-create-note");
  if (noteForm) {
    noteForm.elements.title.value = noteDraft.title;
    noteForm.elements.body.value = noteDraft.body;
  }
  const note = app.querySelector("#real-note");
  if (note && drafts.has(location.hash.split("/")[1]))
    note.value = drafts.get(location.hash.split("/")[1]);
}
async function render() {
  const ticket = ++generation;
  const cachedDrafts = readSession("semesterclean.drafts", {});
  drafts.clear();
  for (const [id, value] of Object.entries(cachedDrafts)) drafts.set(id, value);
  noteDraft = readSession("semesterclean.create-note", { title: "", body: "" });
  let route = location.hash.slice(1) || "library";
  if (["home", "search"].includes(route)) {
    route = "library";
    history.replaceState(history.state, "", "#library");
  }
  if (route === "relations") {
    route = "explore";
    history.replaceState(history.state, "", "#explore");
  }
  const [page, id] = route.split("/");
  try {
    let body = "";
    await loadCategories(api);
    if (page === "detail") {
      const d = await api("/documents/" + encodeURIComponent(id));
      const returnRoute = trail.at(-1)?.route || saved.returnRoute || "library";
      const backLabel = returnRoute.startsWith("explore")
        ? "자료 탐색으로 돌아가기"
        : returnRoute.startsWith("relations/")
          ? "관련 자료로 돌아가기"
          : returnRoute.startsWith("detail/")
            ? "이전 문서로 돌아가기"
            : returnRoute === "add"
              ? "자료 추가로 돌아가기"
              : "보관함으로 돌아가기";
      const webOriginal = d.source === "url" && d.source_url;
      body = `<a class="back-button" data-context-back href="#${esc(returnRoute)}">← ${backLabel}</a><div class="detail-heading"><div><span class="tag">${esc(d.type)}</span><h1 title="${esc(d.filename)}">${esc(d.filename)}</h1></div><div class="actions"><a href="#relations/${d.id}" class="primary">관련 자료 보기</a><a class="button" href="${esc(webOriginal || d.original_url)}" target="_blank" rel="noopener noreferrer">${webOriginal ? "원본 웹페이지 열기 ↗" : "원본 열기 / 다운로드"}</a>${menu(d)}</div></div>${editor(d, esc)}<div class="detail-status">${esc(status[d.status])}${d.error ? " · " + esc(d.error) : ""}</div><div class="document-layout"><div class="document-body">${await extras(d, { api, esc })}<section class="panel"><h2>실제 추출 본문</h2><pre class="real-paper">${esc(d.content || "확보된 본문이 없습니다.")}</pre></section><details class="panel meta"><summary>자료 정보 · 저장 위치</summary><p>${d.source === "linked" ? "연결 폴더 · 원본 위치 참조" : d.source === "url" ? "URL · 수집 시점 본문 스냅샷" : "직접 업로드 · 원본 사본 보관"}</p><p class="path">${esc(d.source === "linked" ? d.source_path : "local-data / originals / " + d.stored_name)}</p>${webOriginal ? `<a href="${esc(d.original_url)}" target="_blank" rel="noopener noreferrer">저장한 본문 다운로드</a>` : ""}<p>등록: ${esc(localDate(d.created, true))} (한국 시간)</p><small class="path">SHA-256 ${esc(d.sha256)}</small></details></div><aside><section class="panel notes"><h2>내 메모</h2><textarea id="real-note" rows="7" aria-label="문서 메모">${esc(drafts.get(id) ?? d.note)}</textarea><button class="primary" data-save-note="${id}">메모 저장</button><p class="muted">저장하면 SQLite에 보관합니다. 미저장 초안은 이 탭에서 30분 동안 임시 보존합니다.</p><button data-clear-draft="${id}">초안 지우기</button></section></aside></div>`;
    } else if (["home", "library", "search"].includes(page)) {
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
    } else if (page === "explore") {
      body = await exploration(route, { api, esc });
    } else if (page === "add") {
      body = `<h1>자료 추가</h1><p>원본은 수정하지 않고 로컬 보관소에 사본을 저장합니다.</p><div class="add-shortcuts"><a href="#file-add">파일 선택</a><a href="#note-add" data-add-anchor="note-add">메모 작성</a><a href="#url-add" data-add-anchor="url-add">URL 저장</a></div><section class="panel" id="file-add"><div class="dropzone" id="real-drop" tabindex="0" role="button" aria-label="파일 드롭 영역"><h2>파일을 여기에 놓아주세요</h2><p>PDF · DOCX · TXT · MD · PPTX · XLSX · PNG · JPG / 최대 50MB</p><label class="primary file-label">파일 선택<input type="file" id="real-files" multiple accept=".pdf,.docx,.txt,.md,.pptx,.xlsx,.png,.jpg,.jpeg"></label></div><div class="selected-files">${pending.map((file, i) => `<p>${esc(file.name)} <button data-pending-remove="${i}">선택 취소</button></p>`).join("")}${pending.length ? `<button data-pending-clear>전체 선택 취소</button><button class="primary" data-upload-start ${uploading ? "disabled" : ""}>선택한 ${pending.length}개 업로드</button>` : ""}</div><div class="notice">동일 바이트의 파일은 SHA-256으로 중복 감지합니다. OCR은 미구현입니다. AI 자동 분석은 설정에서 켤 수 있고, 상세에서도 직접 실행할 수 있습니다.</div></section><section class="panel" id="note-add"><h2>직접 메모 남기기</h2><form id="real-create-note"><label>제목<input name="title" required maxlength="150"></label><label>내용<textarea name="body" required rows="4"></textarea></label><button class="primary" ${uploading ? "disabled" : ""}>MD 문서로 저장</button></form></section><section class="panel" id="url-add"><h2>URL 자료 수집</h2><p>공개 웹 페이지의 텍스트를 가져와 로컬 스냅샷으로 저장합니다. 인증 페이지·내부 주소·자바스크립트 전용 페이지는 지원하지 않습니다.</p><form id="url-create"><input type="url" name="url" required placeholder="https://example.com/article" aria-label="수집할 공개 URL"><button class="primary">페이지 본문 수집</button></form></section><section class="panel queue"><h2>처리 현황</h2>${uploading ? `<p>현재 서버 처리 건은 중단할 수 없습니다. 남은 파일은 전송 전에 취소할 수 있습니다.</p><button data-upload-stop ${cancelQueued ? "disabled" : ""}>현재 처리 후 남은 업로드 취소</button>` : ""}${jobs.map((j) => `<div class="job"><span><strong>${esc(j.name)}</strong><small>${esc(j.message)}</small></span>${j.id ? `<a href="#detail/${j.id}">문서 확인 ↗</a><button data-remove-doc="${j.id}">보관함에서 제거</button>` : ""}</div>`).join("") || "<p>파일을 추가하면 실제 처리 결과가 표시됩니다.</p>"}</section>`;
    } else {
      body = await pageFeatures(page, id, { api, esc });
    }
    if (page === "relations" || (page === "explore" && id))
      body =
        `<a class="back-button" data-context-back href="#${esc(trail.at(-1)?.route || (page === "explore" ? "explore" : "detail/" + id))}">← 이전 위치로 돌아가기</a>` +
        body;
    if (ticket === generation) {
      shell(page, body);
      if (displayedRoute !== route)
        requestAnimationFrame(() => scrollTo(0, positions.get(route) || 0));
      displayedRoute = route;
    }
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
    sort = query ? "relevance" : "new";
    offset = 0;
    remember();
    if (location.hash === "#library") render();
    else location.hash = "library";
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
  if (e.target.id === "real-note") {
    drafts.set(location.hash.split("/")[1], e.target.value);
    writeSession("semesterclean.drafts", Object.fromEntries(drafts));
  }
  if (e.target.closest("#real-create-note")) {
    const f = e.target.closest("form");
    noteDraft = { title: f.elements.title.value, body: f.elements.body.value };
    writeSession("semesterclean.create-note", noteDraft);
  }
});
app.addEventListener("click", async (e) => {
  const anchor = e.target.closest(".add-shortcuts a");
  if (anchor) {
    e.preventDefault();
    document
      .getElementById(anchor.dataset.addAnchor || "file-add")
      ?.scrollIntoView({ block: "start" });
  }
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
      writeSession("semesterclean.drafts", Object.fromEntries(drafts));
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
    remember();
    render();
  }
  if (e.target.closest("[data-retry]")) render();
  const clear = e.target.closest("[data-clear-draft]");
  if (clear) {
    drafts.delete(clear.dataset.clearDraft);
    writeSession("semesterclean.drafts", Object.fromEntries(drafts));
    render();
  }
  if (e.target.closest("[data-clear-filters]")) {
    query = "";
    sort = "new";
    category = "";
    kind = "";
    offset = 0;
    remember();
    render();
  }
  const back = e.target.closest("[data-context-back]");
  const link = e.target.closest(
    'a[href^="#detail/"],a[href^="#relations/"],a[href^="#explore/"]',
  );
  if (back) {
    const previous = trail.pop();
    if (previous) {
      e.preventDefault();
      positions.set(previous.route, previous.y);
      expectedNavigation = previous.route;
      location.hash = previous.route;
    }
    writeSession("semesterclean.trail", trail);
  } else if (link) {
    const route = location.hash.slice(1) || "library";
    expectedNavigation = link.getAttribute("href").slice(1);
    trail.push({ route, y: scrollY });
    if (trail.length > 30) trail.shift();
    writeSession("semesterclean.trail", trail);
    saved.returnRoute = route;
    remember();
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
  esc,
  toast,
  render,
  onRemoved: (id) => {
    drafts.delete(id);
    writeSession("semesterclean.drafts", Object.fromEntries(drafts));
    jobs.forEach((j) => {
      if (j.id === id) {
        j.id = null;
        j.message = "보관함에서 제거 완료";
      }
    });
  },
});
installPermission(app, { api, esc, render, toast });
installAutomatic(app, { api, esc, render, toast });
installSearch(app, {
  api,
  esc,
  render,
  toast,
  scope: () => ({ kind, category }),
});
installCategories(app, {
  api,
  esc,
  render,
  toast,
  categoryChanged: (oldName, newName) => {
    if (category === oldName) category = newName;
    remember();
  },
});
addEventListener("hashchange", () => {
  const route = location.hash.slice(1) || "library";
  if (route !== expectedNavigation) {
    const index = trail.findLastIndex((entry) => entry.route === route);
    if (index >= 0) {
      positions.set(route, trail[index].y);
      trail.splice(index);
      writeSession("semesterclean.trail", trail);
    }
  }
  expectedNavigation = null;
  render();
});
render();
