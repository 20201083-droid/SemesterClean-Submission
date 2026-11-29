import "./style.css";
import {
  createIcons,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CloudUpload,
  CodeXml,
  Coffee,
  Copy,
  Dot,
  ExternalLink,
  File,
  FileInput,
  FileText,
  Files,
  FlaskConical,
  Focus,
  Folder,
  FolderPlus,
  FolderSync,
  Folders,
  GraduationCap,
  Grid,
  HardDrive,
  Home,
  Image,
  Inbox,
  Info,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Lightbulb,
  Link,
  List,
  LoaderCircle,
  Map,
  Minus,
  Orbit,
  Pause,
  Plus,
  Presentation,
  RotateCcw,
  Scan,
  ScanLine,
  School,
  Search,
  SearchX,
  Settings,
  Shapes,
  Sheet,
  ShieldCheck,
  Sidebar,
  SquarePen,
  Tag,
  TextSelect,
  Type,
  Upload,
  Video,
  ZoomIn,
  ZoomOut,
} from "lucide";
const icons = {
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CloudUpload,
  CodeXml,
  Coffee,
  Copy,
  Dot,
  ExternalLink,
  File,
  FileInput,
  FileText,
  Files,
  FlaskConical,
  Focus,
  Folder,
  FolderPlus,
  FolderSync,
  Folders,
  GraduationCap,
  Grid,
  HardDrive,
  Home,
  Image,
  Inbox,
  Info,
  LayoutDashboard,
  LayoutGrid,
  Library,
  Lightbulb,
  Link,
  List,
  LoaderCircle,
  Map,
  Minus,
  Orbit,
  Pause,
  Plus,
  Presentation,
  RotateCcw,
  Scan,
  ScanLine,
  School,
  Search,
  SearchX,
  Settings,
  Shapes,
  Sheet,
  ShieldCheck,
  Sidebar,
  SquarePen,
  Tag,
  TextSelect,
  Type,
  Upload,
  Video,
  ZoomIn,
  ZoomOut,
};
import { categories, initialState, searchDocs } from "./data.js";
import { mountMap } from "./map.js";
const KEY = "semesterclean.prototype.v1";
let state;
try {
  state = JSON.parse(localStorage.getItem(KEY));
  if (state?.version !== 1 || !Array.isArray(state.docs)) state = null;
} catch {}
state ??= initialState();
// Work interrupted by closing the browser resumes as a retryable demo job.
state.jobs.forEach((j) => {
  if (j.status === "분석 중") {
    j.status = "실패";
    j.reason = "시제품을 닫아 모의 처리가 중단되었습니다.";
  }
});
const app = document.querySelector("#app"),
  modal = document.querySelector("#modal");
