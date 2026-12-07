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
const drafts = new Map();
const status = {
  ready: "본문 추출 완료",
  no_text: "본문 없음 · OCR 미지원",
  password_required: "암호 해제 필요",
  failed: "본문 추출 실패",
};
function remember() {
  sessionStorage.setItem(
    "semesterclean.real.view",
    JSON.stringify({ query, kind }),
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
  return `<form class="search-form large" id="real-search"><input name="q" aria-label="본문 키워드 검색" maxlength="300" placeholder="파일명 또는 본문에 있는 단어를 입력하세요" value="${esc(query)}"><button class="primary" type="submit">검색</button></form>`;
}
const fileCard = (d) =>
  `<article class="doc-card"><a class="card-main" href="#detail/${d.id}"><span class="file-icon">${icon("file-text")}<small>${esc(d.type)}</small></span><div class="card-title" title="${esc(d.filename)}">${esc(d.filename)}</div><p>${esc(d.excerpt || d.error || "본문이 없습니다.")}</p></a><div class="card-foot"><span>${esc(status[d.status])}</span><span>${esc(d.created.slice(0, 10))}</span></div></article>`;
function shell(page, body) {
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#home"><span class="brand-mark">${icon("layers-2")}</span><span>SemesterClean<small>나의 자료, 하나의 공간</small></span></a><a class="primary add-main" href="#add">${icon("plus")} 자료 추가</a><div class="nav-label">워크스페이스</div><nav>${menus.map(([id, i, t]) => `<a href="#${id}" class="${id === page ? "active" : ""}">${icon(i)}${t}</a>`).join("")}</nav><div class="sidebar-bottom"><div class="local-card">로컬 실제 파일 서비스</div><a class="settings-link" href="#settings">${icon("settings-2")} 설정 · 실행 안내</a></div></aside><div class="workspace"><header class="topbar"><span>워크스페이스 / ${esc(menus.find((m) => m[0] === page)?.[2] || { detail: "문서 상세", add: "자료 추가", settings: "설정" }[page] || "홈")}</span><span class="tag">LOCAL MVP · 실제 저장</span></header><main id="main">${body}</main><footer>SemesterClean · 외부 AI 전송 없음 · 실제 본문 키워드 검색</footer></div>`;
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
      body = `<a class="back-button" href="#${saved.returnPage || "library"}">← 목록으로 돌아가기</a><div class="detail-heading"><h1>${esc(d.filename)}</h1><a class="primary" href="${d.original_url}" target="_blank" rel="noopener">원본 열기 / 다운로드</a></div><div class="notice">${esc(status[d.status])}${d.error ? " · " + esc(d.error) : ""}</div><div class="detail-grid"><div><section class="panel"><h2>실제 추출 본문</h2><p class="muted">생성형 AI 요약이 아닙니다.</p><pre class="real-paper">${esc(d.content || "확보된 본문이 없습니다.")}</pre></section></div><aside><section class="panel meta"><h2>자료 정보</h2><label>형식</label><p>${esc(d.type)}</p><label>출처</label><p>직접 업로드 · 원본 사본 보관</p><label>로컬 저장 위치</label><p class="path">local-data / originals / ${esc(d.stored_name)}</p><label>업로드 시각</label><p>${esc(d.created)}</p><label>SHA-256</label><p class="path">${esc(d.sha256)}</p></section><section class="panel notes"><h2>내 메모</h2><textarea id="real-note" rows="6" aria-label="문서 메모">${esc(drafts.get(id) ?? d.note)}</textarea><button class="primary" data-save-note="${id}">메모 저장</button><p class="muted">저장 버튼을 누르면 SQLite에 보관됩니다.</p></section><section class="panel"><h2>관련 자료</h2><p>실제 문서 관계 계산은 다음 단계입니다.</p></section></aside></div>`;
    } else if (["home", "library", "search"].includes(page)) {
      const params = new URLSearchParams({
        q: page === "home" ? "" : query,
        kind,
        offset: String(page === "home" ? 0 : offset),
        limit: page === "home" ? "8" : "24",
      });
      const result = await api("/documents?" + params);
      body = `<div class="page-heading"><div><h1>${page === "home" ? "나의 자료, 한곳에서." : page === "search" ? "본문 키워드 검색" : "자료 보관함"}</h1><p>실제 등록한 파일만 표시합니다.</p></div></div>${searchForm()}<div class="notice">PDF · DOCX · TXT · MD 지원. 의미 검색·AI 요약·자동 태그·폴더 감시는 아직 미구현입니다.</div><div class="filter-bar"><label>파일 형식 <select id="real-kind"><option value="">전체</option>${["PDF", "DOCX", "TXT", "MD"].map((k) => `<option ${kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label><a href="#add">자료 추가</a></div><div class="section-title"><h2>${page === "home" ? "최근 자료" : "검색 대상"} ${result.total}개</h2><span>직접 업로드한 보관 사본</span></div>${result.items.length ? `<div class="cards">${result.items.map(fileCard).join("")}</div>` : '<div class="empty"><h2>표시할 자료가 없습니다.</h2><p>파일을 등록하거나 검색어와 필터를 변경하세요.</p></div>'}${page !== "home" ? `<div class="actions"><button data-page="${Math.max(0, offset - 24)}" ${offset === 0 ? "disabled" : ""}>이전</button><span>${offset + 1}–${offset + result.items.length} / ${result.total}</span><button data-page="${offset + 24}" ${offset + 24 >= result.total ? "disabled" : ""}>다음</button></div>` : ""}`;
    } else if (page === "add") {
      body = `<h1>자료 추가</h1><p>원본은 수정하지 않고 로컬 보관소에 사본을 저장합니다.</p><section class="panel"><div class="dropzone" id="real-drop" tabindex="0" role="button" aria-label="파일 드롭 영역"><h2>파일을 여기에 놓아주세요</h2><p>PDF · DOCX · TXT · MD / 파일당 최대 50MB</p><label class="primary file-label">파일 선택<input type="file" id="real-files" multiple accept=".pdf,.docx,.txt,.md"></label></div><div class="notice">동일 바이트의 파일은 SHA-256으로 중복 감지합니다. OCR·AI 자동 분류는 실행하지 않습니다.</div></section><section class="panel"><h2>직접 메모 남기기</h2><form id="real-create-note"><label>제목<input name="title" required maxlength="150"></label><label>내용<textarea name="body" required rows="4"></textarea></label><button class="primary" ${uploading ? "disabled" : ""}>MD 문서로 저장</button></form></section><section class="panel queue"><h2>처리 현황</h2>${jobs.map((j) => `<div class="job"><span><strong>${esc(j.name)}</strong><small>${esc(j.message)}</small></span>${j.id ? `<a href="#detail/${j.id}">문서 확인 ↗</a>` : ""}</div>`).join("") || "<p>파일을 추가하면 실제 처리 결과가 표시됩니다.</p>"}</section>`;
    } else if (page === "settings") {
      const h = await api("/health");
      body = `<h1>설정 · 실행 안내</h1><section class="panel"><h2>백엔드 연결 정상</h2><p>SQLite 문서 ${h.documents}개 · 본문 키워드 검색</p><p>기본 저장소: 프로젝트의 local-data 폴더 / DB: semesterclean.sqlite3</p><p>이 화면은 실제 서비스입니다. 기존 localStorage 시제품 자료는 가져오지 않습니다.</p><p>AI·의미 검색·관련 문서 추천·폴더 감시는 다음 단계입니다.</p></section>`;
    } else {
      body = `<h1>${page === "folders" ? "연결된 폴더" : "관련 자료 탐색"}</h1><section class="panel"><h2>다음 단계 구현 예정</h2><p>${page === "folders" ? "실제 PC 폴더 자동 감시는 아직 지원하지 않습니다. 자료 추가에서 파일을 직접 등록하세요." : "실제 문서의 관계를 계산하는 기능은 아직 구현하지 않았습니다. 보관함과 본문 검색을 이용하세요."}</p><a href="#library">자료 보관함으로</a></section>`;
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
  try {
    for (const file of Array.from(files)) {
      const job = { name: file.name, message: "업로드 및 본문 추출 중" };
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
  if (e.target.id === "real-files") upload(e.target.files);
  if (e.target.id === "real-kind") {
    kind = e.target.value;
    offset = 0;
    remember();
    render();
  }
});
app.addEventListener("input", (e) => {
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
  const pg = e.target.closest("[data-page]");
  if (pg) {
    offset = Number(pg.dataset.page);
    render();
  }
  if (e.target.closest("[data-retry]")) render();
  const link = e.target.closest('a[href^="#detail/"]');
  if (link) {
    saved.returnPage = (location.hash.slice(1) || "home").split("/")[0];
  }
});
app.addEventListener("dragover", (e) => {
  if (e.target.closest("#real-drop")) e.preventDefault();
});
app.addEventListener("drop", (e) => {
  if (e.target.closest("#real-drop")) {
    e.preventDefault();
    upload(e.dataTransfer.files);
  }
});
app.addEventListener("keydown", (e) => {
  if (e.target.id === "real-drop" && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    document.querySelector("#real-files").click();
  }
});
addEventListener("hashchange", render);
render();
