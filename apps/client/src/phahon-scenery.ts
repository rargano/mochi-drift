import * as THREE from 'three';
import { distanceToRoad, trackCenterline, trackFrame, trackLength, tunnelDistance, type TrackDefinition } from '@mochi-drift/shared';
import { addVerge, leafMaterial, leafyTree } from './foliage';
import { addTownsfolk } from './people';
import { cineplex, cityBus, elephantBuilding, kasetGate, kasetHall, marketHall, pupil, schoolBuilding, signTower, skyStation, skyTrainCars, taxi, whiteStupa } from './phahon-landmarks';
import { box, joinParts, scatter, type Placement } from './prop-geometry';
import { TUNNEL_FOOT, TUNNEL_ROOF, addTunnel, bankMaterial } from './road-tunnel';
import { alongRoad, lampPost, landmarkPlacer, towerMaterial, wave, type Site } from './scenery-kit';
import { flagPole, foodCart, shophouse, templeHall, tukTuk, utilityPole } from './thai-landmarks';
import { addStreet, agedPlaster, nearestLap, signPlate, signTexture } from './thai-scenery';

const SHOPS = ['ข้าวมันไก่สะพานใหม่', 'ร้านทองยิ่งเจริญ', 'ก๋วยจั๊บญวน', 'ร้านยาบางเขน', 'เครื่องเขียนเกษตร', 'ชานมไข่มุก', 'พหลโยธิน · วัดพระศรีฯ', 'พหลโยธิน · รัชโยธิน'];
const PLACES = ['ตลาดยิ่งเจริญ · สะพานใหม่', 'วัดพระศรีมหาธาตุ', 'มหาวิทยาลัยเกษตรศาสตร์', 'โรงเรียนสุดารักษ์', 'โรงเรียนอรรถมิตร', 'MAJOR รัชโยธิน', 'อุโมงค์พหลโยธิน', 'สถานีสะพานใหม่'];
const PLACE_COLORS = ['#b3261e', '#8a5a1c', '#0f5a3c', '#7a2352', '#1f4f8a', '#b5121b', '#14663f', '#2f7a34'];
const WALLS = ['#e6dcc6', '#d6c5a8', '#cbd4d2', '#dfc3ae', '#d2d9df', '#e4d8ab', '#efece4', '#c9bfae'];
type Spot = Readonly<{ x: number; z: number; turn: number }>;
/** `away` runs behind a building's front and `along` across it. Local -x is the front. */
const local = ({ x, z, turn }: Spot, away: number, along: number) => ({ x: x + Math.cos(turn) * away + Math.sin(turn) * along, z: z - Math.sin(turn) * away + Math.cos(turn) * along });

const MARKET: Spot = { x: -16, z: 99, turn: -Math.PI / 2 }, STUPA = { x: 119, z: 21 }, CHAPEL: Spot = { x: 128, z: 56, turn: 0 };
const HALL: Spot = { x: 128, z: -20, turn: 0 }, GATE: Spot = { x: 109.5, z: -20, turn: 0 };
const SUDARAK: Spot = { x: 42, z: -106, turn: Math.PI / 2 }, ATTHAMIT: Spot = { x: -33, z: -108, turn: Math.PI / 2 };
const CINEMA: Spot = { x: -22.5, z: 27, turn: Math.PI / 2 }, TOWER: Spot = { x: -40.2, z: 33, turn: Math.PI / 2 };
/** Railway beside and over the road, along x. */
const LINE = 63, DECK = 11, STATION = 6;
/** Ground kept clear: x, z, half width, half depth. */
const CLEAR = [[MARKET.x, 101, 20, 12], [STUPA.x, STUPA.z, 21, 21], [CHAPEL.x, CHAPEL.z, 9, 12], [HALL.x - 8, HALL.z, 20, 19], [SUDARAK.x, -106, 20, 14], [ATTHAMIT.x, -108, 20, 14], [CINEMA.x, 26, 21, 13], [96, -82, 24, 28], [90, 21, 13, 9], [44, 90, 7.5, 47], [0, LINE, 170, 4.5]] as const;

