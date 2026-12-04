import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
export function categoryArtifact(collection, index) {
  const group = new THREE.Group(),
    materials = [],
    geometries = [];
  const chrome = new THREE.MeshPhysicalMaterial({
    color: collection.color,
    metalness: 0.78,
    roughness: 0.21,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    iridescence: 0.65,
    envMapIntensity: 1.25,
    transparent: true,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: collection.color,
    metalness: 0.25,
    roughness: 0.13,
    clearcoat: 1,
    transparent: true,
    opacity: 0.76,
    transmission: 0,
    thickness: 0.45,
    ior: 1.35,
    envMapIntensity: 1.4,
  });
  const edge = new THREE.MeshStandardMaterial({
    color: collection.color,
    emissive: collection.color,
    emissiveIntensity: 0.22,
    metalness: 0.45,
    roughness: 0.3,
    transparent: true,
  });
  materials.push(chrome, glass, edge);
  for (let j = 0; j < 3; j++) {
    const geo = new RoundedBoxGeometry(1.32, 3.1 - j * 0.18, 0.24, 4, 0.11);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, j === 1 ? glass : chrome);
    mesh.position.set((j - 1) * 0.62, 0, (j - 1) * 0.31);
    mesh.rotation.set(j * 0.12, (j - 1) * 0.5, (j - 1) * 0.23);
    mesh.castShadow = true;
    group.add(mesh);
    const g = new RoundedBoxGeometry(0.045, 2.4 - j * 0.15, 0.055, 2, 0.02);
    geometries.push(g);
    const seam = new THREE.Mesh(g, edge);
    seam.position.set(0.43, 0, 0.15);
    mesh.add(seam);
  }
  const torus = new THREE.TorusGeometry(1.47, 0.035, 8, 72, Math.PI * 1.55);
  geometries.push(torus);
  const orbit = new THREE.Mesh(torus, chrome);
  orbit.rotation.set(0.6, index * 0.32, 1.1);
  group.add(orbit);
  const gemGeo =
    index % 3 === 0
      ? new THREE.OctahedronGeometry(0.29)
      : index % 3 === 1
        ? new THREE.TorusGeometry(0.23, 0.08, 8, 24)
        : new RoundedBoxGeometry(0.43, 0.43, 0.43, 3, 0.08);
  geometries.push(gemGeo);
  const gem = new THREE.Mesh(gemGeo, edge);
  gem.position.set(0, -1.9, 0);
  group.add(gem);
  group.userData.pick = { category: collection.id };
  return {
    group,
    materials,
    setQuality(high) {
      glass.transmission = high ? 0.16 : 0;
      glass.needsUpdate = true;
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
