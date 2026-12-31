import * as THREE from 'three';
import { distanceToRoad, type TrackDefinition } from '@mochi-drift/shared';
import { bicycle } from './campus-scenery';
import { leafMaterial, leafyTree, addVerge } from './foliage';
import { headParts, HUMAN_SCALE, person, RUN, STAND, toHumanScale, WALK, type Hair } from './people';
import { box, dot, joinParts, limb, pole, scatter, tint, type Placement } from './prop-geometry';
import { alongRoad, facing, lampPost, landmarkPlacer, towerMaterial, wave, type Site } from './scenery-kit';
import { slab } from './thai-landmarks';
import { addStreet, signPlate, signTexture } from './thai-scenery';

const SIGNS = ['สวนเบญจกิติ', 'สกายวอล์กสวนป่า', 'ทางวิ่ง · ทางจักรยาน', 'เรือเป็ด · ท่าน้ำ', 'ศูนย์ประชุมริมสวน', 'โปรดอย่าให้อาหารปลา', 'น้ำเต้าหู้เพื่อสุขภาพ', 'บึงน้ำสวนป่า'];
const SIGN_COLORS = ['#1f6b45', '#1f6b45', '#b5533c', '#1f6f9a', '#7a5a2a', '#2f6b45', '#a8702a', '#1f6b45'];
/** Skywalk centre line: x, height, z. It climbs to pass over the road at the far straight. */
const SKYWALK = [[12, 4.4, 17], [-4, 4.6, 9], [-20, 4.8, 17], [-36, 5, 9], [-38, 5.2, -7], [-24, 5.8, -13], [-15, 7.6, -20], [-12, 10, -30], [-11, 10.4, -41], [-9, 10, -52], [0, 7.4, -61], [16, 4.2, -66], [34, 1, -69]] as const;

