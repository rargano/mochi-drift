import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distanceToRoad, type TrackDefinition } from '@mochi-drift/shared';
import { addWind } from './atmosphere';
import { boulder, pole, scatter, tint, type Placement } from './prop-geometry';
import { alongRoad, wave, type Site } from './scenery-kit';

let sprig: THREE.DataTexture | undefined;
/** A cluster of leaves on a clear card. The first corner stays solid for bark and inner leaves. */
function sprigTexture() {
  if (sprig) return sprig;
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = 205; data[i + 3] = 0; }
  for (let leaf = 0; leaf < 110; leaf++) {
    const a = leaf * 2.4, r = Math.sqrt(wave(leaf, 301)) * 104, cx = 128 + Math.cos(a) * r, cy = 128 + Math.sin(a) * r;
    const turn = a + (wave(leaf, 302) - .5) * 2, long = 15 + wave(leaf, 303) * 9, wide = long * .4, tone = 150 + wave(leaf, 304) * 105, c = Math.cos(turn), s = Math.sin(turn);
    for (let y = Math.max(0, Math.floor(cy - long)); y < Math.min(size, cy + long); y++) for (let x = Math.max(0, Math.floor(cx - long)); x < Math.min(size, cx + long); x++) {
      const u = ((x - cx) * c + (y - cy) * s) / long, v = (-(x - cx) * s + (y - cy) * c) / wide;
      // Pointed at both ends, with a pale midrib.
      if (Math.abs(u) > 1 || Math.abs(v) > 1 - u * u) continue;
      const i = (y * size + x) * 4, value = Math.min(255, tone * (.82 + u * .14) + (Math.abs(v) < .1 ? 32 : 0));
      data[i] = data[i + 1] = data[i + 2] = value; data[i + 3] = 255;
    }
  }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) data.fill(255, (y * size + x) * 4, (y * size + x) * 4 + 4);
  sprig = new THREE.DataTexture(data, size, size);
  sprig.colorSpace = THREE.SRGBColorSpace;
  sprig.magFilter = THREE.LinearFilter; sprig.minFilter = THREE.LinearMipmapLinearFilter; sprig.generateMipmaps = true; sprig.anisotropy = 4;
  sprig.needsUpdate = true;
  return sprig;
}

/** For geometry from `leafyTree`. */
export function leafMaterial(emissive = 0) {
  const material = new THREE.MeshStandardMaterial({ map: sprigTexture(), vertexColors: true, alphaTest: .42, roughness: .72, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0 });
  material.customProgramCacheKey = () => `leaves-${emissive}`;
  material.onBeforeCompile = shader => {
    addWind(shader, .02, 1.2);
    shader.fragmentShader = shader.fragmentShader
      // Cards are lit as part of the round crown, whichever face is seen.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${emissive.toFixed(3)};`);
  };
  return material;
}

function withUv(geometry: THREE.BufferGeometry) {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  if (plain !== geometry) geometry.dispose();
  plain.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(plain.getAttribute('position').count * 2).fill(.012), 2));
  return plain;
}
/** Bark, a dark inner crown and cards of leaves around seven lobes. */
export function leafyTree(low = '#24421c', high = '#7ea04a', cards = 16) {
  const parts = [withUv(pole(.26, 2.7, 0, 1.35, 0, '#5b4636', .13))], dark = new THREE.Color(low), light = new THREE.Color(high), tone = new THREE.Color();
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [];
  const out = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(), centre = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), heart = new THREE.Vector3(0, 2.7, 0);
  for (let limb = 0; limb < 3; limb++) { const a = limb * 2.1 + .4; parts.push(withUv(tint(new THREE.CylinderGeometry(.045, .1, 1.5, 6).translate(0, .75, 0).rotateZ(-.75).rotateY(a).translate(0, 1.7, 0), '#5b4636'))); }
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = i ? 1 : 0, size = i ? 1.02 + wave(i, 40) * .35 : 1.45, lobe = new THREE.Vector3(Math.cos(a) * r, 2.75 + (i % 3) * .55 + (i ? 0 : .65), Math.sin(a) * r);
    const shade = `#${dark.clone().multiplyScalar(.85).getHexString()}`;
    parts.push(withUv(boulder(cards > 12 ? 1 : 0, i * 3 + 2, `#${dark.clone().multiplyScalar(.55).getHexString()}`, shade, .85).scale(size * .8, size * .8, size * .8).translate(lobe.x, lobe.y, lobe.z)));
    for (let card = 0; card < cards; card++) {
      const y = 1 - (card + .5) / cards * 1.75, ringRadius = Math.sqrt(Math.max(0, 1 - y * y)), turn = card * 2.4 + i;
      out.set(Math.cos(turn) * ringRadius, y, Math.sin(turn) * ringRadius);
      centre.copy(out).multiplyScalar(size * .82).add(lobe);
      // Tilted off the surface, so the outline is ragged from every side.
      n.set(wave(card, i + 50) - .5, wave(card, i + 60) - .5, wave(card, i + 70) - .5).multiplyScalar(1.5).add(out).normalize();
      across.crossVectors(Math.abs(n.y) > .9 ? up.set(1, 0, 0) : up.set(0, 1, 0), n).normalize(); up.crossVectors(n, across);
      const half = size * (.5 + wave(card, i + 80) * .18), blend = THREE.MathUtils.clamp((centre.y - 2) / 2.9 * .6 + wave(card, i + 90) * .42, 0, 1);
      tone.copy(dark).lerp(light, blend);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        p.copy(centre).addScaledVector(across, u * half).addScaledVector(up, v * half);
        positions.push(p.x, p.y, p.z); uvs.push(u * .46 + .5, v * .46 + .5); colors.push(tone.r, tone.g, tone.b);
        p.sub(heart).normalize().lerp(out, .5).normalize(); normals.push(p.x, p.y, p.z);
      }
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); leaves.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  parts.push(leaves);
  const tree = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return tree;
}

