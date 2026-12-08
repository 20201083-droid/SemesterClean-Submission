export function confirmDocument(doc) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "service-dialog delete-dialog";
    dialog.setAttribute("aria-labelledby", "delete-title");
    dialog.innerHTML =
      '<h2 id="delete-title">이 자료를 보관함에서 제거할까요?</h2><p class="delete-filename"></p><p class="delete-impact"></p><p>검색 색인과 등록 정보도 제거됩니다. 되돌리기는 제공하지 않습니다.</p><div class="actions"><button data-cancel autofocus>취소</button><button class="danger" data-confirm>보관함에서 제거</button></div>';
    dialog.querySelector(".delete-filename").textContent = doc.filename;
    dialog.querySelector(".delete-impact").textContent =
      doc.source === "linked"
        ? "연결된 PC 원본 파일은 삭제하지 않습니다. 이 자료는 해당 폴더의 자동 색인에서 제외됩니다."
        : "앱이 보관한 사본은 삭제합니다. 처음 선택했던 PC 원본 파일은 삭제하지 않습니다.";
    let accepted = false;
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(accepted);
    });
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    dialog.querySelector("[data-confirm]").onclick = () => {
      accepted = true;
      dialog.close();
    };
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector("[data-cancel]").focus();
  });
}
