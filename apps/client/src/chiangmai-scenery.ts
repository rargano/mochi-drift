import * as THREE from 'three';
import { distanceToRoad, trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { terrainNoise } from './ground-surface';
import { leafMaterial, leafyTree } from './foliage';
import { addTownsfolk } from './people';
import { box, joinParts, pole, scatter, tint, type Placement } from './prop-geometry';
import { alongRoad, lampCount, lampPost, wave, type Site } from './scenery-kit';
import { SURFACE_NOISE } from './shore-surface';
import { blob, chedi, foodCart, slab, songthaew, thaiRoof, tube, tukTuk } from './thai-landmarks';
import { addStreet, nearestLap, signPlate, signTexture } from './thai-scenery';

/** The old city: walls stand on this rectangle; the ground shader draws the moat 3–10 m outside it. */
const CITY = { west: -26, east: 16, south: -8, north: 98 };
const OPENING = 8.3;
const SIGNS = ['ข้าวซอย', 'ไส้อั่ว · น้ำพริกหนุ่ม', 'ร่มบ่อสร้าง', 'กาแฟดอยช้าง', 'ผ้าทอล้านนา', 'ขนมจีนน้ำเงี้ยว', 'ประตูท่าแพ', 'ประตูสวนดอก'];
const LANTERNS = ['#ff8a3c', '#ffd05a', '#ff5a6e', '#ffb05e', '#c77bff', '#ffe3a0'];

/** Night view: warm light climbs the walls from the ground. `bricks` draws courses of masonry. */
function floodlit(strength: number, reach: number, bricks = false) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 });
  material.customProgramCacheKey = () => `floodlit-${strength}-${reach}-${bricks}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLit; varying vec3 vLitNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = position; vLitNormal = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLit; varying vec3 vLitNormal;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>${bricks ? /* glsl */`
{
  vec2 course = vec2(abs(vLitNormal.x) > .5 ? vLit.z : vLit.x, abs(vLitNormal.y) > .5 ? vLit.z : vLit.y) / vec2(.72, .27);
  course.x += step(1.0, mod(course.y, 2.0)) * .5;
  vec2 gap = abs(fract(course) - .5), width = fwidth(course);
  float mortar = max(smoothstep(.44 - width.x, .46 + width.x, gap.x), smoothstep(.38 - width.y, .42 + width.y, gap.y)) * (1.0 - smoothstep(.3, .8, max(width.x, width.y)));
  float worn = surfaceNoise(vLit.xz * .7 + vLit.y * .9);
  diffuseColor.rgb *= (.72 + surfaceHash(floor(course)) * .4) * (.72 + worn * .5) * (1.0 - mortar * .42);
}` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, .68, .36) * ${strength.toFixed(2)} * exp(-max(vLit.y, 0.0) / ${reach.toFixed(1)}) * (.35 + .65 * (1.0 - abs(vLitNormal.y)));`);
  };
  return material;
}

