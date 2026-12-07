import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
function lines(c, text, x, y, size, color, font = "sans-serif", line = 1) {
  c.fillStyle = color;
  c.font = `${font === "sans-serif" ? "700" : "400"} ${size}px ${font}`;
  text.split("\n").forEach((t, i) => c.fillText(t, x, y + i * size * line));
}
function wrap(c, text, x, y, width) {
  let t = "",
    row = 0;
  for (const ch of text) {
    if (c.measureText(t + ch).width > width) {
      c.fillText(t, x, y + row * 24);
      t = "";
      if (++row === 2) return;
    }
    t += ch;
  }
  c.fillText(t, x, y + row * 24);
}
function artwork(doc, index) {
  const cvs = document.createElement("canvas");
  cvs.width = 512;
  cvs.height = 640;
  const c = cvs.getContext("2d"),
    kind = doc.type === "XLSX" ? 10 : doc.type === "URL" ? 11 : index % 10;
  let background = "#ece7db",
    ink = "#282d2b";
  const fill = (color) => {
    background = color;
    c.fillStyle = color;
    c.fillRect(0, 0, 512, 640);
  };
  if (kind === 0) {
    fill("#e8e2cf");
    lines(
      c,
      "THE\nSHAPE OF\nKNOWLEDGE",
      34,
      114,
      64,
      "#292c2c",
      "sans-serif",
      0.95,
    );
    c.strokeStyle = "#7565a0";
    c.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      c.beginPath();
      c.ellipse(270, 394, 100 + i * 5, 30 + i * 6, -0.5, 0, Math.PI * 2);
      c.stroke();
    }
  }
  if (kind === 1) {
    fill("#c39791");
    lines(c, "IDEAS IN\nMOTION.", 35, 115, 69, "#302c31", "sans-serif", 0.96);
    const g = c.createLinearGradient(60, 230, 420, 510);
    g.addColorStop(0, "#d8c4af");
    g.addColorStop(0.5, "#563a4e");
    g.addColorStop(1, "#e9ccad");
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(265, 380, 135, 169, 0.48, 0, 7);
    c.fill();
    c.globalCompositeOperation = "destination-out";
    c.beginPath();
    c.ellipse(265, 380, 62, 100, 0.48, 0, 7);
    c.fill();
    c.globalCompositeOperation = "destination-over";
    c.fillStyle = "#c39791";
    c.fillRect(0, 0, 512, 640);
    c.globalCompositeOperation = "source-over";
  }
  if (kind === 2) {
    fill("#c6d37e");
    lines(c, "WAYS\nOF\nSEEING", 34, 122, 98, "#253d31", "sans-serif", 0.91);
    c.fillStyle = "#42694a";
    c.beginPath();
    c.moveTo(260, 405);
    c.lineTo(450, 545);
    c.lineTo(110, 545);
    c.fill();
    c.fillStyle = "#a6b86c";
    c.beginPath();
    c.moveTo(260, 405);
    c.lineTo(260, 545);
    c.lineTo(110, 545);
    c.fill();
  }
  if (kind === 3) {
    fill("#223886");
    for (let i = 0; i < 5; i++) {
      const x = 80 + i * 80,
        y = 120 + i * 70,
        g = c.createRadialGradient(x - 15, y - 20, 1, x, y, 95);
      g.addColorStop(0, "#e0ebdf");
      g.addColorStop(0.3, "#8eafcc");
      g.addColorStop(0.65, "#415ca8");
      g.addColorStop(1, "#172257");
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, 85, 0, 7);
      c.fill();
    }
    lines(c, "BETWEEN\nTHOUGHTS", 34, 490, 54, "#dce1e4", "sans-serif", 1);
    ink = "#e7e1d0";
  }
  if (kind === 4) {
    fill("#9d876f");
    const g = c.createLinearGradient(0, 160, 512, 530);
    g.addColorStop(0, "#b5a28b");
    g.addColorStop(0.5, "#e3ccb0");
    g.addColorStop(1, "#635e53");
    c.fillStyle = g;
    c.fillRect(0, 170, 512, 355);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = ["#847864", "#c6b094", "#948167", "#6c705d"][i];
      c.beginPath();
      c.moveTo(0, 525);
      for (let x = 0; x <= 512; x += 8)
        c.lineTo(x, 330 + i * 45 + Math.sin(x * 0.008 + i) * 45);
      c.lineTo(512, 525);
      c.fill();
    }
    lines(c, "Field\nstudies.", 35, 90, 78, "#eee4d0", "Georgia", 0.94);
    ink = "#f1e4cd";
  }
  if (kind === 5) {
    fill("#c1b5d5");
    c.strokeStyle = "#877697";
    c.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      c.beginPath();
      c.moveTo(32, 74 + i * 59);
      c.lineTo(480, 74 + i * 59);
      c.stroke();
    }
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.moveTo(32 + i * 64, 70);
      c.lineTo(32 + i * 64, 550);
      c.stroke();
    }
    c.fillStyle = "#56577b";
    c.beginPath();
    c.arc(256, 295, 138, 0, Math.PI * 1.5);
    c.lineTo(256, 295);
    c.fill();
    lines(c, "A NEW\nPERSPECTIVE", 35, 458, 48, "#2d3144", "sans-serif", 0.98);
  }
  if (kind === 6) {
    fill("#d78a54");
    lines(
      c,
      "BUILD\nSOMETHING\nTHAT\nMATTERS.",
      27,
      130,
      70,
      "#302f2a",
      "sans-serif",
      1.13,
    );
    c.fillStyle = "#e9c686";
    c.fillRect(320, 455, 165, 68);
    lines(c, "2025", 335, 502, 40, "#302f2a", "Georgia");
  }
  if (kind === 7) {
    fill("#24272a");
    c.strokeStyle = "#b6a367";
    c.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      c.beginPath();
      c.arc(260, 333, 50 + i * 6, -2.8, 0.45);
      c.stroke();
    }
    lines(c, "Thought\nspace.", 32, 124, 75, "#d8cb9a", "Georgia", 1);
    ink = "#ddd1a7";
  }
  if (kind === 8) {
    fill("#ceabb4");
    for (let i = 0; i < 20; i++) {
      c.strokeStyle = i % 2 ? "#c26652" : "#edc6b6";
      c.lineWidth = 20;
      c.beginPath();
      c.moveTo(-60, 220 + i * 23);
      c.bezierCurveTo(100, 440 + i * 7, 360, 80 + i * 8, 590, 200 + i * 23);
      c.stroke();
    }
    lines(c, "Small\nbeginnings.", 30, 104, 69, "#2f3c5e", "Georgia", 0.96);
  }
  if (kind === 9) {
    fill("#e5e5db");
    lines(
      c,
      "OBSERVE.\nCONNECT.\nREPEAT.",
      35,
      112,
      62,
      "#555f5c",
      "sans-serif",
      1.05,
    );
    for (let i = 0; i < 6; i++) {
      c.strokeStyle = "#ac9d76";
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(50 + i * 65, 340);
      c.lineTo(230, 530);
      c.lineTo(462 - i * 55, 340);
      c.stroke();
    }
    lines(c, "09", 363, 528, 92, "#555f5c", "Georgia");
  }
  if (kind === 10) {
    fill("#d9e3cf");
    lines(c, "MAKING\nIT COUNT.", 34, 110, 68, "#3e5c49", "sans-serif", 1);
    c.strokeStyle = "#9aaf91";
    for (let x = 35; x < 490; x += 63) {
      c.beginPath();
      c.moveTo(x, 242);
      c.lineTo(x, 535);
      c.stroke();
    }
    for (let y = 242; y < 550; y += 48) {
      c.beginPath();
      c.moveTo(35, y);
      c.lineTo(476, y);
      c.stroke();
    }
    for (let i = 0; i < 5; i++) {
      c.fillStyle = ["#abc17d", "#728b61", "#465e46"][i % 3];
      c.fillRect(60 + i * 80, 475 - i * 35, 44, 60 + i * 35);
    }
  }
  if (kind === 11) {
    fill("#c8b788");
    c.fillStyle = "#282d2a";
    c.fillRect(30, 62, 452, 470);
    lines(c, "THE OPEN\nCOLLECTION", 55, 130, 48, "#e4dbb9", "sans-serif", 1);
    for (let i = 0; i < 4; i++) {
      const x = 55 + (i % 2) * 207,
        y = 239 + Math.floor(i / 2) * 130;
      c.fillStyle = ["#c6aa8e", "#bfc99e", "#a4b6b7", "#bd9db2"][i];
      c.fillRect(x, y, 183, 110);
      c.fillStyle = "#3b4038";
      c.beginPath();
      c.arc(x + 90, y + 53, 30, 0, 7);
      c.fill();
    }
  }
  c.fillStyle = ink;
  c.font = "12px sans-serif";
  c.fillText(`SC / ${doc.type} / SAMPLE ARCHIVE`, 34, 34);
  c.fillStyle = background;
  c.fillRect(0, 562, 512, 78);
  c.fillStyle = ink;
  c.font = "19px sans-serif";
  wrap(c, doc.title, 34, 590, 445);
  c.globalAlpha = 0.7;
  c.font = "10px sans-serif";
  c.fillText(doc.date + "   ·   DEMO COVER", 34, 631);
  c.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(cvs);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
export function createCover(doc, index) {
  const identity = Array.from(doc.id).reduce(
    (h, c) => (h * 31 + c.charCodeAt(0)) >>> 0,
    0,
  );
  const texture = artwork(doc, identity % 10),
    group = new THREE.Group(),
    geo = new RoundedBoxGeometry(2.8, 3.5, 0.11, 2, 0.045),
    faceGeo = new THREE.PlaneGeometry(2.75, 3.44);
  const backMat = new THREE.MeshBasicMaterial({
      color: 0x46443b,
      transparent: true,
    }),
    faceMat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      toneMapped: false,
    });
  const back = new THREE.Mesh(geo, backMat);
  group.add(back);
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.position.z = 0.062;
  group.add(face);
  group.userData.pick = { doc: doc.id };
  return {
    group,
    materials: [backMat, faceMat],
    doc,
    dispose() {
      geo.dispose();
      faceGeo.dispose();
      backMat.dispose();
      faceMat.dispose();
      texture.dispose();
    },
  };
}
