import * as THREE from 'three';
import { distanceToRoad, type TrackDefinition } from '@mochi-drift/shared';
import { terrainNoise } from './ground-surface';
import { headParts, person, STAND, toHumanScale, WALK } from './people';
import { markLimb } from './stride';
import { createPalmTrees } from './palm-trees';
import { boulder, box, dot, joinParts, limb, pole, scatter, tint, type Placement } from './prop-geometry';
import { alongRoad, facing, landmarkPlacer, stoneMaterial, towerMaterial, wave, type Site } from './scenery-kit';
import { SURFACE_NOISE } from './shore-surface';
import { slab } from './thai-landmarks';
import { signPlate, signTexture } from './thai-scenery';

const SIGNS = ['ขี่อูฐชมพีระมิด', 'ของที่ระลึกกีซ่า', 'ชามินต์เย็น', 'กระดาษปาปิรุส', 'พรมทอมือ', 'น้ำหอมอียิปต์', 'มหาพีระมิดคูฟู', 'มหาสฟิงซ์แห่งกีซ่า'];
const SIGN_COLORS = ['#a8542a', '#2f6f7a', '#2f7a4c', '#8a6a1e', '#9c2f3a', '#5a4590', '#7a4a1c', '#7a4a1c'];
/** x, z, half the base, height, courses, and the share of smooth casing left at the top. */
const PYRAMIDS = [
  [0, 0, 17.5, 22.5, 34, 0], [-76, -76, 32, 45, 46, .24], [-112, 6, 18, 23, 28, 0],
  [-88, 52, 6.5, 8, 12, 0], [-104, 60, 6.5, 8.6, 12, 0], [-120, 68, 6.5, 7.6, 12, 0], [64, -62, 9, 11.5, 16, 0],
] as const;
const SPHINX = { x: -25, z: 57 };

/** Real courses of stone, so the light catches every ledge. */
function pyramid(half: number, height: number, courses: number, casing: number) {
  const positions: number[] = [], colors: number[] = [], tone = new THREE.Color();
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { for (const p of [a, b, c, a, c, d]) { positions.push(...p); colors.push(tone.r, tone.g, tone.b); } };
  const stepped = Math.round(courses * (1 - casing));
  for (let i = 0; i < stepped; i++) {
    const y = i / courses * height, top = (i + 1) / courses * height, r = half * (1 - i / courses), next = i === courses - 1 ? 0 : half * (1 - (i + 1) / courses);
    tone.set('#c79f68').lerp(new THREE.Color('#e6c791'), wave(i, half)).multiplyScalar(.92 + i / courses * .12);
    for (let side = 0; side < 4; side++) {
      const angle = side * Math.PI / 2, c = Math.cos(angle), s = Math.sin(angle), at = (u: number, v: number, h: number) => [u * c + v * s, h, -u * s + v * c];
      quad(at(-r, r, y), at(r, r, y), at(r, r, top), at(-r, r, top));
      quad(at(-r, r, top), at(r, r, top), at(next, next, top), at(-next, next, top));
    }
  }
  if (casing) {
    const y = stepped / courses * height, r = half * (1 - stepped / courses) + .5;
    tone.set('#efe0bd');
    for (let side = 0; side < 4; side++) {
      const angle = side * Math.PI / 2, c = Math.cos(angle), s = Math.sin(angle), at = (u: number, v: number, h: number) => [u * c + v * s, h, -u * s + v * c];
      quad(at(-r, r, y), at(r, r, y), at(0, 0, height + .4), at(0, 0, height + .4));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
/** Draws the joints between blocks and weathers each one a little differently. */
function masonryMaterial(course: number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .97 });
  material.customProgramCacheKey = () => `masonry-${course.toFixed(3)}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBlock; varying vec3 vBlockNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlock = position; vBlockNormal = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBlock; varying vec3 vBlockNormal;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float along = abs(vBlockNormal.x) > abs(vBlockNormal.z) ? vBlock.z : vBlock.x;
float row = floor(vBlock.y / ${course.toFixed(4)} - .001);
float unit = along / 1.35 + surfaceHash(vec2(row, 4.0)) * 7.0, spread = fwidth(unit);
float block = floor(unit), joint = abs(fract(unit) - .5);
float seen = 1.0 - smoothstep(.12, .5, spread);
diffuseColor.rgb *= mix(1.0, (.8 + surfaceHash(vec2(block, row)) * .36) * (1.0 - smoothstep(.47 - spread, .49, joint) * .55), seen);
diffuseColor.rgb *= .82 + (surfaceNoise(vBlock.xz * 2.3 + vBlock.y * 1.7) * .6 + surfaceNoise(vBlock.xz * .35 + vBlock.y * .3) * .4) * .36;`);
  };
  return material;
}

