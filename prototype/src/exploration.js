import { relatedCards } from "./related-cards.js";
import { editor } from "./category-ui.js";
export async function exploration(route, { api, esc }) {
  const [path, qs = ""] = route.split("?");
  const [, section, id] = path.split("/");
  const params = new URLSearchParams(qs);
  const offset = Math.max(0, Number(params.get("offset")) || 0);
  const categories = (await api("/categories")).items;
  const root = '<a href="#explore">자료 탐색</a>';
  const heading = `<div class="page-heading"><div><h1>자료 탐색</h1><p>카테고리에서 자료를 열고, 연결 이유를 따라 다른 문서를 발견하세요.</p></div><button class="button" data-manage-categories>카테고리 관리</button></div>`;
  if (!section)
    return `${heading}<div class="category-gallery">${categories.map((c, i) => `<a class="category-tile" href="#explore/category/${c.id}"><span class="category-symbol" aria-hidden="true">${["▤", "▥", "▦"][i % 3]}</span><h2>${esc(c.name)}</h2><strong>${c.count}개 자료</strong><p>${c.count ? "자료와 연결 관계 둘러보기 →" : "아직 자료가 없는 카테고리"}</p></a>`).join("")}</div><p class="muted">실제 저장된 카테고리와 문서만 표시합니다. 가상의 하위 폴더는 만들지 않습니다.</p>`;
  if (section === "category") {
    const category = categories.find((c) => c.id === id);
    if (!category)
      return `${heading}<section class="empty"><h2>이 카테고리는 삭제되었습니다.</h2><p>문서는 삭제되지 않습니다. 현재 분류에서 다시 찾아보세요.</p><a href="#explore">전체 카테고리</a> · <a href="#explore/category/uncategorized">미분류 보기</a></section>`;
    const r = await api(
      "/documents?" +
        new URLSearchParams({
          category: category.name,
          sort: "new",
          limit: "18",
          offset: String(offset),
        }),
    );
    return `<nav class="explore-crumb" aria-label="자료 탐색 경로">${root}<span>/</span><span>${esc(category.name)}</span></nav>${heading}<section class="category-heading"><span class="category-symbol" aria-hidden="true">▤</span><div><h2>${esc(category.name)}</h2><p>실제 저장 자료 ${r.total}개 · 최신 등록순</p></div><a class="button" href="#explore">상위 카테고리</a></section><div class="explore-documents">${r.items.map((d) => `<a class="panel explore-document" href="#explore/document/${d.id}?from=${id}&offset=${offset}"><span class="tag">${esc(d.type)}</span><h3 title="${esc(d.filename)}">${esc(d.filename)}</h3><p>${esc(d.excerpt || d.error || "텍스트 미확보 · 상세에서 원본 확인")}</p><small>${d.source === "linked" ? "연결 폴더 원본" : d.source === "url" ? "웹페이지 스냅샷" : "직접 등록한 자료"}</small><span class="explore-open">자료와 관련 문서 보기 →</span></a>`).join("") || '<section class="empty"><h2>이 카테고리에 자료가 없습니다.</h2><p>기존 문서 상세에서 카테고리를 지정하거나 새 자료를 등록하세요.</p><a href="#library">자료 보관함</a><a href="#add">자료 추가</a></section>'}</div><div class="actions pagination"><a class="button" ${offset ? `href="#explore/category/${id}?offset=${Math.max(0, offset - 18)}"` : 'aria-disabled="true"'}>이전</a><span>${r.items.length ? offset + 1 : 0}–${offset + r.items.length} / ${r.total}</span><a class="button" ${offset + 18 < r.total ? `href="#explore/category/${id}?offset=${offset + 18}"` : 'aria-disabled="true"'}>다음</a></div>`;
  }
  if (section === "document") {
    const [d, r] = await Promise.all([
      api("/documents/" + encodeURIComponent(id)),
      api("/documents/" + encodeURIComponent(id) + "/related"),
    ]);
    const c =
      categories.find((c) => c.id === d.category_id) ||
      categories.find((c) => c.id === "uncategorized");
    return `<nav class="explore-crumb" aria-label="자료 탐색 경로">${root}<span>/</span><a href="#explore/category/${c.id}">${esc(c.name)}</a><span>/</span><span title="${esc(d.filename)}">${esc(d.filename)}</span></nav><h1>자료 탐색</h1><section class="panel relation-base explore-base"><span class="eyebrow">현재 기준 문서</span><div class="detail-heading"><div><span class="tag">${esc(d.type)}</span><h2 title="${esc(d.filename)}">${esc(d.filename)}</h2></div><a class="primary" href="#detail/${d.id}">문서 상세 · 메모</a></div>${editor(d, esc)}<p>${esc(d.summary || d.content.slice(0, 300) || d.error || "본문 미확보")}</p><a href="#explore/category/${c.id}">상위 카테고리: ${esc(c.name)}</a></section><div class="result-heading"><h2>관련 자료 ${r.items.length}개</h2><span>실제 연결 근거를 따라 계속 탐색할 수 있습니다.</span></div>${relatedCards(r.items, esc, (ident) => `#explore/document/${ident}`)}<details class="search-status"><summary>연결 계산 범위</summary><p>${esc(r.method)} · ${r.evaluated}개 비교. 같은 카테고리만으로 추천하지 않습니다.</p></details>`;
  }
  return `${heading}<a href="#explore">카테고리로 돌아가기</a>`;
}
