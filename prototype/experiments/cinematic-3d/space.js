import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  CSS2DRenderer,
  CSS2DObject,
} from "three/addons/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { categoryArtifact } from "./objects.js";
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const centers = [
  V(-6.6, 2, -1.3),
  V(0, 2.6, -5),
  V(6.6, 1.8, -1),
  V(-6.7, -2.7, 0.5),
  V(0, -3.4, 3),
  V(6.8, -2.8, 0.4),
];
const quat = (e) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...e));
export function createSpace(host, collections, callbacks, reduced = false) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
  } catch {
    queueMicrotask(callbacks.onFailure);
    return {
      navigate: async () => {},
      finish() {},
      setReduced() {},
      setQuality() {},
      metrics: () => ({ webgl: false, renderedDocuments: 0 }),
      dispose() {},
    };
  }
  renderer.setPixelRatio(0.8);
  renderer.setClearColor(0x11121c, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x141320, 0.012);
  const pmrem = new THREE.PMREMGenerator(renderer),
    room = new RoomEnvironment(),
    environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 160);
  camera.position.set(0, 1.4, 19);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 7;
  controls.maxDistance = 35;
  controls.minPolarAngle = 0.65;
  controls.maxPolarAngle = 1.95;
  controls.enabled = false;
  const css = new CSS2DRenderer();
  css.domElement.style.cssText =
    "position:absolute;inset:0;pointer-events:none;overflow:hidden;";
  host.append(css.domElement);
  scene.add(new THREE.HemisphereLight(0xd7ceff, 0x171222, 0.9));
  const key = new THREE.DirectionalLight(0xf4e9ff, 2.3);
  key.position.set(-4, 9, 8);
  scene.add(key);
  const rim = new THREE.PointLight(0xb8a0ff, 110, 45);
  rim.position.set(5, 4, -3);
  scene.add(rim);
  const warm = new THREE.PointLight(0xe8c8a2, 80, 35);
  warm.position.set(-7, -1, 4);
  scene.add(warm);
  const floorG = new THREE.PlaneGeometry(160, 160),
    floorM = new THREE.MeshStandardMaterial({
      color: 0x12111c,
      roughness: 0.42,
      metalness: 0.35,
      transparent: true,
      opacity: 0.1,
    });
  const floor = new THREE.Mesh(floorG, floorM);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -6.3;
  floor.receiveShadow = true;
  scene.add(floor);
  const shadowLight = new THREE.SpotLight(0xcfc0ff, 160, 45, 0.55, 0.9, 1.4);
  shadowLight.position.set(0, 12, 6);
  shadowLight.castShadow = true;
  shadowLight.shadow.mapSize.set(1024, 1024);
  shadowLight.shadow.bias = -0.001;
  scene.add(shadowLight);
  const particleGeo = new THREE.BufferGeometry(),
    points = [];
  for (let i = 0; i < 160; i++)
    points.push(
      Math.sin(i * 11.3) * 30,
      Math.cos(i * 4.7) * 16,
      Math.sin(i * 8.2) * 25 - 9,
    );
  particleGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points, 3),
  );
  const particleMat = new THREE.PointsMaterial({
    size: 0.023,
    color: 0xb5a9ce,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  scene.add(new THREE.Points(particleGeo, particleMat));
  const artifacts = collections.map((c, i) => {
    const a = categoryArtifact(c, i);
    scene.add(a.group);
    const el = document.createElement("button");
    el.className = "world-label";
    el.dataset.category = c.id;
    el.style.pointerEvents = "auto";
    const title = document.createElement("span");
    title.textContent = c.name;
    const count = document.createElement("small");
    el.append(title, count);
    const label = new CSS2DObject(el);
    scene.add(label);
    return { ...a, label, count, index: i };
  });
  let phase = "intro",
    active = null,
    focusId = null,
    quality = "low",
    disposed = false,
    animation = null,
    lastRender = 0,
    frame,
    documentObjects = [],
    documentKey = "",
    lastConfig = {},
    intervals = [],
    documentBuilder = null;
  const raycaster = new THREE.Raycaster(),
    pointer = new THREE.Vector2();
  let down = null;
  function artifactPose(i, p, cat) {
    const a = (i * Math.PI) / 3;
    if (p === "intro")
      return {
        position: V(
          3.2 + Math.cos(a) * 0.95,
          Math.sin(a) * 0.82,
          Math.sin(a) * 0.75,
        ),
        quaternion: quat([0.18 + i * 0.13, a + 0.4, 0.32]),
        scale: V(1.35, 1.35, 1.35),
        opacity: 1,
      };
    if (p === "overview")
      return {
        position: centers[i].clone(),
        quaternion: quat([0.12, (i - 2) * 0.2, -0.16]),
        scale: V(0.73, 0.73, 0.73),
        opacity: 1,
      };
    const selected = collections[i].id === cat,
      n = selected ? 1.6 : 0.65;
    return {
      position: centers[i].clone().add(V(0, 0, selected ? -6 : 0)),
      quaternion: quat([0.25, (i - 2) * 0.2, -0.2]),
      scale: V(n, n, n),
      opacity: selected ? 0.055 : 0,
    };
  }
  function move(object, to, items, materials = []) {
    items.push({
      object,
      from: {
        position: object.position.clone(),
        quaternion: object.quaternion.clone(),
        scale: object.scale.clone(),
      },
      to,
      materials,
      fromOpacity: materials[0]?.opacity ?? 1,
    });
  }
  function clearDocuments() {
    for (const d of documentObjects) {
      scene.remove(d.group, d.label);
      d.label.element.remove();
      d.dispose();
    }
    documentObjects = [];
  }
  function createGallery(config) {
    const id = config.documents?.map((d) => d.id).join("|") || "";
    if (id === documentKey) return;
    clearDocuments();
    documentKey = id;
    if (!documentBuilder) return;
    const center =
      centers[collections.findIndex((c) => c.id === config.collection?.id)];
    documentObjects = (config.documents || []).map((doc, i) => {
      const d = documentBuilder(doc, i, config.collection);
      d.group.position.copy(center);
      d.group.scale.setScalar(0.04);
      scene.add(d.group, d.label);
      d.group.userData.pick = { document: doc.id };
      return { ...d, doc, index: i };
    });
  }
  function navigate(config) {
    if (disposed) return Promise.resolve();
    if (animation) return Promise.resolve(false);
    const previousPhase = phase;
    lastConfig = config;
    const p = config.phase,
      cat = config.collection?.id,
      index = collections.findIndex((c) => c.id === cat),
      center = index >= 0 ? centers[index] : V();
    if (["gallery", "focus"].includes(p)) createGallery(config);
    const items = [];
    artifacts.forEach((a, i) => {
      a.count.textContent = `${config.counts?.[i] ?? 0}개 자료`;
      a.label.element.setAttribute(
        "aria-label",
        `${collections[i].name} 공간으로 이동`,
      );
      a.group.visible = true;
      move(a.group, artifactPose(i, p, cat), items, a.materials);
      a.label.visible = false;
    });
    if (!["gallery", "focus"].includes(p)) {
      documentKey = "";
      clearDocuments();
    }
    const target = center.clone().add(V(1.05, -0.1, 0));
    let cameraEnd = target.clone().add(V(0, 0.65, 13.4)),
      lookEnd = target;
    if (p === "intro") {
      cameraEnd = V(0, 1.4, 19);
      lookEnd = V();
    }
    if (p === "overview") {
      cameraEnd = V(0, 2.4, 24);
      lookEnd = V();
    }
    if (p === "focus") cameraEnd = target.clone().add(V(0, 0.45, 11.8));
    documentObjects.forEach((d) => {
      const selected = d.doc.id === config.focus?.id && p === "focus",
        grid = V(
          ((d.index % 3) - 1) * 2.9,
          1.7 - Math.floor(d.index / 3) * 3.5,
          -(((d.index % 3) - 1) ** 2) * 1.0,
        ),
        n = selected ? 1.12 : p === "focus" ? 0.63 : 0.82;
      const pos = selected
        ? center.clone().add(V(-1.6, -0.1, 3))
        : center
            .clone()
            .add(grid)
            .add(V(0, 0, p === "focus" ? -1.7 : 0));
      move(
        d.group,
        {
          position: pos,
          quaternion: quat(
            selected
              ? [0, 0.06, -0.025]
              : [
                  0.02,
                  ((d.index % 3) - 1) * -0.08,
                  (d.index % 2 ? 1 : -1) * 0.025,
                ],
          ),
          scale: V(n, n, n),
          opacity: p === "focus" && !selected ? 0.28 : 1,
        },
        items,
        d.materials,
      );
      items.at(-1).delay = p === "gallery" ? d.index * 0.065 : 0;
      d.label.visible = false;
    });
    const startCamera = camera.position.clone(),
      startLook = controls.target.clone();
    controls.enabled = false;
    callbacks.onHover(null);
    phase = p;
    active = cat;
    focusId = config.focus?.id;
    return new Promise((resolve) => {
      const duration = reduced
        ? 0
        : p === "overview"
          ? 1550
          : p === "intro"
            ? 1350
            : p === "focus"
              ? 1000
              : 1700;
      animation = {
        items,
        startCamera,
        startLook,
        cameraEnd,
        lookEnd,
        start: performance.now(),
        duration,
        resolve,
        arc: p === "gallery" && previousPhase !== "focus" ? 1.4 : 0.55,
      };
      if (duration === 0) step(1);
    });
  }
  function step(t) {
    if (!animation) return;
    const a = animation,
      k = ease(t),
      arch = Math.sin(Math.PI * k);
    camera.position.lerpVectors(a.startCamera, a.cameraEnd, k);
    camera.position.y += arch * a.arc;
    camera.position.z += arch * a.arc * 0.35;
    controls.target.lerpVectors(a.startLook, a.lookEnd, k);
    camera.lookAt(controls.target);
    for (const i of a.items) {
      const local = ease(
        Math.max(0, Math.min(1, (t - (i.delay || 0)) / (1 - (i.delay || 0)))),
      );
      i.object.position.lerpVectors(i.from.position, i.to.position, local);
      i.object.position.y += Math.sin(local * Math.PI) * 0.4;
      i.object.quaternion.slerpQuaternions(
        i.from.quaternion,
        i.to.quaternion,
        k,
      );
      i.object.scale.lerpVectors(i.from.scale, i.to.scale, local);
      i.materials.forEach((m, j) => {
        const base = m.userData.baseOpacity ?? 1;
        m.opacity =
          THREE.MathUtils.lerp(i.fromOpacity, i.to.opacity ?? 1, local) * base;
      });
    }
    if (t >= 1) {
      animation = null;
      a.items.forEach((i) => {
        i.object.visible = (i.to.opacity ?? 1) > 0;
      });
      controls.enabled = true;
      controls.update();
      a.resolve(true);
    }
  }
  function finish() {
    if (!animation) return;
    const a = animation;
    a.startCamera = camera.position.clone();
    a.startLook = controls.target.clone();
    a.items.forEach((i) => {
      i.from = {
        position: i.object.position.clone(),
        quaternion: i.object.quaternion.clone(),
        scale: i.object.scale.clone(),
      };
      i.fromOpacity = i.materials[0]?.opacity ?? 1;
    });
    a.start = performance.now();
    a.duration = reduced ? 0 : 180;
    a.arc = 0;
    if (reduced) step(1);
  }
  function syncLabels() {
    const boxes = [],
      rect = host.getBoundingClientRect();
    artifacts.forEach((a) => {
      a.label.visible = !animation && phase === "overview";
      a.label.position.copy(a.group.position).add(V(0, -1.85, 0));
    });
    documentObjects.forEach((d) => {
      d.label.visible = !animation && phase === "gallery";
      d.label.position.copy(d.group.position).add(V(0, -1.45, 0));
    });
    css.render(scene, camera);
    for (const label of [
      ...artifacts.map((a) => a.label),
      ...documentObjects.map((d) => d.label),
    ]) {
      if (!label.visible) continue;
      const el = label.element,
        r = el.getBoundingClientRect(),
        overlaps = boxes.some(
          (b) =>
            !(
              r.right + 8 < b.left ||
              r.left - 8 > b.right ||
              r.bottom + 5 < b.top ||
              r.top - 5 > b.bottom
            ),
        ),
        panel =
          phase === "gallery" &&
          r.right > rect.right - 310 &&
          r.top < rect.bottom - 95,
        clipped =
          r.left < rect.left + 15 ||
          r.right > rect.right - 15 ||
          r.top < rect.top + 110 ||
          r.bottom > rect.bottom - 65;
      el.style.visibility = overlaps || panel || clipped ? "hidden" : "visible";
      if (el.style.visibility === "visible") boxes.push(r);
    }
  }
  function pick(e) {
    const rect = host.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      (-(e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const candidates =
      phase === "overview"
        ? artifacts.map((a) => a.group)
        : ["gallery", "focus"].includes(phase)
          ? documentObjects.map((d) => d.group)
          : [];
    const hits = raycaster.intersectObjects(candidates, true);
    let root = hits[0]?.object;
    while (root && !root.userData.pick) root = root.parent;
    return root?.userData.pick;
  }
  const onDown = (e) => {
      down = [e.clientX, e.clientY];
    },
    onUp = (e) => {
      if (
        animation ||
        !down ||
        Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6
      )
        return;
      const hit = pick(e);
      if (hit?.category) callbacks.onCategory(hit.category);
      if (hit?.document) callbacks.onDocument(hit.document);
      down = null;
    };
  const onMove = (e) => {
      if (animation) return;
      const hit = pick(e);
      renderer.domElement.style.cursor = hit
        ? "pointer"
        : phase === "intro"
          ? "default"
          : "grab";
      const c = collections.find((c) => c.id === hit?.category),
        d = documentObjects.find((d) => d.doc.id === hit?.document)?.doc,
        rect = host.getBoundingClientRect();
      callbacks.onHover(
        c
          ? `${c.name} · ${lastConfig.counts?.[collections.indexOf(c)] ?? 0}개 자료`
          : d?.title,
        e.clientX - rect.left + 15,
        e.clientY - rect.top - 28,
      );
    },
    leave = () => callbacks.onHover(null);
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", leave);
  const lost = (e) => {
    e.preventDefault();
    finish();
    callbacks.onFailure();
  };
  renderer.domElement.addEventListener("webglcontextlost", lost);
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    renderer.setSize(w, h);
    css.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function animate(now) {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    if (
      document.hidden ||
      now - lastRender < (quality === "low" ? 1000 / 30 : 1000 / 60)
    )
      return;
    if (lastRender) intervals.push(now - lastRender);
    if (intervals.length > 90) intervals.shift();
    lastRender = now;
    if (animation)
      step(
        Math.min(1, (now - animation.start) / Math.max(animation.duration, 1)),
      );
    else {
      controls.enabled = phase !== "intro";
      if (phase === "intro" && !reduced)
        artifacts.forEach((a, i) => {
          a.group.quaternion
            .copy(artifactPose(i, "intro").quaternion)
            .multiply(
              new THREE.Quaternion().setFromAxisAngle(
                V(0, 1, 0),
                Math.sin(now * 0.00025) * 0.09,
              ),
            );
        });
      controls.update();
    }
    renderer.render(scene, camera);
    syncLabels();
  }
  frame = requestAnimationFrame(animate);
  return {
    navigate,
    finish,
    setReduced(v) {
      reduced = v;
      controls.enableDamping = !v;
    },
    setQuality(value) {
      quality = value;
      renderer.setPixelRatio(
        value === "high" ? Math.min(devicePixelRatio, 1.5) : 0.8,
      );
      renderer.shadowMap.enabled = value === "high";
      artifacts.forEach((a) => a.setQuality(value === "high"));
      resize();
    },
    setDocumentBuilder(builder) {
      documentBuilder = builder;
      documentKey = "";
    },
    metrics() {
      const sorted = [...intervals].sort((a, b) => a - b);
      return {
        webgl: true,
        phase,
        active,
        focusId,
        busy: Boolean(animation),
        camera: camera.position.toArray(),
        target: controls.target.toArray(),
        renderedDocuments: documentObjects.length,
        residentCategories: 6,
        renderedCategories: artifacts.filter((a) => a.group.visible).length,
        drawCalls: renderer.info.render.calls,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        approxFPS: sorted.length
          ? Math.round(1000 / sorted[Math.floor(sorted.length / 2)])
          : 0,
        quality,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      if (animation) {
        animation.resolve(false);
        animation = null;
      }
      observer.disconnect();
      controls.dispose();
      clearDocuments();
      artifacts.forEach((a) => {
        a.dispose();
        a.label.element.remove();
      });
      environment.dispose();
      floorG.dispose();
      floorM.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      shadowLight.shadow.map?.dispose();
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
