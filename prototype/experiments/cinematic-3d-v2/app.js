import "./style.css";
import {
  collections,
  buildDataset,
  relatedDocuments,
} from "../cinematic-3d/data.js";
import { createWorld } from "./world.js";
import { previewModel } from "./preview.js";
const $ = (s) => document.querySelector(s),
  escape = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const LIMIT = 24,
  state = {
    phase: "intro",
    collection: null,
    doc: null,
    page: 0,
    size: 100,
    busy: false,
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    quality: "balanced",
    webgl: true,
  };
let data = buildDataset(100),
  engine,
  returnScope = null;
const selected = () =>
    data.filter((d) => !state.collection || d.collection === state.collection),
  visible = () =>
    selected().slice(state.page * LIMIT, (state.page + 1) * LIMIT);
function finder() {
  const query = $("#search-input").value.trim().toLowerCase();
  const matches = data.filter((d) =>
    (d.title + " " + d.cat + " " + d.tags.join(" "))
      .toLowerCase()
      .includes(query),
  );
  $("#search-status").textContent = query
    ? `${matches.length}개 결과 · 제목과 태그의 샘플 검색`
    : `총 ${state.size}개 중 처음 40개 · 검색으로 범위를 좁혀보세요`;
  $("#finder-list").innerHTML =
    matches
      .slice(0, 40)
      .map(
        (d) =>
          `<button class="finder-row" data-doc="${d.id}"><span>${escape(d.type)}</span><div><strong>${escape(d.title)}</strong><small>${escape(collections.find((c) => c.id === d.collection).name)} · ${d.date}</small></div></button>`,
      )
      .join("") ||
    '<p class="drawer-caption">일치하는 기록이 없습니다. 다른 단어로 찾아보세요.</p>';
}
function render() {
  const c = collections.find((c) => c.id === state.collection),
    doc = data.find((d) => d.id === state.doc);
  document.body.dataset.phase = state.phase;
  $("#fallback").hidden = state.webgl || state.phase === "focus";
  document.body.dataset.busy = String(state.busy);
  $("#intro-copy").hidden =
    $("#hero-caption").hidden =
    $("#entrance").hidden =
      state.phase !== "intro";
  $("#gallery-heading").classList.toggle(
    "sr-only",
    state.phase === "gallery" && visible().length > 0,
  );
  document.querySelector(".masthead-center").textContent =
    state.phase === "intro"
      ? "A SPACE FOR EVERY THOUGHT."
      : state.phase === "overview"
        ? "SIX SPACES. ONE ARCHIVE."
        : `${c?.name || "전체 기록"}  /  ${selected().length} RECORDS`;
  $("#gallery-heading").hidden =
    state.phase === "intro" || state.phase === "focus";
  $("#gallery-title").textContent =
    state.phase === "overview"
      ? "당신의 생각이 머무는 곳."
      : c
        ? `${c.name}의 기록들.`
        : "기록의 지형.";
  $("#gallery-description").textContent =
    state.phase === "overview"
      ? "하나의 조각을 선택해 그 안의 기록으로 들어가세요."
      : `${c ? c.subtitle : "기록 사이를 유영하며 다음 생각을 발견하세요."} · ${selected().length}개 자료`;
  if (state.phase === "gallery" && visible().length === 0) {
    $("#gallery-title").textContent = "아직 기록이 없는 공간입니다.";
    $("#gallery-description").textContent =
      "다른 카테고리를 선택하거나 자료 찾기에서 탐색해 보세요.";
  }
  $("#view-name").textContent = "EXPERIMENT 02 / MEMORY AS MATTER";
  $("#count-label").textContent =
    state.phase === "gallery"
      ? `${selected().length}개 자료 중 ${visible().length}개 표시 · 샘플`
      : `${state.size.toLocaleString()}개의 샘플 기록`;
  $("#collections").innerHTML =
    `<button class="${!state.collection && state.phase !== "intro" ? "selected" : ""}" data-collection="all" ${state.busy ? "disabled" : ""}>전체</button>` +
    collections
      .map(
        (c) =>
          `<button data-collection="${c.id}" class="${state.collection === c.id ? "selected" : ""}" ${state.busy ? "disabled" : ""}>${c.name}</button>`,
      )
      .join("");
  $("#crumbs").innerHTML =
    `<button data-phase="intro">기록의 우주</button>${state.phase !== "intro" ? '<i>/</i><button data-collection="all">전체 기록</button>' : ""}${c ? `<i>/</i><button data-collection="${c.id}">${c.name}</button>` : ""}${doc ? "<i>/</i><span>선택한 기록</span>" : ""}`;
  $("#pan-hint").hidden = state.phase !== "gallery";
  $("#back").hidden = $("#reset").hidden = state.phase === "intro";
  $("#back").disabled = state.busy;
  $("#reset").disabled = state.busy;
  $("#enter").disabled = $("#scatter").disabled = state.busy;
  $("#stop").hidden = !state.busy;
  $("#page-controls").hidden = state.phase !== "gallery";
  $("#page-label").textContent =
    `${state.page + 1} / ${Math.max(1, Math.ceil(selected().length / LIMIT))}`;
  $("#prev-page").disabled = state.page === 0 || state.busy;
  $("#next-page").disabled =
    (state.page + 1) * LIMIT >= selected().length || state.busy;
  $("#dataset").value = state.size;
  $("#dataset").disabled = state.busy;
  $("#reduced").checked = state.reduced;
  $("#quality").value = state.quality;
  $("#document-panel").hidden = state.phase !== "focus" || !doc;
  if (doc) {
    const related = relatedDocuments(doc, data).slice(0, 2);
    $("#document-panel").innerHTML =
      `<button class="close-panel" data-back aria-label="문서 닫기">×</button><span class="type">${escape(doc.type)} / ${escape(collections.find((c) => c.id === doc.collection)?.name)}</span><h2>${escape(doc.title)}</h2><h3>기록의 핵심 · 샘플 발췌</h3><p>${escape(doc.text[0] || "링크 정보만 저장된 자료입니다. 본문은 확보하지 못했습니다.")}</p><div class="tags">${doc.tags.map((t) => `<span class="tag">${escape(t)}</span>`).join("")}</div><div class="panel-divider"></div><h3>이어지는 기록</h3>${related.map((d) => `<button class="related" data-doc="${d.id}" ${state.busy ? "disabled" : ""}>${escape(d.title)}<small>${d.collection === doc.collection ? "같은 카테고리" : "공통 태그"} ↗</small></button>`).join("") || "<p>연관 자료가 없습니다.</p>"}${!doc.synthetic ? `<a class="original" href="/#detail/${encodeURIComponent(doc.id)}">기존 문서 상세에서 읽기 ↗</a>` : ""}<p class="meta">${doc.synthetic ? "대량 탐색용 모의 문서" : "기존 시제품과 같은 샘플 ID"} · ${doc.date}<br>${escape(previewModel(doc).notice)} · 실제 파일 변환 결과가 아닙니다.<br>${escape(previewModel(doc).source)} · ${escape(doc.path)}</p>`;
  }
  if (!$("#finder").hidden) finder();
}
function config() {
  return {
    ...state,
    collection: collections.find((c) => c.id === state.collection),
    focus: data.find((d) => d.id === state.doc),
    documents: visible(),
    counts: collections.map(
      (c) => data.filter((d) => d.collection === c.id).length,
    ),
  };
}
async function go(patch) {
  if (state.busy) return false;
  Object.assign(state, patch, { busy: true });
  $("#finder").hidden = $("#settings").hidden = true;
  render();
  try {
    await engine.navigate(config());
  } finally {
    state.busy = false;
    render();
    $("#announcement").textContent =
      state.phase === "focus"
        ? `선택한 기록: ${data.find((d) => d.id === state.doc)?.title}`
        : state.phase === "gallery"
          ? `${collections.find((c) => c.id === state.collection)?.name || "전체"} 기록 공간입니다.`
          : "기록의 우주입니다.";
  }
  return true;
}
function collection(id) {
  if (state.busy) return;
  returnScope = null;
  return go({
    phase: "gallery",
    collection: id === "all" ? null : id,
    doc: null,
    page: 0,
  });
}
function focus(id) {
  if (state.busy) return;
  const doc = data.find((d) => d.id === id);
  if (!doc) return;
  if (state.phase !== "focus")
    returnScope = { collection: state.collection, page: state.page };
  const scope = state.collection === doc.collection ? state.collection : null,
    docs = data.filter((d) => !scope || d.collection === scope),
    page = Math.floor(docs.findIndex((d) => d.id === id) / LIMIT);
  return go({ phase: "focus", collection: scope, doc: id, page });
}
function back() {
  if (state.busy) return;
  if (state.phase === "focus")
    go({ phase: "gallery", doc: null, ...(returnScope || {}) });
  else if (state.phase === "gallery")
    go({ phase: "overview", collection: null, doc: null, page: 0 });
  else go({ phase: "intro", collection: null, doc: null, page: 0 });
}
document.addEventListener("click", (e) => {
  const category = e.target.closest("[data-collection]"),
    doc = e.target.closest("[data-doc]"),
    phase = e.target.closest("[data-phase]"),
    close = e.target.closest("[data-close]");
  if (category) collection(category.dataset.collection);
  if (doc) focus(doc.dataset.doc);
  if (phase && phase !== document.body)
    go({ phase: phase.dataset.phase, collection: null, doc: null, page: 0 });
  if (close) $("#" + close.dataset.close).hidden = true;
  if (e.target.closest("[data-back]")) back();
});
$("#enter").onclick = () => collection("all");
$("#scatter").onclick = () =>
  go({ phase: "overview", collection: null, doc: null, page: 0 });
