import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  CSS2DRenderer,
  CSS2DObject,
} from "three/addons/renderers/CSS2DRenderer.js";
import { buildSculpture } from "./sculpture.js";
import { createCover } from "./covers.js";
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  q = (x = 0, y = 0, z = 0) =>
    new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const gateways = [
  v(-7.2, 2.8, -2),
  v(0, 3, -4.5),
  v(7.2, 2.5, -1.7),
  v(-7, -2.8, -0.2),
  v(0, -3.4, 1),
  v(7.3, -2.6, -0.3),
];
export function createWorld(host, collections, callbacks, reduced = false) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch {
    queueMicrotask(callbacks.onFailure);
    return {
      navigate: async () => {},
      finish() {},
      setQuality() {},
      setReduced() {},
      resetView() {},
      metrics: () => ({ webgl: false, covers: 0 }),
      dispose() {},
    };
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  renderer.setClearColor(0x191a1d, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.append(renderer.domElement);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(44, 1, 0.1, 170);
  camera.position.set(0, 0, 14.5);
  const target = v();
  camera.lookAt(target);
  const room = new RoomEnvironment(),
    pmrem = new THREE.PMREMGenerator(renderer),
    env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xfbeacb, 0x111018, 0.3));
  const key = new THREE.DirectionalLight(0xffdf9b, 3.3);
  key.position.set(-4, 6, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xfff1d9, 1.8);
  rim.position.set(5, 0, -3);
  scene.add(rim);
  const css = new CSS2DRenderer();
  css.domElement.style.cssText =
    "position:absolute;inset:0;pointer-events:none;overflow:hidden;";
  host.append(css.domElement);
  const sculpture = buildSculpture(),
    gold = new THREE.Color(0xc9983c);
  sculpture.patches.forEach((p, i) => {
    scene.add(p.group);
    const el = document.createElement("button");
    el.className = "world-label";
    el.dataset.collection = collections[i].id;
    el.style.pointerEvents = "auto";
    el.innerHTML = `${collections[i].name}<small></small>`;
    p.label = new CSS2DObject(el);
    scene.add(p.label);
  });
  let phase = "intro",
    scope = null,
    focus = null,
    anchor = v(0, 0, -10),
    covers = [],
    coverKey = "",
    animation = null,
    frame,
    lastRender = 0,
    quality = "balanced",
    dead = false,
    pan = 0,
    panTarget = 0,
    vertical = 0,
    verticalTarget = 0,
    config = {},
    lastNow = performance.now(),
    times = [],
    hover = null;
  const pointer = new THREE.Vector2(),
    ray = new THREE.Raycaster();
  let down = null,
    moved = false;
  const introQuaternion = (t) =>
    q(
      0.12,
      Math.sin(t * 0.00014) * 0.25 - 0.35 + pointer.x * 0.06,
      -0.1 + pointer.y * 0.025,
    );
  function heroPose(p, orientation) {
    return {
      position: p.center
        .clone()
        .applyQuaternion(orientation)
        .add(v(0, 0.25, 0)),
      quaternion: orientation.clone(),
      scale: v(1, 1, 1),
      opacity: 1,
    };
  }
  function categoryPose(i) {
    return {
      position: gateways[i].clone(),
      quaternion: q(0.12, i * 0.63 - 0.4, i % 2 ? 0.24 : -0.22),
      scale: v(1.05, 1.05, 1.05),
      opacity: 1,
    };
  }
  function coverPose(index, p = pan) {
    const cols = covers.length <= 12 ? Math.min(covers.length, 5) : 8,
      row = Math.floor(index / cols),
      rowCount = Math.min(cols, covers.length - row * cols),
      rows = Math.ceil(covers.length / cols),
      angle = ((index % cols) - (rowCount - 1) / 2) * 0.185 + p;
    return {
      position: anchor
        .clone()
        .add(
          v(
            Math.sin(angle) * 18.5,
            (rows - 1) * 1.825 - row * 3.65,
            -Math.cos(angle) * 18.5,
          ),
        ),
      quaternion: q(0, -angle, ((index % 5) - 2) * 0.008),
      scale: v(0.84, 0.84, 0.84),
      opacity: 1,
    };
  }
  function clearCovers() {
    covers.forEach((c) => {
      scene.remove(c.group, c.label);
      c.label.element.remove();
      c.dispose();
    });
    covers = [];
  }
  function createGallery(documents) {
    const k = documents.map((d) => d.id).join("|");
    if (k === coverKey) return;
    clearCovers();
    coverKey = k;
    covers = documents.map((doc, i) => {
      const c = createCover(doc, i);
      c.index = i;
      const el = document.createElement("div");
      el.className = "cover-label";
      el.textContent = doc.title;
      el.title = doc.title;
      c.label = new CSS2DObject(el);
      scene.add(c.group, c.label);
      c.group.position.set(Math.sin(i) * 0.8, Math.cos(i) * 0.8, -1);
      c.group.scale.setScalar(0.025);
      c.materials.forEach((m) => (m.opacity = 0));
      return c;
    });
  }
  function move(group, to, materials, delay = 0) {
    return {
      group,
      to,
      materials,
      delay,
      from: {
        position: group.position.clone(),
        quaternion: group.quaternion.clone(),
        scale: group.scale.clone(),
        opacity: materials[0]?.opacity ?? 1,
      },
    };
  }
  function navigate(next) {
    if (animation) return Promise.resolve(false);
    const prior = phase,
      scopeChanged = (next.collection?.id || null) !== scope;
    phase = next.phase;
    scope = next.collection?.id || null;
    focus = next.focus?.id || null;
    config = next;
    if (
      scopeChanged ||
      !["gallery", "focus"].includes(prior) ||
      !["gallery", "focus"].includes(phase)
    ) {
      pan = panTarget = 0;
      vertical = verticalTarget = 0;
    }
    const selectedIndex = collections.findIndex((c) => c.id === scope);
    anchor =
      selectedIndex >= 0
        ? gateways[selectedIndex].clone().add(v(0, 0, -10))
        : v(0, 0, -10);
    if (["gallery", "focus"].includes(phase))
      createGallery(next.documents || []);
    else {
      clearCovers();
      coverKey = "";
    }
    const orientation = introQuaternion(performance.now()),
      items = [];
    sculpture.patches.forEach((p, i) => {
      p.group.visible = true;
      let pose;
      if (phase === "intro") pose = heroPose(p, orientation);
      else if (phase === "overview") pose = categoryPose(i);
      else {
        pose = categoryPose(i);
        pose.position.add(v(((i % 3) - 1) * 8, Math.floor(i / 3) * 6 - 3, -12));
        pose.opacity = 0;
        pose.scale.setScalar(0.6);
      }
      items.push(move(p.group, pose, [p.material]));
      p.label.element.querySelector("small").textContent =
        `${next.counts?.[i] ?? 0}개 자료`;
      p.label.visible = false;
    });
    covers.forEach((c) => {
      let pose = coverPose(c.index);
      if (phase === "focus") {
        if (c.doc.id === focus)
          pose = {
            position: anchor.clone().add(v(-1.4, 0.1, -8.0)),
            quaternion: q(0.015, 0.06, -0.025),
            scale:
              host.clientWidth < 650 ? v(0.6, 0.6, 0.6) : v(0.98, 0.98, 0.98),
            opacity: 1,
          };
        else {
          pose.position.z -= 1.5;
          pose.opacity = 0.2;
        }
      }
      items.push(
        move(
          c.group,
          pose,
          c.materials,
          phase === "gallery" ? c.index * 0.008 : 0,
        ),
      );
      c.label.visible = false;
    });
    let endCamera, endTarget;
    if (phase === "intro") {
      endCamera = v(0, 0, 14.5);
      endTarget = v();
    } else if (phase === "overview") {
      endCamera = v(0, 1.1, 24);
      endTarget = v();
    } else {
      endCamera = anchor
        .clone()
        .add(v(0, vertical, phase === "focus" ? -1.5 : 0.15));
      endTarget = anchor
        .clone()
        .add(v(phase === "focus" ? -0.1 : 0, vertical * 0.3, -12));
    }
    callbacks.onHover(null);
    hover = null;
    return new Promise((resolve) => {
      animation = {
        items,
        fromCamera: camera.position.clone(),
        fromTarget: target.clone(),
        endCamera,
        endTarget,
        start: performance.now(),
        duration:
          next.initial || reduced
            ? 0
            : phase === "focus"
              ? 1050
              : phase === "intro"
                ? 1500
                : phase === "overview"
                  ? 1700
                  : prior === "gallery"
                    ? 850
                    : 2350,
        resolve,
        arc: phase === "gallery" && prior !== "focus" ? 1.5 : 0.25,
      };
      if (!animation.duration) step(1);
    });
  }
  function step(t) {
    if (!animation) return;
    const a = animation,
      k = ease(t);
    camera.position.lerpVectors(a.fromCamera, a.endCamera, k);
    camera.position.y += Math.sin(k * Math.PI) * a.arc;
    target.lerpVectors(a.fromTarget, a.endTarget, k);
    camera.lookAt(target);
    a.items.forEach((i) => {
      const local = ease(
        THREE.MathUtils.clamp((t - i.delay) / (1 - i.delay), 0, 1),
      );
      i.group.position.lerpVectors(i.from.position, i.to.position, local);
      i.group.quaternion.slerpQuaternions(
        i.from.quaternion,
        i.to.quaternion,
        local,
      );
      i.group.scale.lerpVectors(i.from.scale, i.to.scale, local);
      i.materials.forEach(
        (m) =>
          (m.opacity = THREE.MathUtils.lerp(
            i.from.opacity,
            i.to.opacity,
            local,
          )),
      );
    });
    if (t >= 1) {
      a.items.forEach((i) => (i.group.visible = i.to.opacity > 0));
      animation = null;
      a.resolve(true);
    }
  }
  function finish() {
    if (!animation) return;
    const a = animation;
    a.fromCamera.copy(camera.position);
    a.fromTarget.copy(target);
    a.items.forEach((i) => {
      i.from = {
        position: i.group.position.clone(),
        quaternion: i.group.quaternion.clone(),
        scale: i.group.scale.clone(),
        opacity: i.materials[0]?.opacity ?? 1,
      };
      i.delay = 0;
    });
    a.start = performance.now();
    a.duration = reduced ? 0 : 160;
    a.arc = 0;
    if (reduced) step(1);
  }
  function projectLabels() {
    const rect = host.getBoundingClientRect(),
      boxes = [];
    sculpture.patches.forEach((p) => {
      p.label.visible = !animation && phase === "overview";
      p.label.position.copy(p.group.position).add(v(0, -1.4, 0));
    });
    covers.forEach((c) => {
      c.label.visible = !animation && phase === "gallery";
      c.label.position.copy(c.group.position).add(v(0, -1.95, 0));
    });
    css.render(scene, camera);
    for (const l of [
      ...sculpture.patches.map((p) => p.label),
      ...covers.map((c) => c.label),
    ]) {
      if (!l.visible) continue;
      const p = l.position.clone().project(camera),
        r = l.element.getBoundingClientRect(),
        outside =
          p.z > 1 ||
          r.left < 16 ||
          r.right > rect.width - 16 ||
          r.top < 105 ||
          r.bottom > rect.height - 170,
        collide = boxes.some(
          (b) =>
            !(
              r.right + 6 < b.left ||
              r.left - 6 > b.right ||
              r.bottom + 5 < b.top ||
              r.top - 5 > b.bottom
            ),
        );
      l.element.style.visibility = outside || collide ? "hidden" : "visible";
      if (!outside && !collide) boxes.push(r);
    }
  }
  function panLimit() {
    const columns = covers.length <= 12 ? Math.min(covers.length, 5) : 8;
    const halfFov = Math.atan(
      Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect,
    );
    return Math.max(
      0,
      ((columns - 1) * 0.185) / 2 + Math.atan(1.176 / 18.5) - halfFov,
    );
  }
  function pick(e) {
    const r = host.getBoundingClientRect();
    pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      (-(e.clientY - r.top) / r.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
    let obj = ray.intersectObjects(
      phase === "overview"
        ? sculpture.patches.map((p) => p.group)
        : phase === "intro"
          ? []
          : covers.map((c) => c.group),
      true,
    )[0]?.object;
    while (obj && !obj.userData.pick) obj = obj.parent;
    return obj?.userData.pick;
  }
  const pointerDown = (e) => {
    if (e.target !== renderer.domElement) return;
    down = {
      x: e.clientX,
      y: e.clientY,
      pan: panTarget,
      vertical: verticalTarget,
    };
    moved = false;
    host.setPointerCapture?.(e.pointerId);
  };
  const pointerMove = (e) => {
    const hit = pick(e);
    if (down && phase === "gallery" && !animation) {
      const dx = e.clientX - down.x,
        dy = e.clientY - down.y;
      moved ||= Math.hypot(dx, dy) > 5;
      panTarget = THREE.MathUtils.clamp(
        down.pan - dx * 0.0017,
        -panLimit(),
        panLimit(),
      );
      verticalTarget = THREE.MathUtils.clamp(
        down.vertical + dy * 0.008,
        -2.4,
        2.4,
      );
    }
    if (animation) return;
    hover = hit;
    const category =
        hit?.category !== undefined ? collections[hit.category] : null,
      doc = hit?.doc ? covers.find((c) => c.doc.id === hit.doc)?.doc : null;
    callbacks.onHover(
      category
        ? `${category.name} · ${config.counts?.[hit.category] ?? 0}개 자료`
        : doc?.title,
      e.clientX,
      e.clientY,
    );
    renderer.domElement.style.cursor = hit
      ? "pointer"
      : phase === "gallery"
        ? "grab"
        : "default";
  };
  const pointerUp = (e) => {
    if (!down) return;
    down = null;
    if (animation || moved) return;
    const hit = pick(e);
    if (hit?.category !== undefined)
      callbacks.onCollection(collections[hit.category].id);
    if (hit?.doc) callbacks.onDocument(hit.doc);
  };
  const leave = () => {
    callbacks.onHover(null);
    hover = null;
  };
  const wheel = (e) => {
    if (phase !== "gallery" || animation) return;
    e.preventDefault();
    panTarget = THREE.MathUtils.clamp(
      panTarget - e.deltaX * 0.0007,
      -panLimit(),
      panLimit(),
    );
    verticalTarget = THREE.MathUtils.clamp(
      verticalTarget + e.deltaY * 0.002,
      -2.4,
      2.4,
    );
  };
  host.addEventListener("pointerdown", pointerDown);
  host.addEventListener("pointermove", pointerMove);
  host.addEventListener("pointerup", pointerUp);
  host.addEventListener("pointercancel", () => {
    down = null;
  });
  host.addEventListener("pointerleave", leave);
  host.addEventListener("wheel", wheel, { passive: false });
  const contextLost = (e) => {
    e.preventDefault();
    finish();
    callbacks.onFailure();
  };
  renderer.domElement.addEventListener("webglcontextlost", contextLost);
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    renderer.setSize(w, h);
    css.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w < 650 ? 58 : 44;
    camera.updateProjectionMatrix();
    if (phase === "focus" && !animation) {
      const cover = covers.find((c) => c.doc.id === focus);
      if (cover) {
        cover.group.position
          .copy(anchor)
          .add(w < 650 ? v(0, 1.6, -8.5) : v(-1.4, 0.1, -8));
        cover.group.scale.setScalar(w < 650 ? 0.6 : 0.98);
      }
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function loop(now) {
    if (dead) return;
    frame = requestAnimationFrame(loop);
    if (
      document.hidden ||
      now - lastRender < (quality === "low" ? 1000 / 30 : 1000 / 60)
    )
      return;
    if (lastRender) times.push(now - lastRender);
    if (times.length > 120) times.shift();
    lastRender = now;
    if (animation)
      step(
        Math.min(1, (now - animation.start) / Math.max(1, animation.duration)),
      );
    else if (phase === "intro") {
      const orientation = reduced ? q(0.12, -0.35, -0.1) : introQuaternion(now);
      sculpture.patches.forEach((p) => {
        const pose = heroPose(p, orientation);
        p.group.position.copy(pose.position);
        p.group.quaternion.copy(orientation);
      });
    } else if (phase === "gallery") {
      const blend = reduced
        ? 1
        : 1 - Math.exp(-Math.min(now - lastNow, 100) / 140);
      pan = THREE.MathUtils.lerp(pan, panTarget, blend);
      vertical = THREE.MathUtils.lerp(vertical, verticalTarget, blend);
      covers.forEach((c) => {
        const pose = coverPose(c.index);
        c.group.position.copy(pose.position);
        c.group.quaternion.copy(pose.quaternion);
        c.group.scale.setScalar(hover?.doc === c.doc.id ? 0.87 : 0.84);
      });
      camera.position.copy(anchor).add(v(0, vertical, 0.15));
      target.copy(anchor).add(v(0, vertical * 0.3, -12));
      camera.lookAt(target);
    }
    lastNow = now;
    renderer.render(scene, camera);
    projectLabels();
  }
  frame = requestAnimationFrame(loop);
  return {
    navigate,
    finish,
    setReduced(value) {
      reduced = value;
      if (value && animation) finish();
    },
    setQuality(value) {
      quality = value;
      renderer.setPixelRatio(
        value === "low"
          ? 0.65
          : value === "high"
            ? Math.min(devicePixelRatio * 1.4, 1.75)
            : Math.min(devicePixelRatio, 1.25),
      );
      resize();
    },
    resetView() {
      panTarget = verticalTarget = 0;
    },
    metrics() {
      const sorted = [...times].sort((a, b) => a - b);
      let seam = 0;
      if (phase === "intro") {
        scene.updateMatrixWorld(true);
        sculpture.patches.forEach((p, i) => {
          const next = sculpture.patches[(i + 1) % 6],
            a = p.group.children[0].geometry.attributes.position,
            b = next.group.children[0].geometry.attributes.position;
          for (let j = 0; j < 33; j++) {
            const p1 = v()
                .fromBufferAttribute(a, 48 * 33 + j)
                .applyMatrix4(p.group.matrixWorld),
              p2 = v()
                .fromBufferAttribute(b, j)
                .applyMatrix4(next.group.matrixWorld);
            seam = Math.max(seam, p1.distanceTo(p2));
          }
        });
      }
      return {
        webgl: true,
        phase,
        scope,
        focus,
        busy: !!animation,
        camera: camera.position.toArray(),
        lookAt: target.toArray(),
        covers: covers.length,
        projected: covers.map((c) => {
          const point = c.group.position.clone().project(camera);
          return {
            id: c.doc.id,
            x: ((point.x + 1) * host.clientWidth) / 2,
            y: ((1 - point.y) * host.clientHeight) / 2,
          };
        }),
        pan,
        vertical,
        seamGap: seam,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        drawCalls: renderer.info.render.calls,
        approxFPS: sorted.length
          ? Math.round(1000 / sorted[Math.floor(sorted.length / 2)])
          : 0,
        quality,
      };
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(frame);
      if (animation) animation.resolve(false);
      observer.disconnect();
      clearCovers();
      sculpture.patches.forEach((p) => p.label.element.remove());
      sculpture.dispose();
      env.dispose();
      renderer.dispose();
      host.replaceChildren();
    },
  };
}
