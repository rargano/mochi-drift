import * as THREE from 'three';
import { distanceToRoad, trackFrame, type TrackDefinition } from '@mochi-drift/shared';
import { terrainNoise } from './ground-surface';
import { leafMaterial, leafyTree } from './foliage';
import { headParts, person, toHumanScale, WALK } from './people';
import { createPalmTrees } from './palm-trees';
import { box, dot, joinParts, limb, pole, scatter, tint, type Placement } from './prop-geometry';
import { GLASS, alongRoad, facing, landmarkPlacer, lampPost, stoneMaterial, towerMaterial, wave, type Site } from './scenery-kit';
import { foodCart, slab, songthaew } from './thai-landmarks';
import { addStreet, signPlate, signTexture } from './thai-scenery';

const SIGNS = ['พัทยา วอล์กกิ้งสตรีท', 'ซีฟู้ดริมหาด', 'นวดเท้าชายหาด', 'เช่าเจ็ตสกี', 'มะพร้าวน้ำหอม', 'ท่าเรือบาลีฮาย', 'โรงแรมหาดทราย', 'เกาะล้าน 45 นาที'];
const SIGN_COLORS = ['#7a1f6b', '#c4452f', '#2f7a5a', '#1f6fae', '#3f8a3a', '#1c4f86', '#a87a1c', '#1f7f96'];
type Line = readonly [number, number, number, number];
const LETTERS: Record<string, readonly Line[]> = {
  P: [[0, 0, 0, 1.4], [0, 1.4, .75, 1.4], [.75, 1.4, .75, .7], [.75, .7, 0, .7]], A: [[0, 0, .42, 1.4], [.42, 1.4, .84, 0], [.17, .5, .67, .5]], T: [[0, 1.4, .84, 1.4], [.42, 1.4, .42, 0]],
  Y: [[0, 1.4, .42, .7], [.84, 1.4, .42, .7], [.42, .7, .42, 0]], C: [[.8, 1.4, 0, 1.4], [0, 1.4, 0, 0], [0, 0, .8, 0]], I: [[.4, 0, .4, 1.4]],
};
/** Block capitals built from bars, read by someone standing in front of local -x. */
function lettering(text: string) {
  const parts: THREE.BufferGeometry[] = [], start = -text.length * .575;
  [...text].forEach((letter, i) => (LETTERS[letter] ?? []).forEach(([u, v, x, y]) => parts.push(
    tint(new THREE.BoxGeometry(.22, .2, Math.hypot(x - u, y - v) + .2).rotateX(-Math.atan2(y - v, x - u)).translate(0, (v + y) / 2, start + i * 1.15 + (u + x) / 2), '#ffffff'))));
  return joinParts(parts);
}

/** Sea-view hotel with a balcony on every room. White takes the instance colour. */
function hotel(floors: number, seed: number) {
  const width = 22, storey = 3.1, height = floors * storey + 4, parts = [box(9, height, width, 1, height / 2, 0, '#ffffff'), box(12, 4, width + 3, -.6, 2, 0, '#d9d2c4'), box(.1, 2.8, width - 1, -6.65, 1.7, 0, GLASS), box(5, .3, width * .5, -8.2, 4, 0, '#f3efe6')];
  for (let floor = 0; floor < floors; floor++) {
    const y = 4 + floor * storey;
    parts.push(box(.1, 2.2, width - 1, -3.56, y + 1.5, 0, GLASS), box(1.5, .2, width, -4.2, y + .1, 0, '#f6f3ec'), box(.08, .85, width, -4.92, y + .65, 0, seed % 2 ? '#9cc7d2' : '#f6f3ec'));
  }
  for (let i = 0; i <= 6; i++) parts.push(box(1.5, height - 4, .2, -4.2, 4 + (height - 4) / 2, -width / 2 + i * width / 6, '#f6f3ec'));
  parts.push(box(10, .8, width + .6, .8, height + .4, 0, '#efeae0'), box(4, 3, 6, 2, height + 2, seed % 2 ? 5 : -5, '#d5cdbd'));
  return joinParts(parts);
}
/** Low beach bar with an awning, open to local -x. */
function beachBar() {
  const parts = [box(6, 4.2, 7, 1, 2.1, 0, '#ffffff'), box(.1, 2.4, 6.2, -2.05, 1.5, 0, '#4a2f45'), box(.7, 1.1, 5.4, -3.4, .55, 0, '#8a5a34'), box(.9, .08, 5.6, -3.4, 1.14, 0, '#d9b27a'), box(6.4, .4, 7.4, 1, 4.4, 0, '#efe6d5')];
  for (let i = 0; i < 7; i++) parts.push(slab([[-4.6, 2.75], [-2, 3.5], [-2, 3.6], [-4.6, 2.85]], 1, i % 2 ? '#f5efe2' : '#ffffff').translate(0, 0, -3 + i));
  for (let i = 0; i < 5; i++) parts.push(pole(.05, .75, -4.3, .38, -2 + i, '#5a5f66'), tint(new THREE.CylinderGeometry(.24, .24, .09, 12).translate(-4.3, .78, -2 + i), '#d8492f'));
  return joinParts(parts);
}