const BRICK = '#a4553a', BRICK_PALE = '#b96a48';
/** Pointed battlements along z, centred on `middle`. */
function battlements(length: number, y: number, x: number, middle = 0) {
  const count = Math.round(length / 1.7);
  return Array.from({ length: count }, (_, i) => box(.7, 1.15, 1.05, x, y + .57, middle + (i + .5 - count / 2) * length / count, BRICK_PALE));
}
/** City wall along z. */
function cityWall(length: number) {
  return joinParts([box(3, .8, length, 0, .4, 0, '#8d4a34'), box(2.3, 4.6, length, 0, 2.3, 0, BRICK), box(2.6, .3, length, 0, 4.6, 0, BRICK_PALE), ...battlements(length, 4.75, -.8), ...battlements(length, 4.75, .8)]);
}
function cornerFort() {
  const parts = [box(9, 5.2, 9, 0, 2.6, 0, BRICK), box(9.5, .35, 9.5, 0, 5.3, 0, BRICK_PALE), box(9.9, .9, 9.9, 0, .45, 0, '#8d4a34')];
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) parts.push(box(.7, 1.2, 1.05, side * 4.2, 6, -3.8 + i * 1.9, BRICK_PALE), box(1.05, 1.2, .7, -3.8 + i * 1.9, 6, side * 4.2, BRICK_PALE));
  return joinParts(parts);
}
/** Tha Phae style gate; the road passes through along x. Its lintel clears the 7.6 m chase camera. */
function cityGate() {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const z = side * (OPENING + 2.6);
    parts.push(box(5.4, 1, 5.6, 0, .5, z, '#8d4a34'), box(4.6, 10.4, 5.2, 0, 5.2, z, BRICK), box(5, .35, 5.6, 0, 7.4, z, BRICK_PALE), box(5.1, .4, 5.7, 0, 10.5, z, BRICK_PALE));
    for (const x of [-2, 2]) for (let i = 0; i < 3; i++) parts.push(box(.75, 1.35, 1.1, x, 11.3, z + (i - 1) * 1.95, BRICK_PALE));
    // Timber doors folded back against the passage.
    parts.push(box(4.2, 7.6, .28, 0, 4, side * (OPENING - .1), '#4d2a19'));
    for (const y of [1.4, 4, 6.6]) parts.push(box(4.3, .3, .36, 0, y, side * (OPENING - .12), '#2f1a10'));
    for (let i = 0; i < 4; i++) parts.push(box(.1, 7.6, .34, -1.6 + i * 1.07, 4, side * (OPENING - .12), '#6b3d24'));
  }
  parts.push(box(3.6, 2.6, OPENING * 2 + .4, 0, 9.9, 0, BRICK), box(4, .35, OPENING * 2 + .4, 0, 11.3, 0, BRICK_PALE), box(3.9, .3, OPENING * 2, 0, 8.75, 0, '#6b3d24'));
  parts.push(...battlements(OPENING * 2, 11.45, -1.5), ...battlements(OPENING * 2, 11.45, 1.5));
  return joinParts(parts);
}

/** Wat Chedi Luang: a huge square brick stupa with a broken crown, elephants and naga stairs. */
function chediLuang() {
  const parts = [box(21, 2.2, 21, 0, 1.1, 0, '#a05f43'), box(19, 2.6, 19, 0, 3.5, 0, BRICK), box(19.6, .4, 19.6, 0, 4.9, 0, '#c08a66'), box(16, 1.6, 16, 0, 5.9, 0, BRICK_PALE), box(13.4, 8, 13.4, 0, 10.6, 0, BRICK), box(14.2, .6, 14.2, 0, 14.8, 0, '#c08a66'), box(11.4, 1.8, 11.4, 0, 16, 0, BRICK_PALE), box(9.4, 1.8, 9.4, 0, 17.7, 0, BRICK)];
  // The top fell in an earthquake, so the crown is uneven.
  for (let i = 0; i < 22; i++) {
    const a = wave(i, 3) * 6.3, r = wave(i, 4) * 3.4, h = 1 + wave(i, 5) * 4.6 * (1 - r / 5);
    parts.push(box(1.5 + wave(i, 6) * 1.6, h, 1.5 + wave(i, 7) * 1.6, Math.cos(a) * r - .6, 18.5 + h / 2, Math.sin(a) * r + .4, i % 2 ? BRICK : BRICK_PALE));
  }
  for (let quarter = 0; quarter < 4; quarter++) {
    const turn = (geometry: THREE.BufferGeometry) => geometry.rotateY(quarter * Math.PI / 2);
    // Buddha niche, steep stair and naga balustrades on every face.
    parts.push(turn(box(.6, 6.4, 4.6, -6.8, 10, 0, '#c08a66')), turn(box(.5, 4.9, 3, -7.05, 9.6, 0, '#2a1610')));
    parts.push(turn(slab([[-1.9, 0], [-1.6, 1.3], [0, 3.1], [1.6, 1.3], [1.9, 0]], .7, '#c08a66').rotateY(Math.PI / 2).translate(-6.9, 13, 0)));
    parts.push(turn(blob('#d8a032', -7.3, 8.3, 0, .55, .45, 1)), turn(blob('#d8a032', -7.3, 9.2, 0, .4, .75, .55)), turn(blob('#d8a032', -7.35, 10.15, 0, .3, .38, .3)));
    for (let step = 0; step < 9; step++) parts.push(turn(box(.95, .56, 3.4, -13.6 + step * .8, .28 + step * .56, 0, step % 2 ? '#a8745a' : '#b5836a')), turn(box(.95, .56 * step + .5, 3, -13.6 + step * .8, .28 * step, 0, '#8d4a34')));
    for (const side of [-1, 1]) {
      parts.push(turn(tube([[-14.8, 1.9, side * 2], [-14.3, .9, side * 2], [-13.2, .9, side * 2], [-10, 3.1, side * 2], [-7.4, 5, side * 2]], .34, '#d9cdb4')));
      parts.push(turn(tint(new THREE.ConeGeometry(.6, 1.5, 6).translate(-14.8, 2.7, side * 2), '#e6dcc4')));
      for (const z of [4.4, 7]) {
        // Elephants emerging from the base.
        parts.push(turn(blob('#b7a48e', -9.9, 3.5, side * z, .75, .85, .7)), turn(tube([[-10.4, 3.5, side * z], [-10.95, 2.9, side * z], [-10.85, 2.3, side * z]], .19, '#a8957f', 7)), turn(blob('#a8957f', -9.7, 3.6, side * z + .62, .1, .55, .3)), turn(blob('#a8957f', -9.7, 3.6, side * z - .62, .1, .55, .3)));
      }
    }
  }
  return joinParts(parts);
}

