import * as THREE from 'three';
import { distanceToRoad, trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { addVerge, leafMaterial, leafyTree } from './foliage';
import { person, RUN, taper, toHumanScale, WALK } from './people';
import { box, dot, joinParts, pole, scatter, tint, type Placement } from './prop-geometry';
import { GLASS, alongRoad, lampPost, wave, type Site } from './scenery-kit';
import { blob, flagPole, foodCart, slab, songthaew, tube } from './thai-landmarks';
import { addStreet, nearestLap, signPlate, signTexture } from './thai-scenery';

/** Matches the stadium drawn by the ground shader. */
const PITCH = { x: 0, z: 108 };
const SIGNS = ['ชมรมเทควันโด', 'โรงอาหารกลาง', 'คณะวิศวกรรมศาสตร์', 'คณะวิทยาศาสตร์', 'หอสมุดกลาง', 'คณะศิลปศาสตร์', 'สนามกีฬากลาง', 'มหาวิทยาลัยโมจิ'];
const SIGN_COLORS = ['#b3261e', '#c9701a', '#7a2b2b', '#a88614', '#1f4f7f', '#5a3b8c', '#1f6b45', '#4b2a80'];
type Spot = Readonly<{ x: number; z: number; turn: number }>;
/** A point `along` a building's front and `away` behind it, in world space. Local -x is the front. */
const local = ({ x, z, turn }: Spot, away: number, along: number) => ({ x: x + Math.cos(turn) * away + Math.sin(turn) * along, z: z - Math.sin(turn) * away + Math.cos(turn) * along });

/** Concrete teaching block with sun shades and an open ground floor. White parts take the instance colour. */
function facultyBlock(floors: number, seed: number) {
  const width = 24, storey = 3.5, height = floors * storey, parts = [box(9, height - storey, width, 0, storey + (height - storey) / 2, 0, '#ffffff'), box(6, storey, width - 2, 1.4, storey / 2, 0, '#aeb4b8'), box(10.4, .3, width + 1, 0, .15, 0, '#b8b2a6')];
  for (let i = 0; i < 7; i++) parts.push(box(.55, storey, .55, -4.2, storey / 2, -11.4 + i * 3.8, '#f1eee6'));
  for (let i = 0; i < 5; i++) parts.push(box(.1, 2.3, 2.8, -1.65, 1.5, -8.4 + i * 4.2, GLASS));
  for (let floor = 1; floor < floors; floor++) {
    const y = floor * storey;
    for (const side of [-1, 1]) {
      parts.push(box(.16, 1.9, width - 1, side * 4.5, y + 1.75, 0, GLASS), box(1.1, .16, width + .4, side * 4.95, y + 3.05, 0, '#f4f1ea'), box(.9, .3, width + .4, side * 4.8, y, 0, '#e6e1d6'));
      for (let i = 0; i <= 12; i++) parts.push(box(i % 3 ? .3 : .8, 1.95, .16, side * 4.65, y + 1.75, -11.5 + i * 1.916, '#f4f1ea'));
    }
  }
  // Stair tower with a coloured fin, and plant on the roof.
  const tower = seed % 2 ? 9.4 : -9.4;
  parts.push(box(3.6, height + 2.6, 4.4, -3.6, height / 2 + 1.3, tower, ['#8a5a3c', '#4b2a80', '#a8512f'][seed % 3]), box(.12, height, 1.3, -5.44, height / 2 + .8, tower, GLASS));
  parts.push(box(9.6, .7, width + .6, 0, height + .3, 0, '#f4f1ea'), box(3, 1.8, 4, 1.5, height + 1.3, 1, '#cfccc2'));
  for (let i = 0; i < 3; i++) parts.push(tint(new THREE.CylinderGeometry(.8, .8, 1.7, 12).translate(1.8, height + 1.5, -5.5 + i * 2 - 1), '#c3cbcf'));
  return joinParts(parts);
}

/** Open-sided dining hall, 24 m long. */
function canteen() {
  const parts = [box(13, .3, 25, 0, .15, 0, '#cfc8ba'), box(1, 4.4, 24, 5.6, 2.2, 0, '#f0e9da')];
  for (const x of [-5.8, 0, 4.8]) for (let i = 0; i < 6; i++) parts.push(box(.34, 4.6, .34, x, 2.4, -11.5 + i * 4.6, '#f4f1ea'));
  // Two-pitch metal roof with a raised vent.
  for (const [half, rise, y, color] of [[7.6, 2.5, 4.6, '#2f7d64'], [2.6, .9, 7.1, '#286b56']] as const) parts.push(slab([[-half, 0], [-half, .22], [0, rise + .22], [half, .22], [half, 0], [0, rise]], y > 5 ? 20 : 27, color).translate(0, y, 0));
  parts.push(box(15, .16, 27, 0, 4.52, 0, '#dcd7ca'));
  const colors = ['#c9402f', '#e0a126', '#3d7fae', '#5c9a4a', '#b5508a', '#d8732c'];
  for (let i = 0; i < 6; i++) {
    const z = -10 + i * 4;
    // Food stalls along the back wall.
    parts.push(box(1.1, 1.1, 3.4, 3.7, .85, z, '#d5dadd'), box(1.2, .08, 3.5, 3.7, 1.44, z, '#eef1f2'), box(.9, .6, 2.4, 3.7, 1.8, z, '#a9c8d2'), box(.16, .8, 3.5, 4.9, 3.4, z, colors[i]), box(.1, 1.2, 2.6, 5.05, 2.1, z, '#e9dfc8'));
    parts.push(blob('#e8b98f', 4.6, 1.75, z, .2, .24, .2), blob('#ffffff', 4.6, 2.02, z, .23, .16, .23), blob(colors[(i + 2) % 6], 4.6, 1.2, z, .28, .42, .34));
    for (const x of [-4.2, -.9]) parts.push(box(1.1, .09, 2.9, x, 1.05, z, '#e7e2d6'), box(.12, .8, .12, x, .65, z - 1, '#80878b'), box(.12, .8, .12, x, .65, z + 1, '#80878b'), box(.4, .08, 2.9, x - .95, .72, z, colors[i]), box(.4, .08, 2.9, x + .95, .72, z, colors[i]));
  }
  return joinParts(parts);
}

/** Club hall with an open front, so the mats inside can be seen from the road. */
function taekwondoHall() {
  const wall = '#f3efe5', parts = [box(12, .3, 19, 0, .15, 0, '#c9c2b4'), box(.4, 5.4, 18, 5.6, 2.9, 0, wall), box(11.4, 5.4, .4, 0, 2.9, -9, wall), box(11.4, 5.4, .4, 0, 2.9, 9, wall), box(.5, 1.5, 18.2, -5.6, 5, 0, '#28407f')];
  for (const z of [-9, -3, 3, 9]) parts.push(box(.55, 4.6, .55, -5.6, 2.4, z, wall));
  parts.push(slab([[-10, 0], [-10, .3], [0, 2.4], [10, .3], [10, 0]], 13, '#a5342b').rotateY(Math.PI / 2).translate(0, 5.7, 0));
  // Competition mats: blue border, red contest area, laid out through the open front.
  for (let row = 0; row < 11; row++) for (let i = 0; i < 16; i++) {
    const edge = row < 2 || row > 8 || i < 2 || i > 13;
    parts.push(box(.97, .07, .97, -10 + row, .38, -7.5 + i, edge ? '#2456a8' : '#c5352d'));
  }
  // Thai flag, a yin-yang emblem and trophies on the back wall.
  for (const [y, h, color] of [[4.3, .3, '#b3202c'], [4.0, .3, '#f4f2ec'], [3.55, .6, '#28306b'], [3.1, .3, '#f4f2ec'], [2.8, .3, '#b3202c']] as const) parts.push(box(.08, h, 2.6, 5.36, y, -4, color));
  const disc = (radius: number, y: number, z: number, x: number, color: string) => parts.push(tint(new THREE.CylinderGeometry(radius, radius, .08, 24).rotateZ(Math.PI / 2).translate(x, y, z), color));
  disc(1, 3.5, 4, 5.34, '#c5352d'); disc(.5, 3.5, 4.5, 5.3, '#2456a8'); disc(.5, 3.5, 3.5, 5.28, '#c5352d');
  parts.push(box(.5, 1, 5, 5.1, .8, 0, '#7a4e2d')); for (let i = 0; i < 6; i++) parts.push(pole(.07, .5, 5.1, 1.55, -2 + i * .8, '#e0aa35', .2));
  for (const z of [-7.6, 7.6]) parts.push(pole(.05, 1, 3, 4.9, z, '#4b5054'), pole(.34, 1.9, 3, 3.4, z, '#8f1f1c'));
  return joinParts(parts);
}

/** Student in a white dobok, facing local -x. White cloth takes the instance colour. */
function fighter(kicking: boolean) {
  const cloth = '#fbfaf5';
  return person({
    top: cloth, bottom: cloth, shoes: '#dda87e', skin: '#dda87e', sleeves: 'long',
    // High roundhouse kick with the guard still up, or a long punching stance.
    arms: kicking ? [[[0, 1.37, .21], [.18, 1.14, .33], [.12, 1.36, .2]], [[0, 1.37, -.21], [-.17, 1.16, -.32], [-.28, 1.42, -.2]]] : [[[0, 1.37, .21], [.12, 1.1, .32], [-.12, 1.05, .26]], [[0, 1.37, -.21], [-.28, 1.34, -.2], [-.56, 1.36, -.08]]],
    stance: kicking ? [[[0, .9, .09], [.04, .5, .1], [.05, .09, .12]], [[-.05, .95, -.1], [-.46, 1.24, -.16], [-.86, 1.6, -.12]]] : [[[0, .9, .09], [.12, .48, .13], [.3, .09, .15]], [[0, .9, -.09], [-.3, .56, -.13], [-.34, .09, -.14]]],
  });
}

/** Walking student in uniform, facing local -x. */
function student(skirt: boolean, bag: string) {
  return person({ pose: 'walk', top: '#f6f5f1', bottom: '#20283d', legs: skirt ? 'skirt' : 'trousers', hair: skirt ? 'long' : 'short', bag, shoes: '#17181c', skin: skirt ? '#dba77f' : '#c18a62' });
}
/** Player in shirt and shorts, facing local -x. */
function footballer(shirt: string) {
  return person({ pose: 'run', top: shirt, bottom: '#23283a', legs: 'shorts', shoes: '#f4f2ec' });
}

/** Goal, opening towards local -x. */
function goal() {
  const parts: THREE.BufferGeometry[] = [], white = '#f7f7f4';
  for (const z of [-3, 3]) parts.push(pole(.08, 2.4, 0, 1.2, z, white), tube([[0, 2.4, z], [.7, 2.3, z], [1.6, .05, z]], .035, white, 5));
  parts.push(box(.15, .15, 6.1, 0, 2.4, 0, white));
  for (let i = 1; i < 14; i++) parts.push(tube([[.02, 2.38, -3 + i * 3 / 7], [.7, 2.28, -3 + i * 3 / 7], [1.6, .05, -3 + i * 3 / 7]], .012, '#dfe4e6', 3));
  for (let i = 1; i < 7; i++) parts.push(box(.025, .025, 6, .7 + i * .14, 2.3 - i * .34, 0, '#dfe4e6'));
  return joinParts(parts);
}
function floodlight() {
  const parts = [pole(.28, 17, 0, 8.5, 0, '#b9bfc3', .16), box(.3, 3, 4.2, 0, 17.6, 0, '#7f878c')];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) parts.push(box(.2, .7, .8, -.25, 16.7 + row * .92, -1.5 + i, '#fffbe8'));
  return joinParts(parts);
}
/** Local -x faces the pitch. */
function grandstand() {
  const parts: THREE.BufferGeometry[] = [];
  for (let row = 0; row < 6; row++) { const x = -2.6 + row * 1.05, height = .55 + row * .62; parts.push(box(1.05, height, 16, x, height / 2, 0, row % 2 ? '#a9adb0' : '#b8bbbd'), box(.4, .09, 15.6, x + .2, height + .22, 0, row % 2 ? '#7a4fb5' : '#e3b23c')); }
  parts.push(slab([[-4.4, 0], [-4.4, .16], [4.4, 1.1], [4.4, .94]], 17, '#eceae4').translate(-.2, 7.2, 0), box(.2, 7.2, 16, 3.6, 3.6, 0, '#d8d3c8'));
  for (const z of [-7.8, -2.6, 2.6, 7.8]) parts.push(tube([[3.4, 5, z], [0, 6.6, z], [-4, 7.3, z]], .09, '#7d858a', 6), pole(.12, 8, 3.4, 4, z, '#7d858a'));
  return joinParts(parts);
}
function spectator() {
  const parts = [tint(new THREE.SphereGeometry(1, 9, 7).scale(.17, .3, .23).translate(0, .45, 0), '#ffffff'), dot('#c98f68', -.03, .96, 0, .16, .2, .15), dot('#1c1512', .02, 1.02, 0, .17, .18, .165)];
  for (const side of [-1, 1]) parts.push(taper([[0, .66, side * .2], [-.12, .45, side * .27], [-.28, .42, side * .14]], .06, .035, '#c98f68', 4), taper([[0, .24, side * .1], [-.36, .26, side * .11], [-.4, -.14, side * .11]], .085, .055, '#2e3648', 4));
  return toHumanScale(joinParts(parts));
}

