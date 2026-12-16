import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
const palettes = {
  PDF: ["#a36f80", "#f3dfe5"],
  DOCX: ["#6f88ac", "#e1e9f3"],
  XLSX: ["#638f7e", "#dceee7"],
  PNG: ["#8b6fae", "#ede0f8"],
  PPTX: ["#ab865d", "#f0e1cb"],
  MD: ["#8d89a8", "#e7e5f0"],
  TXT: ["#688c8b", "#dcecec"],
  URL: ["#7879ab", "#e5e5f7"],
};
function wrap(ctx, text, x, y, width, lineHeight, maxLines = 3) {
  let line = "",
    row = 0;
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > width && line) {
      ctx.fillText(line, x, y + row * lineHeight);
      line = "";
      row++;
      if (row >= maxLines) return;
    }
    line += ch;
  }
  if (row < maxLines) ctx.fillText(line, x, y + row * lineHeight);
}
function cover(doc) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 704;
  const c = canvas.getContext("2d");
  const [ink, tint] = palettes[doc.type] || palettes.TXT;
  c.fillStyle = "#f1eee9";
  c.fillRect(0, 0, 512, 704);
  c.fillStyle = ink;
  c.fillRect(0, 0, 512, 8);
  c.fillStyle = "#655d6c";
  c.font = "14px sans-serif";
  c.fillText("SEMESTERCLEAN / PERSONAL ARCHIVE", 36, 43);
  c.fillStyle = ink;
  c.font = "bold 20px sans-serif";
  c.fillText(doc.type, 36, 89);
  c.fillStyle = "#342e42";
  c.font = "bold 29px sans-serif";
  wrap(c, doc.title.replace(/\.[^.]+$/, ""), 36, 143, 440, 39, 3);
  c.fillStyle = tint;
  c.fillRect(36, 276, 440, 262);
  if (doc.type === "XLSX") {
    c.strokeStyle = ink;
    c.lineWidth = 1;
    for (let x = 36; x <= 476; x += 88) {
      c.beginPath();
      c.moveTo(x, 276);
      c.lineTo(x, 538);
      c.stroke();
    }
    for (let y = 276; y <= 538; y += 44) {
      c.beginPath();
      c.moveTo(36, y);
      c.lineTo(476, y);
      c.stroke();
    }
    c.fillStyle = ink;
    for (let i = 0; i < 4; i++)
      c.fillRect(60 + i * 88, 466 - i * 32, 30, 72 + i * 32);
  } else if (doc.type === "PNG") {
    const gradient = c.createLinearGradient(50, 280, 440, 530);
    gradient.addColorStop(0, ink);
    gradient.addColorStop(1, "#d8b498");
    c.fillStyle = gradient;
    c.fillRect(36, 276, 440, 262);
    c.fillStyle = "#ece2dd";
    c.beginPath();
    c.arc(354, 344, 40, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#5b4b70";
    c.beginPath();
    c.moveTo(36, 538);
    c.lineTo(195, 340);
    c.lineTo(333, 538);
    c.fill();
  } else if (doc.type === "URL") {
    c.fillStyle = ink;
    c.fillRect(36, 276, 440, 34);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = "#f0ecf8";
      c.beginPath();
      c.arc(53 + i * 16, 293, 4, 0, 7);
      c.fill();
    }
    c.fillStyle = ink;
    c.font = "52px Georgia";
    c.fillText("↗", 218, 409);
    c.font = "15px sans-serif";
    c.fillText("LINKED THOUGHTS", 162, 463);
  } else if (["MD", "TXT"].includes(doc.type)) {
    c.strokeStyle = ink;
    c.globalAlpha = 0.25;
    for (let y = 310; y < 525; y += 35) {
      c.beginPath();
      c.moveTo(58, y);
      c.lineTo(455, y);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.fillStyle = ink;
    c.font = "italic 38px Georgia";
    c.fillText("A thought", 76, 374);
    c.fillText("to remember.", 76, 431);
  } else {
    c.fillStyle = ink;
    c.globalAlpha = 0.8;
    for (let i = 0; i < 5; i++)
      c.fillRect(64, 310 + i * 37, i === 4 ? 205 : 378 - (i % 2) * 64, 8);
    c.globalAlpha = 1;
    if (doc.type === "PPTX") {
      c.strokeStyle = ink;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(391, 472, 38, 0, Math.PI * 1.65);
      c.stroke();
    }
  }
  c.fillStyle = "#665e6d";
  c.font = "16px sans-serif";
  wrap(c, doc.text[0] || "링크 정보만 확보한 기록", 36, 581, 440, 25, 2);
  c.fillStyle = ink;
  c.fillRect(36, 662, 24, 2);
  c.font = "13px sans-serif";
  c.fillText(doc.date, 36, 685);
  c.fillText("DEMO", 425, 685);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return { texture, ink };
}
export function createDocument(doc, index, collection) {
  const { texture, ink } = cover(doc),
    group = new THREE.Group(),
    geometries = [],
    materials = [];
  const binding = new THREE.MeshStandardMaterial({
    color: ink,
    roughness: 0.42,
    metalness: 0.35,
    transparent: true,
  });
  const paper = new THREE.MeshStandardMaterial({
    color: 0xe3ddd8,
    roughness: 0.8,
    transparent: true,
  });
  const face = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
    transparent: true,
  });
  materials.push(binding, paper, face);
  const bindGeo = new RoundedBoxGeometry(2.1, 2.86, 0.11, 3, 0.07);
  geometries.push(bindGeo);
  const back = new THREE.Mesh(bindGeo, binding);
  back.position.z = -0.07;
  back.castShadow = true;
  group.add(back);
  const blockGeo = new RoundedBoxGeometry(2.02, 2.78, 0.15, 2, 0.035);
  geometries.push(blockGeo);
  const block = new THREE.Mesh(blockGeo, paper);
  block.castShadow = true;
  group.add(block);
  const faceGeo = new THREE.PlaneGeometry(1.97, 2.71);
  geometries.push(faceGeo);
  const front = new THREE.Mesh(faceGeo, face);
  front.position.z = 0.09;
  group.add(front);
  const spineGeo = new RoundedBoxGeometry(0.055, 2.78, 0.19, 2, 0.025);
  geometries.push(spineGeo);
  const spine = new THREE.Mesh(spineGeo, binding);
  spine.position.set(-1.015, 0, 0);
  group.add(spine);
  const el = document.createElement("div");
  el.className = "doc-label";
  el.textContent = doc.title;
  el.title = doc.title;
  const label = new CSS2DObject(el);
  return {
    group,
    label,
    materials,
    dispose() {
      texture.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