/** Beach umbrella over two loungers, which face local -x. */
function umbrella(cloth: string) {
  const parts = [pole(.045, 2.5, .3, 1.25, 0, '#f1ece0'), dot(cloth, .3, 2.66, 0, .08, .1, .08)];
  for (let i = 0; i < 10; i++) parts.push(tint(new THREE.ConeGeometry(1.55, .62, 1, 1, true, i / 10 * Math.PI * 2, Math.PI / 5).translate(.3, 2.32, 0), i % 2 ? '#fbf6ea' : cloth));
  for (const z of [-.72, .72]) parts.push(box(1.35, .1, .6, -.35, .36, z, cloth), box(.75, .1, .6, 0, 0, 0, cloth).rotateZ(.75).translate(.55, .58, z), box(.06, .32, .5, -.9, .16, z, '#e9e2d2'), box(.06, .32, .5, .25, .16, z, '#e9e2d2'));
  parts.push(tint(new THREE.CylinderGeometry(.26, .26, .05, 12).translate(-.1, .5, 0), '#f6f1e4'), pole(.03, .5, -.1, .25, 0, '#9a9a94'));
  return toHumanScale(joinParts(parts));
}
function bather(suit: string, standing: boolean, kind: number) {
  const woman = kind % 2 === 0, look = { top: woman ? suit : '#c08a60', bottom: suit, legs: woman ? 'bare' : 'shorts', sleeves: 'none', hair: woman ? 'long' : 'short', skin: '#c08a60', shoes: '#c08a60' } as const;
  if (standing) return person({ ...look, pose: 'walk' });
  // On its back along the lounger, with the shoulders raised by the headrest.
  const figure = person({ ...look, pose: 'stand' }).rotateZ(-Math.PI / 2).translate(-1.18, .62, 0), position = figure.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) + Math.max(0, position.getX(i) - .15) * .62);
  figure.computeVertexNormals();
  return figure;
}

