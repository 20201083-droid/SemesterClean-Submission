import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  CSS2DRenderer,
  CSS2DObject,
} from "three/addons/renderers/CSS2DRenderer.js";

export function mountMap(
  host,
  docs,
  categories,
  onSelect,
  reduced,
  highlight = false,
) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    host.innerHTML =
      '<div class="webgl-error">이 환경에서는 WebGL을 사용할 수 없습니다. 아래 자료 선택 목록에서 모든 문서를 열 수 있습니다.</div>';
    return () => {};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  camera.position.set(0, 11, 26);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reduced;
  controls.minDistance = 5;
  controls.maxDistance = 55;
  controls.target.set(0, 0, 0);
  controls.autoRotate = false;
  const labels = new CSS2DRenderer();
  labels.domElement.style.cssText =
    "position:absolute;inset:0;pointer-events:none;";
  host.appendChild(labels.domElement);
  scene.add(new THREE.AmbientLight(0xaebfec, 2.5));
  const light = new THREE.PointLight(0xffffff, 100, 60);
  light.position.set(5, 15, 12);
  scene.add(light);
  const nodes = [],
    catNodes = [],
    positions = new Map(),
    materials = [],
    geometries = [],
    history = [];
  function material(opts) {
    const m = new THREE.MeshStandardMaterial(opts);
    materials.push(m);
    return m;
  }
  function sphere(size, mat, pos) {
    const geo = new THREE.SphereGeometry(size, 24, 16);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    scene.add(mesh);
    return mesh;
  }
  function label(text, pos, cls) {
    const el = document.createElement("div");
    el.textContent = text;
    el.className = cls;
    const obj = new CSS2DObject(el);
    obj.position.copy(pos);
    scene.add(obj);
    return obj;
  }
  function line(a, b, color, opacity) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    geometries.push(g);
    const m = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
    });
    materials.push(m);
    scene.add(new THREE.Line(g, m));
  }
  const centers = [
    [-7, 1, -3],
    [3, 3, -4],
    [7, -1, 3],
    [-5, -3, 5],
    [1, -4, -3],
    [0, 3, 5],
  ];
  const visibleCats = categories.filter((c) =>
    docs.some((d) => d.cat === c.id),
  );
  visibleCats.forEach((c) => {
    const idx = categories.indexOf(c),
      center = new THREE.Vector3(...centers[idx]);
    const node = sphere(
      0.49,
      material({
        color: c.color,
        emissive: c.color,
        emissiveIntensity: 0.4,
        roughness: 0.4,
      }),
      center,
    );
    node.userData = { category: c.id };
    catNodes.push(node);
    label(
      c.id,
      center.clone().add(new THREE.Vector3(0, 1, 0)),
      "map-category-label",
    );
    const group = docs.filter((d) => d.cat === c.id);
    group.forEach((d, j) => {
      const angle = j * 2.399 + idx,
        dist = 2.1 + (j % 3) * 0.7;
      const pos = center
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(angle) * dist,
            Math.sin(angle * 1.7) * 1.7,
            Math.sin(angle) * dist,
          ),
        );
      positions.set(d.id, pos);
      const mesh = sphere(
        0.22,
        material({
          color: highlight ? 0xffd88c : c.color,
          emissive: highlight ? 0xffd88c : c.color,
          emissiveIntensity: highlight ? 0.8 : 0.45,
          metalness: 0.1,
          roughness: 0.45,
        }),
        pos,
      );
      mesh.userData = { doc: d };
      nodes.push(mesh);
      line(center, pos, c.color, 0.26);
      label(
        d.title.length > 17 ? d.title.slice(0, 16) + "…" : d.title,
        pos.clone().add(new THREE.Vector3(0, 0.5, 0)),
        "map-node-label",
      );
    });
  });
  docs.forEach((d, i) =>
    docs.slice(i + 1).forEach((other) => {
      if (
        d.tags.some((t) => other.tags.includes(t)) &&
        positions.has(d.id) &&
        positions.has(other.id)
      )
        line(positions.get(d.id), positions.get(other.id), 0x93a5d7, 0.14);
    }),
  );
  // A sparse deterministic star field provides spatial depth without remote assets.
  const starPos = [];
  for (let i = 0; i < 200; i++)
    starPos.push(
      Math.sin(i * 31.4) * 35,
      Math.cos(i * 7.1) * 22,
      Math.sin(i * 12.7) * 30,
    );
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(starPos, 3),
  );
  geometries.push(starsGeo);
  const starMat = new THREE.PointsMaterial({
    color: 0xa2b6ed,
    size: 0.035,
    transparent: true,
    opacity: 0.5,
  });
  materials.push(starMat);
  scene.add(new THREE.Points(starsGeo, starMat));
  const ray = new THREE.Raycaster(),
    pointer = new THREE.Vector2();
  let down = null,
    selected = null,
    frame,
    dead = false;
  function remember() {
    history.push({
      pos: camera.position.clone(),
      target: controls.target.clone(),
    });
    if (history.length > 30) history.shift();
  }
  function focus(pos) {
    remember();
    controls.target.copy(pos);
    camera.position.copy(pos.clone().add(new THREE.Vector3(0, 5, 11)));
    controls.update();
  }
  function select(mesh) {
    if (selected) selected.scale.setScalar(1);
    selected = mesh;
    selected.scale.setScalar(1.6);
    onSelect(mesh.userData.doc);
  }
  const onDown = (e) => {
    down = [e.clientX, e.clientY];
  };
  const onUp = (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6)
      return;
    const rect = host.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      (-(e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects([...nodes, ...catNodes])[0];
    if (hit) {
      if (hit.object.userData.doc) select(hit.object);
      else focus(hit.object.position);
    }
    down = null;
  };
  const onCommand = (e) => {
    const { action, id } = e.detail;
    if (action === "focus") {
      const n = nodes.find((n) => n.userData.doc.id === id);
      if (n) {
        select(n);
        focus(n.position);
      }
    }
    if (action === "zoom-in" || action === "zoom-out") {
      remember();
      camera.position
        .sub(controls.target)
        .multiplyScalar(action === "zoom-in" ? 0.8 : 1.25)
        .add(controls.target);
      controls.update();
    }
    if (action === "map-back") {
      const prev = history.pop();
      if (prev) {
        camera.position.copy(prev.pos);
        controls.target.copy(prev.target);
        controls.update();
      }
    }
    if (action === "auto-rotate") controls.autoRotate = !controls.autoRotate;
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);
  host.addEventListener("map-command", onCommand);
  const lost = (e) => {
    e.preventDefault();
    controls.autoRotate = false;
    const message = document.createElement("p");
    message.className = "webgl-error";
    message.textContent =
      "3D 화면 연결이 중단되었습니다. 전체 보기로 다시 열거나 아래 목록을 이용하세요.";
    host.appendChild(message);
  };
  renderer.domElement.addEventListener("webglcontextlost", lost);
  const resize = new ResizeObserver(() => {
    const w = host.clientWidth,
      h = host.clientHeight;
    renderer.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  resize.observe(host);
  function animate() {
    if (dead) return;
    frame = requestAnimationFrame(animate);
    if (document.hidden) return;
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  }
  animate();
  return () => {
    dead = true;
    cancelAnimationFrame(frame);
    resize.disconnect();
    controls.dispose();
    host.removeEventListener("map-command", onCommand);
    renderer.domElement.removeEventListener("pointerdown", onDown);
    renderer.domElement.removeEventListener("pointerup", onUp);
    renderer.domElement.removeEventListener("webglcontextlost", lost);
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    renderer.dispose();
    host.replaceChildren();
  };
}