/** Worn limestone body with a harder, better kept head. Faces local -x. */
function sphinx() {
  const s = '#ffffff', head = [
    dot(s, -5.4, 8.3, 0, 1.35, 1.75, 1.3),
    // Nemes headcloth: flared sides, flat crown and lappets on the chest.
    slab([[-2.75, -2.7], [-1.2, -3.1], [1.2, -3.1], [2.75, -2.7], [2.15, .9], [1.25, 1.9], [-1.25, 1.9], [-2.15, .9]], 1.9, s).rotateY(Math.PI / 2).translate(-4.2, 8.4, 0),
    dot(s, -3.6, 8.9, 0, 1.6, 1.5, 1.7),
    box(.5, .3, 2.5, -6, 9.7, 0, s), box(.35, .5, .5, -6.72, 8.15, 0, s),
    ...[-1, 1].flatMap(side => [dot(s, -5.3, 8.3, side * 1.42, .3, .5, .18), box(.9, 2.7, .8, -5.1, 5.6, side * 1.75, s)]),
  ];
  const parts = [
    tint(new THREE.CapsuleGeometry(2.6, 11, 6, 18).rotateZ(Math.PI / 2).scale(1, 1.12, 1).translate(3.4, 3, 0), s),
    dot(s, 8.6, 3.2, 0, 3, 2.9, 3.4), dot(s, -3.4, 3.6, 0, 2.5, 3.1, 2.9), pole(1.75, 3.2, -4, 5.9, 0, s, 1.35), box(24, .5, 8.4, 0, .25, 0, s),
    ...[-1, 1].flatMap(side => [box(10.5, 1.5, 1.6, -8.2, 1.1, side * 2.1, s), dot(s, -13.4, 1.1, side * 2.1, 1, .85, .95), box(5.2, 1.3, 1.4, 7.6, 1, side * 3.6, s), dot(s, 9, 2.4, side * 2.9, 2.3, 2, 1.2)]),
    limb([[10.8, 1.6, 0], [11, 1, 2.4], [9, .8, 4.4], [6, .8, 4.8]], .35, s),
  ];
  // Eyes, brows, mouth and the headcloth's stripes stay dark enough to read from the road.
  const shade = '#6b4a28', features = [box(.3, .2, .95, -6.6, 7.3, 0, shade), ...[-1, 1].flatMap(side => [box(.34, .24, .6, -6.5, 8.72, side * .6, shade), box(.3, .1, .8, -6.42, 9.12, side * .6, shade)]),
    ...Array.from({ length: 7 }, (_, i) => [-1, 1].map(side => box(.08, .13, .95, -5.18, 5.9 + i * .5, side * (2.05 - Math.max(0, i - 3) * .1), shade))).flat()];
  const sand = new THREE.Color('#b98f58'), pale = new THREE.Color('#e3c48d');
  // Soft and hard beds of rock have worn into bands along the body.
  return joinParts([...parts.map(part => tint(part, p => sand.clone().lerp(pale, .5 + Math.sin(p.y * 6.5 + terrainNoise(p.x * .5, p.z * .5) * 3) * .35))), ...head.map(part => tint(part, p => pale.clone().lerp(sand, .25 + Math.sin(p.y * 11) * .16))), ...features]);
}