/** Clump of bent blades, dark at the root. */
function tuft(low: string, high: string, flower?: string) {
  const positions: number[] = [], colors: number[] = [], normals: number[] = [], dark = new THREE.Color(low), light = new THREE.Color(high), petal = flower ? new THREE.Color(flower) : undefined;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, c = Math.cos(a), s = Math.sin(a), root = .05 + wave(i, 320) * .2, tall = .24 + wave(i, 321) * .26, bend = .1 + wave(i, 322) * .16, wide = .026;
    const point = (out: number, y: number, w: number) => [c * out - s * w, y, s * out + c * w];
    const blossom = petal && i < 3, tip = blossom ? petal : light, middle = dark.clone().lerp(light, .6);
    const quad = [[point(root, 0, -wide), dark], [point(root, 0, wide), dark], [point(root + bend * .4, tall * .6, wide * .8), middle], [point(root, 0, -wide), dark], [point(root + bend * .4, tall * .6, wide * .8), middle], [point(root + bend * .4, tall * .6, -wide * .8), middle],
      [point(root + bend * .4, tall * .6, -wide * (blossom ? 2.6 : .8)), blossom ? tip : middle], [point(root + bend * .4, tall * .6, wide * (blossom ? 2.6 : .8)), blossom ? tip : middle], [point(root + bend, tall, 0), tip]] as const;
    for (const [p, color] of quad) { positions.push(...p); colors.push(color.r, color.g, color.b); normals.push(c * .25, .95, s * .25); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}
/** Verge grass near enough to the road to be seen as blades. */
export function addVerge(group: THREE.Group, track: TrackDefinition, { path, beside, groundAt }: Site, options: { count: number; near: number; far: number; low?: string; high?: string; flower?: string; keep?: (s: { x: number; z: number }) => boolean }) {
  const { count, near, far, low = '#29481b', high = '#7fa643', flower, keep = () => true } = options;
  const spots: Placement[] = alongRoad(track, count, .4).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, near + wave(i, 330) ** 1.7 * (far - near)), i })).filter(s => distanceToRoad(path, s) > track.halfWidth + near * .9 && keep(s))
    .map(s => ({ x: s.x, z: s.z, y: groundAt(s.x, s.z) - .03, turn: s.i * 1.9, scale: .8 + wave(s.i, 331) * .9 }));
  const paint = () => {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
    material.customProgramCacheKey = () => 'verge';
    material.onBeforeCompile = shader => addWind(shader, .16);
    return material;
  };
  const plain = scatter(tuft(low, high), paint(), flower ? spots.filter((_, i) => i % 6) : spots), meshes = [plain];
  if (flower) meshes.push(scatter(tuft(low, high, flower), paint(), spots.filter((_, i) => i % 6 === 0)));
  for (const mesh of meshes) { mesh.castShadow = false; group.add(mesh); }
}
