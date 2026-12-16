let opening = null;
export async function ensurePermission({ api, esc }) {
  const status = await api("/ai/transmission");
  if (status.enabled) return true;
  if (opening) return opening;
  opening = new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "service-dialog";
    dialog.id = "ai-permission-dialog";
    dialog.setAttribute("aria-labelledby", "permission-title");
    dialog.innerHTML = `<h2 id="permission-title">AI 외부 전송 사용 설정</h2><p>AI 제공자 <strong>${esc(status.provider)}</strong>가 내 자료를 바탕으로 답변합니다.</p><ul><li>질문하면 현재·앞으로 등록할 자료에서 관련 문서를 자동으로 찾습니다.</li><li>질문·파일명·문서 ID와 관련 본문 발췌만 전송합니다. 질문당 최대 ${status.rag_max_documents}개 자료, 자료당 ${status.rag_max_chars_per_document}자입니다.</li><li>문서 상세의 AI 분석을 직접 실행하면 해당 파일명과 본문 앞 최대 ${status.analysis_max_chars.toLocaleString()}자를 전송합니다.</li><li>메모·원본 경로·API 키를 자료에 포함해 보내지 않습니다. 설정에서 언제든 해제할 수 있습니다.</li></ul><p>승인하면 이후에는 문서별 체크 없이 질문 버튼 한 번으로 AI 답변을 생성합니다. 해제 전 이미 전송한 내용은 철회할 수 없습니다.</p><p role="status" id="permission-error"></p><div class="actions"><button data-permission-deny autofocus>지금은 사용하지 않기</button><button class="primary" data-permission-accept>안내를 확인했고 AI 사용 허용</button></div>`;
    let accepted = false;
    dialog.addEventListener("close", () => {
      dialog.remove();
      opening = null;
      resolve(accepted);
    });
    dialog.querySelector("[data-permission-deny]").onclick = () =>
      dialog.close();
    dialog.querySelector("[data-permission-accept]").onclick = async (e) => {
      e.target.disabled = true;
      try {
        await api("/ai/transmission", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            enabled: true,
            provider: status.provider,
            acknowledged_version: status.version,
          }),
        });
        accepted = true;
        dialog.close();
      } catch (err) {
        dialog.querySelector("#permission-error").textContent = err.message;
        e.target.disabled = false;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector("[data-permission-deny]").focus();
  });
  return opening;
}
export function permissionSettings(p, esc) {
  return `<section class="panel ai-permission-settings"><h2>AI 외부 전송 허용</h2><p>현재 ${esc(p.provider)} 제공자: <strong>${p.enabled ? "허용됨" : "허용 안 함"}</strong></p><p>한 번 허용하면 질문 시 관련 발췌를 자동 전송합니다. 해제하면 새 AI 질문·분석 요청을 차단하며 로컬 검색은 계속 사용할 수 있습니다.</p><button ${p.enabled ? "data-disable-ai" : "data-enable-ai"} class="${p.enabled ? "" : "primary"}">${p.enabled ? "AI 외부 전송 허용 해제" : "AI 사용 활성화"}</button></section>`;
}
export function installPermission(app, { api, esc, render, toast }) {
  app.addEventListener("click", async (e) => {
    try {
      if (e.target.closest("[data-enable-ai]")) {
        if (await ensurePermission({ api, esc })) {
          toast("이 제공자의 AI 사용을 허용했습니다.");
          await render();
        }
      }
      if (e.target.closest("[data-disable-ai]")) {
        await api("/ai/transmission", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: false }),
        });
        sessionStorage.removeItem("semesterclean.rag");
        dispatchEvent(new Event("ai-permission-revoked"));
        toast("AI 외부 전송을 해제했습니다.");
        await render();
      }
    } catch (err) {
      toast(err.message);
    }
  });
}
