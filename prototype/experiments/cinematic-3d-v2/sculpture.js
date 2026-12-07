import * as THREE from "three";
// Six exact patches of one continuous surface. They join in the intro and
// become category fragments; there are no intersecting plates or stock models.
function surface(u, v) {
  const R = 1.58 + 0.16 * Math.sin(3 * u) + 0.07 * Math.cos(5 * u),
    r = 0.79 + 0.12 * Math.sin(2 * u + 0.6);
  return new THREE.Vector3(
    (R + r * Math.cos(v)) * Math.sin(u) * 0.84,
    (R + r * Math.cos(v)) * Math.cos(u) * 1.48,
    0.42 * Math.sin(2 * u) +
      Math.sin(v) * r * 0.94 +
      0.12 * Math.sin(3 * u + 2 * v),
  );
}
export function buildSculpture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d"),
    pixels = ctx.createImageData(256, 256);
  let seed = 7183;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = 125 + (seed >>> 24) * 0.45;
    pixels.data.set([n, n, n, 255], i);
  }
  ctx.putImageData(pixels, 0, 0);
  const grain = new THREE.CanvasTexture(canvas);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(3, 2);
  const patches = [];
  for (let k = 0; k < 6; k++) {
    const positions = [],
      normals = [],
      uv = [],
      indices = [],
      rows = 48,
      cols = 32;
    const center = new THREE.Vector3();
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const u = ((k + i / rows) * Math.PI) / 3,
          v = (j / cols) * Math.PI * 2,
          p = surface(u, v),
          du = surface(u + 0.001, v).sub(p),
          dv = surface(u, v + 0.001).sub(p),
          n = new THREE.Vector3().crossVectors(dv, du).normalize();
        positions.push(p.x, p.y, p.z);
        normals.push(n.x, n.y, n.z);
        uv.push((k + i / rows) / 6, j / cols);
        center.add(p);
      }
    center.divideScalar(positions.length / 3);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] -= center.x;
      positions[i + 1] -= center.y;
      positions[i + 2] -= center.z;
    }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j,
          b = a + cols + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xc9983c,
      metalness: 0.93,
      roughness: 0.33,
      bumpMap: grain,
      bumpScale: 0.04,
      side: THREE.DoubleSide,
      transparent: true,
      forceSinglePass: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        "#include <dithering_fragment>\nfloat foil=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);gl_FragColor.rgb *= 0.86+foil*0.22;",
      );
    };
    const mesh = new THREE.Mesh(g, mat),
      group = new THREE.Group();
    group.add(mesh);
    group.position.copy(center);
    group.userData.pick = { category: k };
    patches.push({
      group,
      center,
      material: mat,
      dispose() {
        g.dispose();
        mat.dispose();
      },
    });
  }
  return {
    patches,
    dispose() {
      patches.forEach((p) => p.dispose());
      grain.dispose();
    },
  };
}