let disposeMap = () => {},
  returnRoute = "library",
  jobsTimer = new Set();
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (n) => `<i data-lucide="${n}" aria-hidden="true"></i>`;
const btn = (label, action, cls = "", extra = "") =>
  `<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
const navs = [
  ["home", "layout-dashboard", "대시보드"],
  ["library", "library", "자료 보관함"],
  ["search", "search", "자연어 검색"],
  ["map", "orbit", "3D 지식 지도"],
  ["folders", "folder-sync", "연결된 폴더"],
];
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    toast("브라우저 저장 공간이 부족합니다. 현재 탭에서만 상태를 유지합니다.");
  }
}
function toast(msg) {
  const el = document.querySelector("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), 3200);
}
function go(route) {
  if (location.hash.slice(1) === route) render();
  else location.hash = route;
}
function catColor(c) {
  return categories.find((x) => x.id === c)?.color || "#969baa";
}
function fileIcon(d) {
  return `<span class="file-icon type-${esc(d.type.toLowerCase())}">${icon(d.type === "URL" ? "link" : d.type === "PNG" ? "image" : d.type === "XLSX" ? "sheet" : d.type === "PPTX" ? "presentation" : "file-text")}<small>${esc(d.type)}</small></span>`;
}
function tags(d) {
  return d.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("");
}
function badge(d) {
  return `<span class="category" style="--cat:${catColor(d.cat)}"><b></b>${esc(d.cat)}</span>`;
}
function searchForm(value = "", large = false) {
  return `<form class="search-form ${large ? "large" : ""}" data-search>${icon("search")}<input name="query" aria-label="자료 통합 검색" placeholder="기억나는 단어로, 자연스럽게 찾아보세요" value="${esc(value)}"><button type="submit" aria-label="검색 실행">${icon("arrow-right")}</button></form>`;
}
function empty(title, desc, action = "") {
  return `<div class="empty">${icon("search-x")}<h3>${title}</h3><p>${desc}</p>${action}</div>`;
}
function card(d) {
  return `<article class="doc-card"><button class="card-main" data-doc="${d.id}">${fileIcon(d)}<div class="card-title">${esc(d.title)}</div><p>${esc(d.text[0] || "본문 없이 링크와 메타데이터만 저장된 자료입니다.")}</p></button><div class="card-tags">${tags(d)}</div><div class="card-foot">${badge(d)}<span>${d.date.replaceAll("-", ".")} ${d.source === "linked" ? icon("folder") : icon("copy")}</span></div>${d.status !== "완료" ? `<small class="partial">${esc(d.status)}</small>` : ""}</article>`;
}
function header(title, sub, actions = "") {
  return `<div class="page-heading"><div><div class="eyebrow">MY PERSONAL WORKSPACE</div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${actions}</div></div>`;
}
function render() {
  disposeMap();
  const route = location.hash.slice(1) || "home",
    page = route.split("/")[0];
  app.innerHTML = `<aside class="sidebar"><a class="brand" href="#home"><span class="brand-mark">${icon("layers-2")}</span><span>SemesterClean<small>나의 자료, 하나의 공간</small></span></a><button class="primary add-main" data-action="add">${icon("plus")} 자료 추가</button><div class="nav-label">워크스페이스</div><nav>${navs.map(([id, i, t]) => `<a href="#${id}" class="${page === id ? "active" : ""}">${icon(i)}${t}${id === "library" ? `<small>${state.docs.length}</small>` : id === "map" ? '<small class="new">3D</small>' : ""}</a>`).join("")}</nav><div class="nav-label spaced">자동 분류 <span>${categories.length}</span></div><div class="category-nav">${categories.map((c) => `<button data-category="${c.id}"><b style="background:${c.color}"></b>${c.id}<small>${state.docs.filter((d) => d.cat === c.id).length}</small></button>`).join("")}</div><div class="sidebar-bottom"><div class="local-card">${icon("shield-check")}<div>내 PC 안의 자료 공간<small>샘플 데이터로 체험 중</small></div><span class="dot"></span></div><a href="#settings" class="settings-link">${icon("settings-2")} 설정 <span>v0.1</span></a><div class="profile"><span>SC</span><div>나의 워크스페이스<small>HTML 인터랙티브 시제품</small></div></div></div></aside><div class="workspace"><header class="topbar"><span class="breadcrumb">워크스페이스 <span>/</span> ${esc(page === "detail" ? "문서 상세" : navs.find((n) => n[0] === page)?.[2] || { add: "자료 추가", settings: "설정" }[page] || "대시보드")}</span><div><span class="demo-badge">${icon("flask-conical")} PROTOTYPE</span><span class="local-status"><b></b> 로컬 데모</span></div></header><main id="main">${page === "home" ? home() : page === "add" ? addPage() : page === "library" ? library() : page === "search" ? searchPage() : page === "detail" ? detail(route.split("/")[1]) : page === "folders" ? folders() : page === "map" ? mapPage() : page === "settings" ? settings() : empty("화면을 찾을 수 없습니다", "대시보드로 돌아가세요.", btn("대시보드", "home", "primary"))}</main><footer>SemesterClean <span>자료는 연결하고, 생각은 가볍게.</span><small>모든 분석·검색 결과는 시제품용 예시입니다.</small></footer></div>`;
  createIcons({ icons });
  if (page === "map")
    disposeMap = mountMap(
      document.querySelector("#map-canvas"),
      filteredMap(),
      categories,
      (d) => selectMap(d),
      state.settings.reduced,
      Boolean(state.mapQuery.trim()),
    );
  document.documentElement.classList.toggle(
    "reduce-motion",
    state.settings.reduced,
  );
}
function home() {
  return `${header("흩어진 자료를, 하나의 기억으로.", "저장한 순간부터 다시 찾는 순간까지. 나만의 자료 공간을 만나보세요.", `<span class="today">${icon("calendar-days")} 2026년 11월 29일</span>`)}<section class="hero"><div class="hero-copy"><span class="hero-label">FIND YOUR NEXT THOUGHT</span><h2>어디에 저장했는지 몰라도,<br>무엇이었는지만 기억하세요.</h2><p>문서, 링크, 작은 메모까지. 한 번의 검색으로 다시 연결됩니다.</p>${searchForm(state.drafts.search, true)}<div class="search-suggestions"><span>이렇게 찾아보세요</span><button data-query="작년에 만든 해커톤 최종 발표자료 찾아줘">해커톤 최종 발표자료 ${icon("arrow-up-right")}</button><button data-query="예전에 저장한 데이터베이스 보안 자료">데이터베이스 보안 ${icon("arrow-up-right")}</button></div></div><div class="hero-orbit" aria-hidden="true"><div class="orbit-ring r1"></div><div class="orbit-ring r2"></div><div class="orbit-ring r3"></div><span class="orb-center">${icon("layers-2")}</span><span class="orbit-doc od1">${icon("file-text")} PDF</span><span class="orbit-doc od2">${icon("image")} IMG</span><span class="orbit-doc od3">${icon("link")} LINK</span><i class="spark s1"></i><i class="spark s2"></i></div></section><div class="stats"><div>${icon("files")}<span>저장한 자료<strong>${state.docs.length}<small>개</small></strong></span><em>나의 지식이 쌓이고 있어요</em></div><div>${icon("shapes")}<span>자동 분류<strong>${categories.filter((c) => state.docs.some((d) => d.cat === c.id)).length}<small>개 카테고리</small></strong></span><em>주제별로 자연스럽게</em></div><div>${icon("folder-sync")}<span>연결된 폴더<strong>${state.folders.length}<small>개</small></strong></span><a href="#folders">폴더 관리 ${icon("arrow-up-right")}</a></div></div><section><div class="section-title"><h2>빠르게 자료 남기기</h2><span>정리는 맡기고, 일단 모아보세요.</span></div><div class="quick-actions">${[
    ["upload", "파일 추가", "드래그하거나 파일 선택", "files"],
    ["square-pen", "메모 작성", "떠오른 생각을 바로 기록", "note"],
    ["link", "URL 추가", "발견한 웹페이지 보관", "url"],
    ["folder-plus", "폴더 연결", "PC 폴더를 자동으로 정리", "folder"],
  ]
    .map(([i, t, d, a]) =>
      btn(
        `${icon(i)}<span><strong>${t}</strong><small>${d}</small></span>${icon("chevron-right")}`,
        a,
        "quick",
      ),
    )
    .join(
      "",
    )}</div></section><section><div class="section-title"><h2>최근 저장한 자료 <span class="count">${state.docs.length}</span></h2><a href="#library">전체 보기 ${icon("arrow-right")}</a></div><div class="cards">${[
    ...state.docs,
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 4)
    .map(card)
    .join(
      "",
    )}</div></section><section class="home-bottom"><div><div class="section-title"><h2>주제별로 둘러보기</h2></div><div class="category-cards">${categories
    .slice(0, 5)
    .map(
      (c) =>
        `<button data-category="${c.id}"><span style="color:${c.color}">${icon(c.icon)}</span><strong>${c.id}</strong><small>${state.docs.filter((d) => d.cat === c.id).length}개 자료</small></button>`,
    )
    .join(
      "",
    )}</div></div><button class="map-promo" data-action="map"><div>${icon("orbit")}<span>KNOWLEDGE MAP</span></div><h3>생각 사이의 연결을 발견하세요</h3><p>3D 공간에서 나의 자료를 자유롭게 탐색해 보세요.</p><strong>3D 지식 지도 열기 ${icon("arrow-up-right")}</strong></button></section>`;
}
function addPage() {
  return `${header("새로운 자료를 더해보세요.", "분류는 나중에. 파일과 링크, 지금 떠오른 생각을 먼저 모으세요.")}<div class="notice">${icon("info")} 시제품에서는 파일명·형식만 사용하며 파일 본문을 읽거나 업로드하지 않습니다. 분석 결과는 예시입니다.</div><div class="add-layout"><section class="panel"><div class="tabs">${["files", "url", "note"].map((t, i) => btn(["파일 업로드", "URL 저장", "텍스트 · 메모"][i], "tab", state.addTab === t || (!state.addTab && i === 0) ? "selected" : "", `data-tab="${t}"`)).join("")}</div><div class="add-body">${state.addTab === "url" ? `<div class="form-title">링크를 잃어버리지 않도록</div><label>웹페이지 주소<input id="url-input" data-draft="url" type="url" placeholder="https://example.com/article" value="${esc(state.drafts.url)}"></label><p class="muted">외부 페이지에 접속하지 않고 링크와 예시 정보만 저장합니다.</p>${btn("URL 저장", "save-url", "primary")}` : state.addTab === "note" ? `<div class="form-title">가볍게 적어두는 생각</div><label>제목<input data-draft="title" value="${esc(state.drafts.title)}" placeholder="메모 제목을 입력하세요"></label><label>내용<textarea data-draft="body" rows="9" placeholder="아이디어, 강의 메모, 기억하고 싶은 문장…">${esc(state.drafts.body)}</textarea></label>${btn(`${icon("check")} 메모 저장`, "save-note", "primary")}` : `<div id="dropzone" class="dropzone" tabindex="0" role="button" aria-label="파일 드롭 또는 선택"><span class="upload-illustration">${icon("cloud-upload")}</span><h2>자료를 이곳에 놓아주세요</h2><p>여러 파일을 한 번에 추가할 수 있어요.</p><label class="primary file-label">${icon("plus")} 파일 선택<input id="file-input" type="file" multiple></label><small>PDF · Word · 한글 · Excel · 이미지 · 텍스트 등</small></div><div class="sample-box"><div>${icon("flask-conical")}<span><strong>샘플로 먼저 경험해 보세요</strong><small>개인 파일 없이 처리 과정을 체험할 수 있어요.</small></span></div>${btn("샘플 파일 3개 추가", "sample", "secondary")}${btn("분석 실패 예시", "fail", "text-button")}</div>`}</div></section><aside class="panel ingest-info"><span class="eyebrow">HOW IT WORKS</span><h2>넣기만 하면,<br>다시 찾기 쉬워집니다.</h2>${[
    ["01", "자료 접수", "원본은 지키고, 출처는 함께 보관"],
    ["02", "내용 분석", "본문과 주요 문장을 확인"],
    ["03", "자동 정리", "주제와 태그로 연결"],
    ["04", "통합 검색", "기억나는 단서로 다시 발견"],
  ]
    .map(
      ([n, t, d]) =>
        `<div><b>${n}</b><span><strong>${t}</strong><small>${d}</small></span></div>`,
    )
    .join(
      "",
    )}<p>위 단계는 최종 서비스의 예정 흐름입니다. 현재 분석은 모의 처리됩니다.</p></aside></div><section class="panel queue"><div class="section-title"><h2>처리 현황 <span class="count">${state.jobs.length}</span></h2><a href="#library">보관함으로 이동 ${icon("arrow-right")}</a></div>${state.jobs.length ? state.jobs.map((j) => `<div class="job">${icon(j.status === "실패" ? "circle-alert" : j.status === "완료" ? "circle-check" : "loader-circle")}<span><strong>${esc(j.title)}</strong><small>${esc(j.reason || { 완료: "자동 분류와 태그 반영 완료 · 모의 분석", "분석 중": "본문 추출 → 분류 → 검색 준비 중 · 모의 분석" }[j.status])}</small></span><b class="${j.status === "실패" ? "error-text" : ""}">${j.status}</b>${j.status === "실패" ? btn("다시 시도", "retry", "secondary", `data-id="${j.id}"`) : ""}</div>`).join("") : empty("처리를 기다리는 자료가 없어요", "파일을 추가하면 진행 상태가 여기에 표시됩니다.")}</section>`;
}
function filters() {
  return `<div class="filter-bar"><div class="pills">${["전체", ...categories.map((c) => c.id)].map((c) => btn(c, "filter-cat", state.filters.cat === c ? "selected" : "", `data-value="${c}"`)).join("")}</div><div class="filter-controls"><select aria-label="파일 형식" data-filter="type">${["전체", "PDF", "DOCX", "PPTX", "XLSX", "PNG", "TXT", "MD", "URL", "HWPX"].map((x) => `<option ${state.filters.type === x ? "selected" : ""}>${x}</option>`).join("")}</select><select aria-label="정렬" data-filter="sort"><option value="new" ${state.filters.sort === "new" ? "selected" : ""}>최신순</option><option value="old" ${state.filters.sort === "old" ? "selected" : ""}>오래된순</option><option value="name" ${state.filters.sort === "name" ? "selected" : ""}>이름순</option></select>${btn(icon("layout-grid"), "grid", state.filters.view === "grid" ? "selected" : "", 'aria-label="카드 보기"')}${btn(icon("list"), "list", state.filters.view === "list" ? "selected" : "", 'aria-label="목록 보기"')}</div></div>`;
}
function filterDocs(docs) {
  return docs
    .filter(
      (d) =>
        (state.filters.cat === "전체" || d.cat === state.filters.cat) &&
        (state.filters.type === "전체" || d.type === state.filters.type),
    )
    .sort((a, b) =>
      state.filters.sort === "name"
        ? a.title.localeCompare(b.title, "ko")
        : state.filters.sort === "old"
          ? a.date.localeCompare(b.date)
          : b.date.localeCompare(a.date),
    );
}
function library() {
  const docs = filterDocs(state.docs);
  return `${header("자료 보관함", "어떤 형식이든, 어디에 있든. 나의 모든 자료를 한곳에서.", btn(`${icon("plus")} 자료 추가`, "add", "primary"))}${searchForm(state.drafts.search)}${filters()}<div class="section-title"><h2>${state.filters.cat === "전체" ? "모든 자료" : state.filters.cat} <span class="count">${docs.length}</span></h2><span>업로드 사본과 폴더 참조를 함께 표시합니다.</span></div>${docs.length ? `<div class="${state.filters.view === "list" ? "doc-list" : "cards library-grid"}">${docs.map(card).join("")}</div>` : empty("아직 자료가 없어요", "다른 필터를 선택하거나 새로운 자료를 추가하세요.", btn("필터 초기화", "clear-filters", "secondary"))}`;
}
function searchPage() {
  const q = state.drafts.search;
  let docs = searchDocs(state.docs, q);
  docs = filterDocs(docs);
  return `${header("기억나는 만큼, 자연스럽게.", "파일명보다 내용이 먼저 떠오를 때. 저장한 자료에서 단서를 찾아보세요.")} ${searchForm(q, true)}<div class="example-queries">${["작년에 만든 해커톤 최종 발표자료 찾아줘", "예전에 저장한 데이터베이스 보안 자료", "AI를 활용한 창업 아이디어 관련 문서"].map((t) => btn(t, "query", "secondary", `data-query="${t}"`)).join("")}</div><div class="notice">${icon("flask-conical")} 샘플 키워드·주제 규칙 검색입니다. BM25·임베딩 검색이나 생성형 답변을 실행하지 않습니다.</div>${filters()}<div class="section-title"><h2>${q ? `“${esc(q)}” 검색 결과` : "모든 검색 대상"} <span class="count">${docs.length}</span></h2>${btn(`${icon("orbit")} 지도에서 보기`, "search-map", "secondary")}</div>${q.includes("작년") ? '<p class="applied-filter">적용한 조건: 문서 작성 연도 2025년 (데모 기준일 2026년) · 검색어를 수정해 변경할 수 있습니다.</p>' : ""}${docs.length ? `<div class="results">${docs.map((d) => `<article class="result"><div>${fileIcon(d)}</div><div class="result-body"><div class="result-heading"><button data-doc="${d.id}">${esc(d.title)}</button>${badge(d)}<span class="tag">${esc(d.status)}</span></div><p>${esc(d.text[0] || "본문이 확보되지 않았습니다. 제목과 링크 정보만 검색됩니다.")}</p><div class="result-meta">${icon(d.source === "linked" ? "folder" : "copy")}${esc(d.path)}<span>· ${esc(d.locator)}</span></div><div class="card-tags">${tags(d)}</div><div class="result-actions"><button data-original="${d.id}">원문 보기 ${icon("arrow-up-right")}</button><button data-doc="${d.id}">요약 · 관련 자료 ${icon("arrow-right")}</button></div></div></article>`).join("")}</div>` : empty("일치하는 자료를 찾지 못했어요", "다른 단어나 주제로 검색하거나 필터를 초기화해 보세요. 저장되지 않은 내용으로 답변을 만들지 않습니다.", btn("필터 초기화", "clear-filters", "secondary"))}`;
}
function related(d) {
  return state.docs
    .filter(
      (x) =>
        x.id !== d.id &&
        (x.cat === d.cat || x.tags.some((t) => d.tags.includes(t))),
    )
    .slice(0, 3);
}
function detail(id) {
  const d = state.docs.find((x) => x.id === id);
  if (!d)
    return empty(
      "자료를 찾을 수 없어요",
      "연결이 해제되었거나 데모가 초기화되었을 수 있습니다.",
      btn("보관함으로", "library", "primary"),
    );
  return `${btn(`${icon("arrow-left")} 이전 화면으로`, "back", "back-button")}<div class="detail-heading">${fileIcon(d)}<div><h1>${esc(d.title)}</h1><p>${badge(d)}<span>${d.date} · ${d.type} · ${d.source === "linked" ? "연결 폴더 원본 참조" : "업로드 관리 사본"} · ${d.status}</span></p></div>${btn(`${icon("external-link")} 원문 보기`, "original", "primary", `data-id="${d.id}"`)}</div><div class="detail-grid"><div><section class="panel summary"><div class="section-title"><h2>${icon("text-select")} 추출형 요약</h2><span class="tag">예시 · 원문 발췌</span></div>${
    d.text.length
      ? d.text
          .slice(0, 3)
          .map(
            (t, i) =>
              `<div class="summary-line"><span>0${i + 1}</span><p>${esc(t)} <button data-locator="${i}">${esc(d.locator)} ${icon("arrow-up-right")}</button></p></div>`,
          )
          .join("")
      : "<p>본문을 확보하지 못해 요약을 제공하지 않습니다.</p>"
  }</section><section class="panel preview" id="original-preview"><div class="section-title"><h2>원문 미리보기</h2><span>시제품용 샘플 본문 · 실제 파일 아님</span></div><div class="paper"><div class="paper-kicker">${esc(d.type)} DOCUMENT / ${esc(d.locator)}</div><h2>${esc(d.title.replace(/\.[^.]+$/, ""))}</h2><div class="paper-rule"></div>${d.text.length ? d.text.map((t, i) => `<p id="paragraph-${i}">${esc(t)}</p>`).join("") : "<p>링크만 저장되었습니다. 본문은 확보하지 못했습니다.</p>"}<div class="paper-footer">SemesterClean Demo <span>${esc(d.locator)}</span></div></div></section></div><aside><section class="panel meta"><h2>자료 정보</h2><label>자동 분류</label>${badge(d)}<label>관련 태그</label><div class="card-tags">${tags(d)}</div><label>저장 위치</label><p class="path">${esc(d.path)}</p><small>${d.source === "linked" ? "PC 원본을 참조합니다. 앱의 메모는 원본을 수정하지 않습니다." : "실제 파일 사본 없이 샘플 정보만 보관된 데모입니다."}</small><label>분류 근거</label><p>샘플의 주요 키워드와 주제가 ‘${esc(d.cat)}’ 분류에 연결됩니다.</p></section><section class="panel notes"><div class="section-title"><h2>내 메모</h2>${icon("square-pen")}</div><textarea data-note="${d.id}" rows="5" placeholder="이 자료와 함께 기억할 내용을 남겨보세요.">${esc(d.note)}</textarea>${btn("메모 저장", "save-doc-note", "primary", `data-id="${d.id}"`)}<small>입력 중인 메모도 화면 이동 시 유지됩니다.</small></section><section class="panel related"><h2>연관 자료</h2>${
    related(d).length
      ? related(d)
          .map(
            (x) =>
              `<button data-doc="${x.id}">${icon("file-text")}<span>${esc(x.title)}<small>${x.cat === d.cat ? "같은 카테고리" : "공통 태그"} · 샘플 관계</small></span>${icon("chevron-right")}</button>`,
          )
          .join("")
      : '<p class="muted">연관 자료가 아직 없습니다.</p>'
  }</section></aside></div>`;
}
function folders() {
  return `${header("폴더는 그대로, 자료는 연결.", "PC 폴더를 연결하면 새 파일과 변경된 파일을 함께 정리합니다.", btn(`${icon("folder-plus")} 폴더 연결하기`, "connect", "primary"))}<div class="notice">${icon("shield-check")} 폴더 감시는 모의 동작입니다. 실제 PC 경로에 접근하지 않으며, 연결 해제 시 원본 파일은 삭제하지 않습니다.</div><div class="folder-intro"><div>${icon("folder-sync")}<h2>원래 쓰던 폴더에서 계속 작업하세요.</h2><p>업로드한 파일은 사본 보관, 연결한 폴더는 원본 위치 참조.<br>두 방식의 자료를 하나의 검색창에서 찾습니다.</p></div><div class="folder-steps"><span>폴더 선택</span>${icon("chevron-right")}<span>최초 스캔</span>${icon("chevron-right")}<span>변경 자동 반영</span></div></div><div class="section-title"><h2>연결된 폴더 <span class="count">${state.folders.length}</span></h2><span>실행 중일 때만 감시 · 데모 상태</span></div>${state.folders.length ? state.folders.map((f) => `<section class="panel folder-card"><div class="folder-heading"><span class="folder-symbol">${icon("folder")}</span><div><h2>${esc(f.name)}</h2><p>${esc(f.path)}</p></div><span class="status-pill">${f.status === "감시 중" ? "<b></b>" : ""}${esc(f.status)}</span></div><div class="folder-details"><span>연결 자료 <strong>${state.docs.filter((d) => d.folderId === f.id).length}개</strong></span><span>마지막 확인 <strong>${esc(f.last)}</strong></span><span>하위 폴더 <strong>${f.recursive ? "포함" : "제외"}</strong></span><span>보관 방식 <strong>원본 경로 참조</strong></span></div>${f.status.includes("중") && f.status !== "감시 중" ? '<div class="progress"><span></span></div>' : ""}<div class="folder-actions">${btn(`${icon("scan-line")} 다시 스캔`, "scan", "secondary", `data-id="${f.id}"`)}${btn(f.status === "일시 중지" ? "감시 재개" : "감시 일시 중지", "pause", "secondary", `data-id="${f.id}"`)}${btn("새 파일 발견 체험", "discover", "text-button", `data-id="${f.id}"`)}${btn("수정 재분석 체험", "modify", "text-button", `data-id="${f.id}"`)}${btn("오프라인 체험", "offline", "text-button", `data-id="${f.id}"`)}${btn("연결 해제", "disconnect", "danger-text", `data-id="${f.id}"`)}</div></section>`).join("") : empty("연결된 폴더가 없습니다", "샘플 폴더를 연결해 최초 스캔 흐름을 체험하세요.", btn("폴더 연결하기", "connect", "primary"))}`;
}
function filteredMap() {
  return searchDocs(state.docs, state.mapQuery).filter(
    (d) => state.mapCat === "전체" || d.cat === state.mapCat,
  );
}
function mapPage() {
  return `${header("나의 자료가 연결되는 공간.", "카테고리에 들어가고, 문서를 따라가며 새로운 연결을 발견하세요.")}<div class="map-toolbar"><div class="pills">${["전체", ...categories.map((c) => c.id)].map((c) => btn(c, "map-cat", state.mapCat === c ? "selected" : "", `data-value="${c}"`)).join("")}</div><form data-map-search><input aria-label="지도 검색" placeholder="지도 안에서 검색" value="${esc(state.mapQuery)}"><button aria-label="지도 검색 실행">${icon("search")}</button></form></div><div class="map-shell"><div id="map-canvas" aria-label="회전과 확대가 가능한 3D 지식 지도"></div><div class="map-overlay"><span class="map-label">LIVE KNOWLEDGE SPACE <b>DEMO</b></span><h3>${state.mapCat === "전체" ? "전체 지식 지도" : esc(state.mapCat)}</h3><p>현재 ${filteredMap().length}개 / 전체 고유 자료 ${state.docs.length}개</p>${state.mapQuery ? "<p>검색 결과를 밝은 노드로 강조했습니다.</p>" : ""}</div><div id="map-selection" class="map-selection"><span class="eyebrow">EXPLORE YOUR KNOWLEDGE</span>${icon("mouse-pointer-2")}<h3>하나의 자료에서<br>다음 생각으로.</h3><p>문서 노드를 클릭하면<br>자료와 연결 이유를 볼 수 있어요.</p></div><div class="map-controls">${btn(icon("plus"), "zoom-in", "", 'aria-label="지도 확대"')}${btn(icon("minus"), "zoom-out", "", 'aria-label="지도 축소"')}${btn(icon("rotate-ccw"), "map-reset", "", 'aria-label="전체 보기"')}${btn(icon("undo-2"), "map-back", "", 'aria-label="이전 시점"')}${btn(icon("rotate-3d"), "auto-rotate", "", 'aria-label="자동 회전 켜기" aria-pressed="false"')}</div><div class="map-hint">드래그로 회전 <span>·</span> 스크롤로 확대 <span>·</span> 우클릭으로 이동</div></div><details class="panel map-access" open><summary>키보드로 자료 선택 · WebGL 미지원 시 대체 목록</summary><div>${
    filteredMap()
      .map(
        (d) =>
          `<button data-map-doc="${d.id}"><b style="background:${catColor(d.cat)}"></b>${esc(d.title)}</button>`,
      )
      .join("") || "<p>현재 조건에 맞는 자료가 없습니다.</p>"
  }</div></details>`;
}
function selectMap(d) {
  const el = document.querySelector("#map-selection");
  if (!el) return;
  el.innerHTML = `${badge(d)}<h3>${esc(d.title)}</h3><p>${esc(d.text[0] || "본문 미확보")}</p><div class="card-tags">${tags(d)}</div><small>관계 근거: ${related(d).length ? "같은 카테고리 또는 공통 태그" : "카테고리 소속"} · 샘플 관계</small>${btn("문서 상세 열기 " + icon("arrow-up-right"), "map-open", "primary", `data-id="${d.id}"`)}`;
  createIcons({ icons });
}
function settings() {
  return `${header("나의 공간을 관리하세요.", "처리 방식과 저장 범위를 이해하고, 나에게 맞는 탐색을 준비하세요.")}<div class="notice">${icon("flask-conical")} 설정 변경은 이 브라우저의 시제품에만 적용됩니다. 실제 서비스 설정이나 데이터베이스가 아닙니다.</div><div class="settings-grid"><section class="panel"><h2>${icon("hard-drive")} 자료 저장 방식</h2><div class="setting-row"><div><strong>직접 추가한 자료</strong><p>최종 서비스: 앱 보관소에 원본 사본을 복사합니다.</p></div><span class="tag">관리 사본</span></div><div class="setting-row"><div><strong>연결된 폴더</strong><p>최종 서비스: 원본 위치 참조. 원본 백업은 별도입니다.</p></div><span class="tag">원본 참조</span></div><p class="muted">현재 시제품: 샘플과 직접 입력한 텍스트·파일명을 localStorage에 저장합니다. 파일 본문은 수집하지 않습니다.</p></section><section class="panel"><h2>${icon("search")} 검색 · 화면 설정</h2><label>검색 방식 (선택 상태만 유지 · 데모)<select id="search-mode"><option value="hybrid" ${state.settings.mode === "hybrid" ? "selected" : ""}>키워드 + 의미 검색</option><option value="keyword" ${state.settings.mode === "keyword" ? "selected" : ""}>키워드 검색</option></select></label><label class="check-label"><input id="reduced" type="checkbox" ${state.settings.reduced ? "checked" : ""}> 화면 움직임 줄이기</label><p class="muted">현재 검색은 샘플 규칙으로 작동합니다. 생성형 답변을 만들지 않습니다.</p></section><section class="panel"><h2>${icon("shield-check")} 로컬 처리와 시스템</h2><div class="setting-row"><span>HTML 시제품</span><span class="status-pill"><b></b> 실행 중</span></div><div class="setting-row"><span>OCR · 임베딩 · 실제 폴더 감시</span><span class="tag">미구현</span></div><div class="setting-row"><span>ChatGPT · 외부 LLM</span><span class="tag">사용 안 함</span></div><a href="#folders">연결 폴더 관리 ${icon("arrow-up-right")}</a></section><section class="panel"><h2>${icon("archive-restore")} 백업 · 복원</h2><p>향후 업로드 원본과 검색 데이터의 일관된 백업을 지원합니다. 연결 폴더 원본은 기본 백업 범위에서 제외됩니다.</p><div class="actions"><button disabled>백업 만들기 · 향후 구현</button><button disabled>복원 · 향후 구현</button></div><hr><h3>데모 데이터 초기화</h3><p>이 브라우저에서 입력한 메모와 모의 자료를 지우고 처음 상태로 돌아갑니다. PC 파일은 건드리지 않습니다.</p>${btn("데모 초기화", "reset", "danger-text")}</section></div>`;
}
function dialog(html) {
  modal.innerHTML = html;
  modal.showModal();
  createIcons({ icons });
  modal.querySelector("input,button")?.focus();
}
function beginJob(
  title,
  {
    fail = false,
    source = "copy",
    folderId = null,
    text = null,
    type = null,
  } = {},
) {
  const id = crypto.randomUUID(),
    j = { id, title, status: "분석 중", source, folderId, text, type };
  state.jobs.unshift(j);
  save();
  render();
  const timer = setTimeout(() => {
    jobsTimer.delete(timer);
    const current = state.jobs.find((x) => x.id === id);
    if (!current) return;
    if (fail) {
      current.status = "실패";
      current.reason = "샘플 암호화 파일입니다. 모의 재시도를 할 수 있습니다.";
    } else {
      current.status = "완료";
      const ext = type || title.split(".").pop().toUpperCase();
      state.docs.unshift({
        id,
        title,
        type: ext,
        cat: source === "linked" ? "학교" : "미분류",
        tags: ["새 자료", "데모"],
        text: text || [
          "이 문장은 실제 파일에서 추출한 내용이 아닌 시제품용 분석 예시입니다.",
          "자료를 저장하고 검색과 지도로 다시 찾는 흐름을 확인할 수 있습니다.",
        ],
        date: "2026-11-29",
        source,
        folderId,
        status: "완료",
        note: "",
        locator: "문단 1",
        path:
          source === "linked"
            ? `${state.folders.find((f) => f.id === folderId)?.path}\\${title}`
            : `앱 보관소 / 업로드 / ${title}`,
      });
      toast("자료 정리가 완료되었습니다. 보관함에서 확인하세요.");
    }
    save();
    render();
  }, 1600);
  jobsTimer.add(timer);
}
function folderTask(f, mode) {
  if (!f || f.status === "일시 중지") {
    toast("감시를 재개한 뒤 체험하세요.");
    return;
  }
  f.status = mode === "scan" ? "스캔 중" : "재분석 중";
  save();
  render();
  const timer = setTimeout(() => {
    jobsTimer.delete(timer);
    if (!state.folders.includes(f)) return;
    f.status = "감시 중";
    f.last = "방금 전";
    if (mode === "discover")
      beginJob("새로운 강의 메모.txt", { source: "linked", folderId: f.id });
    if (mode === "modify") {
      const d = state.docs.find((d) => d.folderId === f.id);
      if (d) {
        d.text.push("모의 파일 수정이 반영된 새 버전의 문장입니다.");
        d.date = "2026-11-29";
      }
      toast("수정된 파일의 모의 재분석이 완료되었습니다.");
    } else if (mode === "scan") toast("최초·전체 모의 스캔 완료");
    save();
    render();
  }, 1500);
  jobsTimer.add(timer);
}
app.addEventListener("click", (e) => {
  if (e.target.id === "dropzone") document.querySelector("#file-input").click();
  const doc = e.target.closest("[data-doc]");
  if (doc) {
    if (!location.hash.startsWith("#detail/"))
      returnRoute = location.hash.slice(1) || "home";
    go("detail/" + doc.dataset.doc);
    return;
  }
  const mc = e.target.closest("[data-map-doc]");
  if (mc) {
    const d = state.docs.find((d) => d.id === mc.dataset.mapDoc);
    selectMap(d);
    document
      .querySelector("#map-canvas")
      .dispatchEvent(
        new CustomEvent("map-command", {
          detail: { action: "focus", id: d.id },
        }),
      );
    return;
  }
  const cat = e.target.closest("[data-category]");
  if (cat) {
    state.filters.cat = cat.dataset.category;
    save();
    go("library");
    return;
  }
  const orig = e.target.closest("[data-original]");
  if (orig) {
    returnRoute = "search";
    go("detail/" + orig.dataset.original);
    setTimeout(
      () =>
        document
          .querySelector("#original-preview")
          ?.scrollIntoView({ behavior: "smooth" }),
      60,
    );
    return;
  }
  const loc = e.target.closest("[data-locator]");
  if (loc) {
    document
      .querySelector("#paragraph-" + loc.dataset.locator)
      ?.scrollIntoView({
        behavior: state.settings.reduced ? "instant" : "smooth",
        block: "center",
      });
    return;
  }
  const q = e.target.closest("[data-query]");
  if (q) {
    state.drafts.search = q.dataset.query;
    save();
    go("search");
    return;
  }
  const target = e.target.closest("[data-action]");
  if (!target) return;
  action(target.dataset.action, target);
});
function action(a, t) {
  const id = t?.dataset.id,
    f = state.folders.find((f) => f.id === id);
  if (["home", "library", "map", "folders", "add"].includes(a)) {
    go(a);
    return;
  }
  if (["files", "note", "url"].includes(a)) {
    state.addTab = a;
    save();
    go("add");
    return;
  }
  if (a === "folder") {
    go("folders");
    return;
  }
  if (a === "tab") {
    state.addTab = t.dataset.tab;
    save();
    render();
  }
  if (a === "sample") {
    [
      "캠퍼스 UX 리서치.pdf",
      "팀 프로젝트 기획서.docx",
      "아이디어 스케치.png",
    ].forEach((title) => beginJob(title));
  }
  if (a === "fail") beginJob("암호화된 자료.pdf", { fail: true });
  if (a === "retry") {
    const j = state.jobs.find((x) => x.id === id);
    state.jobs = state.jobs.filter((x) => x.id !== id);
    beginJob(j.title);
  }
  if (a === "save-note") {
    if (!state.drafts.title.trim() || !state.drafts.body.trim()) {
      toast("메모 제목과 내용을 입력하세요.");
      return;
    }
    beginJob(state.drafts.title.trim() + ".md", {
      type: "MD",
      text: state.drafts.body.split("\n").filter(Boolean),
    });
    state.drafts.title = "";
    state.drafts.body = "";
    save();
    render();
  }
  if (a === "save-url") {
    let u;
    try {
      u = new URL(state.drafts.url);
      if (!["https:", "http:"].includes(u.protocol)) throw Error();
    } catch {
      toast("http 또는 https로 시작하는 올바른 URL을 입력하세요.");
      return;
    }
    const title = u.hostname + " 링크";
    state.docs.unshift({
      id: crypto.randomUUID(),
      title,
      type: "URL",
      cat: "미분류",
      tags: ["링크"],
      text: [],
      date: "2026-11-29",
      source: "copy",
      status: "링크만 저장",
      note: "",
      path: u.href,
      url: u.href,
      locator: "본문 미확보",
    });
    state.drafts.url = "";
    save();
    toast("링크 정보만 저장했습니다. 외부 페이지는 수집하지 않았습니다.");
    render();
  }
  if (a === "filter-cat") {
    state.filters.cat = t.dataset.value;
    save();
    render();
  }
  if (a === "clear-filters") {
    state.filters = {
      cat: "전체",
      type: "전체",
      sort: "new",
      view: state.filters.view,
    };
    save();
    render();
  }
  if (a === "grid" || a === "list") {
    state.filters.view = a;
    save();
    render();
  }
  if (a === "back") go(returnRoute);
  if (a === "save-doc-note") {
    save();
    toast("메모를 이 브라우저의 데모에 저장했습니다.");
  }
  if (a === "original") {
    document
      .querySelector("#original-preview")
      ?.scrollIntoView({
        behavior: state.settings.reduced ? "instant" : "smooth",
      });
    toast("실제 원본 대신 시제품용 샘플 본문을 표시합니다.");
  }
  if (a === "connect")
    dialog(
      `<form id="connect-form"><div class="dialog-icon">${icon("folder-plus")}</div><h2>폴더 연결하기</h2><p>모의 폴더를 선택해 연결 흐름을 체험합니다.<br>실제 폴더 선택 창이나 파일 감시는 실행하지 않습니다.</p><label>샘플 폴더<select name="folder"><option value="project">C:\\Demo\\프로젝트 자료</option><option value="daily">C:\\Demo\\일상 기록</option></select></label><label class="check-label"><input name="recursive" type="checkbox" checked> 하위 폴더 포함</label><div class="notice">원본은 이동·수정·삭제하지 않습니다. 연결 해제 시 해당 폴더의 검색 색인만 제거합니다.</div><div class="dialog-actions">${btn("취소", "close", "secondary")}<button class="primary" type="submit">연결하고 스캔</button></div></form>`,
    );
  if (["scan", "discover", "modify"].includes(a)) folderTask(f, a);
  if (a === "pause") {
    f.status = f.status === "일시 중지" ? "감시 중" : "일시 중지";
    save();
    render();
  }
  if (a === "offline") {
    f.status = f.status === "오프라인" ? "감시 중" : "오프라인";
    save();
    render();
    toast("오프라인은 삭제와 다릅니다. 마지막 색인을 유지합니다.");
  }
  if (a === "disconnect")
    dialog(
      `<h2>‘${esc(f.name)}’ 연결을 해제할까요?</h2><p>이 폴더의 전용 검색 자료와 지도 항목을 제거합니다. 업로드한 다른 자료와 PC 원본 파일은 유지됩니다.</p><div class="dialog-actions">${btn("취소", "close", "secondary")}${btn("연결 해제", "confirm-disconnect", "danger", `data-id="${f.id}"`)}</div>`,
    );
  if (a === "search-map") {
    state.mapQuery = state.drafts.search;
    state.mapCat = state.filters.cat;
    save();
    go("map");
  }
  if (a === "map-cat") {
    state.mapCat = t.dataset.value;
    save();
    render();
  }
  if (a === "map-open") {
    returnRoute = "map";
    go("detail/" + id);
  }
  if (
    ["zoom-in", "zoom-out", "map-reset", "map-back", "auto-rotate"].includes(a)
  ) {
    if (a === "map-reset") {
      state.mapCat = "전체";
      state.mapQuery = "";
      save();
      render();
    } else {
      document
        .querySelector("#map-canvas")
        ?.dispatchEvent(
          new CustomEvent("map-command", { detail: { action: a } }),
        );
      if (a === "auto-rotate") {
        t.setAttribute(
          "aria-pressed",
          t.getAttribute("aria-pressed") !== "true",
        );
        t.classList.toggle("selected");
      }
    }
  }
  if (a === "reset")
    dialog(
      `<h2>데모를 처음 상태로 되돌릴까요?</h2><p>브라우저에 입력한 메모와 모의 추가 자료를 제거합니다. 실제 PC 파일에는 영향이 없습니다.</p><div class="dialog-actions">${btn("취소", "close", "secondary")}${btn("초기화", "confirm-reset", "danger")}</div>`,
    );
}
modal.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action]");
  if (!t) return;
  const a = t.dataset.action;
  if (a === "close") modal.close();
  if (a === "confirm-disconnect") {
    const id = t.dataset.id;
    state.folders = state.folders.filter((f) => f.id !== id);
    state.docs = state.docs.filter((d) => d.folderId !== id);
    state.jobs = state.jobs.filter((j) => j.folderId !== id);
    save();
    modal.close();
    render();
    toast("연결을 해제했습니다. 실제 원본 파일은 그대로입니다.");
  }
  if (a === "confirm-reset") {
    jobsTimer.forEach(clearTimeout);
    jobsTimer.clear();
    state = initialState();
    save();
    modal.close();
    go("home");
    toast("데모를 초기화했습니다.");
  }
});
modal.addEventListener("submit", (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const name = fd.get("folder") === "project" ? "프로젝트 자료" : "일상 기록",
    path = "C:\\Demo\\" + name;
  if (state.folders.some((f) => f.path === path)) {
    toast("이미 연결된 폴더입니다.");
    return;
  }
  const f = {
    id: crypto.randomUUID(),
    name,
    path,
    status: "스캔 중",
    recursive: fd.has("recursive"),
    last: "첫 스캔 대기",
  };
  state.folders.push(f);
  modal.close();
  folderTask(f, "scan");
});
app.addEventListener("submit", (e) => {
  if (e.target.matches("[data-search]")) {
    e.preventDefault();
    state.drafts.search = new FormData(e.target).get("query").trim();
    save();
    go("search");
  }
  if (e.target.matches("[data-map-search]")) {
    e.preventDefault();
    state.mapQuery = e.target.querySelector("input").value;
    save();
    render();
  }
});
app.addEventListener("input", (e) => {
  if (e.target.dataset.draft) {
    state.drafts[e.target.dataset.draft] = e.target.value;
    save();
  }
  if (e.target.matches("[data-search] input")) {
    state.drafts.search = e.target.value;
    save();
  }
  if (e.target.dataset.note) {
    const d = state.docs.find((d) => d.id === e.target.dataset.note);
    d.note = e.target.value;
    save();
  }
});
app.addEventListener("change", (e) => {
  if (e.target.dataset.filter) {
    state.filters[e.target.dataset.filter] = e.target.value;
    save();
    render();
  }
  if (e.target.id === "file-input") handleFiles(e.target.files);
  if (e.target.id === "search-mode") {
    state.settings.mode = e.target.value;
    save();
  }
  if (e.target.id === "reduced") {
    state.settings.reduced = e.target.checked;
    save();
    render();
  }
});
function handleFiles(files) {
  Array.from(files)
    .slice(0, 20)
    .forEach((f) => beginJob(f.name, { fail: f.size > 500 * 1024 * 1024 }));
  if (files.length > 20)
    toast("시제품에서는 한 번에 최대 20개 파일명만 접수합니다.");
}
app.addEventListener("dragover", (e) => {
  if (e.target.closest("#dropzone")) {
    e.preventDefault();
    e.target.closest("#dropzone").classList.add("dragging");
  }
});
app.addEventListener("dragleave", (e) =>
  e.target.closest("#dropzone")?.classList.remove("dragging"),
);
app.addEventListener("drop", (e) => {
  if (e.target.closest("#dropzone")) {
    e.preventDefault();
    handleFiles(e.dataTransfer.files);
  }
});
app.addEventListener("keydown", (e) => {
  if (e.target.id === "dropzone" && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    document.querySelector("#file-input").click();
  }
});
window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
});
render();