$("#back").onclick = back;
$("#reset").onclick = () => engine.resetView();
$("#stop").onclick = () => engine.finish();
$("#next-page").onclick = () =>
  go({ phase: "gallery", page: state.page + 1, doc: null });
$("#prev-page").onclick = () =>
  go({ phase: "gallery", page: state.page - 1, doc: null });
function openFinder() {
  if (state.busy) return;
  $("#settings").hidden = true;
  $("#finder").hidden = false;
  finder();
  $("#search-input").focus();
}
$("#list-toggle").onclick = () =>
  $("#finder").hidden ? openFinder() : ($("#finder").hidden = true);
$("#fallback-list").onclick = openFinder;
$("#settings-toggle").onclick = () => {
  $("#finder").hidden = true;
  $("#settings").hidden = !$("#settings").hidden;
};
$("#search-form").onsubmit = (e) => {
  e.preventDefault();
  if (state.busy) return;
  const query = $("#search-input").value.trim();
  const cat = collections.find(
    (c) => c.name === query || c.id === query.toLowerCase(),
  );
  if (cat) collection(cat.id);
  else finder();
};
$("#search-input").oninput = finder;
$("#dataset").onchange = () => {
  if (state.busy) return;
  state.size = Number($("#dataset").value);
  data = buildDataset(state.size);
  returnScope = null;
  $("#search-input").value = "";
  go({ phase: "intro", collection: null, doc: null, page: 0 });
};
$("#quality").onchange = () => {
  state.quality = $("#quality").value;
  engine.setQuality(state.quality);
};
$("#reduced").onchange = () => {
  state.reduced = $("#reduced").checked;
  engine.setReduced(state.reduced);
};
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("#finder").hidden) {
    $("#finder").hidden = true;
    $("#list-toggle").focus();
  } else if (!$("#settings").hidden) {
    $("#settings").hidden = true;
    $("#settings-toggle").focus();
  } else state.busy ? engine.finish() : back();
});
engine = createWorld(
  $("#world"),
  collections,
  {
    onCollection: (id) => collection(id),
    onDocument: (id) => focus(id),
    onHover: (text, x, y) => {
      const tip = $("#hover-tip");
      tip.textContent = text || "";
      tip.style.opacity = text ? "1" : "0";
      tip.style.left = Math.min(x + 14, innerWidth - 355) + "px";
      tip.style.top = Math.max(90, y - 35) + "px";
    },
    onFailure: () => {
      state.webgl = false;
      $("#fallback").hidden = false;
      $("#loading").hidden = true;
      render();
    },
  },
  state.reduced,
);
render();
await engine.navigate({ ...config(), initial: true });
$("#loading").hidden = true;
window.archiveV2 = {
  snapshot: () => ({
    ...state,
    visibleIds: visible().map((d) => d.id),
    metrics: engine.metrics(),
  }),
};
setInterval(() => {
  if (!$("#settings").hidden) {
    const m = engine.metrics();
    $("#metrics").textContent =
      `${state.webgl ? "WebGL" : "목록 탐색"} · ${m.covers ?? 0}개 표지 · ${m.approxFPS ?? 0}FPS (참고치)`;
  }
}, 1200);
addEventListener("pagehide", () => engine.dispose());