/** Lanna assembly hall: low sweeping tiers, gilded gable, naga steps. The front faces +z. */
function lannaHall() {
  const gold = '#dca23a', parts = [box(12.6, .9, 20, 0, .45, 0, '#d9cdb8'), box(9.6, 4, 17, 0, 2.9, 0, '#efe6d3'), ...thaiRoof(15, 7.2, 20.5, 4.2, 3, '#7d3420', '#5c2417')];
  parts.push(box(3, 3.6, .3, 0, 2.7, 8.6, gold), box(2.3, 3.1, .36, 0, 2.45, 8.62, '#6d1f18'));
  for (const x of [-4.4, -2.3, 2.3, 4.4]) parts.push(pole(.27, 4.4, x, 3.1, 9.7, '#8b241b'), pole(.32, .3, x, 1.1, 9.7, gold), pole(.34, .3, x, 5.1, 9.7, gold));
  for (const x of [-3.4, 3.4]) parts.push(box(1.1, 2.2, .3, x, 2.9, 8.6, gold), box(.7, 1.8, .36, x, 2.9, 8.62, '#6d1f18'));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) parts.push(box(.2, 2, 1.2, side * 4.85, 3, -6 + i * 3, gold), box(.26, 1.6, .8, side * 4.86, 3, -6 + i * 3, '#6d1f18'));
    parts.push(tube([[side * 2, 1, 9.8], [side * 2, .8, 11.4], [side * 2, .5, 12.4], [side * 2, 1.7, 13]], .24, '#2f7a56'), tint(new THREE.ConeGeometry(.42, 1.1, 6).translate(side * 2, 2.3, 13), gold));
  }
  for (let i = 0; i < 3; i++) parts.push(box(3.6, .3, .8, 0, .75 - i * .28, 10.3 + i * .75, '#cbbda2'));
  return joinParts(parts);
}

