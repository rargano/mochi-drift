import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addWind } from './atmosphere';

function paint(geometry: THREE.BufferGeometry, color: (y: number, index: number) => THREE.Color) {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) color(position.getY(i), i).toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function createTrunk() {
  const rings = 22, sides = 8, positions: number[] = [], indices: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings, bend = t * t * .75;
    // Alternating radii read as the leaf scars of a real palm trunk.
    const radius = (.25 - t * .11 + Math.exp(-t * 14) * .12) * (ring % 2 ? 1.1 : .94);
    for (let side = 0; side < sides; side++) {
      const angle = side / sides * Math.PI * 2;
      positions.push(bend + Math.cos(angle) * radius, t * 3.9, Math.sin(angle) * radius);
      if (ring < rings) {
        const a = ring * sides + side, b = ring * sides + (side + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return paint(geometry, (_, i) => new THREE.Color(Math.floor(i / sides) % 2 ? '#a38a6c' : '#77604a'));
}

function createCrown() {
  const fronds: THREE.BufferGeometry[] = [];
  const count = 11, leaflets = 15;
  for (let frond = 0; frond < count; frond++) {
    const positions: number[] = [];
    const length = 2.15 + (frond % 3) * .22, lift = frond % 2 ? .75 : .3;
    const along = (t: number) => new THREE.Vector3(t * length, lift * Math.sin(t * Math.PI * .75) - t * t * 1.35, 0);
    for (let leaf = 0; leaf < leaflets; leaf++) {
      const t = (leaf + .6) / leaflets, base = along(t), next = along(Math.min(1, t + .075));
      const span = Math.sin(Math.min(1, t * .85 + .16) * Math.PI) * .72 + .1;
      for (const side of [-1, 1]) {
        const tip = new THREE.Vector3(base.x + .34, base.y - span * .42, side * span);
        const triangle = side > 0 ? [base, tip, next] : [base, next, tip];
        for (const p of triangle) positions.push(p.x, p.y, p.z);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    geometry.rotateY(frond / count * Math.PI * 2 + (frond % 2) * .2);
    geometry.translate(.75, 3.88, 0);
    const shade = new THREE.Color(frond % 2 ? '#5f9a48' : '#3f7a3d');
    fronds.push(paint(geometry, () => shade));
  }
  const crown = mergeGeometries(fronds);
  fronds.forEach(geometry => geometry.dispose());
  return crown;
}

export type PalmSpot = Readonly<{ x: number; z: number; turn: number; size: number }>;
/** Every palm on the track costs two draw calls (plus their shadows). */
export function createPalmTrees(spots: readonly PalmSpot[]) {
  const group = new THREE.Group();
  const trunk = new THREE.InstancedMesh(createTrunk(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), spots.length);
  const leaves = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, side: THREE.DoubleSide });
  leaves.customProgramCacheKey = () => 'palm-crown';
  // Fronds sway from the top of the trunk, which stays put.
  leaves.onBeforeCompile = shader => addWind(shader, .07, 3.1);
  const crown = new THREE.InstancedMesh(createCrown(), leaves, spots.length);
  const object = new THREE.Object3D();
  spots.forEach((spot, i) => {
    object.position.set(spot.x, .02, spot.z);
    object.rotation.set(0, spot.turn, 0);
    object.scale.setScalar(spot.size);
    object.updateMatrix();
    trunk.setMatrixAt(i, object.matrix); crown.setMatrixAt(i, object.matrix);
  });
  for (const mesh of [trunk, crown]) { mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); }
  return group;
}
