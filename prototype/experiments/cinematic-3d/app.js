import "./style.css";
import {
  collections,
  buildDataset,
  PAGE_SIZE,
  relatedDocuments,
} from "./data.js";
import { createSpace } from "./space.js";
import { createDocument } from "./documents.js";
const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const state = {
  phase: "intro",
  collection: null,
  doc: null,
  size: 10,
  page: 0,
  topic: "전체",
  busy: false,
  reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  quality: "low",
  webgl: true,
};
let focusOrigin = null;
let docs = buildDataset(state.size),
  engine;
const members = () =>
  docs.filter(
    (d) =>
      d.collection === state.collection &&
      (state.topic === "전체" || d.topic === state.topic),
  );
const visible = () =>
  members().slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
function announce(text) {
  $("#announcement").textContent = text;
}
function render() {
  document.body.dataset.phase = state.phase;
  document.body.dataset.busy = String(state.busy);
  const c = collections.find((c) => c.id === state.collection),
    doc = docs.find((d) => d.id === state.doc);
  const titles = {
    intro: "흩어진 기록이,<br>하나의 <em>세계</em>로.",
    overview: "나의 기록이 모이는 곳.",
    gallery: `${esc(c?.name || "")}의 안쪽으로.`,
    focus: "하나의 기록, 다음의 발견.",
  };
  $("#display-title").innerHTML = titles[state.phase];
  $("#scene-description").textContent =
    state.phase === "intro"
      ? "잠들어 있던 자료들이 연결되는 순간. 나만의 지식 공간을 펼쳐보세요."
      : state.phase === "overview"
        ? "하나의 조각을 선택하세요. 그 안에 쌓인 이야기로 들어갑니다."
        : c?.subtitle || "";
  $("#intro-action").hidden = state.phase !== "intro";
  $("#orbit-caption").hidden = state.phase !== "intro";
  $("#scene-index").textContent =
    state.busy && state.phase === "gallery"
      ? "03"
      : { intro: "01", overview: "02", gallery: "04", focus: "05" }[
          state.phase
        ];
  $("#scene-hint").textContent =
    state.phase === "intro"
      ? "겹쳐진 조각에 비친 빛을 따라, 기록을 펼쳐보세요."
      : state.phase === "overview"
        ? "조각을 클릭해 진입 · 드래그로 회전 · Esc로 상위 공간"
        : "표지를 클릭해 선택 · 아래 목록으로 키보드 탐색 · Esc로 돌아가기";
  $("#breadcrumbs").innerHTML =
    `<button data-nav="intro">기록의 우주</button>${state.phase !== "intro" ? '<i>/</i><button data-nav="overview">전체 공간</button>' : ""}${c ? `<i>/</i><button data-category="${c.id}">${c.name}</button>` : ""}${doc ? "<i>/</i><span>문서</span>" : ""}`;
  $("#category-list").innerHTML = collections
    .map(
      (c) =>
        `<button class="category-button ${state.collection === c.id ? "selected" : ""}" data-category="${c.id}" style="--color:${c.color}" ${state.busy ? "disabled" : ""}><span class="mini-icon">${c.symbol}</span><span><strong>${c.name}</strong><small>${docs.filter((d) => d.collection === c.id).length}개 자료</small></span><span class="enter">↗</span></button>`,
    )
    .join("");
  $("#collection-heading").textContent =
    state.phase === "intro"
      ? "어디서부터 시작할까요?"
      : state.collection
        ? "다른 공간으로 이동"
        : "공간을 선택하세요";
  $("#info-panel").classList.toggle(
    "visible",
    Boolean(c) && state.phase !== "intro" && state.phase !== "overview",
  );
  if (doc) {
    const rel = relatedDocuments(doc, docs);
    $("#info-panel").innerHTML =
      `<span class="eyebrow">${esc(doc.type)} / ${esc(c.name)}</span><h2>${esc(doc.title)}</h2><h3>기록의 핵심 · 샘플 발췌</h3><p>${esc(doc.text[0] || "본문이 확보되지 않은 링크입니다.")}</p><div>${doc.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div><div class="panel-rule"></div><h3>이어지는 기록</h3>${rel.length ? rel.map((d) => `<button class="related" data-doc="${d.id}" ${state.busy ? "disabled" : ""}>${esc(d.title)}<small>${d.collection === doc.collection ? "같은 카테고리" : "공통 태그"} · 샘플 관계 ↗</small></button>`).join("") : "<p>연관 자료가 아직 없습니다.</p>"}<div class="meta">${doc.synthetic ? "대량 탐색용 모의 문서" : "기존 샘플 문서 ID 유지"}<br>${esc(doc.locator)} · ${doc.date}</div>${!doc.synthetic ? `<a class="primary" href="/#detail/${encodeURIComponent(doc.id)}">기존 문서 상세로 ↗</a>` : '<p class="meta">생성 샘플은 이 데모 안에서만 확인합니다.</p>'}`;
  } else if (c) {
    $("#info-panel").innerHTML =
      `<span class="eyebrow">COLLECTION / ${esc(c.id.toUpperCase())}</span><h2>${c.name}<br>${c.subtitle}</h2><p>${docs.filter((d) => d.collection === c.id).length}개의 기록 중 ${visible().length}개를 공간에 펼쳤습니다. 아래에서 주제나 다음 묶음을 선택할 수 있어요.</p><div class="panel-rule"></div><h3>공간의 탐색 방식</h3><p>표지를 클릭하면 기록이 앞으로 다가옵니다. 관련 자료를 따라가며 생각을 이어보세요.</p><div class="meta">유사도 계산 없이 준비된 관계만 사용합니다.<br>원본 파일은 읽거나 변경하지 않습니다.</div>`;
  }
  const inGallery = Boolean(c) && ["gallery", "focus"].includes(state.phase);
  $("#browse-section").hidden = !inGallery;
  if (inGallery) {
    const total = members().length;
    $("#browse-title").textContent = `${c.name} · ${state.topic} (${total}개)`;
    $("#page-label").textContent =
      `${state.page + 1} / ${Math.max(1, Math.ceil(total / PAGE_SIZE))}`;
    $("#prev-page").disabled = state.page === 0 || state.busy;
    $("#next-page").disabled =
      (state.page + 1) * PAGE_SIZE >= total || state.busy;
    $("#topics").innerHTML = ["전체", ...c.topics]
      .map(
        (t) =>
          `<button data-topic="${t}" class="${state.topic === t ? "selected" : ""}" ${state.busy ? "disabled" : ""}>${t}</button>`,
      )
      .join("");
    $("#document-list").innerHTML =
      visible()
        .map(
          (d) =>
            `<button class="document-button ${d.id === state.doc ? "selected" : ""}" data-doc="${d.id}" ${state.busy ? "disabled" : ""}><span class="file-type">${esc(d.type)}</span><div><strong title="${esc(d.title)}">${esc(d.title)}</strong><small>${esc(d.topic)} · ${d.date}</small></div></button>`,
        )
        .join("") || "<p>이 주제에는 아직 자료가 없습니다.</p>";
  }
  $("#back").disabled = state.phase === "intro" || state.busy;
  $("#home").disabled = state.phase === "intro" || state.busy;
  $("#begin").disabled = state.busy;
  $("#dataset").disabled = state.busy;
  $("#stop").hidden = !state.busy;
  $("#reduced").checked = state.reduced;
  $("#quality").value = state.quality;
  $("#runtime-status").textContent =
    `${state.webgl ? "WEBGL" : "목록 탐색"} · 총 ${state.size.toLocaleString()}개 · 공간 표시 ${inGallery ? visible().length : 6}개 · DEMO`;
}
async function navigate(patch) {
  if (state.busy) return false;
  Object.assign(state, patch, { busy: true });
  window.scrollTo({ top: 0, behavior: state.reduced ? "instant" : "smooth" });
  render();
  const config = {
    ...state,
    collection: collections.find((c) => c.id === state.collection),
    documents: visible(),
    focus: docs.find((d) => d.id === state.doc),
    counts: collections.map(
      (c) => docs.filter((d) => d.collection === c.id).length,
    ),
  };
  try {
    await engine.navigate(config);
  } finally {
    state.busy = false;
    render();
    announce(
      state.doc
        ? `선택한 문서: ${docs.find((d) => d.id === state.doc)?.title}`
        : state.collection
          ? `${collections.find((c) => c.id === state.collection).name} 공간입니다.`
          : "전체 지식 공간입니다.",
    );
  }
  return true;
}
function enterCategory(id) {
  if (state.busy) return;
  focusOrigin = null;
  return navigate({
    phase: "gallery",
    collection: id,
    doc: null,
    page: 0,
    topic: "전체",
  });
}
function selectDoc(id) {
  if (state.busy) return;
  if (state.phase !== "focus")
    focusOrigin = state.collection
      ? { collection: state.collection, page: state.page, topic: state.topic }
      : null;
  const d = docs.find((d) => d.id === id);
  if (!d) return;
  const all = docs.filter((x) => x.collection === d.collection);
  const page = Math.floor(all.findIndex((x) => x.id === id) / PAGE_SIZE);
  return navigate({
    phase: "focus",
    collection: d.collection,
    doc: id,
    topic: "전체",
    page,
  });
}
function back() {
  if (state.busy) return;
  if (state.phase === "focus")
    navigate({ phase: "gallery", ...(focusOrigin || {}), doc: null });
  else if (state.phase === "gallery")
    navigate({
      phase: "overview",
      collection: null,
      doc: null,
      page: 0,
      topic: "전체",
    });
  else navigate({ phase: "intro", collection: null, doc: null });
}
document.addEventListener("click", (e) => {
  const cat = e.target.closest("[data-category]"),
    doc = e.target.closest("[data-doc]"),
    nav = e.target.closest("[data-nav]"),
    topic = e.target.closest("[data-topic]");
  if (cat) enterCategory(cat.dataset.category);
  if (doc) selectDoc(doc.dataset.doc);
  if (nav)
    navigate({
      phase: nav.dataset.nav,
      collection: null,
      doc: null,
      page: 0,
      topic: "전체",
    });
  if (topic)
    navigate({
      phase: "gallery",
      topic: topic.dataset.topic,
      page: 0,
      doc: null,
    });
});
$("#begin").onclick = () =>
  navigate({ phase: "overview", collection: null, doc: null });