/** Teak shop-house with a steep gable and crossed kalae. Local -x faces the road; white takes the instance colour. */
function teakHouse(seed: number) {
  const wood = '#6f4329', dark = '#46291a', parts = [box(7.6, 3.1, 5.2, 0, 1.55, 0, '#ffffff'), box(8.4, .22, 5.6, -.2, 3.2, 0, dark), box(7.4, 2.9, 5.2, 0, 4.75, 0, wood)];
  for (let i = 0; i < 8; i++) parts.push(box(.06, 2.8, .07, -3.72, 4.75, -2.4 + i * .686, dark));
  parts.push(box(.5, .1, 5.5, -4.2, 4.2, 0, dark)); for (let i = 0; i < 10; i++) parts.push(box(.07, .95, .07, -4.35, 3.75, -2.6 + i * .58, wood));
  for (const z of [-2.65, 2.65]) parts.push(box(.24, 3.2, .24, -4.3, 1.6, z, dark));
  // Goods and shutters stand out against the lit shop front.
  for (const z of [-2.15, -.72, .72, 2.15]) parts.push(box(.12, 2.3, .13, -3.9, 1.35, z, dark));
  parts.push(box(.14, .1, 4.3, -3.9, 1.75, 0, dark), box(.7, .8, 3.9, -4.1, .5, 0, wood));
  for (let i = 0; i < 9; i++) parts.push(box(.3, .25 + wave(i, seed) * .3, .3, -4.1, 1.05, -1.7 + i * .42, ['#a83a2c', '#d8a032', '#3d7a66', '#8a4f8c'][i % 4]), box(.08, .3 + wave(i, seed + 1) * .3, .3, -3.92, 2, -1.7 + i * .42, ['#c98a2c', '#7a2f5d', '#2f5f7a'][i % 3]));
  const roof = (k: number) => [[-3.5 * k, 0], [-1.9 * k, 1.25 * k], [0, 3.5 * k], [1.9 * k, 1.25 * k], [3.5 * k, 0]] as const;
  const turned = (geometry: THREE.BufferGeometry) => geometry.rotateY(Math.PI / 2);
  parts.push(turned(slab(roof(1), 9, seed % 2 ? '#5d3526' : '#6e3a28')).translate(-.3, 6.1, 0), turned(slab(roof(.8), .16, '#8a5a36')).translate(-4.86, 6.15, 0));
  for (const side of [-1, 1]) parts.push(tube([[-4.75, 8.9, side * -.5], [-4.75, 9.8, side * .15], [-4.75, 10.9, side * .75]], .09, '#d2b27a', 6));
  parts.push(turned(slab([[-2.9, 0], [-2.9, .1], [2.9, .1], [2.9, 0]], 1.5, ['#a83a2c', '#c98a2c', '#3d6a55'][seed % 3])).translate(-4.7, 2.85, 0));
  return joinParts(parts);
}
/** The lit parts of a teak house, drawn as a separate glowing mesh. */
function teakHouseLights() {
  return joinParts([box(.1, 2.2, 4.3, -3.82, 1.35, 0, '#ffb766'), ...[-1.45, 1.45].flatMap(z => [box(.12, 1.5, .62, -3.74, 4.95, z - .36, '#ffc67c'), box(.12, 1.5, .62, -3.74, 4.95, z + .36, '#ffc67c')]), ...[-1.5, 1.5].map(z => box(.1, 1.2, 1, 3.76, 4.9, z, '#e89c50'))]);
}