/** Main gate over the road, spanning local z. High enough for the chase camera. */
function universityGate(halfWidth: number) {
  const parts: THREE.BufferGeometry[] = [], z = halfWidth + 2.6;
  for (const side of [-1, 1]) parts.push(box(3.4, .9, 3.4, 0, .45, side * z, '#8a5a3c'), box(2.4, 11.4, 2.4, 0, 5.7, side * z, '#f3efe5'), box(2.55, 10, .5, 0, 5.4, side * z, '#4b2a80'), slab([[-1.9, 0], [-.9, .9], [0, 2.6], [.9, .9], [1.9, 0]], 3.2, '#a5542f').translate(0, 11.4, side * z), box(1.4, 3, 9, 0, 1.5, side * (z + 6), '#d9d0bf'), box(1.6, .3, 9.2, 0, 3.1, side * (z + 6), '#8a5a3c'));
  parts.push(box(1.4, 2.3, z * 2, 0, 10, 0, '#f3efe5'), box(1.8, .3, z * 2 + 1, 0, 11.3, 0, '#a5542f'), box(1.6, .25, z * 2, 0, 8.8, 0, '#4b2a80'));
  return joinParts(parts);
}
function clockTower() {
  const parts = [box(6, .8, 6, 0, .4, 0, '#c9c2b4'), box(3, 17, 3, 0, 8.9, 0, '#f3efe5'), box(3.9, 4, 3.9, 0, 18.6, 0, '#8a3f2c'), box(4.4, .4, 4.4, 0, 20.8, 0, '#f3efe5'), tint(new THREE.ConeGeometry(2.9, 3.4, 4, 1, false, Math.PI / 4).translate(0, 22.7, 0), '#a5542f')];
  for (let quarter = 0; quarter < 4; quarter++) {
    const turn = (geometry: THREE.BufferGeometry) => geometry.rotateY(quarter * Math.PI / 2);
    parts.push(turn(tint(new THREE.CylinderGeometry(1.45, 1.45, .16, 28).rotateX(Math.PI / 2).translate(0, 18.6, 2), '#fbfaf4')), turn(box(.12, 1.1, .1, 0, 19.05, 2.1, '#1c1d20')), turn(box(.8, .12, .1, .35, 18.6, 2.1, '#1c1d20')), turn(box(.7, 13, .12, 0, 8.6, 1.52, '#5a7d8c')));
  }
  return joinParts(parts);
}
export function bicycle() {
  const parts: THREE.BufferGeometry[] = [], dark = '#1d1f22';
  for (const z of [-.52, .52]) parts.push(tint(new THREE.TorusGeometry(.33, .025, 5, 18).rotateY(Math.PI / 2).translate(0, .34, z), dark));
  for (const [a, b] of [[[0, .34, .52], [0, .82, .2]], [[0, .82, .2], [0, .8, -.36]], [[0, .8, -.36], [0, .34, -.52]], [[0, .8, -.36], [0, .3, 0]], [[0, .82, .2], [0, .3, 0]], [[0, .3, 0], [0, .34, .52]]] as const) parts.push(tube([a, b], .022, '#ffffff', 5));
  parts.push(box(.12, .05, .26, 0, .92, .24, dark), box(.5, .03, .03, 0, 1, -.36, dark));
  return toHumanScale(joinParts(parts));
}

