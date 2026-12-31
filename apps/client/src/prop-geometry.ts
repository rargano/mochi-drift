import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainNoise } from './ground-surface';

/** Vertex colours let one material (and one draw call) cover a multi-part prop. */
export function tint(geometry: THREE.BufferGeometry, color: string | ((p: THREE.Vector3) => THREE.Color)) {
  const position = geometry.getAttribute('position'), colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3(), flat = typeof color === 'string' ? new THREE.Color(color) : undefined;
  for (let i = 0; i < position.count; i++) (flat ?? (color as (p: THREE.Vector3) => THREE.Color)(p.fromBufferAttribute(position, i))).toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Merges parts that may differ in indexing and spare attributes, and frees them. */
export function joinParts(parts: THREE.BufferGeometry[]) {
  const kept = Object.entries({ position: 3, normal: 3, color: 3, gait: 4, dye: 1 }).filter(([name], i) => i < 3 || parts.some(part => part.hasAttribute('gait') || part.hasAttribute('dye') || part.hasAttribute(name)));
  const loose = parts.map(part => {
    const plain = part.index ? part.toNonIndexed() : part.clone();
    for (const name of Object.keys(plain.attributes)) if (!kept.some(([known]) => known === name)) plain.deleteAttribute(name);
    // Anything unmarked on a figure that walks stays with its body.
    for (const [name, size] of kept) if (!plain.hasAttribute(name)) plain.setAttribute(name, new THREE.BufferAttribute(new Float32Array(plain.getAttribute('position').count * size), size));
    part.dispose();
    return plain;
  });
  const joined = mergeGeometries(loose);
  loose.forEach(part => part.dispose());
  return joined;
}

export function boulder(detail: number, seed: number, low: string, high: string, squash = .72) {
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute('uv'); raw.deleteAttribute('normal');
  const geometry = mergeVertices(raw);
  raw.dispose();
  const position = geometry.getAttribute('position'), p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const bump = terrainNoise(p.x * 1.6 + seed, p.z * 1.6 + p.y * 1.3) * .5 + terrainNoise(p.x * 4 + p.y * 3, p.z * 4 + seed) * .16;
    p.multiplyScalar(.7 + bump);
    // Broken faces read as stone rather than as a soft ball.
    p.set(Math.round(p.x * 7) / 7 * .35 + p.x * .65, p.y * squash, Math.round(p.z * 7) / 7 * .35 + p.z * .65);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  const a = new THREE.Color(low), b = new THREE.Color(high);
  return tint(geometry, v => a.clone().lerp(b, THREE.MathUtils.clamp(v.y * .7 + .45 + (terrainNoise(v.x * 6, v.z * 6 + v.y * 5) - .5) * .5, 0, 1)));
}

export function box(width: number, height: number, depth: number, x: number, y: number, z: number, color: string) {
  return tint(new THREE.BoxGeometry(width, height, depth).translate(x, y, z), color);
}
export function pole(radius: number, height: number, x: number, y: number, z: number, color: string, top = radius) {
  return tint(new THREE.CylinderGeometry(top, radius, height, 10).translate(x, y, z), color);
}

/** A light sphere for the many small figures. */
export const dot = (color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) => tint(new THREE.SphereGeometry(1, 9, 6).scale(sx, sy, sz).translate(x, y, z), color);
export const limb = (points: readonly (readonly [number, number, number])[], radius: number, color: string) => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 4, radius, 6), color);

export type Placement = Readonly<{ x: number; y?: number; z: number; turn?: number; scale?: number | readonly [number, number, number]; color?: string }>;
export function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, spots: readonly Placement[], shadows = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length), object = new THREE.Object3D(), color = new THREE.Color();
  spots.forEach((spot, i) => {
    object.position.set(spot.x, spot.y ?? .1, spot.z);
    object.rotation.set(0, spot.turn ?? 0, 0);
    if (typeof spot.scale === 'object') object.scale.set(...spot.scale); else object.scale.setScalar(spot.scale ?? 1);
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
    if (spot.color) mesh.setColorAt(i, color.set(spot.color));
  });
  mesh.castShadow = shadows; mesh.receiveShadow = shadows;
  return mesh;
}