function paperLantern() {
  const profile = [[.02, .5], [.2, .46], [.42, .16], [.42, -.1], [.2, -.42], [.02, -.46]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = tint(new THREE.LatheGeometry(profile, 8), p => new THREE.Color('#ffffff').multiplyScalar(.62 + .38 * (1 - Math.abs(p.y) * 1.6)));
  return joinParts([body, tint(new THREE.CylinderGeometry(.05, .16, .55, 6).translate(0, -.72, 0), '#d9a27a')]);
}
/** Yi Peng sky lantern: brightest near the flame at its open base. */
function skyLantern() {
  const profile = [[.36, -.7], [.62, .1], [.62, .5], [.4, .78], [.02, .84]].map(([r, y]) => new THREE.Vector2(r, y));
  const base = new THREE.Color('#fff0b0'), top = new THREE.Color('#e8641c');
  return tint(new THREE.LatheGeometry(profile, 10), p => base.clone().lerp(top, THREE.MathUtils.clamp((p.y + .7) / 1.4, 0, 1)));
}

/** Mountain outline for the horizon. */
export function ridge(width: number, height: number, seed: number) {
  const outline = [[-width / 2, 0] as const, ...Array.from({ length: 91 }, (_, i) => {
    const t = i / 90, hump = Math.sin(t * Math.PI) ** 1.15;
    return [(t - .5) * width, height * hump * (.5 + terrainNoise(t * 6 + seed, seed) * .75 + terrainNoise(t * 17, seed) * .16) + terrainNoise(t * 60, seed) * 1.4 * hump] as const;
  }), [width / 2, 0] as const];
  return slab(outline, 1, '#ffffff');
}

export function addChiangMaiScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, strew, ring } = site, length = trackLength(track), cityZ = (CITY.north + CITY.south) / 2, cityX = (CITY.west + CITY.east) / 2;
  const wallDistance = (s: { x: number; z: number }) => Math.max(Math.abs(s.x - cityX) - (CITY.east - CITY.west) / 2, Math.abs(s.z - cityZ) - (CITY.north - CITY.south) / 2);
  /** Clear of the wall, the moat, and the temple grounds south of the main street. */
  const isClear = (s: { x: number; z: number }, margin = 0) => {
    const d = wallDistance(s);
    return (d < -2 - margin || d > 11 + margin) && !(d < 0 && s.z < 52);
  };
  const landmark = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, z: number, turn = 0, y = .1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  const glowing = () => new THREE.MeshBasicMaterial({ vertexColors: true });
  addStreet(group, track, site, '#c0392b', ['#8a5a48', '#805243', '#91604c'], .34);

  // Walls on all four sides, broken only where the road runs through the two gates.
  const masonry = floodlit(1.25, 5, true), roadZ = trackFrame(track, 0).z, gateHalf = OPENING + 5.2;
  for (const x of [CITY.west, CITY.east]) {
    landmark(cityGate(), masonry, x, roadZ);
    for (const [from, to] of [[CITY.south, roadZ - gateHalf], [roadZ + gateHalf, CITY.north]]) landmark(cityWall(to - from), masonry, x, (from + to) / 2);
  }
  for (const z of [CITY.south, CITY.north]) {
    landmark(cityWall(CITY.east - CITY.west), masonry, cityX, z, Math.PI / 2);
    for (const x of [CITY.west, CITY.east]) landmark(cornerFort(), masonry, x, z);
  }
  landmark(chediLuang(), floodlit(1.15, 13, true), 0, 14);
  landmark(lannaHall(), floodlit(.95, 6), -15.5, 34);
  const gold = floodlit(1.3, 10); gold.roughness = .32; gold.metalness = .6;
  // The chedi model is one unit tall, so its light reaches the whole spire.
  landmark(chedi().scale(9, 15, 9), gold, 8, 38);

  // Teak houses line the streets outside the temple grounds.
  const houses: Placement[] = [];
  alongRoad(track, Math.floor(length / 5.6), .5).forEach((p, i) => {
    for (const side of [1, -1]) {
      const spot = beside(p, side, 10.4);
      if (wave(Math.floor(i / 5), side + 7) < .3 || !isClear(spot, 4)) continue;
      if (distanceToRoad(path, spot) < track.halfWidth + 9.8 || houses.some(h => Math.hypot(h.x - spot.x, h.z - spot.z) < (Math.abs(Math.cos(h.turn! - p.heading)) > .99 ? 5.4 : 9))) continue;
      houses.push({ ...spot, turn: p.heading + (side > 0 ? Math.PI : 0), color: ['#d8c7a8', '#c9a27c', '#b9b3a2', '#e3d6bd'][Math.floor(wave(i, side + 9) * 4)] });
    }
  });
  const timber = floodlit(.55, 3.5), windows = glowing();
  for (const kind of [0, 1]) group.add(scatter(teakHouse(kind + 1), timber, houses.filter((_, i) => i % 2 === kind)));
  group.add(scatter(teakHouseLights(), windows, houses, false));

  const lamps = alongRoad(track, lampCount(track)).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 1.3), y: .2, turn: p.heading + (i % 2 ? Math.PI : 0) }))
    .filter(s => Math.min(Math.abs(s.x - CITY.west), Math.abs(s.x - CITY.east)) > 4 || Math.abs(s.z - roadZ) > 14);
  group.add(scatter(lampPost(), painted(.45, .6), lamps));
  group.add(scatter(new THREE.BoxGeometry(.95, .07, .3).translate(-2, 5.5, 0), new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffd49a', emissiveIntensity: 5 }), lamps, false));

  // Walking street: stalls, red songthaews and tuk-tuks on the pavement.
  const roadside = (count: number, offset: number, phase: number) => alongRoad(track, count, phase).map((p, i) => { const side = wave(i, phase * 50) > .5 ? 1 : -1; return { ...beside(p, side, offset), y: .2, p, side, i }; })
    .filter(s => distanceToRoad(path, s) > track.halfWidth + offset - .3 && Math.min(Math.abs(s.x - CITY.west), Math.abs(s.x - CITY.east)) > 5);
  const rides = roadside(26, 2.5, .15), stalls = roadside(54, 3.7, .6);
  group.add(scatter(songthaew(), floodlit(.35, 3), rides.filter(r => r.i % 3).map(r => ({ x: r.x, y: r.y, z: r.z, turn: r.p.heading, color: '#c8281f' }))));
  group.add(scatter(tukTuk(), floodlit(.35, 3), rides.filter(r => r.i % 3 === 0).map(r => ({ x: r.x, y: r.y, z: r.z, turn: r.p.heading, color: '#2f6fae' }))));
  const stallSpots = stalls.map(({ x, y, z, p, side, i }) => ({ x, y, z, turn: p.heading + (side > 0 ? Math.PI : 0), color: ['#e0563f', '#e9b13c', '#4f9a8a', '#d9709a', '#8a6fc4'][i % 5] }));
  group.add(scatter(foodCart(), floodlit(1.1, 2.6), stallSpots));

  // Paper lanterns: strung along the pavement, and high across the road above the chase camera.
  const cables: THREE.BufferGeometry[] = [], hung: Placement[] = [], posts: Placement[] = [];
  const string = (a: THREE.Vector3, b: THREE.Vector3, count: number, sag: number, size: number, salt: number) => {
    const low = a.clone().lerp(b, .5); low.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, low, b);
    cables.push(new THREE.TubeGeometry(curve, 6, .025, 3));
    for (let i = 0; i < count; i++) { const p = curve.getPoint((i + .5) / count); hung.push({ x: p.x, y: p.y - .5 * size, z: p.z, turn: i, scale: size, color: LANTERNS[(i + salt) % LANTERNS.length] }); }
  };
  const runs = alongRoad(track, Math.round(length / 13), .25);
  runs.forEach((p, i) => {
    const next = runs[(i + 1) % runs.length], side = Math.floor(i / 6) % 2 ? 1 : -1, a = beside(p, side, 4.3), b = beside(next, side, 4.3);
    if (Math.floor((i + 1) / 6) !== Math.floor(i / 6) || wallDistance(a) > -3 && wallDistance(a) < 3) return;
    posts.push({ ...a, y: .2 }, { ...b, y: .2 });
    string(new THREE.Vector3(a.x, 4.3, a.z), new THREE.Vector3(b.x, 4.3, b.z), 6, .7, .8, i);
  });
  const spans = [-15, -9].map(x => trackFrame(track, nearestLap(track, x, roadZ))).concat(alongRoad(track, 14, .4).filter(p => wallDistance(p) > 30));
  spans.forEach((p, i) => {
    const a = beside(p, 1, 3.9), b = beside(p, -1, 3.9);
    for (const s of [a, b]) posts.push({ ...s, y: .2, scale: [1.6, 2.62, 1.6] });
    string(new THREE.Vector3(a.x, 11.3, a.z), new THREE.Vector3(b.x, 11.3, b.z), 9, 1.5, 1.15, i);
  });
  group.add(new THREE.Mesh(joinParts(cables), new THREE.MeshStandardMaterial({ color: '#1c1712', roughness: .9 })));
  group.add(scatter(pole(.06, 4.2, 0, 2.1, 0, '#5b3a26'), painted(.8), posts));
  group.add(scatter(paperLantern(), glowing(), hung, false));

  // Released lanterns rise slowly and start again from below.
  const drift = { value: 0 }, flame = glowing();
  flame.fog = false;
  flame.customProgramCacheKey = () => 'sky-lantern';
  flame.onBeforeCompile = shader => {
    shader.uniforms.drift = drift;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float drift;')
      .replace('#include <project_vertex>', /* glsl */`
vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
float own = fract(sin(float(gl_InstanceID) * 12.99) * 43758.5);
float start = instanceMatrix[3].y - 14.0;
mvPosition.y += mod(start + drift * (.35 + own * .4), 62.0) - start;
mvPosition.x += sin(drift * .12 + own * 40.0) * 2.0;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`);
  };
  const sky = Array.from({ length: 260 }, (_, i) => { const a = wave(i, 50) * 6.283, r = 20 + Math.sqrt(wave(i, 51)) * 110; return { x: Math.cos(a) * r, y: 14 + wave(i, 52) * 62, z: Math.sin(a) * r + 15, turn: a, scale: .8 + wave(i, 53) * .7 }; });
  const lanterns = scatter(skyLantern(), flame, sky, false);
  lanterns.frustumCulled = false;
  group.add(lanterns);

  const open = (s: Placement) => isClear(s, 1.5) && houses.every(h => Math.hypot(h.x - s.x, h.z - s.z) > 6.5);
  const trees = [...strew(90, 7.5, 20, r => .8 + r * .75, 14).map(s => ({ ...s, y: .05, scale: (s.scale as readonly number[])[0] })).filter(open),
    ...[[-21, 14], [-20, 2], [11, -2], [-12, -2], [11.5, 27], [-5, 45], [-22, 46]].map(([x, z], i) => ({ x, z, y: .05, turn: i, scale: 1 + wave(i) * .3 }))];
  const woods = ring(80, 86, 30, 3).filter(s => distanceToRoad(path, s) > track.halfWidth + 18 && isClear(s, 2)).map(({ x, z, i }) => ({ x, y: 0, z, turn: i, scale: 1.3 + wave(i) }));
  group.add(scatter(leafyTree(), leafMaterial(.05), trees), scatter(leafyTree(undefined, undefined, 8), leafMaterial(.05), woods, false));

  // Doi Suthep, with the lit temple and road near its summit.
  const hill = (color: string) => new THREE.MeshBasicMaterial({ color, fog: false });
  const far = [[165, 30, 230, 34, '#181f42'], [150, 60, 200, 21, '#10162f']] as const;
  for (const [x, z, width, height, color] of far) { landmark(ridge(width, height, x), hill(color), x, z, Math.PI / 2, -2); landmark(ridge(width, height * .7, x + 9), hill(color), -x, z, Math.PI / 2, -2); }
  for (const z of [-150, 165]) landmark(ridge(300, 22, z), hill('#131a37'), 0, z, 0, -2);
  const lights = Array.from({ length: 26 }, (_, i) => ({ x: 148.5 - (i % 2), y: 4 + i * .78, z: 34 + Math.sin(i * .55) * 14, scale: .22, color: '#ffcf87' }));
  const beacon = new THREE.MeshBasicMaterial({ fog: false });
  group.add(scatter(new THREE.SphereGeometry(1, 6, 5), beacon, lights, false));
  landmark(chedi().scale(9, 9, 9), new THREE.MeshBasicMaterial({ color: '#ffc04d', fog: false }), 160, 34, 0, 24);

  addTownsfolk(group, track, site, () => floodlit(.4, 3));
  if (typeof document === 'undefined') return (dt: number) => { drift.value += dt; };
  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS, ['#8f2a1f', '#b9791c', '#2f6b45', '#4d2f1f', '#7a2f5d', '#a8482c', '#5b2517', '#5b2517']), roughness: .6, emissive: '#ffffff', emissiveIntensity: .8 });
  signs.emissiveMap = signs.map;
  for (let row = 0; row < 6; row++) group.add(scatter(signPlate(row, 3.7, .72), signs, houses.filter((_, i) => i % 6 === row).map(h => ({ x: h.x - Math.cos(h.turn!) * 5.5, z: h.z + Math.sin(h.turn!) * 5.5, y: 3.35, turn: h.turn })), false));
  [CITY.east, CITY.west].forEach((x, i) => { const plate = signPlate(6 + i, 8.4, 1.25); plate.scale(21, 1, 1); landmark(plate, signs, x, roadZ, 0, 10.1); });
  return (dt: number) => { drift.value += dt; };
}
