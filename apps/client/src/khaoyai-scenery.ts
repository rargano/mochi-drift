import * as THREE from 'three';
import { distanceToRoad, trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { ridge } from './chiangmai-scenery';
import { terrainNoise } from './ground-surface';
import { addVerge, leafMaterial, leafyTree } from './foliage';
import { addTownsfolk } from './people';
import { box, joinParts, pole, scatter, tint, type Placement } from './prop-geometry';
import { sweepAlong } from './road-sweep';
import { alongRoad, stoneMaterial, wave, type Site } from './scenery-kit';
import { blob, foodCart, slab, tube } from './thai-landmarks';
import { nearestLap, signPlate, signTexture } from './thai-scenery';

const SIGNS = ['น้อยหน่าปากช่อง', 'ข้าวโพดหวาน', 'องุ่นเขาใหญ่', 'กาแฟริมเขื่อน', 'นมสดปากช่อง', 'ของฝากโคราช', 'เขื่อนลำตะคอง · นครราชสีมา', 'ถนนมิตรภาพ · เขาใหญ่'];

/** Wind turbine tower; the rotor is a separate mesh so it can turn. */
function turbineTower() { return joinParts([pole(.95, 34, 0, 17, 0, '#f2f4f5', .5), box(1.5, 1.5, 4, 0, 34.4, -.4, '#eceff0')]); }
function turbineRotor() {
  const blade = [[-.35, 0], [-.95, 2.6], [-.5, 9], [-.08, 17], [.12, 17], [.45, 0]] as const;
  return joinParts([blob('#e3e7e9', 0, 0, .3, .85, .85, 1), ...[0, 1, 2].map(i => slab(blade, .18, '#f7f8f9').rotateZ(i * Math.PI * 2 / 3))]);
}

/** Concrete viaduct along local x. Piers are left out wherever `blocked` says a road passes below. */
function viaduct(length: number, height: number, width: number, blocked: (along: number) => boolean, rail: boolean) {
  const parts = [box(length, 1.1, width, 0, height, 0, '#c2beb4'), box(length, .7, width * .5, 0, height - .8, 0, '#aeaaa0')];
  for (const side of [-1, 1]) parts.push(box(length, .9, .25, 0, height + .95, side * (width / 2 - .1), '#d2cec4'));
  for (let x = -length / 2 + 8; x < length / 2; x += 16) if (!blocked(x)) parts.push(box(1.7, height - .8, 2.2, x, (height - .8) / 2, 0, '#b5b1a7'), box(1.9, 1.1, width * .72, x, height - 1.5, 0, '#aeaaa0'));
  if (rail) for (const track of [-1, 1]) {
    for (const z of [-.5, .5]) parts.push(box(length, .16, .1, 0, height + .65, track * width * .24 + z, '#6f5a4c'));
    for (let x = -length / 2 + 6; x < length / 2; x += 24) parts.push(pole(.09, 5.4, x, height + 3.2, track * (width / 2 - .3), '#8b9196'), box(.1, .1, 2, x, height + 5.6, track * (width / 2 - 1.2), '#8b9196'));
  }
  return joinParts(parts);
}
/** Diesel locomotive and coaches, along x. */
function train() {
  const parts = [box(13, 2.5, 2.5, 0, 1.9, 0, '#d9702a'), box(13.05, .7, 2.55, 0, 1.1, 0, '#e9c33c'), box(2.4, 3.1, 2.5, -4.6, 2.2, 0, '#c8551f'), box(.2, .9, 2, -5.85, 2.9, 0, '#26343d')];
  for (let i = 0; i < 5; i++) { const x = 15.5 + i * 16.6; parts.push(box(15.8, 2.7, 2.6, x, 2, 0, i % 2 ? '#7a3a78' : '#e9e6de'), box(15.85, .8, 2.66, x, 2.45, 0, '#2a3a46'), box(15.85, .3, 2.68, x, 1.2, 0, '#d9702a'), box(15.6, .4, 2.2, x, 3.5, 0, '#a9adb0')); }
  return joinParts(parts);
}

/** Large white seated Buddha on its terrace, as seen from the highway near Pak Chong. Faces -z. */
function whiteBuddha() {
  const white = '#f6f4ee', shade = '#e4e0d6', parts = [box(34, 3, 26, 0, 1.5, 2, '#c9c4b6'), box(26, 2.4, 19, 0, 4.2, 1, '#d8d3c6')];
  const petals = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * Math.PI * 2; return blob(shade, Math.cos(a) * 9.6, 6, Math.sin(a) * 6.6, 1.7, 1, 1.7); });
  parts.push(...petals);
  // Folded legs, hands resting in the lap, robe across one shoulder.
  parts.push(tube([[-1, 7.4, 2.4], [-8.4, 7.4, .6], [-5.6, 7.2, -4.4], [1.6, 7.1, -5]], 1.65, white, 14), tube([[1, 7.5, 2.4], [8.4, 7.5, .6], [5.6, 8, -4], [-1.6, 8.6, -4.7]], 1.65, white, 14), blob(white, 0, 7.9, .6, 6.4, 2, 4.4));
  const torso = [[0, 0], [3.7, 0], [3.5, 2.4], [3.3, 4.4], [3.9, 7.4], [4.2, 8.8], [2.9, 10.3], [1.3, 11], [0, 11.1]].map(([r, y]) => new THREE.Vector2(r, y));
  parts.push(tint(new THREE.LatheGeometry(torso, 30).scale(1, 1, .68).translate(0, 8, .8), white));
  parts.push(tube([[-3.9, 16.9, .8], [-5.4, 13.4, .6], [-4.8, 10.6, -1.4], [-1.3, 9.7, -4]], .95, white, 12), tube([[3.9, 16.9, .8], [5.4, 13.4, .6], [4.8, 10.6, -1.4], [1.3, 9.9, -4]], .95, white, 12), blob(white, 0, 9.8, -4.2, 1.9, .6, 1));
  parts.push(tube([[3.4, 18, .4], [1.2, 15.6, -1.9], [-2.2, 12.4, -1.9], [-3.4, 10.4, -.8]], .32, shade, 8));
  parts.push(pole(1.05, 2, 0, 19.4, .8, white), blob(white, 0, 21.8, .6, 1.95, 2.45, 2), blob(shade, 0, 22.7, .85, 2.05, 1.95, 2), blob(shade, 0, 24.6, .85, 1.05, .95, 1.05), tint(new THREE.ConeGeometry(.42, 1.9, 10).translate(0, 26.2, .85), '#d8a032'));
  for (const side of [-1, 1]) parts.push(blob(white, side * 2, 21.4, .7, .3, 1.35, .5), blob('#8c877c', side * .72, 22, -1.18, .42, .07, .14));
  parts.push(tube([[0, 22.2, -1.36], [0, 21.7, -1.62], [0, 21.4, -1.5]], .2, white, 7), blob('#c9b9ae', 0, 20.85, -1.24, .5, .1, .16));
  return joinParts(parts);
}