/** Saddled camel, 2.5 m tall and facing local -x. */
function camel(cloth: string, rider: boolean) {
  const coat = '#c1935a', dark = '#8d6638';
  const parts = [
    dot(coat, 0, 1.75, 0, 1, .48, .42), dot(coat, .1, 2.2, 0, .46, .48, .33), dot(coat, -.82, 1.7, 0, .4, .4, .32),
    limb([[-.9, 1.75, 0], [-1.35, 1.6, 0], [-1.62, 2.1, 0], [-1.72, 2.75, 0]], .17, coat), dot(coat, -1.95, 2.8, 0, .36, .17, .15), dot(dark, -2.22, 2.74, 0, .13, .12, .13),
    limb([[.95, 1.85, 0], [1.12, 1.5, 0], [1.1, 1.05, 0]], .04, dark),
    box(1, .08, .9, .1, 2.3, 0, cloth), ...[-1, 1].flatMap(side => [box(.95, .75, .07, .1, 1.95, side * .45, cloth), box(.95, .1, .08, .1, 1.62, side * .46, '#f1dfae'), dot(coat, -1.72, 2.98, side * .1, .05, .1, .04)]),
  ];
  for (const [x, z, lift] of [[-.72, .22, .12], [-.66, -.22, -.14], [.72, .22, -.1], [.78, -.22, .14]]) parts.push(...[limb([[x, 1.6, z], [x - .03, .9, z], [x, .12, z]], .105, coat), dot(dark, x - .05, .1, z, .17, .1, .13)].map(part => markLimb(part, Math.sign(lift), x, 1.6, .9)));
  if (rider) parts.push(dot('#f2ede2', .1, 2.85, 0, .3, .5, .32), ...headParts([.05, 3.44, 0], '#9a6a45', '#f4f0e6'), dot('#ffffff', .1, 3.58, 0, .22, .14, .22), ...[-1, 1].map(side => limb([[.05, 2.65, side * .22], [-.15, 2.4, side * .46], [-.12, 1.9, side * .55]], .1, '#f2ede2')));
  return toHumanScale(joinParts(parts));
}

/** Souvenir tent, open towards local -x. White takes the stall's cloth colour. */
function bazaarTent() {
  const parts = [box(1.1, .85, 4, -1, .43, 0, '#8a5f38'), box(1.2, .06, 4.1, -1, .88, 0, '#e8d6b0'), box(.08, 2.1, 4.4, 1.7, 1.15, 0, '#ffffff')];
  for (const x of [-1.8, 1.7]) for (const z of [-2.3, 2.3]) parts.push(pole(.06, x < 0 ? 2.4 : 2.9, x, x < 0 ? 1.2 : 1.45, z, '#6d4a2c'));
  for (let i = 0; i < 8; i++) {
    const z = -2.1 + i * .6, color = i % 2 ? '#f5ead0' : '#ffffff';
    parts.push(slab([[-2.15, 2.32], [1.75, 2.88], [1.75, 2.96], [-2.15, 2.4]], .6, color).translate(0, 0, z), box(.05, .34, .58, -2.15, 2.2, z, color));
  }
  const goods = ['#c9912c', '#2f7f8a', '#b4442f', '#e7d8b0', '#4a3f86'];
  for (let i = 0; i < 10; i++) parts.push(i % 3 ? tint(new THREE.ConeGeometry(.17, .28 + wave(i) * .16, 4).translate(-1.1 + (i % 2) * .3, 1.06, -1.8 + i * .4), goods[i % 5]) : dot(goods[i % 5], -.95, 1.12, -1.8 + i * .4, .13, .22, .13));
  for (let i = 0; i < 3; i++) parts.push(box(.06, 1.1, .9, 1.62, 1.5, -1.3 + i * 1.3, goods[(i + 2) % 5]), box(.07, .16, .92, 1.6, 1.5, -1.3 + i * 1.3, '#f3dfa6'));
  return joinParts(parts);
}
function tourist(shirt: string, kind: number) {
  return person({ pose: (['photo', 'stand', 'phone', 'photo'] as const)[kind % 4], top: shirt, bottom: '#ffffff', legs: kind % 3 === 1 ? 'skirt' : kind % 3 ? 'shorts' : 'trousers', hair: kind % 2 ? 'long' : 'short', sunHat: '#e9d7a8', skin: kind % 2 ? '#e0b08c' : '#c98f68' });
}
/** Slender mosque tower on Cairo's horizon. */
function minaret() {
  return joinParts([box(2.6, 9, 2.6, 0, 4.5, 0, '#d9c094'), pole(1, 8, 0, 13, 0, '#e2cba0', .85), pole(1.6, .5, 0, 9.2, 0, '#c9ae80'), pole(1.4, .5, 0, 17, 0, '#c9ae80'), pole(.6, 2.6, 0, 18.4, 0, '#e2cba0'), dot('#b99a66', 0, 20.2, 0, .85, 1.3, .85), pole(.08, 1.6, 0, 22, 0, '#d2a23c')]);
}