export function addPhahonScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, strew, ring } = site, length = trackLength(track), landmark = landmarkPlacer(group);
  const line = trackCenterline(track), covered = line.filter((_, i) => tunnelDistance(track, i / line.length) === 0), approach = line.filter((_, i) => tunnelDistance(track, i / line.length) < 27);
  const near = (points: typeof line, s: { x: number; z: number }, reach: number) => points.some(p => Math.hypot(p.x - s.x, p.z - s.z) < reach);
  /** Outside landmarks, the tunnel's banks and the barriers before it. */
  const free = (s: { x: number; z: number }, margin = 0) => CLEAR.every(([x, z, w, d]) => Math.abs(s.x - x) > w + margin || Math.abs(s.z - z) > d + margin)
    && !near(covered, s, track.halfWidth + TUNNEL_FOOT + 1 + margin) && !near(approach, s, track.halfWidth + 5.2);

  addStreet(group, track, site, '#c0392b', ['#a9a499', '#a29d92', '#aeaa9f']);
  addTunnel(group, track, painted, bankMaterial());

  // Landmarks in the order a driver meets them.
  landmark(marketHall(), painted(.8), MARKET.x, MARKET.z, MARKET.turn);
  landmark(whiteStupa(), painted(.55), STUPA.x, STUPA.z);
  landmark(templeHall(), painted(.6), CHAPEL.x, CHAPEL.z, CHAPEL.turn);
  landmark(kasetHall(), painted(.65), HALL.x, HALL.z, HALL.turn);
  landmark(kasetGate(), painted(.7), GATE.x, GATE.z, GATE.turn);
  landmark(schoolBuilding('#f1e6dd', '#93526c'), painted(.8), SUDARAK.x, SUDARAK.z, SUDARAK.turn);
  landmark(schoolBuilding('#e8edf0', '#2d5f9a', 5), painted(.8), ATTHAMIT.x, ATTHAMIT.z, ATTHAMIT.turn);
  landmark(cineplex(), painted(.5, .1), CINEMA.x, CINEMA.z, CINEMA.turn);
  landmark(signTower(), painted(.45, .2), TOWER.x, TOWER.z, TOWER.turn);
  landmark(elephantBuilding(), painted(.7), -156, 40, Math.PI / 2).scale.setScalar(.82);

  // Elevated railway. Piers stand between the start straight and the street behind it.
  const crossing = (x: number) => distanceToRoad(path, { x, z: LINE }) < track.halfWidth + 5.5 || Math.abs(x - 44) < 7;
  const rail = [box(330, 1.2, 8.6, 0, DECK - .6, 0, '#bfbbb0'), box(330, .9, 4, 0, DECK - 1.5, 0, '#aca89d')];
  for (const side of [-1, 1]) { rail.push(box(330, 1, .25, 0, DECK + .5, side * 4.2, '#cfcbc0'), box(330, .3, .3, 0, DECK + .15, side * 1.9, '#77736b')); }
  for (let x = -160; x <= 160; x += 20) if (!crossing(x)) rail.push(box(1.9, DECK - 1.6, 1.9, x, (DECK - 1.6) / 2, 0, '#b3afa4'), box(2.1, 1.3, 6.8, x, DECK - 2.1, 0, '#aca89d'), box(3, .5, 3, x, .25, 0, '#9f9b91'));
  landmark(joinParts(rail), painted(.85), 0, LINE);
  landmark(skyStation(DECK), painted(.7), STATION, LINE);
  const trains = [1, -1].map(way => { const mesh = landmark(skyTrainCars(), painted(.35, .2), 0, LINE + way * 1.9, 0, DECK + .1); return { mesh, way }; });

  // The bridge that gave Saphan Mai its name.
  for (const side of [1, -1]) {
    const z = 76 + side * (track.halfWidth + 7.4), parts = [box(14, .9, .4, 0, .55, 0, '#d8d3c6'), box(14.6, .16, .6, 0, 1.08, 0, '#efece4')];
    for (let i = 0; i < 4; i++) parts.push(box(.6, 1.5, .7, -7 + i * 4.67, .75, 0, '#efece4'));
    landmark(joinParts(parts), painted(.8), 44, z);
  }

  // Rows of shop-houses, leaving gaps for sky and trees.
  const houses: (Placement & { turn: number; signed: boolean })[] = [];
  alongRoad(track, Math.floor(length / 4.5), .5).forEach((p, i) => {
    for (const side of [1, -1]) {
      const spot = beside(p, side, 11.8);
      if (wave(Math.floor(i / 6), side + 25) < .3 || !free(spot, 5.5) || distanceToRoad(path, spot) < track.halfWidth + 11.2) continue;
      if (houses.some(h => Math.hypot(h.x - spot.x, h.z - spot.z) < (Math.abs(Math.cos(h.turn - p.heading)) > .99 ? 4.35 : 8.6))) continue;
      houses.push({ ...spot, turn: p.heading + (side > 0 ? Math.PI : 0), color: WALLS[Math.floor(wave(i, side + 9) * 8)], signed: wave(i, side + 2) > .4 });
    }
  });
  [3, 4, 5].forEach((count, kind) => group.add(scatter(shophouse(count, kind + 1), agedPlaster(0), houses.filter((_, i) => i % 3 === kind))));

  // Traffic waits at the kerb while the race goes by.
  const kerbside = (count: number, offset: number, phase: number, salt: number) => alongRoad(track, count, phase).map((p, i) => { const side = wave(i, salt) > .5 ? 1 : -1; return { ...beside(p, side, offset), p, side, i }; })
    .filter(s => distanceToRoad(path, s) > track.halfWidth + offset - .3 && !near(approach, s, track.halfWidth + 8) && Math.abs(s.x - 44) > 8);
  const parked = kerbside(58, 2.6, .2, 61), ride = (s: typeof parked[number]) => ({ x: s.x, z: s.z, y: .2, turn: s.p.heading + (s.side > 0 ? 0 : Math.PI) });
  group.add(scatter(taxi('#e0559a', '#f2f0ea'), painted(.3, .25), parked.filter(s => s.i % 6 === 0).map(ride)), scatter(taxi('#2f8f4e', '#eec42e'), painted(.3, .25), parked.filter(s => s.i % 6 === 2).map(ride)), scatter(taxi('#3b66b5', '#3b66b5'), painted(.3, .25), parked.filter(s => s.i % 6 === 4).map(ride)));
  group.add(scatter(tukTuk(), painted(.45, .15), parked.filter(s => s.i % 6 === 3).map((s, i) => ({ ...ride(s), color: ['#2f6fae', '#2f8a55', '#c23b32'][i % 3] }))));
  group.add(scatter(cityBus(), painted(.4, .15), kerbside(9, 3.1, .62, 64).filter(s => parked.every(o => Math.hypot(o.x - s.x, o.z - s.z) > 8.5)).map((s, i) => ({ ...ride(s), color: ['#c9473f', '#e8e2d0', '#e07b2a'][i % 3] }))));
  group.add(scatter(foodCart(), painted(.7), kerbside(30, 3.9, .7, 67).filter(s => parked.every(o => Math.hypot(o.x - s.x, o.z - s.z) > 5)).map(s => ({ x: s.x, z: s.z, y: .2, turn: s.p.heading + (s.side > 0 ? Math.PI : 0), color: ['#c9483a', '#2f7a5a', '#e0a92e', '#4a6fae'][s.i % 4] }))));

  // Pupils at both schools, and the flags they line up under.
  const pupils = ([[SUDARAK, '#7a2352'], [ATTHAMIT, '#22315c']] as const).flatMap(([school, color], n) => Array.from({ length: 24 }, (_, i) => ({ ...local(school, -8.8 + Math.floor(i / 12) * 1.5 - wave(i, n) * .3, (i % 12 - 5.5) * 1.6), y: .15, turn: school.turn + (wave(i, n + 5) - .5) * 1.6, scale: .8 + wave(i, n + 7) * .12, color, girl: i % 2 > 0, n })));
  for (const n of [0, 1]) for (const girl of [true, false]) group.add(scatter(pupil(girl, n ? '#22315c' : '#7a2352'), painted(.85), pupils.filter(p => p.n === n && p.girl === girl).map(({ x, y, z, turn, scale }) => ({ x, y, z, turn, scale }))));
  group.add(scatter(flagPole(), painted(.6), [SUDARAK, ATTHAMIT].map(s => ({ ...local(s, -7.4, 11), turn: s.turn, scale: 1.7 })).concat([-9, 9].map(z => ({ ...local(GATE, -1.5, z), turn: 0, scale: 1.2 })))));

  // Street furniture, and wires as thick as the real road's.
  const lamps = alongRoad(track, Math.round(length / 40) * 2).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 1.3), y: .2, turn: p.heading + (i % 2 ? Math.PI : 0) })).filter(s => !near(approach, s, track.halfWidth + 3));
  group.add(scatter(lampPost(), painted(.45, .6), lamps));
  const poles = alongRoad(track, Math.round(length / 21), .4).map(p => ({ ...beside(p, 1, 4), turn: p.heading })), standing = (p: Spot) => !near(approach, p, track.halfWidth + 8) && Math.abs(p.z - LINE) > 5 && Math.abs(p.x - 44) > 7;
  group.add(scatter(utilityPole(), painted(.8), poles.filter(standing).map(p => ({ ...p, y: .2 }))));
  const cables: THREE.BufferGeometry[] = [];
  poles.forEach((from, i) => {
    const to = poles[(i + 1) % poles.length];
    if (!standing(from) || !standing(to) || (from.z - LINE) * (to.z - LINE) < 0) return;
    for (const [across, height] of [[-.75, 7.75], [.75, 7.75], [-.5, 6.95], [.5, 6.95], [0, 5.4], [.14, 5.1], [-.1, 4.85]] as const) {
      const end = (p: Spot) => new THREE.Vector3(p.x + Math.cos(p.turn) * across, height, p.z - Math.sin(p.turn) * across), a = end(from), b = end(to), sag = a.clone().lerp(b, .5);
      sag.y -= 1.1 + (height < 6 ? .7 : 0);
      cables.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, sag, b), 7, height < 6 ? .05 : .025, 3));
    }
  });
  group.add(new THREE.Mesh(joinParts(cables), new THREE.MeshStandardMaterial({ color: '#1c1c1e', roughness: .8 })));

  // Planting: street trees, Kasetsart's yellow nontri, and a garden on the tunnel roof.
  const open = (s: Placement) => free(s, 1.5) && houses.every(h => Math.hypot(h.x - s.x, h.z - s.z) > 6.4);
  const sized = (spots: Placement[]) => spots.map(s => ({ ...s, y: .05, scale: (s.scale as readonly number[])[0] })).filter(open);
  group.add(scatter(leafyTree(), leafMaterial(), sized(strew(150, 9, 21, r => .85 + r * .8, 14))));
  const nontri = [-15, -9, 9, 15].flatMap(z => [0, 6].map(x => ({ x: 113 + x + wave(z + x) * 2, z: HALL.z + z, y: .05, turn: z, scale: .8 + wave(z, x) * .35 })));
  group.add(scatter(leafyTree('#a87c0c', '#ffdc45'), leafMaterial(), nontri));
  const roof = covered.flatMap((p, i) => i % 3 ? [] : [-1, 1].map(side => { const reach = side * (2 + wave(i, side + 40) * 4.6); return { x: p.x + p.nx * reach, z: p.z + p.nz * reach, y: TUNNEL_ROOF - .1, turn: i, scale: .5 + wave(i, side + 41) * .45 }; }));
  group.add(scatter(leafyTree(undefined, undefined, 10), leafMaterial(), roof));
  addVerge(group, track, site, { count: 1300, near: 5.2, far: 12, flower: '#e9b8d0', keep: s => open(s) });
  group.add(scatter(leafyTree(undefined, undefined, 9), leafMaterial(), ring(90, 88, 38, 3).filter(s => free(s, 3) && distanceToRoad(path, s) > track.halfWidth + 17).map(({ x, z, i }) => ({ x, y: 0, z, turn: i, scale: 1.25 + wave(i) })), false));
  addTownsfolk({ add: (...objects: THREE.Object3D[]) => group.add(...objects), traverse: (visit: (object: THREE.Object3D) => void) => group.traverse(visit) } as THREE.Group, track, { ...site, beside: (p, side, offset) => { const s = beside(p, side, offset); return near(approach, s, track.halfWidth + 6) ? { x: p.x, z: p.z } : s; } }, () => painted(.85), 1);
  // Condominiums along the skyline.
  group.add(scatter(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), towerMaterial('#cfc9bd', 0), ring(54, 92, 34, 6).filter(s => free(s, 9) && s.x > -128 && distanceToRoad(path, s) > track.halfWidth + 25).map(({ x, z, i }) => ({ x, z, turn: Math.round(wave(i, 8) * 2) * .4, scale: [11 + wave(i, 1) * 9, 14 + wave(i, 2) ** 2 * 48, 11 + wave(i, 3) * 9] as const })), false));

  let clock = 60;
  const update = (dt: number) => {
    clock += dt;
    for (const { mesh, way } of trains) {
      // Each train runs in, stands at the platform, then leaves.
      const t = (clock + (way > 0 ? 0 : 17)) % 34, ease = t < 9 ? -200 * (1 - t / 9) ** 2 : t < 17 ? 0 : 200 * Math.min(1, (t - 17) / 9) ** 2;
      mesh.position.x = STATION + way * ease;
      mesh.visible = Math.abs(ease) < 134;
    }
  };
  update(0);
  if (typeof document === 'undefined') return update;

  const signMaterial = (names: readonly string[], colors?: string[]) => { const m = new THREE.MeshStandardMaterial({ map: signTexture(names, colors), roughness: .55, emissive: '#ffffff', emissiveIntensity: .12 }); m.emissiveMap = m.map; return m; };
  const shops = signMaterial(SHOPS), places = signMaterial(PLACES, PLACE_COLORS), signed = houses.filter(h => h.signed);
  for (let row = 0; row < 6; row++) group.add(scatter(signPlate(row, 4, .78), shops, signed.filter((_, i) => i % 6 === row).map(h => ({ x: h.x - Math.cos(h.turn) * 4.6, z: h.z + Math.sin(h.turn) * 4.6, y: 3.62, turn: h.turn })), false));
  const plate = (row: number, width: number, height: number, spot: Spot, away: number, along: number, y: number) => landmark(signPlate(row, width, height), places, local(spot, away, along).x, local(spot, away, along).z, spot.turn, y);
  plate(0, 24, 2, MARKET, -7.55, 0, 6.95);
  plate(1, 8, 1.1, { ...STUPA, turn: 0 }, -16.5, 10, 2.4);
  plate(2, 11, 1.35, GATE, -.5, 0, 5.3);
  plate(3, 12.6, 1.7, SUDARAK, -5.2, 0, 14.5);
  plate(4, 12.6, 1.7, ATTHAMIT, -5.2, 0, 17.8);
  plate(3, 7.6, 1, SUDARAK, -10.7, 0, 3.5); plate(4, 7.6, 1, ATTHAMIT, -10.7, 0, 3.5);
  plate(5, 17, 2.4, CINEMA, -8.5, -5.5, 16.2);
  plate(5, 13, 1.9, { ...CINEMA, turn: 0 }, 15.9, -1, 16.2);
  const upright = signPlate(5, 21, 2.9).rotateX(-Math.PI / 2);
  landmark(upright, places, TOWER.x, TOWER.z, TOWER.turn, 13).scale.set(8, 1, 1);
  plate(7, 13, 1.1, { x: STATION, z: LINE, turn: -Math.PI / 2 }, -7.25, 0, DECK + 3);
  for (const lap of [track.tunnel!.from, track.tunnel!.to]) { const p = trackFrame(track, lap); const mesh = landmark(signPlate(6, 11, 1.25), places, p.x, p.z, p.heading + Math.PI / 2, TUNNEL_ROOF + .45); mesh.scale.x = 5.5; }
  landmark(new THREE.PlaneGeometry(17.5, 5.6), posterMaterial(), local(CINEMA, -8.4, -5.5).x, local(CINEMA, -8.4, -5.5).z, 0, 11.9);

  // Green direction signs, above the chase camera.
  const gantry = joinParts([...[-1, 1].map(side => box(.28, 9.9, .28, 0, 4.95, side * (track.halfWidth + 1.4), '#8b9196')), box(.3, .3, track.halfWidth * 2 + 3.1, 0, 9.8, 0, '#8b9196')]);
  [[94, 52], [-94, -26]].forEach(([x, z], i) => {
    const p = trackFrame(track, nearestLap(track, x, z)), turn = p.heading + Math.PI / 2;
    landmark(i ? gantry.clone() : gantry, painted(.5, .4), p.x, p.z, turn);
    landmark(signPlate(6 + i, 9.4, 1.4), shops, p.x, p.z, turn, 9.2);
  });
  return update;
}

