// Local sample-page reconstruction. No file reads, network requests or OCR.
export function previewModel(doc) {
  const title = doc.title.replace(
    /\.(pdf|docx?|pptx?|xlsx?|png|jpe?g|md|txt)$/i,
    "",
  );
  const kind =
    {
      PPTX: "slide",
      XLSX: "sheet",
      PNG: "image",
      JPG: "image",
      JPEG: "image",
      URL: "link",
      MD: "note",
      TXT: "note",
    }[doc.type] || "page";
  return {
    id: doc.id,
    title,
    kind,
    type: doc.type,
    category: doc.cat,
    tags: doc.tags || [],
    paragraphs: doc.text || [],
    date: doc.date,
    source: doc.source === "linked" ? "연결 폴더" : "업로드 보관",
    notice:
      kind === "link"
        ? "링크 정보 · 본문 미확보"
        : kind === "image"
          ? "이미지 재현 · 샘플"
          : "내용 기반 샘플 재현",
    url: doc.url || "",
  };
}

function text(c, value, x, y, width, size, color, max = 3, weight = 400) {
  c.font = `${weight} ${size}px "Malgun Gothic", "Segoe UI", sans-serif`;
  c.fillStyle = color;
  let row = "",
    count = 0;
  const chars = Array.from(String(value));
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "\n" || c.measureText(row + ch).width > width) {
      if (count === max - 1) {
        while (c.measureText(row + "…").width > width) row = row.slice(0, -1);
        c.fillText(row + "…", x, y + count * size * 1.5);
        return count + 1;
      }
      c.fillText(row, x, y + count++ * size * 1.5);
      row = ch === "\n" ? "" : ch;
    } else row += ch;
  }
  if (row) c.fillText(row, x, y + count++ * size * 1.5);
  return count;
}