$("#back").onclick = back;
$("#home").onclick = () =>
  navigate({
    phase: "intro",
    collection: null,
    doc: null,
    page: 0,
    topic: "전체",
  });
$("#stop").onclick = () => engine.finish();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    state.busy ? engine.finish() : back();
  }
});
$("#prev-page").onclick = () =>
  navigate({ phase: "gallery", page: state.page - 1, doc: null });
$("#next-page").onclick = () =>
  navigate({ phase: "gallery", page: state.page + 1, doc: null });
$("#dataset").onchange = () => {
  if (state.busy) return;
  state.size = Number($("#dataset").value);
  docs = buildDataset(state.size);
  $("#search-matches").textContent = "";
  navigate({
    phase: "intro",
    collection: null,
    doc: null,
    page: 0,
    topic: "전체",
  });
};
$("#reduced").onchange = () => {
  state.reduced = $("#reduced").checked;
  engine.setReduced(state.reduced);
  if (state.reduced && state.busy) engine.finish();
};
$("#quality").onchange = () => {
  state.quality = $("#quality").value;
  engine.setQuality(state.quality);
};
$("#category-search").onsubmit = (e) => {
  e.preventDefault();
  if (state.busy) return;
  const q = e.target.querySelector("input").value.trim().toLowerCase();
  if (!q) {
    $("#search-matches").textContent = "카테고리명이나 문서 제목을 입력하세요.";
    return;
  }
  const cat = collections.find((c) => c.name.toLowerCase() === q || c.id === q);
  if (cat) {
    $("#search-matches").textContent = `‘${cat.name}’ 공간으로 이동합니다.`;
    enterCategory(cat.id);
    return;
  }
  const matches = docs
    .filter((d) => (d.title + " " + d.tags.join(" ")).toLowerCase().includes(q))
    .slice(0, 6);
  $("#search-matches").innerHTML = matches.length
    ? matches
        .map((d) => `<button data-doc="${d.id}">${esc(d.title)} ↗</button>`)
        .join("")
    : "일치하는 카테고리나 자료가 없습니다.";
};
engine = createSpace(
  $("#stage"),
  collections,
  {
    onCategory: enterCategory,
    onDocument: selectDoc,
    onHover: (text, x, y) => {
      const tip = $("#hover-tip");
      tip.textContent = text || "";
      tip.style.opacity = text ? "1" : "0";
      tip.style.left = Math.min(x, innerWidth - 360) + "px";
      tip.style.top = y + "px";
    },
    onFailure: () => {
      state.webgl = false;
      $("#fallback").hidden = false;
      $("#scene-loader").hidden = true;
      render();
    },
  },
  state.reduced,
);
engine.setDocumentBuilder?.(createDocument);
render();
await engine.navigate({
  ...state,
  counts: collections.map(
    (c) => docs.filter((d) => d.collection === c.id).length,
  ),
  documents: [],
});
$("#scene-loader").hidden = true;
// Read-only diagnostics for QA; document access remains in the UI event paths.
window.cinematicDemo = {
  snapshot: () => ({
    ...state,
    metrics: engine.metrics(),
    ids: visible().map((d) => d.id),
  }),
};
window.addEventListener("pagehide", () => engine.dispose());
