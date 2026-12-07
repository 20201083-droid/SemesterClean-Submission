import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { drawPreview } from "./preview.js";
export function createCover(doc, index) {
  const texture = new THREE.CanvasTexture(drawPreview(doc)),
    group = new THREE.Group(),
    geo = new RoundedBoxGeometry(2.8, 3.5, 0.11, 2, 0.045),
    faceGeo = new THREE.PlaneGeometry(2.75, 3.44);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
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
