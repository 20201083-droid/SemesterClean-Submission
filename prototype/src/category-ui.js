let categories = [];
export async function loadCategories(api) {
  categories = (await api("/categories")).items;
  return categories;
}
export function categoryOptions(esc, selected, byId = false) {
  return categories
    .map(
      (c) =>
        `<option value="${esc(byId ? c.id : c.name)}" ${(byId ? c.id : c.name) === selected ? "selected" : ""}>${esc(c.name)}${byId ? "" : ` (${c.count})`}</option>`,
    )
    .join("");
}
export function editor(d, esc) {
  return `<div class="category-editor"><label>카테고리 <select data-doc-category="${d.id}" aria-label="문서 카테고리">${categoryOptions(esc, d.category_id, true)}</select></label><span class="tag">${d.category_source === "manual" ? "직접 지정 · 재분석 시 유지" : d.ai_category ? "AI 분류" : d.ai_status === "queued" ? "자동 분석 대기" : d.ai_status === "running" ? "AI 분석 중" : d.ai_status === "failed" ? "AI 분석 실패" : "AI 분석 미실행"}</span>${d.category_source === "manual" ? `<button data-category-auto="${d.id}">AI 추천으로 되돌리기</button>` : ""}${d.ai_category ? `<small>AI 추천: ${esc(d.ai_category)}</small>` : ""}</div>`;
}
export function installCategories(
  app,
  { api, esc, render, toast, categoryChanged },
) {
  const send = (url, method, body) =>
    api(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  async function manage() {
    const items = await loadCategories(api);
    document.querySelector("#category-dialog")?.remove();
    const dialog = document.createElement("dialog");
    dialog.id = "category-dialog";
    dialog.className = "service-dialog";
    dialog.innerHTML = `<div class="dialog-heading"><h2>카테고리 관리</h2><button data-close-dialog aria-label="카테고리 관리 닫기">닫기</button></div><p>분류를 삭제해도 문서와 원본 파일은 삭제되지 않습니다.</p><form id="category-create"><label>새 카테고리 이름<input name="name" required maxlength="50"></label><button class="primary">만들기</button></form><div class="category-rows">${items.map((c) => (c.id === "uncategorized" ? `<p>미분류 · ${c.count}개 (기본 분류)</p>` : `<form data-category-row="${c.id}"><label>카테고리 이름<input name="name" aria-label="${esc(c.name)} 이름" value="${esc(c.name)}" required maxlength="50"></label><span>${c.count}개</span><button>이름 저장</button><button type="button" data-category-delete="${c.id}" data-category-name="${esc(c.name)}">삭제</button></form>`)).join("")}</div><p id="category-status" role="status"></p>`;
    document.body.append(dialog);
    dialog.showModal();
    dialog.addEventListener("close", () => {
      dialog.remove();
      render();
    });
    dialog.addEventListener("click", async (e) => {
      if (e.target.closest("[data-close-dialog]")) dialog.close();
      const button = e.target.closest("[data-category-delete]");
      if (button) {
        const id = button.dataset.categoryDelete;
        const current = items.find((c) => c.id === id);
        dialog.querySelector("#category-status").innerHTML =
          `<form id="category-delete-confirm"><p><strong>${esc(current.name)}</strong> 분류를 삭제합니다. 문서 ${current.count}개를 아래 분류로 이동합니다.</p><label>이동할 분류<select name="target">${items
            .filter((c) => c.id !== id)
            .map(
              (c) =>
                `<option value="${c.id}" ${c.id === "uncategorized" ? "selected" : ""}>${esc(c.name)}</option>`,
            )
            .join(
              "",
            )}</select></label><button class="danger">분류만 삭제</button><button type="button" data-cancel-category>취소</button></form>`;
        dialog.querySelector("[data-cancel-category]").focus();
        dialog
          .querySelector("#category-delete-confirm")
          .addEventListener("submit", async (ev) => {
            ev.preventDefault();
            try {
              const target = new FormData(ev.target).get("target");
              await send("/categories/" + id, "DELETE", { move_to_id: target });
              categoryChanged(
                current.name,
                items.find((c) => c.id === target).name,
              );
              dialog.remove();
              await manage();
              await render();
            } catch (err) {
              toast(err.message);
            }
          });
      }
      if (e.target.closest("[data-cancel-category]"))
        dialog.querySelector("#category-status").textContent = "";
    });
    dialog.addEventListener("submit", async (e) => {
      if (e.target.id === "category-delete-confirm") return;
      e.preventDefault();
      const button = e.target.querySelector("button");
      button.disabled = true;
      try {
        const name = new FormData(e.target).get("name");
        const id = e.target.dataset.categoryRow;
        await send(
          id ? "/categories/" + id : "/categories",
          id ? "PATCH" : "POST",
          { name },
        );
        if (id)
          categoryChanged(items.find((c) => c.id === id).name, name.trim());
        dialog.remove();
        await manage();
        await render();
      } catch (err) {
        dialog.querySelector("#category-status").textContent = err.message;
        button.disabled = false;
      }
    });
  }
  app.addEventListener("change", async (e) => {
    if (!e.target.matches("[data-doc-category]")) return;
    const input = e.target;
    input.disabled = true;
    try {
      await send(
        "/documents/" + input.dataset.docCategory + "/category",
        "PATCH",
        { category_id: input.value },
      );
      toast("카테고리를 저장했습니다. AI 재분석 시에도 유지됩니다.");
      await render();
    } catch (err) {
      toast(err.message);
      input.disabled = false;
    }
  });
  app.addEventListener("click", async (e) => {
    try {
      if (e.target.closest("[data-manage-categories]")) await manage();
      const auto = e.target.closest("[data-category-auto]");
      if (auto) {
        await send(
          "/documents/" + auto.dataset.categoryAuto + "/category",
          "PATCH",
          { mode: "ai" },
        );
        await render();
      }
    } catch (err) {
      toast(err.message);
    }
  });
}