/** Wild elephant, facing local -x. */
function elephant() {
  const hide = '#7d756c', dark = '#665f58', parts = [blob(hide, 0, 2.1, 0, 1.55, 1.05, .95), blob(hide, -1.7, 2.6, 0, .75, .8, .66), blob(hide, -1.6, 3.15, 0, .5, .4, .5), tube([[-2.2, 2.6, 0], [-2.75, 1.8, 0], [-2.7, .9, 0], [-2.95, .35, 0]], .2, dark, 9), tube([[1.5, 2.4, 0], [1.75, 1.7, 0], [1.7, 1.1, 0]], .05, dark, 5)];
  for (const z of [-1, 1]) {
    parts.push(blob(dark, -1.45, 2.5, z * .78, .5, .75, .1), tube([[-2.15, 2.1, z * .3], [-2.6, 1.75, z * .36], [-3, 1.85, z * .34]], .07, '#efe8d6', 6), blob('#1b1816', -2.2, 2.75, z * .46, .06, .06, .05));
    for (const x of [-1, .95]) parts.push(pole(.32, 1.7, x, .85, z * .52, dark, .38));
  }
  return joinParts(parts);
}

/** Ten-wheel lorry, driving towards local -z. White parts take the instance colour. */
function lorry() {
  const parts = [box(2.4, .35, 9, 0, .95, 0, '#2b2d31'), box(2.4, 2.1, 2, 0, 2.1, -3.4, '#ffffff'), box(2.3, .9, .08, 0, 2.6, -4.42, '#26343d'), box(2.45, .8, 1, 0, 2.6, -3.5, '#26343d'), box(2.5, 2.3, 6.4, 0, 2.3, 1.2, '#ffffff'), box(2.56, .3, 6.42, 0, 1.4, 1.2, '#e0b02e'), box(2.3, .3, 6.2, 0, 3.55, 1.2, '#4b6b4a'), box(2.3, .35, .1, 0, 1.2, -4.45, '#c9cdd0')];
  for (const z of [-3.2, 1.8, 3.2]) for (const x of [-1.05, 1.05]) parts.push(tint(new THREE.CylinderGeometry(.5, .5, .35, 16).rotateZ(Math.PI / 2).translate(x, .5, z), '#17181a'), tint(new THREE.CylinderGeometry(.24, .24, .37, 10).rotateZ(Math.PI / 2).translate(x, .5, z), '#c9cdd0'));
  return joinParts(parts);
}
/** Thatched roadside fruit stall, local -x facing the road. */
function fruitStall() {
  const parts = [slab([[-2.6, 0], [-2.6, .18], [0, 1.5], [2.6, .18], [2.6, 0], [0, 1.25]], 5.4, '#8d6a3a').translate(0, 2.7, 0), box(1.2, .8, 4.4, -.9, .45, 0, '#9a6d42'), box(.12, 2, 4.6, 1.6, 1.2, 0, '#d8c9a4')];
  for (const x of [-1.9, 1.7]) for (const z of [-2.3, 2.3]) parts.push(pole(.08, 2.8, x, 1.4, z, '#6f4c2c'));
  const fruit = ['#8fae4a', '#f0c23a', '#6a2f7a', '#e07b2a', '#b9302c'];
  for (let i = 0; i < 5; i++) { parts.push(box(1.1, .1, .8, -.9, .9, -1.8 + i * .9, '#c9a56a')); for (let k = 0; k < 7; k++) parts.push(blob(fruit[i], -1.2 + (k % 3) * .3, 1.02 + Math.floor(k / 6) * .16, -2.05 + i * .9 + Math.floor(k / 3) * .22, .15, .14, .15)); }
  return joinParts(parts);
}
/** Yellow diamond warning of elephants crossing; faces local ±z. */
function elephantSign() {
  const parts = [pole(.05, 2.6, 0, 1.3, 0, '#8b9196'), new THREE.BoxGeometry(1.15, 1.15, .04).rotateZ(Math.PI / 4).translate(0, 3, 0)];
  tint(parts[1], '#f2b81d');
  for (const z of [-.04, .04]) parts.push(blob('#17181a', .06, 3.05, z, .3, .19, .02), blob('#17181a', -.26, 3.13, z, .15, .15, .02), box(.07, .24, .03, -.38, 2.97, z, '#17181a'), box(.09, .22, .03, -.1, 2.82, z, '#17181a'), box(.09, .22, .03, .24, 2.82, z, '#17181a'));
  return joinParts(parts);
}