export function addGizaScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, groundAt, strew, ring } = site, landmark = landmarkPlacer(group), stone = stoneMaterial();
  for (const [x, z, half, height, courses, casing] of PYRAMIDS) landmark(pyramid(half, height, courses, casing), masonryMaterial(height / courses), x, z, 0, x || z ? -.4 : .05);
  // Entrance on the face beside the start straight, under its gabled lintel.
  landmark(joinParts([box(1.6, 2, 1, 0, 1, 0, '#21180f'), ...[-1, 1].map(side => box(2.4, .55, 1.4, 0, 0, 0, '#d8b57c').rotateZ(side * -.62).translate(side * .85, 2.65, 0)), ...[-1, 1].map(side => box(.6, 2.2, 1.3, side * 1.1, 1.1, 0, '#cda66c'))]), painted(.95), 0, 15.4, 0, 2.7);

  const statue = facing(SPHINX.x, SPHINX.z, -12, 26);
  landmark(sphinx(), stoneMaterial(.6, .15), SPHINX.x, SPHINX.z, statue);
  const free = (s: { x: number; z: number }, gap = 0) => Math.hypot(s.x - SPHINX.x, s.z - SPHINX.z) > 15 + gap && PYRAMIDS.every(([x, z, half]) => Math.max(Math.abs(s.x - x), Math.abs(s.z - z)) > half + .6 + gap);
  // Fallen blocks around the foot of each pyramid, and low walls of the workers' tombs.
  const rubble: Placement[] = PYRAMIDS.flatMap(([x, z, half], n) => Array.from({ length: n ? 26 : 34 }, (_, i) => {
    const side = i % 4, u = (wave(i, n) * 2 - 1) * half, v = half + .4 + wave(i, n + 9) * 1.8, size = .45 + wave(i, n + 5) * .6;
    const [px, pz] = [[u, v], [v, u], [u, -v], [-v, u]][side];
    return { x: x + px, z: z + pz, y: .1 + size * .3, turn: wave(i, n + 3) * 3, scale: [size * 1.4, size, size] as const };
  })).filter(s => distanceToRoad(path, s) > track.halfWidth + 2.2);
  group.add(scatter(tint(new THREE.BoxGeometry(1, 1, 1), '#d6b27a'), stone, rubble));
  const tombs = ring(34, 60, 22, 6).filter(s => free(s, 7) && distanceToRoad(path, s) > track.halfWidth + 14).map(({ x, z, i }) => ({ x, z, y: groundAt(x, z) - .3, turn: Math.round(wave(i, 7)) * Math.PI / 2, scale: [5 + wave(i, 8) * 5, 1.4 + wave(i, 9) * 1.6, 3 + wave(i, 10) * 3] as const }));
  group.add(scatter(tint(new THREE.CylinderGeometry(.62, .7071, 1, 4, 1).rotateY(Math.PI / 4).translate(0, .5, 0), '#c8a26a'), stone, tombs));

  // Life along the road. Models face local -x.
  const roadside = (count: number, offset: number, phase: number, salt: number) => alongRoad(track, count, phase).map((p, i) => { const side = wave(i, salt) > .38 ? 1 : -1; return { ...beside(p, side, offset), p, side, i, turn: p.heading + (side > 0 ? Math.PI : 0) }; }).filter(s => free(s) && distanceToRoad(path, s) > track.halfWidth + offset - .3);
  const tents = roadside(15, 6, .5, 12).filter(s => s.side > 0);
  ['#c2452f', '#2f7f8a', '#d1952b'].forEach((color, kind) => group.add(scatter(bazaarTent(), painted(.85), tents.filter((_, i) => i % 3 === kind).map(({ x, z, turn }) => ({ x, z, turn, color })))));
  const apart = (s: { x: number; z: number }, gap: number) => tents.every(t => Math.hypot(t.x - s.x, t.z - s.z) > gap);
  const caravans = [.12, .22, .33, .47, .62, .78, .88].flatMap((lap, n) => alongRoad(track, 50, lap).slice(Math.floor(lap * 50), Math.floor(lap * 50) + 4).map((p, i) => ({ ...beside(p, n % 3 === 1 ? -1 : 1, n % 3 === 1 ? 2.6 : 3.4 + n % 2 * 7), turn: p.heading - Math.PI / 2, i: i + n, n, behind: i * 5.4 }))).filter(s => apart(s, 4) && free(s) && distanceToRoad(path, s) > track.halfWidth + 2);
  // Each caravan follows its leader along one track in the sand.
  const leaders = caravans.filter((c, i) => caravans.findIndex(o => o.n === c.n) === i);
  ['#b3322c', '#2b6f86', '#7a3f8c'].forEach((cloth, kind) => site.crowd.push({ figures: [{ geometry: camel(cloth, kind < 2), material: painted(.95) }], spots: caravans.filter(c => c.i % 3 === kind).map(c => { const { x, z } = leaders.find(o => o.n === c.n)!; return { x, z, y: .1, behind: c.behind }; }), speed: 1.05, swing: .3, cycle: 2.5, lane: 1.2, reach: 30, least: 15, room: 2.9 }));
  const visitors = roadside(70, 2.2, .2, 31).filter(s => apart(s, 3) && caravans.every(c => Math.hypot(c.x - s.x, c.z - s.z) > 2)).map((s, i) => ({ x: s.x, z: s.z, turn: s.turn + (wave(i, 33) - .5) * 2.4, scale: .95 + wave(i, 34) * .15, i }));
  const shirts = ['#c9604c', '#4a7ba0', '#ece6d6', '#5b8f6c', '#d8b36a', '#3c4250'], cloth = ['#5b5648', '#3f4d63', '#8a7a5e', '#cbb894'];
  [0, 1, 2, 3].forEach(kind => site.crowd.push({ figures: [{ geometry: tourist('#ffffff', kind), material: painted(.9) }], spots: visitors.filter(v => v.i % 7 === kind).map(v => ({ ...v, y: .1 })), ...STAND, tops: shirts, bottoms: cloth }));
  [0, 1, 2].forEach(kind => site.crowd.push({ figures: [{ geometry: person({ pose: 'walk', top: '#ffffff', bottom: '#ffffff', legs: (['trousers', 'skirt', 'shorts'] as const)[kind], hair: kind === 1 ? 'long' : 'short', sunHat: '#dcc48e', bag: kind === 1 ? undefined : '#5d6a4e' }), material: painted(.9) }], spots: visitors.filter(v => v.i % 7 === kind + 4).map(v => ({ ...v, y: .1 })), ...WALK, speed: 1.2, tops: shirts, bottoms: cloth }));
  group.add(createPalmTrees(roadside(34, 9, .7, 41).filter(s => s.side > 0 && apart(s, 4.5) && free(s, 2)).map((s, i) => ({ x: s.x, z: s.z, turn: i * 2.3, size: 1.1 + wave(i, 43) * .5 }))));
  group.add(scatter(boulder(1, 5, '#94703f', '#dcb981', .7), stone, strew(110, 2.4, 13, r => .12 + r * r * .9).filter(s => free(s) && apart(s, 3.4))));

  // Cairo in the haze to the east.
  const town = Array.from({ length: 90 }, (_, i) => { const angle = (i / 90 - .5) * 2.1 + .1, r = 138 + wave(i, 50) * 46; return { x: Math.cos(angle) * r, z: Math.sin(angle) * r, y: -1, turn: wave(i, 51), scale: [6 + wave(i, 52) * 7, 6 + wave(i, 53) * 10, 6 + wave(i, 54) * 6] as const }; });
  group.add(scatter(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), towerMaterial('#cbb084', 0), town, false));
  group.add(scatter(minaret(), painted(.9), [[118, -34], [112, 22], [104, 56], [126, -4]].map(([x, z]) => ({ x, z, scale: 1.25 })), false));

  if (typeof document === 'undefined') return;
  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS, SIGN_COLORS), roughness: .7 });
  tents.forEach((t, i) => landmark(signPlate(i % 6, 3.8, .55), signs, t.x - Math.cos(t.turn) * 2.25, t.z + Math.sin(t.turn) * 2.25, t.turn, 2.9));
  const board = (row: number, lap: number, side: number, offset: number) => {
    const p = alongRoad(track, 200, 0)[Math.round(lap * 200)], spot = beside(p, side, offset), turn = p.heading + (side > 0 ? Math.PI : 0);
    landmark(signPlate(row, 5.4, .9), signs, spot.x, spot.z, turn, 1.7);
    landmark(joinParts([-2, 2].map(z => pole(.09, 1.6, 0, .8, z, '#6d4a2c'))), painted(), spot.x, spot.z, turn);
  };
  board(6, .965, -1, 2.4); board(7, .055, 1, 3);
}
