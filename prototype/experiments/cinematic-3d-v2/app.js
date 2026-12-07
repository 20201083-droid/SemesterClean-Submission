import "./style.css";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildSculpture } from "./sculpture.js";
const host = document.querySelector("#world");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  host.append(renderer.domElement);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(
      44,
      innerWidth / innerHeight,
      0.1,
      150,
    );
  camera.position.set(0, 0, 14.5);
  const room = new RoomEnvironment(),
    pmrem = new THREE.PMREMGenerator(renderer),
    env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  room.dispose();
  pmrem.dispose();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  scene.add(new THREE.HemisphereLight(0xfbeacb, 0x13131a, 0.35));
  const key = new THREE.DirectionalLight(0xffdd96, 3.5);
  key.position.set(-4, 6, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xf7f0da, 2);
  rim.position.set(4, 1, -3);
  scene.add(rim);
  const sculpture = buildSculpture();
  sculpture.patches.forEach((p) => scene.add(p.group));
  let phase = "intro";
  document.querySelector("#enter").onclick = document.querySelector(
    "#scatter",
  ).onclick = () => {
    phase = "overview";
  };
  document.body.dataset.phase = "intro";
  document.querySelector("#loading").hidden = true;
  function frame(t) {
    requestAnimationFrame(frame);
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.18, Math.sin(t * 0.0002) * 0.35 - 0.25, -0.12),
    );
    sculpture.patches.forEach((p, i) => {
      p.group.quaternion.copy(q);
      const target =
        phase === "intro"
          ? p.center.clone().applyQuaternion(q)
          : new THREE.Vector3(
              ((i % 3) - 1) * 5.2,
              2 - Math.floor(i / 3) * 4,
              -1,
            );
      phase === "intro"
        ? p.group.position.copy(target)
        : p.group.position.lerp(target, 0.035);
    });
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
} catch {
  document.querySelector("#loading").hidden = true;
  document.querySelector("#fallback").hidden = false;
}