export function addKhaoYaiScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, groundAt, strew, ring } = site, length = trackLength(track);
  const landmark = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, z: number, turn = 0, y = .1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.y = turn; mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  /** The reservoir fills the inside of the route; must match the ground shader. */
  const inLake = (s: { x: number; z: number }, margin = 0) => Math.min(distanceToRoad(path, s) - track.halfWidth - 8, 62 - Math.hypot(s.x * .95, s.z - 8)) > -margin;

  // Highway furniture: steel barriers, reflector posts and kilometre stones.
  for (const side of [1, -1] as const) {
    const rail = new THREE.Mesh(sweepAlong(track, [[1.5, .52], [1.42, .6], [1.5, .68], [1.42, .76], [1.5, .86], [1.56, .86], [1.56, .52]], { side, color: i => i % 24 < 2 ? '#c9302a' : '#c3c9cd' }), painted(.4, .7));
    rail.receiveShadow = true; group.add(rail);
  }
  group.add(scatter(box(.12, .8, .14, 0, .4, 0, '#8d9498'), painted(.45, .6), alongRoad(track, Math.round(length / 4)).flatMap(p => [-1, 1].map(side => ({ ...beside(p, side, 1.62), turn: p.heading })))));
  group.add(scatter(joinParts([box(.5, .85, .22, 0, .42, 0, '#f5f3ec'), tint(new THREE.CylinderGeometry(.25, .25, .22, 14).rotateX(Math.PI / 2).translate(0, .85, 0), '#f5f3ec'), box(.36, .1, .24, 0, .6, 0, '#26282c'), box(.26, .1, .24, 0, .4, 0, '#26282c')]), painted(.7), alongRoad(track, 12, .3).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 2.4), turn: p.heading }))));

  // Railway across the reservoir and the raised motorway behind the start straight.
  const angle = Math.atan2(13, 124), over = (x: number, z: number, turn: number, reach: number) => (along: number) => distanceToRoad(path, { x: x + Math.cos(turn) * along, z: z - Math.sin(turn) * along }) < reach;
  landmark(viaduct(330, 10.4, 8, over(0, -6.5, angle, track.halfWidth + 2.6), true), painted(.85), 0, -6.5, angle);
  const cars = landmark(train(), painted(.5, .15), 0, 0, angle, 11);
  landmark(viaduct(380, 15, 13, over(0, 140, 0, track.halfWidth + 3), false), painted(.85), 0, 140);

  // Forested ridges with the turning windmills of Khao Yai Thiang above them.
  const slope = (near: string, far: string, height: number) => { const a = new THREE.Color(near), b = new THREE.Color(far); return (p: THREE.Vector3) => a.clone().lerp(b, THREE.MathUtils.clamp(p.y / height, 0, 1)).multiplyScalar(.7 + terrainNoise(p.x * .35, p.y * .7) * .6); };
  const forest = stoneMaterial(.42, .75);
  for (const [x, z, turn, width, height, seed] of [[-138, 10, Math.PI / 2, 250, 34, 3], [140, -10, Math.PI / 2, 250, 26, 8], [0, -140, 0, 300, 38, 5], [10, 150, 0, 320, 27, 11], [-60, -158, 0, 280, 52, 14]] as const) {
    const outline = ridge(width, height, seed); landmark(tint(outline, slope('#3a5a2b', '#5f7f4b', height)), forest, x, z, turn, -2).castShadow = false;
  }
  const rotors: THREE.Mesh[] = [], turbines = [[-58, -134, 12], [-28, -138, 15], [4, -136, 15], [36, -134, 13], [66, -133, 9], [-134, -44, 9], [-135, -4, 12], [-133, 36, 11]].map(([x, z, y]) => ({ x, z, y, turn: Math.atan2(-x, -z), scale: .5 }));
  group.add(scatter(turbineTower(), painted(.5), turbines, false));
  turbines.forEach((t, i) => {
    const rotor = landmark(turbineRotor(), painted(.5), t.x + Math.sin(t.turn) * 1.4, t.z + Math.cos(t.turn) * 1.4, t.turn, t.y + 34.4 * .5);
    rotor.rotation.z = i * 1.3; rotor.scale.setScalar(.5); rotor.castShadow = false; rotors.push(rotor);
  });
  landmark(whiteBuddha(), painted(.6), 40, 114, Math.atan2(40, 114), 3).scale.setScalar(1.05);
  landmark(tint(new THREE.SphereGeometry(1, 28, 14).scale(40, 9, 18), p => new THREE.Color('#33502a').lerp(new THREE.Color('#5e7d42'), terrainNoise(p.x * .4, p.z * .4))), forest, 40, 116, 0, -5);

  // Roadside life: fruit stalls, parked lorries, and elephants at the forest edge.
  const clear = (s: { x: number; z: number }, away: number) => distanceToRoad(path, s) > track.halfWidth + away - .3;
  const stalls = alongRoad(track, 16, .3).map((p, i) => { const outside = inLake(beside(p, 1, 14), 8) ? -1 : 1; return { ...beside(p, outside, 6), turn: p.heading + (outside > 0 ? Math.PI : 0), p, outside }; }).filter(s => clear(s, 6));
  group.add(scatter(fruitStall(), painted(.85), stalls));
  group.add(scatter(foodCart(), painted(.7), stalls.map((s, i) => ({ x: s.x + s.p.tx * 5, z: s.z + s.p.tz * 5, turn: s.turn, color: ['#c9483a', '#2f7a5a', '#e0a92e'][i % 3] })).filter(s => clear(s, 4))));
  group.add(scatter(lorry(), painted(.5, .1), alongRoad(track, 7, .75).map((p, i) => { const outside = inLake(beside(p, 1, 14), 8) ? -1 : 1; return { ...beside(p, outside, 4), turn: p.heading, color: ['#e9e6de', '#3f6fae', '#c9473f'][i % 3] }; }).filter(s => clear(s, 4) && stalls.every(o => Math.hypot(o.x - s.x, o.z - s.z) > 12))));
  const herd = trackFrame(track, nearestLap(track, -90, -60)), herdSide = beside(herd, 1, 9).x < herd.x ? 1 : -1;
  const elephants = [[8, -5, 1], [10, 0, 1.1], [8.5, 4, .55], [12, 5, .95]].map(([away, along, scale], i) => { const s = beside(herd, herdSide, away); return { x: s.x + herd.tx * along, z: s.z + herd.tz * along, turn: herd.heading + (herdSide > 0 ? Math.PI : 0) + (i - 1.5) * .35, scale }; });
  group.add(scatter(elephant(), painted(.95), elephants));
  group.add(scatter(elephantSign(), painted(.5), [nearestLap(track, -84, -80), nearestLap(track, 84, -84)].map(lap => { const p = trackFrame(track, lap - .02); return { ...beside(p, 1, 2.6), turn: p.heading }; })));

  const dry = (s: Placement, gap = 5) => !inLake(s, 1.5) && [...stalls, ...elephants].every(o => Math.hypot(o.x - s.x, o.z - s.z) > gap) && Math.hypot(s.x - 40, s.z - 114) > 24 && Math.abs(s.z - 140) > 8;
  const sized = (spots: Placement[]) => spots.map(s => ({ ...s, scale: (s.scale as readonly number[])[0] })).filter(s => dry(s));
  group.add(scatter(leafyTree(), leafMaterial(), sized(strew(170, 6, 26, r => .85 + r * .9, 14))));
  group.add(scatter(leafyTree(undefined, undefined, 8), leafMaterial(), ring(190, 80, 40, 3).filter(s => distanceToRoad(path, s) > track.halfWidth + 10 && dry(s)).map(({ x, z, i }) => ({ x, y: groundAt(x, z) - .3, z, turn: i, scale: 1.3 + wave(i) * 1.2 })), false));
  addVerge(group, track, site, { count: 2200, near: 1.5, far: 9, low: '#3a4a1c', high: '#a9b052', flower: '#f1d468', keep: s => dry(s, 3) });
  group.add(scatter(leafyTree('#a87c0c', '#ffdc45'), leafMaterial(), sized(strew(26, 5.5, 11, r => .75 + r * .45, 47))));

  const update = (dt: number) => {
    rotors.forEach((rotor, i) => { rotor.rotation.z += dt * (.9 + wave(i) * .3); });
    // The train crosses, then waits out of sight before the next run.
    travel = (travel + dt * 13) % 420;
    const along = 210 - travel;
    cars.position.set(Math.cos(angle) * along + Math.sin(angle) * 1.95, 11, -6.5 - Math.sin(angle) * along + Math.cos(angle) * 1.95);
    cars.visible = along > -165 && along < 82;
  };
  let travel = 150; update(0);
  addTownsfolk(group, track, site, () => painted(.85), .35);
  if (typeof document === 'undefined') return update;

  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS, ['#4f7a2c', '#c98a14', '#6a2f7a', '#5d3a22', '#2f6fae', '#a8332c', '#14663f', '#14663f']), roughness: .6, emissive: '#ffffff', emissiveIntensity: .08 });
  signs.emissiveMap = signs.map;
  for (let row = 0; row < 6; row++) group.add(scatter(signPlate(row, 4.4, .8), signs, stalls.filter((_, i) => i % 6 === row).map(s => ({ x: s.x - Math.cos(s.turn) * 2.7, z: s.z + Math.sin(s.turn) * 2.7, y: 3.2, turn: s.turn })), false));
  const gantry = joinParts([...[-1, 1].map(side => box(.3, 10.6, .3, 0, 5.3, side * (track.halfWidth + 2.2), '#8b9196')), box(.35, .35, track.halfWidth * 2 + 4.7, 0, 10.4, 0, '#8b9196')]);
  [[-42, 71], [-50, -82]].forEach(([x, z], i) => {
    const p = trackFrame(track, nearestLap(track, x, z)), turn = p.heading + Math.PI / 2;
    landmark(i ? gantry.clone() : gantry, painted(.5, .4), p.x, p.z, turn);
    landmark(signPlate(6 + i, 12, 1.8), signs, p.x, p.z, turn, 9.5);
  });
  return update;
}