/** Boats point along local -x and float at y = 0. */
function speedboat() {
  const hull = slab([[-3.6, .95], [-2.9, .2], [-2, -.15], [2.6, -.15], [2.8, .95]], 1.9, '#ffffff'), stripe = slab([[-3.35, .72], [-3.2, .5], [2.75, .5], [2.76, .72]], 1.94, '#1f6fae');
  const parts = [hull, stripe, box(3.8, .1, 1.6, .7, .92, 0, '#c9a877'), box(.08, .6, 1.5, -1.1, 1.3, 0, '#7fb0c2'), box(2.7, .08, 1.8, .5, 2.25, 0, '#2a72ad'), box(.5, .8, .5, 2.95, .8, 0, '#22262b')];
  for (const x of [-.7, 1.7]) for (const z of [-.8, .8]) parts.push(pole(.035, 1.35, x, 1.58, z, '#dfe4e6'));
  for (const x of [0, 1]) parts.push(box(.4, .35, 1.3, x, 1.12, 0, '#f3efe6'));
  return joinParts(parts);
}
function jetSki() {
  return toHumanScale(joinParts([slab([[-1.35, .45], [-.9, .05], [1.1, .05], [1.2, .4], [.2, .5], [-.3, .85], [-.7, .8]], .72, '#ffffff'), box(.9, .2, .42, .5, .6, 0, '#25282d'), box(.08, .08, .8, -.4, 1.02, 0, '#25282d'), dot('#e8702a', .3, 1.15, 0, .2, .32, .24), ...headParts([.24, 1.62, 0], '#c08a60', '#241813'), ...[-1, 1].map(s => limb([[.25, 1.32, s * .2], [-.1, 1.15, s * .32], [-.38, 1.05, s * .3]], .05, '#d39a6c'))]));
}
function bananaBoat() {
  const parts = [limb([[-3.1, .75, 0], [-2.4, .4, 0], [0, .32, 0], [2.4, .4, 0], [2.9, .6, 0]], .34, '#ffd21f'), ...[-1, 1].map(s => limb([[-2.2, .18, s * .55], [2.4, .18, s * .55]], .2, '#f2b51a'))];
  for (let i = 0; i < 4; i++) parts.push(dot(['#e8502f', '#2f8fc4', '#46a35a', '#e8702a'][i], -1.5 + i, .95, 0, .18, .3, .23), ...headParts([-1.5 + i, 1.42, 0], '#c08a60', '#241813'));
  return toHumanScale(joinParts(parts));
}
function sailboat() {
  return joinParts([slab([[-2.7, .8], [-2.1, .1], [2, .1], [2.4, .75]], 1.2, '#f7f4ec'), pole(.05, 7, 0, 4, 0, '#c9cdd0'), slab([[.12, 1.4], [2.5, 1.5], [.12, 7.2]], .04, '#ffffff'), slab([[-.12, 1.5], [-2.3, 1.2], [-.12, 6.2]], .04, '#ef6a4e')]);
}
/** Canopy, harness and rider towed above the bay. */
function parasail() {
  const colors = ['#e8432f', '#ffc928', '#2f8fd0', '#f6f2e8'], parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) parts.push(tint(new THREE.SphereGeometry(3.2, 3, 7, i / 12 * Math.PI * 2, Math.PI / 6, 0, 1.25).scale(1, .72, 1), colors[i % 4]));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; parts.push(limb([[Math.cos(a) * 3, .75, Math.sin(a) * 3], [Math.cos(a) * 1.5, -1.6, Math.sin(a) * 1.5], [0, -4, 0]], .025, '#e9e6dc')); }
  parts.push(dot('#e8702a', 0, -4.5, 0, .2, .34, .24), ...headParts([0, -3.98, 0], '#c08a60', '#241813'), limb([[0, -4.8, .1], [-.2, -5.2, .1], [0, -5.6, .1]], .08, '#d39a6c'), limb([[0, -4.6, 0], [-6, -9, 0], [-13, -13.4, 0]], .03, '#d8d4c8'));
  return joinParts(parts);
}
function pier() {
  const parts = [box(6, .4, 46, 0, 1.3, 0, '#b9b3a6'), box(20, .4, 9, 0, 1.3, 23, '#b9b3a6')];
  for (let z = -21; z <= 21; z += 6) for (const x of [-2.4, 2.4]) parts.push(pole(.28, 2.2, x, .3, z, '#8f897d'), pole(.05, 1, x * 1.15, 2, z, '#e8e4da'));
  for (const x of [-2.76, 2.76]) parts.push(box(.06, .08, 45, x, 2.5, 0, '#e8e4da'));
  for (const x of [-8.5, 8.5]) for (const z of [20, 26]) parts.push(pole(.3, 2.2, x, .3, z, '#8f897d'));
  // Terminal roof, then the harbour light.
  parts.push(slab([[-6, 4.6], [0, 6.6], [6, 4.6], [6, 4.8], [0, 6.9], [-6, 4.8]], 8, '#2a72ad').translate(-2, 0, 23), ...[-7, 3].flatMap(x => [20, 26].map(z => pole(.14, 3.2, x, 3.1, z, '#f3efe6'))));
  for (let i = 0; i < 5; i++) parts.push(pole(1.1 - i * .1, 2, 7.5, 2.5 + i * 2, 23, i % 2 ? '#d8402f' : '#f7f4ec', 1 - i * .1));
  parts.push(pole(.9, .2, 7.5, 11.6, 23, '#3a3f45'), dot('#ffe9a0', 7.5, 12.2, 23, .45, .6, .45), tint(new THREE.ConeGeometry(.8, .7, 12).translate(7.5, 13.1, 23), '#d8402f'));
  return joinParts(parts);
}
/** Neon gateway across the road; traffic passes along local x. */
function neonArch(half: number) {
  const parts: THREE.BufferGeometry[] = [], reach = half + 3.2;
  for (const side of [-1, 1]) {
    parts.push(box(1.5, 11.4, 1.5, 0, 5.7, side * reach, '#3a2147'), box(1.7, .5, 1.7, 0, 11.6, side * reach, '#ffcf3f'));
    for (let i = 0; i < 7; i++) parts.push(box(1.58, .16, 1.58, 0, 1.6 + i * 1.4, side * reach, ['#ff4f9a', '#37d0e6', '#ffcf3f'][i % 3]));
  }
  parts.push(box(.7, 2.6, reach * 2, 0, 10.2, 0, '#3a2147'), box(.8, .16, reach * 2, 0, 8.95, 0, '#37d0e6'), box(.8, .16, reach * 2, 0, 11.45, 0, '#ff4f9a'));
  for (let i = 0; i <= 16; i++) { const t = i / 16 * 2 - 1; parts.push(dot(i % 2 ? '#ffcf3f' : '#ff4f9a', 0, 11.8 + (1 - t * t) * 1.9, t * reach * .8, .3, .3, .3)); }
  return joinParts(parts);
}