/** Four made-up films on the cinema's front. */
function posterMaterial() {
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d')!;
  canvas.width = 2048; canvas.height = 656;
  ([['ดริฟต์ข้ามฟ้า', '#0d2b52', '#f08a2c'], ['ป่าหิมพานต์', '#0f3a2a', '#e9c84a'], ['คืนโคมลอย', '#2a1145', '#ff7f9f'], ['หุ่นยนต์บางเขน', '#4a120f', '#7fd4e8']] as const).forEach(([title, deep, glow], i) => {
    const x = i * 512 + 14, w = 484, sky = ink.createLinearGradient(0, 14, 0, 640);
    sky.addColorStop(0, deep); sky.addColorStop(.62, glow); sky.addColorStop(1, '#120c14');
    ink.fillStyle = sky; ink.fillRect(x, 14, w, 628);
    ink.save(); ink.beginPath(); ink.rect(x, 14, w, 628); ink.clip();
    ink.fillStyle = '#fff3d6'; ink.globalAlpha = .85; ink.beginPath(); ink.arc(x + w * (.3 + i * .14), 250, 70, 0, 7); ink.fill(); ink.globalAlpha = 1;
    ink.fillStyle = deep;
    for (let k = 0; k < 9; k++) { ink.beginPath(); ink.moveTo(x + k * 62 - 40, 480); ink.lineTo(x + k * 62 + 20, 300 + wave(k, i) * 130); ink.lineTo(x + k * 62 + 90, 480); ink.fill(); }
    ink.fillStyle = '#120c14'; ink.fillRect(x, 455, w, 190);
    ink.beginPath(); ink.arc(x + w / 2, 372, 34, 0, 7); ink.fill(); ink.beginPath(); ink.moveTo(x + w / 2 - 74, 470); ink.quadraticCurveTo(x + w / 2, 356, x + w / 2 + 74, 470); ink.fill();
    ink.restore();
    ink.fillStyle = '#fffaf0'; ink.textAlign = 'center'; ink.font = '700 62px "Noto Sans Thai", Thonburi, sans-serif'; ink.fillText(title, x + w / 2, 560, w - 30);
    ink.font = '500 28px "Noto Sans Thai", Thonburi, sans-serif'; ink.fillText('ฉายแล้ววันนี้', x + w / 2, 610);
  });
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: .5, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .25 });
}
