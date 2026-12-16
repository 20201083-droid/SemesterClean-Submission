import { ensurePermission } from "./ai-permission.js";

export function automaticSettings(p, esc) {
  return `<section class="panel automatic-settings"><h2>자료 자동 AI 분석</h2><p><strong>${p.active ? "켜짐" : p.enabled ? "일시 중지 · 설정을 다시 확인하세요" : "꺼짐"}</strong> · 새 자료와 수정된 자료의 요약·분류·태그를 순서대로 생성합니다.</p><p>대기 ${p.counts.queued || 0} · 분석 중 ${p.counts.running || 0} · 완료 ${p.counts.done || 0} · 실패 ${p.counts.failed || 0}</p><p>활성화하면 ${esc(p.provider)} / ${esc(p.model || "모델 미설정")}로 파일명과 본문 앞 최대 ${p.max_content_chars.toLocaleString()}자를 자동 전송합니다. PC 원본·메모·경로는 전송하지 않습니다. API 사용량이 발생할 수 있습니다.</p><button class="${p.active ? "" : "primary"}" ${p.active ? "data-auto-disable" : "data-auto-configure"}>${p.active ? "자동 분석 끄기" : "자동 분석 설정"}</button>${p.enabled && !p.active ? "<button data-auto-disable>자동 분석 끄기</button>" : ""}<p class="muted">기존 자료는 설정에서 별도로 선택한 경우에만 분석합니다. 직접 지정한 카테고리는 유지됩니다. 실패한 자료는 상세의 AI 분석으로 재시도할 수 있습니다.</p></section>`;
}

export function installAutomatic(app, { api, esc, render, toast }) {
  app.addEventListener("click", async (e) => {
    if (e.target.closest("[data-auto-disable]")) {
      try {
        await api("/ai/automatic", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: false }),
        });
        toast(
          "자동 AI 분석을 껐습니다. 이미 전송 중인 요청은 철회할 수 없습니다.",
        );
        await render();
      } catch (err) {
        toast(err.message);
      }
    }
    if (!e.target.closest("[data-auto-configure]")) return;
    try {
      if (!(await ensurePermission({ api, esc }))) return;
      if (document.querySelector("#automatic-dialog")) return;
      const p = await api("/ai/automatic");
      const dialog = document.createElement("dialog");
      dialog.id = "automatic-dialog";
      dialog.className = "service-dialog";
      dialog.innerHTML = `<h2>자료 자동 AI 분석 사용 설정</h2><p>앞으로 직접 등록하거나 연결 폴더에서 발견한 새 자료·수정 자료를 <strong>${esc(p.provider)} / ${esc(p.model || "모델 미설정")}</strong>로 자동 전송해 요약·분류·태그를 생성합니다.</p><p>파일명과 본문 앞 최대 ${p.max_content_chars.toLocaleString()}자만 전송하며 원본 경로·메모는 제외합니다. API 사용량이 발생할 수 있습니다. 설정에서 언제든 끌 수 있지만 이미 전송한 내용은 철회할 수 없습니다.</p><label><input type="checkbox" id="auto-include-existing"> 현재 미분석 자료도 함께 분석</label><p class="muted">선택하지 않으면 기존 개인 자료를 일괄 전송하지 않습니다.</p><p role="status" id="auto-error"></p><div class="actions"><button data-auto-cancel autofocus>취소</button><button class="primary" data-auto-accept>전송 범위를 확인했고 자동 분석 켜기</button></div>`;
      dialog.querySelector("[data-auto-cancel]").onclick = () => dialog.close();
      dialog.addEventListener("close", () => dialog.remove());
      dialog.querySelector("[data-auto-accept]").onclick = async (event) => {
        event.target.disabled = true;
        try {
          await api("/ai/automatic", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              enabled: true,
              provider: p.provider,
              model: p.model,
              acknowledged_version: p.version,
              include_existing: dialog.querySelector("#auto-include-existing")
                .checked,
            }),
          });
          dialog.close();
          toast("자동 AI 분석을 켰습니다. 새 자료부터 순서대로 분석합니다.");
          await render();
        } catch (err) {
          dialog.querySelector("#auto-error").textContent = err.message;
          event.target.disabled = false;
        }
      };
      document.body.append(dialog);
      dialog.showModal();
    } catch (err) {
      toast(err.message);
    }
  });
  let checking = false;
  let lastQueue = null;
  setInterval(async () => {
    const panel = app.querySelector("[data-ai-document][data-ai-pending]");
    if (
      checking ||
      document.hidden ||
      document.querySelector("dialog[open]") ||
      document.activeElement?.matches("input,textarea,select")
    )
      return;
    checking = true;
    try {
      if (panel) {
        const doc = await api("/documents/" + panel.dataset.aiDocument);
        if (doc.ai_status !== panel.dataset.aiStatus) await render();
      } else if (app.querySelector("#real-search, .automatic-settings")) {
        const status = await api("/ai/automatic");
        const signature = JSON.stringify([status.active, status.counts]);
        if (lastQueue !== null && signature !== lastQueue) await render();
        lastQueue = signature;
      }
    } catch {
      /* A removed document follows the ordinary navigation path. */
    } finally {
      checking = false;
    }
  }, 2000);
}