/** A bar from one point to another, `width` across and `height` tall. */
function beam(a: THREE.Vector3, b: THREE.Vector3, width: number, height: number, color: string, up = 0, across = 0) {
  const along = b.clone().sub(a), geometry = new THREE.BoxGeometry(width, height, along.length() + .06).translate(across, up, 0);
  geometry.lookAt(along.normalize());
  const middle = a.clone().add(b).multiplyScalar(.5);
  return tint(geometry.translate(middle.x, middle.y, middle.z), color);
}
function skywalk(blocked: (x: number, z: number) => boolean) {
  const curve = new THREE.CatmullRomCurve3(SKYWALK.map(p => new THREE.Vector3(...p))), points = curve.getSpacedPoints(96), parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 96; i++) {
    const a = points[i], b = points[i + 1];
    parts.push(beam(a, b, 2.9, .16, i % 2 ? '#b48a5e' : '#a97f55'), beam(a, b, .22, .42, '#5b6166', -.28, 1.1), beam(a, b, .22, .42, '#5b6166', -.28, -1.1));
    for (const side of [-1.4, 1.4]) parts.push(beam(a, b, .07, .07, '#dfe3e2', 1.12, side), beam(a, b, .03, .03, '#b9c0c0', .75, side), beam(a, b, .03, .03, '#b9c0c0', .4, side), box(.06, 1.1, .06, 0, .55, side, '#cfd5d4').translate(a.x, a.y, a.z));
    if (i % 5 === 2 && a.y > 2 && !blocked(a.x, a.z)) {
      const lean = b.clone().sub(a).normalize();
      for (const side of [-1, 1]) parts.push(limb([[a.x + lean.z * side * .3, 0, a.z - lean.x * side * .3], [a.x + lean.z * side * .5, a.y * .6, a.z - lean.x * side * .5], [a.x + lean.z * side * 1.1, a.y - .45, a.z - lean.x * side * 1.1]], .15, '#6a7074'));
    }
  }
  return joinParts(parts);
}
/** Round planted mound standing in the wetland. */
function islet() {
  const parts = [tint(new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(3.6, .85, 3.6), p => new THREE.Color('#5a4a30').lerp(new THREE.Color('#5f8f3c'), THREE.MathUtils.clamp(p.y * 4 - .3, 0, 1)))];
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 2.7 + wave(i, 3) * .9; parts.push(tint(new THREE.ConeGeometry(.09, .9 + wave(i, 4) * .7, 4).translate(Math.cos(a) * r, .5, Math.sin(a) * r), i % 3 ? '#6f9a3f' : '#a8a653')); }
  return joinParts(parts);
}
/** Pedal boat shaped like a swan, moving towards local -x. */
function swanBoat() {
  const white = '#fbfaf5', parts = [dot(white, 0, .5, 0, 1.5, .55, .85), dot('#d9e2e4', .05, .75, 0, 1, .4, .6), limb([[-1.1, .6, 0], [-1.6, 1.2, 0], [-1.25, 1.9, 0], [-1.4, 2.35, 0]], .17, white), dot(white, -1.5, 2.45, 0, .3, .23, .22), tint(new THREE.ConeGeometry(.1, .35, 8).rotateZ(Math.PI / 2).translate(-1.92, 2.4, 0), '#f08a24'), tint(new THREE.ConeGeometry(.3, .8, 6).rotateZ(-1).translate(1.5, .85, 0), white)];
  for (const side of [-1, 1]) parts.push(dot(white, .3, .8, side * .72, .85, .38, .16), dot('#1d1d1f', -1.62, 2.5, side * .19, .04, .04, .03), pole(.03, 1.2, .1, 1.5, side * .45, '#d5d9da'), dot(['#e8604a', '#3f8fc4'][side > 0 ? 1 : 0], .1, 1.05, side * .26, .17, .3, .18), ...headParts([.08, 1.5, side * .26], '#c98f68', '#1c1512', side > 0 ? 'long' : 'short'));
  parts.push(box(1.5, .07, 1.35, .1, 2.12, 0, '#ffd166'));
  return toHumanScale(joinParts(parts));
}
const SHIRTS = ['#cf5a47', '#3f7fae', '#e0b95a', '#ecebe5', '#5d9a68', '#2b2f36', '#e07a3a'];
/** Jogger heading towards local -x. */
function jogger(shirt: string, hair: Hair = 'short') {
  return person({ pose: 'run', top: shirt, bottom: '#23262c', legs: 'shorts', hair, sleeves: hair === 'bun' ? 'none' : 'short', skin: hair === 'bun' ? '#d8a27a' : '#b97f58' });
}
function rider(shirt: string) {
  // Sits on the campus bicycle, which travels along local -z.
  const figure = person({
    top: shirt, bottom: '#23262c', legs: 'shorts', cap: '#e9ecec',
    arms: [[[0, 1.37, .21], [-.24, 1.13, .27], [-.5, 1.0, .22]], [[0, 1.37, -.21], [-.24, 1.13, -.27], [-.5, 1.0, -.22]]],
    stance: [[[0, .9, .09], [-.38, .76, .12], [-.26, .33, .11]], [[0, .9, -.09], [-.3, .58, -.12], [-.08, .2, -.11]]],
  });
  return figure.rotateY(-Math.PI / 2).translate(0, .05 * HUMAN_SCALE, .18 * HUMAN_SCALE);
}
function bench() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) parts.push(box(.11, .05, 1.8, -.2 + i * .14, .48, 0, '#a9794a'));
  for (let i = 0; i < 3; i++) parts.push(box(.05, .11, 1.8, .33 + i * .03, .65 + i * .15, 0, '#a9794a'));
  for (const z of [-.75, .75]) parts.push(box(.5, .46, .07, 0, .23, z, '#3d4347'), box(.06, .6, .07, .36, .7, z, '#3d4347'));
  return toHumanScale(joinParts(parts));
}
/** Convention centre: long glass hall under a wide golden roof. Faces local -x. */
function conventionHall() {
  const parts = [box(18, 9, 56, 2, 4.5, 0, '#5f8796'), box(20, .5, 58, 2, .25, 0, '#cfc8ba'), box(24, .9, 62, .6, 10, 0, '#c79a4a'), box(21, 1.4, 58, 1.6, 11.1, 0, '#e8dfca'), box(12, 4, 40, 4, 13.2, 0, '#6d94a2'), box(14, .6, 43, 4, 15.4, 0, '#c79a4a')];
  for (let i = 0; i <= 28; i++) parts.push(box(.3, 9, .2, -7.1, 4.6, -28 + i * 2, '#e9e4d6'));
  for (let i = 0; i < 9; i++) parts.push(slab([[-.5, 0], [.5, 0], [1.6, 9.5], [-1.6, 9.5]], .5, '#e9d9b4').rotateY(Math.PI / 2).translate(-10, .4, -26 + i * 6.5));
  return joinParts(parts);
}
function pavilion() {
  const parts = [box(6, .3, 9, 0, .15, 0, '#b08a5e'), slab([[-4, 3.1], [0, 4.7], [4, 3.1], [4, 3.3], [0, 5], [-4, 3.3]], 10.4, '#8a4a34')];
  for (const x of [-2.6, 2.6]) for (const z of [-4, 0, 4]) parts.push(pole(.14, 3, x, 1.7, z, '#efe6d2'));
  return joinParts(parts);
}