export function addPattayaScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, ring } = site, landmark = landmarkPlacer(group);
  addStreet(group, track, site, '#c0392b', ['#cdbb9c', '#c5b292', '#d2c2a5']);
  const town = (s: { z: number }) => s.z < -38, clear = (s: { x: number; z: number }, away: number) => distanceToRoad(path, s) > track.halfWidth + away - .3;
  const spots = (count: number, offset: number, phase: number, side: number) => alongRoad(track, count, phase).map((p, i) => ({ ...beside(p, side, offset), p, i, turn: p.heading + (side > 0 ? Math.PI : 0) })).filter(s => clear(s, offset));

  // Beach side: umbrellas in rows, both around the lagoon and on the open sea.
  const loungers = [-1, 1].flatMap(side => [5.9, 9.2].flatMap((offset, row) => spots(60, offset, .3 + row * .4, side).filter(s => !(side > 0 && s.z < -20) && wave(s.i, side + row + 3) > .34).map(s => ({ x: s.x, z: s.z, turn: s.turn + Math.PI, i: s.i + row }))));
  ['#e8432f', '#2f8fd0', '#ffb81f', '#2fa36b'].forEach((cloth, kind) => group.add(scatter(umbrella(cloth), painted(.85), loungers.filter(s => s.i % 4 === kind))));
  const people = loungers.filter((_, i) => i % 2 === 0).map((s, i) => ({ x: s.x + Math.sin(s.turn) * .864, z: s.z + Math.cos(s.turn) * .864, turn: s.turn, i }));
  const walkers = [-1, 1].flatMap(side => spots(46, 3.2, .6, side)).map((s, i) => ({ x: s.x, y: .2, z: s.z, turn: s.p.heading + (i % 2 ? 1 : -1) * Math.PI / 2, i }));
  ['#d8317a', '#2f6fae', '#ffb81f'].forEach((suit, kind) => { group.add(scatter(bather(suit, false, kind), painted(.8), people.filter(p => p.i % 3 === kind))); site.crowd.push({ figures: [{ geometry: bather(suit, true, kind), material: painted(.8) }], spots: walkers.filter(p => p.i % 3 === kind), ...WALK, speed: 1.2 }); });

  const palms = [-1, 1].flatMap(side => spots(40, 4.3, .5, side)).map((s, i) => ({ x: s.x, z: s.z, turn: i * 2.4, size: 1.15 + wave(i, 8) * .5 }));
  group.add(createPalmTrees(palms));
  const parked = (count: number, phase: number, offset: number) => [-1, 1].flatMap(side => spots(count, offset, phase, side).filter(s => wave(s.i, side + 20) > .5)).map(s => ({ x: s.x, y: .2, z: s.z, turn: s.p.heading, i: s.i, face: s.turn }));
  // Pattaya's shared taxis are dark blue.
  const buses = parked(15, .2, 2.2);
  group.add(scatter(songthaew(), painted(.45, .15), buses.map(s => ({ ...s, color: '#2b4f9a' }))));
  const apart = (s: { x: number; z: number }, others: readonly { x: number; z: number }[], gap: number) => others.every(o => Math.hypot(o.x - s.x, o.z - s.z) > gap);
  const carts = parked(22, .75, 3).filter(s => apart(s, buses, 4.5));
  group.add(scatter(foodCart(), painted(.7), carts.map((s, i) => ({ x: s.x, y: .2, z: s.z, turn: s.face, color: ['#c9483a', '#2f7a5a', '#e0a92e', '#4a6fae'][i % 4] }))));
  group.add(scatter(lampPost(), painted(.45, .6), [-1, 1].flatMap(side => spots(9, 1.3, side > 0 ? .1 : .6, side)).map(s => ({ x: s.x, y: .2, z: s.z, turn: s.turn }))));

  // Town side: bars on the pavement, hotels behind them, towers on the skyline.
  const bars = Array.from({ length: 11 }, (_, i) => ({ x: -44 + i * 9.4, z: -44.5, turn: -Math.PI / 2 + Math.PI, i })).filter(s => clear(s, 7) && Math.abs(s.x + 6) > 5);
  group.add(scatter(beachBar(), painted(.8), bars.map(s => ({ ...s, color: ['#e9836b', '#5fb0b7', '#f0c05a', '#c98bc0', '#8fc07a'][s.i % 5] }))));
  const hotels = Array.from({ length: 6 }, (_, i) => ({ x: -38 + i * 27, z: -64 - (i % 2) * 5, turn: Math.PI / 2, i }));
  [9, 13, 7].forEach((floors, kind) => group.add(scatter(hotel(floors, kind), painted(.6), hotels.filter(h => h.i % 3 === kind).map(h => ({ ...h, color: ['#f3eee4', '#e8d8bf', '#dfe6e8'][kind] })))));
  const skyline = Array.from({ length: 46 }, (_, i) => ({ x: -62 + i * 4.6 + wave(i, 1) * 4, z: -92 - wave(i, 2) * 48, y: 0, turn: (wave(i, 3) - .5) * .5, scale: [10 + wave(i, 4) * 7, 22 + wave(i, 5) ** 2 * 56, 10 + wave(i, 6) * 6] as const }));
  ['#e9e4d8', '#b9cdd6'].forEach((color, kind) => group.add(scatter(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), towerMaterial(color, 0), skyline.filter((_, i) => i % 2 === kind), false)));

  // Pratumnak hill with the city's giant sign.
  const hill = { x: -96, z: -70 }, grass = new THREE.Color('#2f4c25'), leaf = new THREE.Color('#5f8a43'), look = facing(hill.x, hill.z, -20, -8);
  const mound = (x: number, z: number, sx: number, sy: number, sz: number, y = -4) => landmark(tint(new THREE.SphereGeometry(1, 40, 20).scale(sx, sy, sz), p => grass.clone().lerp(leaf, terrainNoise(p.x * .35, p.z * .35 + p.y * .4))), stoneMaterial(.42, .7), x, z, 0, y).castShadow = false;
  mound(hill.x, hill.z, 36, 27, 30);
  const crest = { x: hill.x - Math.cos(look) * 24, z: hill.z + Math.sin(look) * 24 };
  landmark(lettering('PATTAYA CITY').scale(3, 3, 3), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, emissive: '#ffffff', emissiveIntensity: .12 }), crest.x, crest.z, look, 15.2);
  // A terrace and its posts carry the letters clear of the trees.
  landmark(joinParts([box(1.6, .5, 43, 0, 0, 0, '#cfc8ba'), ...Array.from({ length: 10 }, (_, i) => pole(.35, 16, 1, -8, -20 + i * 4.4, '#a8a194'))]), painted(.8), crest.x, crest.z, look, 14.9);
  const woods = Array.from({ length: 90 }, (_, i) => { const a = i * 2.4, r = Math.sqrt(wave(i, 60)) * .86; return { x: hill.x + Math.cos(a) * r * 36, y: -4.6 + 27 * Math.sqrt(1 - r * r), z: hill.z + Math.sin(a) * r * 30, turn: i, scale: 1 + wave(i, 61) * .7 }; }).filter(s => Math.hypot(s.x - crest.x, s.z - crest.z) > 7 && (-(s.x - hill.x) * Math.cos(look) + (s.z - hill.z) * Math.sin(look) < 13));
  group.add(scatter(leafyTree(undefined, undefined, 10), leafMaterial(), woods, false));
  group.add(scatter(leafyTree(undefined, undefined, 10), leafMaterial(), Array.from({ length: 30 }, (_, i) => ({ x: -50 + i * 5.4, z: -54 - wave(i, 64) * 2, turn: i, scale: 1 + wave(i, 65) * .4 })).filter(s => clear(s, 12)), false));

  // Out on the water: Koh Larn, the pier and the holiday fleet.
  for (const [x, z, a, b, c] of [[24, 168, 48, 15, 14], [62, 176, 30, 10, 12], [-14, 178, 26, 8, 11]]) mound(x, z, a, b, c, -1.5);
  landmark(pier(), painted(.8), 26, 69, 0, 0);
  const lagoon: readonly (readonly [number, number, number])[] = [[-30, 3, .4], [-12, -4, 2.6], [8, 4, 3.5], [30, -3, .2]], water = (s: { x: number; z: number }) => clear(s, 11) && !town(s);
  const fleet = [...ring(30, 66, 34, 11), ...ring(16, 104, 34, 13)].filter(s => water(s) && s.z > -26 && !(Math.abs(s.x - 26) < 13 && s.z > 44 && s.z < 100)).map(s => ({ x: s.x, z: s.z, turn: wave(s.i, 15) * 6.3, i: s.i }));
  group.add(scatter(speedboat(), painted(.35, .05), [...lagoon.filter((_, i) => i % 2 === 0).map(([x, z, turn]) => ({ x, z, turn })), ...fleet.filter(s => s.i % 3 === 0), { x: 19, z: 78, turn: 1.6 }, { x: 33, z: 72, turn: -1.5 }, { x: 33, z: 82, turn: -1.6 }]));
  group.add(scatter(sailboat(), painted(.5), fleet.filter(s => s.i % 3 === 1).map(s => ({ ...s, scale: 1.35 }))));
  group.add(scatter(bananaBoat(), painted(.4), [...lagoon.filter((_, i) => i % 2 === 1).map(([x, z, turn]) => ({ x, z, turn })), ...fleet.filter(s => s.i % 6 === 2)]));

  // Jet skis lap the bay and parasails drift over it.
  const riders = [0, 1, 2, 3, 4].map(i => { const mesh = landmark(jetSki(), painted(.35), 0, 0); return { mesh, i }; });
  const chutes = [0, 1, 2].map(i => landmark(parasail(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }), 0, 0));
  const tugs = chutes.map(() => landmark(speedboat(), painted(.35, .05), 0, 0));
  let time = 0;
  const animate = (dt: number) => {
    time += dt;
    for (const { mesh, i } of riders) {
      const inner = i < 2, a = time * (inner ? .16 : .1) * (i % 2 ? 1 : -1) + i * 1.9, [cx, cz, rx, rz] = inner ? [0, 0, 34, 6] : [i * 26 - 90, 78, 15, 11];
      mesh.position.set(cx + Math.cos(a) * rx, .12 + Math.sin(time * 3 + i) * .06, cz + Math.sin(a) * rz);
      const way = i % 2 ? 1 : -1; mesh.rotation.y = Math.atan2(Math.cos(a) * rz * way, Math.sin(a) * rx * way);
    }
    chutes.forEach((chute, i) => {
      const a = time * .045 + i * 2.1, x = -6 + i * 26 - 34 + Math.cos(a) * 16, z = 96 + Math.sin(a) * 12, turn = Math.atan2(Math.cos(a) * 12, Math.sin(a) * 16);
      chute.position.set(x, 14 + Math.sin(time * .4 + i) * .7, z); chute.rotation.y = turn;
      tugs[i].position.set(x - Math.cos(turn) * 13, .1, z + Math.sin(turn) * 13); tugs[i].rotation.y = turn;
    });
  };
  animate(0);

  const gate = trackFrame(track, .47);
  landmark(neonArch(track.halfWidth), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, emissive: '#5a2a55', emissiveIntensity: .35 }), gate.x, gate.z, gate.heading + Math.PI / 2);
  if (typeof document === 'undefined') return animate;
  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS, SIGN_COLORS), roughness: .6, emissive: '#ffffff', emissiveIntensity: .18 });
  signs.emissiveMap = signs.map;
  const name = signPlate(0, 14, 1.9); name.scale(5, 1, 1);
  landmark(name, signs, gate.x, gate.z, gate.heading + Math.PI / 2, 10.3);
  const plate = (row: number, width: number, height: number, s: Placement & { turn: number }, away: number, y: number) => landmark(signPlate(row, width, height), signs, s.x + Math.cos(s.turn) * away, s.z - Math.sin(s.turn) * away, s.turn, y);
  bars.forEach((b, i) => plate([1, 2, 4, 3, 7][i % 5], 6, .85, b, -2.25, 4.1));
  hotels.forEach(h => plate(6, 11, 1.5, h, -6.8, 5));
  plate(5, 10, 1.4, { x: 26, z: 48, turn: Math.PI / 2 }, 0, 4.4);
  landmark(joinParts([-3.2, 3.2].map(z => pole(.14, 4.4, 0, 2.2, z, '#f3efe6'))), painted(.6), 26, 48, Math.PI / 2, 0);
  return animate;
}