export function drawPreview(doc) {
  const m = previewModel(doc),
    canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 800;
  const c = canvas.getContext("2d");
  const accent =
    {
      school: "#675794",
      projects: "#285b69",
      startup: "#986b37",
      work: "#365a81",
      life: "#41725f",
      inbox: "#7e6178",
    }[doc.collection] || "#675794";
  const dark = m.kind === "slide",
    ink = dark ? "#f3eee0" : "#242b35",
    muted = dark ? "#c8d6d7" : "#57606b";
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  rect(0, 0, 640, 800, dark ? "#193c48" : "#f4f1e9");
  rect(0, 0, 9, 800, dark ? "#b6d4c5" : accent);
  text(
    c,
    `${m.type}   /   ${m.category}`,
    38,
    43,
    564,
    18,
    dark ? "#cee2d6" : accent,
    1,
    700,
  );
  text(c, m.source, 38, 75, 564, 15, muted, 1);
  const rows = text(
    c,
    m.title,
    38,
    143,
    564,
    m.kind === "note" ? 38 : 40,
    ink,
    3,
    700,
  );
  const top = Math.max(245, 155 + rows * 60);
  rect(38, top - 20, 564, 2, dark ? "#64818a" : "#d4d0c7");

  if (m.kind === "sheet") {
    const tableRows =
      doc.id === "budget"
        ? [
            ["항목", "금액", "비고"],
            ["인쇄물", "150,000원", "배송비 포함"],
            ["공간 대여", "300,000원", "전시 공간"],
            ["합계", "450,000원", "샘플 산출"],
          ]
        : [
            ["자료", "분류", "상태"],
            [m.category, "모의 데이터", "확인"],
            [m.tags[0] || "기록", "참고", "검토"],
          ];
    text(
      c,
      doc.id === "budget"
        ? "예산 집행 내역 · 예산 시트"
        : "기록 목록 · 샘플 표",
      38,
      top + 16,
      560,
      22,
      ink,
      1,
      700,
    );
    tableRows.forEach((r, i) => {
      rect(
        38,
        top + 46 + i * 65,
        564,
        63,
        i === 0 ? accent : i % 2 ? "#e5e9e1" : "#faf8f3",
      );
      r.forEach((s, j) =>
        text(
          c,
          s,
          50 + j * 190,
          top + 86 + i * 65,
          176,
          18,
          i === 0 ? "#ffffff" : ink,
          1,
          i === 0 ? 700 : 400,
        ),
      );
    });
    text(
      c,
      m.paragraphs[0] || "표 구조를 보여주는 모의 자료입니다.",
      38,
      top + 365,
      560,
      19,
      muted,
      3,
    );
  } else if (m.kind === "image") {
    // The original image is unavailable. Reconstruct the described research subject,
    // and explicitly label it rather than pretending this is an actual screenshot.
    rect(38, top + 5, 564, 262, "#d9cbb8");
    rect(68, top + 30, 504, 210, "#efe9df");
    text(
      c,
      doc.id === "brand" ? "참여형 브랜드 사례" : m.title,
      92,
      top + 72,
      450,
      28,
      "#4a4037",
      1,
      700,
    );
    (doc.id === "brand"
      ? ["나만의 라벨", "개인화 경험", "고객 참여"]
      : [m.category, ...m.tags].slice(0, 3)
    ).forEach((s, i) => {
      rect(
        92 + i * 150,
        top + 104,
        132,
        91,
        ["#c9b29c", "#bac8b7", "#c3b8cf"][i],
      );
      text(c, s, 102 + i * 150, top + 156, 115, 18, "#303630", 1, 700);
    });
    text(
      c,
      "원본 이미지 없음 · 수집 내용으로 재현한 샘플",
      38,
      top + 297,
      560,
      17,
      muted,
      2,
    );
    text(c, m.paragraphs[0] || m.title, 38, top + 352, 560, 23, ink, 4);
  } else if (m.kind === "link") {
    rect(38, top + 5, 564, 200, "#e2e1dc");
    text(c, "↗", 275, top + 90, 100, 58, accent, 1);
    text(c, "대표 이미지 미확보", 173, top + 160, 330, 22, muted, 1);
    text(c, m.url || "URL 정보 없음", 38, top + 258, 560, 21, accent, 3);
    text(
      c,
      "링크만 저장된 자료입니다.\n본문과 영상 자막은 확보하지 않았습니다.",
      38,
      top + 365,
      560,
      23,
      ink,
      4,
    );
  } else {
    if (m.kind === "slide") {
      text(
        c,
        doc.id === "hack"
          ? "캠퍼스 공유 플랫폼"
          : m.category + " · " + (m.tags[0] || "발표 기록"),
        38,
        top + 18,
        560,
        28,
        "#c5dfca",
        1,
        700,
      );
      (doc.id === "hack"
        ? ["대여 신청", "물품 이용", "반납"]
        : [m.category, ...m.tags].slice(0, 3)
      ).forEach((s, i) => {
        rect(38 + i * 192, top + 55, 176, 78, "#315762");
        text(c, s, 52 + i * 192, top + 104, 150, 22, ink, 1, 700);
      });
    }
    let y = top + (m.kind === "slide" ? 186 : 28);
    m.paragraphs.slice(0, 3).forEach((p, i) => {
      if (y > 650) return;
      if (m.kind !== "note")
        text(c, `0${i + 1}`, 38, y, 45, 17, dark ? "#bdd3c9" : accent, 1, 700);
      const x = m.kind === "note" ? 38 : 91;
      const used = text(
        c,
        p,
        x,
        y,
        602 - x,
        m.kind === "note" ? 27 : 23,
        ink,
        Math.min(3, Math.max(1, Math.floor((678 - y) / 35))),
      );
      y += used * (m.kind === "note" ? 41 : 35) + 26;
    });
    if (!m.paragraphs.length)
      text(
        c,
        "본문 미확보 · 파일 정보만 표시합니다.",
        38,
        y,
        560,
        23,
        muted,
        2,
      );
  }
  rect(20, 716, 620, 84, dark ? "#193c48" : "#f4f1e9");
  rect(38, 716, 564, 1, dark ? "#64818a" : "#d4d0c7");
  text(c, m.tags.join(" · "), 38, 747, 564, 17, muted, 1);
  text(c, `${m.date}   ·   ${m.notice}`, 38, 779, 564, 15, muted, 1);
  return canvas;
}