export function addCampusScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, strew, ring } = site, length = trackLength(track);
  const landmark = (geometry: THREE.BufferGeometry, material: THREE.Material, { x, z, turn }: Spot, y = .1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.y = turn; mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  /** Stands a building beside the road nearest to (x, z), on that side, with its front to the traffic. */
  const front = (x: number, z: number, offset: number): Spot => {
    const p = trackFrame(track, nearestLap(track, x, z)), side = (x - p.x) * p.nx + (z - p.z) * p.nz > 0 ? 1 : -1;
    return { ...beside(p, side, offset), turn: p.heading + (side > 0 ? Math.PI : 0) };
  };
  addStreet(group, track, site, '#c0392b', ['#b1a999', '#a99f90', '#b6ae9f']);

  const dojang = front(48, 50, 16), hall = front(62, -32, 13), clock = { x: -66, z: 40, turn: 0 };
  landmark(taekwondoHall(), painted(.7), dojang);
  landmark(canteen(), painted(.7), hall);
  landmark(clockTower(), painted(.75), clock);
  const taken: (Spot & { radius: number })[] = [{ ...dojang, radius: 15 }, { ...hall, radius: 17 }, { ...clock, radius: 6 }];
  const onPitch = (s: { x: number; z: number }, margin = 0) => Math.abs(s.x - PITCH.x) < 41 + margin && Math.abs(s.z - PITCH.z) < 34 + margin;

  // Club members train on the mats in facing pairs, in front of a row practising kicks.
  const pairs: { kick: boolean; place: Placement }[] = [];
  for (const [i, along] of [-5.4, -1.8, 1.8, 5.4].entries()) for (const facing of [0, 1]) pairs.push({ kick: (i + facing) % 2 === 0, place: { ...local(dojang, -7.6, along + (facing ? .85 : -.85)), y: .5, turn: dojang.turn + (facing ? -Math.PI / 2 : Math.PI / 2) } });
  for (let i = 0; i < 6; i++) pairs.push({ kick: i % 2 > 0, place: { ...local(dojang, -3.4, -5 + i * 2), y: .5, turn: dojang.turn } });
  for (const kick of [true, false]) group.add(scatter(fighter(kick), painted(.85), pairs.filter(p => p.kick === kick).map((p, i) => ({ ...p.place, color: '#ffffff', scale: 1 + (i % 3) * .05 }))));
  const belts = ['#1c1c1e', '#b3261e', '#2456a8', '#e0b02e'];
  group.add(scatter(new THREE.CylinderGeometry(.19, .19, .075, 14).scale(1, 1, 1.24).translate(0, 1.18, 0), new THREE.MeshStandardMaterial({ roughness: .8 }), pairs.map((p, i) => ({ ...p.place, color: belts[i % 4], scale: 1.03 }))));

  // Stadium beside the start straight.
  group.add(scatter(goal(), painted(.6), [-1, 1].map(side => ({ x: PITCH.x + side * 27, z: PITCH.z, turn: side > 0 ? 0 : Math.PI }))));
  const stands = [-18, 0, 18].map(x => ({ x: PITCH.x + x, z: PITCH.z + 32, turn: -Math.PI / 2 }));
  group.add(scatter(grandstand(), painted(.75), stands));
  const shirts = ['#7a4fb5', '#e3b23c', '#f2efe8', '#c9473f', '#3f6fae', '#8a62c2', '#efece2'];
  group.add(scatter(spectator(), painted(.9), stands.flatMap((s, n) => Array.from({ length: 6 * 18 }, (_, k) => {
    const row = Math.floor(k / 18);
    return wave(k, n + 3) < .3 ? undefined : { ...local(s, -2.4 + row * 1.05, (k % 18 - 8.5) * .84), y: .85 + row * .62, turn: s.turn, color: shirts[Math.floor(wave(k, n + 2) * 7)] };
  }).filter(s => s !== undefined)), false));
  const players = Array.from({ length: 21 }, (_, i) => ({ x: PITCH.x - 22 + wave(i, 60) * 44, z: PITCH.z - 12 + wave(i, 61) * 24, turn: wave(i, 62) * 6.3, scale: 1.1 }));
  ['#7a4fb5', '#f0a92c'].forEach((shirt, team) => site.crowd.push({ figures: [{ geometry: footballer(shirt), material: painted(.85) }], spots: players.filter((_, i) => i % 2 === team).map((p, i) => { const way = wave(i, team + 90) * 6.3, run = 4 + wave(i, team + 92) * 4; return { ...p, route: [0, .25, .5, .75, 1].map(t => ({ x: p.x + Math.cos(way) * run * (t - .5), z: p.z + Math.sin(way) * run * (t - .5) })) }; }), ...RUN, lane: 1.1 }));
  landmark(tint(new THREE.IcosahedronGeometry(.2, 2), p => new THREE.Color(Math.sin(p.x * 30) * Math.sin(p.y * 30) * Math.sin(p.z * 30) > .2 ? '#222' : '#fafafa')), painted(.5), { x: PITCH.x - 6, z: PITCH.z - 6, turn: 0 }, .32);
  group.add(scatter(floodlight(), painted(.5, .3), [-1, 1].flatMap(x => [-1, 1].map(z => ({ x: PITCH.x + x * 39, z: PITCH.z + z * 25, turn: Math.atan2(z * 25, -x * 39) + (x < 0 ? Math.PI : Math.PI) })))));

  const gateLap = trackFrame(track, nearestLap(track, 24, 68));
  landmark(universityGate(track.halfWidth), painted(.75), { x: gateLap.x, z: gateLap.z, turn: gateLap.heading + Math.PI / 2 });

  // Faculty buildings wherever a full 24 m frontage fits.
  const blocks: (Spot & { kind: number; color: string })[] = [];
  alongRoad(track, Math.round(length / 9), .4).forEach((p, i) => {
    for (const side of [1, -1]) {
      const spot = { ...beside(p, side, 14.5), turn: p.heading + (side > 0 ? Math.PI : 0) };
      const footprint = [-12.5, -6, 0, 6, 12.5].flatMap(along => [-5, 5].map(away => local(spot, away, along)));
      if (footprint.some(f => distanceToRoad(path, f) < track.halfWidth + 6.5 || onPitch(f, 2) || taken.some(t => Math.hypot(t.x - f.x, t.z - f.z) < t.radius))) continue;
      if (blocks.some(b => Math.hypot(b.x - spot.x, b.z - spot.z) < 31)) continue;
      blocks.push({ ...spot, kind: blocks.length % 3, color: ['#efe6d4', '#e4ddd0', '#f3efe6', '#e9d8bd'][i % 4] });
    }
  });
  for (const kind of [0, 1, 2]) group.add(scatter(facultyBlock([4, 5, 3][kind], kind), painted(.75), blocks.filter(b => b.kind === kind)));

  // Campus life on the pavements.
  const roadside = (count: number, offset: number, phase: number, salt: number) => alongRoad(track, count, phase).map((p, i) => { const side = wave(i, salt) > .5 ? 1 : -1; return { ...beside(p, side, offset + wave(i, salt + 1) * .8), y: .2, p, side, i }; })
    .filter(s => distanceToRoad(path, s) > track.halfWidth + offset - .3);
  const walkers = roadside(110, 2, .3, 70).flatMap(s => [0, 1].slice(0, wave(s.i, 73) > .45 ? 2 : 1).map(n => ({ x: s.x + s.p.nx * n * .85, y: .2, z: s.z + s.p.nz * n * .85, turn: s.p.heading + (wave(s.i, 74) > .5 ? -Math.PI / 2 : Math.PI / 2), scale: .98 + wave(s.i, 75) * .14, n })));
  ['#7a4fb5', '#c9473f', '#2f6fae', '#d9a02c'].forEach((bag, kind) => site.crowd.push({ figures: [{ geometry: student(kind % 2 > 0, bag), material: painted(.85) }], spots: walkers.filter((_, i) => i % 4 === kind), ...WALK }));
  const racks = roadside(11, 3.4, .55, 80).flatMap(s => Array.from({ length: 7 }, (_, k) => ({ x: s.x + s.p.tx * (k - 3) * .6, y: .2, z: s.z + s.p.tz * (k - 3) * .6, turn: s.p.heading + Math.PI / 2, color: ['#c9473f', '#3f6fae', '#e0b02e', '#4f9a6a', '#e9e6de'][(k + s.i) % 5] })));
  group.add(scatter(bicycle(), painted(.4, .3), racks));
  group.add(scatter(songthaew(), painted(.45, .15), roadside(9, 2.3, .8, 90).map(s => ({ x: s.x, y: s.y, z: s.z, turn: s.p.heading, color: '#7a4fb5' }))));
  group.add(scatter(foodCart(), painted(.7), [-9, -5, 5, 9].map((along, i) => ({ ...local(hall, -9, along), y: .15, turn: hall.turn, color: ['#c9483a', '#e0a92e', '#2f7a5a', '#4a6fae'][i] })).filter(s => distanceToRoad(path, s) > track.halfWidth + 1.5)));
  group.add(scatter(lampPost(), painted(.45, .6), alongRoad(track, Math.round(length / 40) * 2).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 1.3), y: .2, turn: p.heading + (i % 2 ? Math.PI : 0) }))));
  group.add(scatter(flagPole(), painted(.6), alongRoad(track, 60, .5).slice(0, 5).concat(alongRoad(track, 60, .5).slice(-5)).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 4.2), y: .2, turn: p.heading }))));
  // Zebra crossings; one merged mesh, since they lie on the road.
  const stripes = [[-34, 68], [48, 68], [60, -14], [-70, -20]].flatMap(([x, z]) => {
    const p = trackFrame(track, nearestLap(track, x, z));
    return Array.from({ length: 12 }, (_, i) => new THREE.BoxGeometry(.6, .02, 3.2).translate(-6 + i * 1.09, .205, 0).rotateY(p.heading).translate(p.x, 0, p.z)).map(g => tint(g, '#ecebe4'));
  });
  group.add(new THREE.Mesh(joinParts(stripes), painted(.7)));

  const open = (s: Placement) => !onPitch(s, 1) && taken.every(t => Math.hypot(t.x - s.x, t.z - s.z) > t.radius + 1) && blocks.every(b => { const dx = s.x - b.x, dz = s.z - b.z; return Math.abs(dx * Math.cos(b.turn) - dz * Math.sin(b.turn)) > 8.5 || Math.abs(dx * Math.sin(b.turn) + dz * Math.cos(b.turn)) > 14.5; });
  const sized = (spots: Placement[]) => spots.map(s => ({ ...s, y: .05, scale: (s.scale as readonly number[])[0] })).filter(open);
  // Rain trees, with flame trees and golden showers in flower between them.
  group.add(scatter(leafyTree(), leafMaterial(), sized(strew(120, 7, 22, r => .95 + r * .8, 14))));
  addVerge(group, track, site, { count: 1700, near: 5, far: 12, flower: '#f4efe2', keep: s => open(s) });
  group.add(scatter(leafyTree(undefined, undefined, 10), leafMaterial(), ring(110, 84, 40, 3).filter(s => open(s) && distanceToRoad(path, s) > track.halfWidth + 9).map(({ x, z, i }) => ({ x, y: 0, z, turn: i, scale: 1.3 + wave(i) })), false));
  group.add(scatter(leafyTree('#8f1f10', '#f0592a'), leafMaterial(), sized(strew(26, 6.5, 12, r => .85 + r * .5, 33))));
  group.add(scatter(leafyTree('#a87c0c', '#ffdc45'), leafMaterial(), sized(strew(26, 6.5, 12, r => .8 + r * .45, 47))));

  if (typeof document === 'undefined') return;
  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS, SIGN_COLORS), roughness: .6, emissive: '#ffffff', emissiveIntensity: .1 });
  signs.emissiveMap = signs.map;
  const plate = (row: number, width: number, height: number, spot: Spot, away: number, y: number) => landmark(signPlate(row, width, height), signs, { ...local(spot, away, 0), turn: spot.turn }, y);
  plate(0, 13, 1.9, dojang, -6.7, 6.9);
  plate(1, 13, 1.7, hall, -7.8, 5.6);
  blocks.forEach((b, i) => plate(2 + i % 4, 8, 1.1, b, -5.6, 3.75));
  const name = signPlate(7, 13, 1.7); name.scale(9, 1, 1);
  landmark(name, signs, { x: gateLap.x, z: gateLap.z, turn: gateLap.heading + Math.PI / 2 }, 10.05);
  landmark(signPlate(6, 13, 1.7), signs, { x: PITCH.x, z: PITCH.z + 27.4, turn: -Math.PI / 2 }, 8.6);
}