export function addBenjakittiScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, strew, ring } = site, landmark = landmarkPlacer(group);
  // The pavement is the park's rust-red running track.
  addStreet(group, track, site, '#e8d9a8', ['#a5523d', '#a04d39', '#aa5741'], 0);
  const away = (s: { x: number; z: number }) => distanceToRoad(path, s) - track.halfWidth;
  const walk = new THREE.CatmullRomCurve3(SKYWALK.map(p => new THREE.Vector3(...p))).getSpacedPoints(120), offWalk = (s: { x: number; z: number }, gap: number) => walk.every(p => Math.hypot(p.x - s.x, p.z - s.z) > gap);
  landmark(skywalk((x, z) => away({ x, z }) < 1.4), painted(.75), 0, 0, 0, 0);
  const strollers = walk.filter((p, i) => i % 7 === 3 && p.y > 2);
  // Strollers on the raised walk keep to a stretch of its deck.
  site.crowd.push({ figures: [{ geometry: person({ pose: 'walk', top: '#ffffff', bottom: '#ffffff', legs: 'shorts', hair: 'bun' }), material: painted(.85) }], spots: strollers.map(p => { const at = walk.indexOf(p); return { x: p.x, z: p.z, route: walk.slice(Math.max(0, at - 6), at + 7).filter(q => q.y > 2).map(q => ({ x: q.x, y: q.y + .06, z: q.z })) }; }).filter(s => s.route.length > 5 && s.route.every(q => q.y > 8 || away(q) > .5)), ...WALK, lane: .55, tops: SHIRTS, bottoms: ['#23262c', '#3f4d63', '#6b6f73'] });

  // West: islands of trees in the wetland. East: open water for the boats.
  const inLake = (s: { x: number; z: number }) => Math.hypot(s.x / 58, s.z / 37) < 1 && away(s) > 13;
  const islets: Placement[] = [];
  for (let row = -3; row <= 3; row++) for (let column = 0; column < 7; column++) {
    const spot = { x: -48 + column * 9.6 + (row % 2) * 4.8, z: row * 8.6 };
    if (spot.x < 6 && inLake(spot) && offWalk(spot, 2.2)) islets.push({ ...spot, y: -.05, turn: column * 2 + row, scale: .82 + wave(column, row) * .3 });
  }
  group.add(scatter(islet(), painted(.95), islets));
  group.add(scatter(leafyTree(undefined, undefined, 12), leafMaterial(), islets.flatMap((s, i) => [0, 1].slice(0, 1 + i % 2).map(n => ({ x: s.x + (n ? 1.4 : -.3), z: s.z + (n ? -.9 : .4), y: .55, turn: i + n, scale: n ? .6 : .78 + wave(i, 6) * .22 }))).filter(s => offWalk(s, 3.2))));

  const swanShape = swanBoat(), swanPaint = painted(.5), swans = [0, 1, 2, 3, 4, 5].map(i => ({ mesh: landmark(swanShape, swanPaint, 0, 0), i }));
  // Fountain in the open water.
  const spray = Array.from({ length: 18 }, (_, i) => { const a = i / 18 * Math.PI * 2, r = i % 2 ? 3 : 1.6, h = i % 2 ? 3.4 : 6; return tint(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(Math.cos(a) * .3, .2, Math.sin(a) * .3), new THREE.Vector3(Math.cos(a) * r * .5, h * 1.7, Math.sin(a) * r * .5), new THREE.Vector3(Math.cos(a) * r, .1, Math.sin(a) * r)), 12, .06, 5), '#ffffff'); });
  const fountain = landmark(joinParts(spray), new THREE.MeshStandardMaterial({ color: '#f2fbff', roughness: .2, transparent: true, opacity: .6 }), 27, 2);
  fountain.castShadow = false;
  let time = 0;
  const animate = (dt: number) => {
    time += dt;
    fountain.scale.y = 1 + Math.sin(time * 1.7) * .07;
    for (const { mesh, i } of swans) {
      const a = time * (.05 + i * .006) + i * 1.05, rx = 10 + (i % 3) * 3.2, rz = 8 + (i % 3) * 2;
      mesh.position.set(28 + Math.cos(a) * rx, .05 + Math.sin(time * 1.3 + i) * .04, 2 + Math.sin(a) * rz);
      mesh.rotation.y = Math.atan2(Math.cos(a) * rz, Math.sin(a) * rx);
    }
  };
  animate(0);

  // Everyone out for exercise. Joggers keep to the red track on both sides.
  const lane = (count: number, offset: number, phase: number) => [-1, 1].flatMap(side => alongRoad(track, count, phase).map((p, i) => ({ ...beside(p, side, offset + wave(i, side + 5) * .9), y: .2, p, i, side, turn: p.heading + (side > 0 ? Math.PI : 0) }))).filter(s => away(s) > offset - .3);
  const joggers = lane(44, 1.7, .3).filter(s => wave(s.i, s.side + 8) > .35);
  (['short', 'bun'] as const).forEach((hair, kind) => site.crowd.push({ figures: [{ geometry: jogger('#ffffff', hair), material: painted(.85) }], spots: joggers.filter((_, i) => i % 2 === kind).map(({ x, y, z }) => ({ x, y, z })), ...RUN, reach: 40, tops: SHIRTS }));
  const cyclists = lane(17, 3.7, .7).filter(s => wave(s.i, s.side + 12) > .4).map(s => ({ x: s.x, y: .2, z: s.z }));
  // Bicycles travel along local -z.
  site.crowd.push({ figures: [{ geometry: bicycle(), material: painted(.4, .3), turn: Math.PI / 2, tints: ['#c9473f', '#3f6fae', '#e0b02e', '#4f9a6a'] }, { geometry: rider('#ffffff'), material: painted(.85), turn: Math.PI / 2 }], spots: cyclists, ...STAND, speed: 4.6, lane: .8, reach: 70, least: 14, room: 2.2, tops: SHIRTS });
  const seats = lane(26, 5.4, .1);
  group.add(scatter(bench(), painted(.8), seats.map(s => ({ ...s, y: .1 }))));
  group.add(scatter(lampPost(), painted(.45, .6), lane(9, 1, .5).filter(s => (s.i + (s.side > 0 ? 0 : 1)) % 2 === 0).map(s => ({ x: s.x, y: .2, z: s.z, turn: s.turn }))));

  const hall = { x: 12, z: 82 }, sala = { x: 41, z: -58 }, busy = (s: { x: number; z: number }) => Math.abs(s.x - hall.x) < 34 && s.z > 66 || Math.hypot(s.x - sala.x, s.z - sala.z) < 7;
  landmark(conventionHall(), painted(.45, .1), hall.x, hall.z, -Math.PI / 2);
  landmark(pavilion(), painted(.8), sala.x, sala.z, facing(sala.x, sala.z));
  const planted = (spots: Placement[], gap = 0) => spots.map(s => ({ ...s, y: .05, scale: (s.scale as readonly number[])[0] })).filter(s => !busy(s) && offWalk(s, 4.6) && !(Math.hypot(s.x / 58, s.z / 37) < 1 && away(s) > 8 + gap) && seats.every(b => Math.hypot(b.x - s.x, b.z - s.z) > 1.6));
  group.add(scatter(leafyTree(), leafMaterial(), planted(strew(110, 6.6, 20, r => .9 + r * .75, 14))));
  // Pink trumpet trees in bloom.
  group.add(scatter(leafyTree('#b8527f', '#f7b6cf'), leafMaterial(), planted(strew(30, 6.4, 11, r => .8 + r * .4, 33))));
  group.add(scatter(leafyTree(undefined, undefined, 10), leafMaterial(), ring(120, 72, 26, 3).filter(s => !busy(s) && offWalk(s, 5) && away(s) > 9).map(({ x, z, i }) => ({ x, y: 0, z, turn: i, scale: 1.3 + wave(i) * .9 })), false));

  addVerge(group, track, site, { count: 1500, near: 5, far: 11, flower: '#f2d04e', keep: s => !busy(s) && away(s) < (Math.hypot(s.x / 58, s.z / 37) < 1 ? 8.4 : 99) });

  // Glass towers of Asok and Sukhumvit on every side.
  const towers = ring(46, 136, 60, 21).map(({ x, z, i }) => ({ x, z, y: 0, turn: Math.round(wave(i, 22) * 4) * .4, scale: [12 + wave(i, 23) * 9, 18 + wave(i, 24) ** 2 * 78, 12 + wave(i, 25) * 8] as const, i }));
  const block = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), crowned = joinParts([box(1, .86, 1, 0, .43, 0, '#ffffff'), box(.72, .14, .72, 0, .93, 0, '#ffffff')]);
  ['#8fb0c2', '#d9dcd8', '#6f8794'].forEach((color, kind) => group.add(scatter(kind === 1 ? block : kind ? crowned : crowned.clone(), towerMaterial(color, 0), towers.filter(t => t.i % 3 === kind), false)));

  if (typeof document === 'undefined') return animate;
  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS, SIGN_COLORS), roughness: .7 });
  const board = (row: number, lap: number, side: number) => {
    const p = alongRoad(track, 200, 0)[Math.round(lap * 200)], spot = beside(p, side, 5.2), turn = p.heading + (side > 0 ? Math.PI : 0) + side * .5;
    landmark(signPlate(row, 5, .95), signs, spot.x, spot.z, turn, 2);
    landmark(joinParts([-2, 2].map(z => pole(.08, 2, 0, 1, z, '#59453a'))), painted(), spot.x, spot.z, turn);
  };
  board(0, .04, 1); board(2, .2, -1); board(1, .44, -1); board(7, .33, -1); board(3, .7, -1); board(5, .82, -1); board(6, .6, 1);
  landmark(signPlate(4, 16, 2), signs, hall.x, hall.z - 12, -Math.PI / 2, 10.6);
  return animate;
}
