import * as THREE from 'three';
import { distanceToRoad, trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { addVerge, leafMaterial, leafyTree } from './foliage';
import { createPalmTrees } from './palm-trees';
import { addTownsfolk } from './people';
import { box, joinParts, scatter, type Placement } from './prop-geometry';
import { sweepAlong } from './road-sweep';
import { SURFACE_NOISE } from './shore-surface';
import { CLOUD_SHADE, addCloudUniforms } from './atmosphere';
import { addGlass, alongRoad, lampCount, lampPost, pavingMaterial, towerMaterial, wave, type Site } from './scenery-kit';
import { chedi, chumphonGate, democracyMonument, flagPole, foodCart, giantSwing, longTailBoat, monumentBase, monumentStatue, riversidePrang, shophouse, skytrain, songthaew, templeHall, tukTuk, utilityPole } from './thai-landmarks';

/** Open ground kept clear for landmarks: centre x, centre z, radius. */
type Clearing = readonly [number, number, number];
const CLEARINGS: Record<'bangkok' | 'korat', readonly Clearing[]> = {
  bangkok: [[-22, 17, 19], [71, 36, 13], [-18, 73, 9]],
  korat: [[40, 42, 17], [12, 52, 12], [60, 40, 15], [62, 24, 13]],
};
const SIGNS = {
  bangkok: ['ก๋วยเตี๋ยวเรือ', 'ร้านทองเยาวราช', 'ผัดไทยประตูผี', 'กาแฟโบราณ', 'นวดแผนไทย', 'ข้าวมันไก่', 'ถนนราชดำเนินกลาง', 'ท่าเตียน · เจ้าพระยา'],
  korat: ['ผัดหมี่โคราช', 'ส้มตำย่าโม', 'ผ้าไหมปักธงชัย', 'เครื่องปั้นด่านเกวียน', 'กาแฟวังน้ำเขียว', 'ข้าวขาหมูเมืองย่า', 'อนุสาวรีย์ท้าวสุรนารี', 'ประตูชุมพล · คูเมือง'],
};
const WALLS = ['#e9dcc3', '#d8c3a0', '#c9d3cf', '#e3c1a8', '#cfd8e0', '#e6d79f', '#d9b7a5', '#f0ece2'];

const SIGN_COLORS = ['#b3261e', '#d59a1d', '#1f5f8b', '#5d3a22', '#2f6b45', '#a8332c', '#14663f', '#14663f'];
/** One texture holds all eight signs, one per row. */
export function signTexture(names: readonly string[], colors = SIGN_COLORS) {
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d')!;
  canvas.width = canvas.height = 1024;
  names.forEach((name, i) => {
    const y = i * 128;
    ink.fillStyle = colors[i];
    ink.fillRect(0, y, 1024, 128);
    ink.strokeStyle = i > 5 ? '#ffffff' : '#f6e3a8'; ink.lineWidth = 6; ink.strokeRect(9, y + 9, 1006, 110);
    ink.fillStyle = '#fffaf0'; ink.textAlign = 'center'; ink.textBaseline = 'middle';
    ink.font = '700 74px "Noto Sans Thai", Thonburi, "Leelawadee UI", sans-serif';
    ink.fillText(name, 512, y + 66, 940);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
/** Two-sided plate showing one row of the sign texture; it faces local ±x. */
export function signPlate(row: number, width: number, height: number) {
  const positions: number[] = [], uvs: number[] = [], bottom = 1 - (row + 1) / 8, top = 1 - row / 8;
  for (const face of [-1, 1]) {
    // Text runs left to right for a viewer on that side.
    const x = face * .09, left = face * width / 2, right = -left;
    for (const [z, y, u, v] of [[left, -1, 0, bottom], [right, -1, 1, bottom], [right, 1, 1, top], [left, -1, 0, bottom], [right, 1, 1, top], [left, 1, 0, top]]) { positions.push(x, y * height / 2, z); uvs.push(u, v); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Painted kerbs and raised pavements on both sides of the road. A `slab` of 0 lays one smooth surface. */
export function addStreet(group: THREE.Group, track: TrackDefinition, { painted }: Site, kerbColor: string, paving = ['#a5a096', '#a19c92', '#a8a298'], slab = .8) {
  for (const side of [1, -1] as const) {
    const kerb = new THREE.Mesh(sweepAlong(track, [[.36, .1], [.38, .235], [.72, .235], [.74, .1]], { side, step: 1.1, color: i => i % 2 ? '#efece4' : kerbColor }), painted(.75));
    const pavement = new THREE.Mesh(sweepAlong(track, [[.72, .1], [.74, .2], [4.6, .2], [4.62, .1]], { side, step: 1.8, color: i => paving[i % paving.length] }), slab ? pavingMaterial(slab) : painted(.9));
    kerb.receiveShadow = pavement.receiveShadow = true;
    group.add(kerb, pavement);
  }
}

export function addThaiScenery(group: THREE.Group, track: TrackDefinition, site: Site) {
  const { path, painted, beside, strew, ring } = site, bangkok = track.environment === 'bangkok', place = bangkok ? 'bangkok' : 'korat';
  const length = trackLength(track), clearings = CLEARINGS[place];
  const isClear = (spot: { x: number; z: number }, margin = 0) => clearings.every(([x, z, radius]) => Math.hypot(spot.x - x, spot.z - z) > radius + margin);
  const isLand = (spot: { z: number }) => !bangkok || spot.z > -104;
  const landmark = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, z: number, turn = 0, y = .1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const gilded = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, metalness: .75 });

  addStreet(group, track, site, bangkok ? '#d9a81f' : '#b8322b');
  // Raised yellow guide strip for blind walkers, as on Thai city pavements.
  for (const side of [1, -1] as const) {
    const strip = new THREE.Mesh(sweepAlong(track, [[1.7, .2], [1.71, .215], [2.04, .215], [2.05, .2]], { side, step: 2.2, color: '#c79a2a' }), pavingMaterial(.33));
    strip.receiveShadow = true;
    group.add(strip);
  }

  // Rows of shop-houses facing the street, dropped where another road or row is in the way.
  const houses: (Placement & { signed: boolean })[] = [];
  alongRoad(track, Math.floor(length / 4.5), .5).forEach((p, i) => {
    for (const side of [1, -1]) {
      const spot = beside(p, side, 11.6);
      // Whole blocks are left open so sky, trees and landmarks show through.
      if (wave(Math.floor(i / 6), side + 5) < (bangkok ? .3 : .42) || !isClear(spot, 5) || !isLand(spot)) continue;
      if (distanceToRoad(path, spot) < track.halfWidth + 11 || houses.some(h => Math.hypot(h.x - spot.x, h.z - spot.z) < (Math.abs(Math.cos(h.turn! - p.heading)) > .99 ? 4.35 : 8.5))) continue;
      houses.push({ ...spot, turn: p.heading + (side > 0 ? Math.PI : 0), color: WALLS[Math.floor(wave(i, side + 9) * WALLS.length)], signed: wave(i, side + 2) > .45 });
    }
  });
  const floors = bangkok ? [4, 3, 5] : [2, 3, 2];
  floors.forEach((count, kind) => group.add(scatter(shophouse(count, kind + 1), agedPlaster(bangkok ? .3 : 0), houses.filter((_, i) => i % 3 === kind))));

  // Street life sits on the pavement, clear of the asphalt.
  const roadside = (count: number, offset: number, phase: number) => alongRoad(track, count, phase).map((p, i) => ({ p, side: wave(i, phase * 50) > .5 ? 1 : -1, i })).map(({ p, side, i }) => ({ ...beside(p, side, offset), p, side, i }))
    .filter(spot => distanceToRoad(path, spot) > track.halfWidth + offset - .3 && isLand(spot));
  const rides = roadside(bangkok ? 34 : 22, 2.5, .15).filter(spot => isClear(spot));
  const rideColors = bangkok ? ['#2f6fae', '#2f8a55', '#c23b32'] : ['#d8652a', '#2f6fae', '#f0ece2'];
  const parked = (spot: typeof rides[number]) => ({ x: spot.x, z: spot.z, y: .2, turn: spot.p.heading, color: rideColors[spot.i % 3] });
  group.add(scatter(tukTuk(), painted(.45, .15), rides.filter(r => bangkok || r.i % 2).map(parked)));
  if (!bangkok) group.add(scatter(songthaew(), painted(.45, .15), rides.filter(r => r.i % 2 === 0).map(parked)));
  group.add(scatter(foodCart(), painted(.7), roadside(26, 3.7, .6).filter(spot => isClear(spot, -4)).map(({ x, z, p, side, i }) => ({ x, z, y: .2, turn: p.heading + (side > 0 ? Math.PI : 0), color: ['#c9483a', '#2f7a5a', '#e0a92e', '#4a6fae'][i % 4] }))));

  // Utility poles on one side, joined by sagging cables. In Korat they stay clear of the monument's side.
  const poles = alongRoad(track, Math.round(length / 21), .4).map(p => ({ ...beside(p, bangkok ? 1 : -1, 4), turn: p.heading }));
  group.add(scatter(utilityPole(), painted(.8), poles.map(p => ({ ...p, y: .2 }))));
  const cables: THREE.BufferGeometry[] = [];
  poles.forEach((from, i) => {
    const to = poles[(i + 1) % poles.length];
    for (const [across, height] of [[-.75, 7.75], [.75, 7.75], [-.5, 6.95], [.5, 6.95], [0, 5.4], [.12, 5.1]] as const) {
      const end = (p: typeof from) => new THREE.Vector3(p.x + Math.cos(p.turn) * across, height, p.z - Math.sin(p.turn) * across);
      const a = end(from), b = end(to), sag = a.clone().lerp(b, .5); sag.y -= 1.1 + (height < 6 ? .8 : 0);
      cables.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, sag, b), 7, height < 6 ? .045 : .025, 3));
    }
  });
  const wiring = joinParts(cables);
  group.add(new THREE.Mesh(wiring, new THREE.MeshStandardMaterial({ color: '#1c1c1e', roughness: .8 })));

  // Trees fill the open lots, thinning in front of the buildings.
  const open = (spot: Placement) => isClear(spot, 1) && isLand(spot) && houses.every(h => Math.hypot(h.x - spot.x, h.z - spot.z) > 6.5);
  const sized = (spots: Placement[]) => spots.map(s => ({ ...s, y: .05, scale: (s.scale as readonly number[])[0] })).filter(open);
  if (!bangkok) addVerge(group, track, site, { count: 1300, near: 5, far: 11, keep: s => open(s) });
  addTownsfolk(group, track, site, () => painted(.85), bangkok ? 1.1 : .8);
  group.add(scatter(leafyTree(), leafMaterial(), sized(strew(bangkok ? 60 : 110, 8, 20, r => .8 + r * .75, 14))));

  if (bangkok) {
    const lamps = alongRoad(track, lampCount(track)).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 1.3), y: .2, turn: p.heading + (i % 2 ? Math.PI : 0) }));
    group.add(scatter(lampPost(), painted(.45, .6), lamps));
    group.add(scatter(new THREE.BoxGeometry(.95, .07, .3).translate(-2, 5.5, 0), new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffd49a', emissiveIntensity: 3 }), lamps, false));

    landmark(templeHall(), painted(.55), -24, 17);
    const spire = chedi().scale(16, 19, 16);
    landmark(spire, gilded(), -10, 17);
    landmark(democracyMonument(), painted(.7), 71, 36);
    const swing = trackFrame(track, nearestLap(track, -18, 73));
    landmark(giantSwing(track.halfWidth * 2 + 5.4), painted(.5), swing.x, swing.z, swing.heading);
    landmark(skytrain(230), painted(.7), 116, 4);
    // Across the river.
    landmark(riversidePrang(), painted(.6), -26, -142, 0, .3);
    landmark(box(300, .9, 26, 0, .3, 0, '#8f8a7c'), painted(.9), 0, -146);
    landmark(joinParts([box(260, 1.1, .5, 0, .55, 0, '#cfc7b6'), ...Array.from({ length: 53 }, (_, i) => box(.5, 1.5, .7, -130 + i * 5, .75, 0, '#e4ddcd'))]), painted(.8), 0, -106);
    group.add(scatter(longTailBoat(), painted(.6), [[-60, -114], [-18, -119], [22, -112], [64, -121], [92, -113]].map(([x, z], i) => ({ x, z, y: .02, turn: i % 2 ? Math.PI + .1 : -.08 }))));
    const palms = Array.from({ length: 22 }, (_, i) => ({ x: -112 + i * 10.6 + wave(i) * 4, z: -133 - wave(i, 3) * 3, turn: i * 2.1, size: 1 + wave(i, 2) * .5 })).filter(p => Math.abs(p.x + 26) > 17);
    group.add(createPalmTrees(palms));
    group.add(scatter(flagPole(), painted(.6), alongRoad(track, 40, .8).slice(0, 6).concat(alongRoad(track, 40, .8).slice(-6)).map((p, i) => ({ ...beside(p, i % 2 ? 1 : -1, 1.4), y: .2, turn: p.heading }))));
    const facade = towerMaterial('#a39a92', .8), block = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
    group.add(scatter(block, facade, ring(62, 84, 26, 6).filter(s => s.z > -100 && s.x < 104 && distanceToRoad(path, s) > track.halfWidth + 24).map(({ x, z, i }) => ({ x, z, turn: wave(i, 8) * 1.5, scale: [10 + wave(i, 1) * 8, 14 + wave(i, 2) ** 2 * 46, 10 + wave(i, 3) * 8] as const })), false));
  } else {
    // Facing the start straight, with the gate and old wall behind, as on the real square.
    landmark(monumentBase(), painted(.6), 40, 42);
    landmark(monumentStatue().scale(1.15, 1.15, 1.15), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .7 }), 40, 42, 0, 6.05);
    landmark(chumphonGate(), painted(.85), 57.5, 40);
    group.add(scatter(flagPole(), painted(.6), Array.from({ length: 14 }, (_, i) => { const a = (i + .5) / 14 * Math.PI * 2; return { x: 40 + Math.cos(a) * 14.5, z: 42 + Math.sin(a) * 13, turn: 0 }; }).filter(s => distanceToRoad(path, s) > track.halfWidth + 5 && (s.x < 52 || s.z < 26))));
    group.add(scatter(leafyTree(undefined, undefined, 10), leafMaterial(), ring(90, 84, 34, 3).filter(s => distanceToRoad(path, s) > track.halfWidth + 20).map(({ x, z, i }) => ({ x, y: 0, z, turn: i, scale: 1.3 + wave(i) * 1 }))));
    const facade = towerMaterial('#d8cfc0', 0), block = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
    group.add(scatter(block, facade, ring(26, 98, 20, 6).filter(s => distanceToRoad(path, s) > track.halfWidth + 26).map(({ x, z, i }) => ({ x, z, turn: wave(i, 8) * 1.5, scale: [10 + wave(i, 1) * 8, 7 + wave(i, 2) ** 2 * 20, 10 + wave(i, 3) * 6] as const })), false));
  }

  if (typeof document === 'undefined') return; // Geometry tests run without a canvas.
  const signs = new THREE.MeshStandardMaterial({ map: signTexture(SIGNS[place]), roughness: .6, emissive: '#ffffff', emissiveIntensity: bangkok ? .35 : .06 });
  signs.emissiveMap = signs.map;
  const signed = houses.filter(house => house.signed);
  for (let row = 0; row < 6; row++) {
    const geometry = signPlate(row, 4, .78);
    group.add(scatter(geometry, signs, signed.filter((_, i) => i % 6 === row).map(house => ({ x: house.x - Math.cos(house.turn!) * 4.6, z: house.z + Math.sin(house.turn!) * 4.6, y: 3.62, turn: house.turn })), false));
  }
  // Above the chase camera, which can ride 7.6 m up.
  // Green direction signs span the road just before the landmarks.
  const gantry = joinParts([...[-1, 1].map(side => box(.28, 9.9, .28, 0, 4.95, side * (track.halfWidth + 1.4), '#8b9196')), box(.3, .3, track.halfWidth * 2 + 3.1, 0, 9.8, 0, '#8b9196')]);
  const spans = (bangkok ? [[96, 0], [-40, -81]] : [[-62, 66], [92, 34]]).map(([x, z]) => trackFrame(track, nearestLap(track, x, z)));
  spans.forEach((p, i) => {
    landmark(i ? gantry.clone() : gantry, painted(.5, .4), p.x, p.z, p.heading + Math.PI / 2);
    const plate = new THREE.Mesh(signPlate(6 + i, 9, 1.35), signs);
    plate.position.set(p.x, 9.3, p.z); plate.rotation.y = p.heading + Math.PI / 2;
    group.add(plate);
  });
}

/** Painted walls with rain streaks and grime gathering near the street. */
export function agedPlaster(lit: number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86 });
  material.customProgramCacheKey = () => `aged-plaster-${lit}`;
  material.onBeforeCompile = shader => {
    addGlass(shader, lit);
    addCloudUniforms(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWall;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = (instanceMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWall;\n${SURFACE_NOISE}\n${CLOUD_SHADE}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float along = vWall.x + vWall.z;
float streak = surfaceNoise(vec2(along * 2.6, vWall.y * .22)) * .6 + surfaceNoise(vec2(along * 7.0, vWall.y * .5)) * .4;
float stain = smoothstep(.5, .85, streak) * .34 + (1.0 - smoothstep(.2, 2.4, vWall.y + streak)) * .25 + surfaceNoise(vec2(along, vWall.y) * .7) * .12;
diffuseColor.rgb *= mix(vec3(1.0), vec3(.5, .46, .4), stain);
// Paint has flaked off here and there, baring grey render with a dark lip.
float flake = surfaceNoise(vec2(along * 1.1, vWall.y * 1.3) + 11.0) * .65 + surfaceNoise(vec2(along * 4.3, vWall.y * 4.9)) * .35;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .28, .25) * (.8 + streak * .3), smoothstep(.8, .815, flake) * .8);
diffuseColor.rgb *= 1.0 - smoothstep(.78, .8, flake) * (1.0 - smoothstep(.8, .815, flake)) * .35;
diffuseColor.rgb *= cloudShade(vWall.xz);`);
  };
  return material;
}

/** Lap position of the road point closest to a place on the map. */
export function nearestLap(track: TrackDefinition, x: number, z: number) {
  let best = 0, distance = Infinity;
  for (let i = 0; i < 1200; i++) {
    const p = trackFrame(track, i / 1200), d = Math.hypot(p.x - x, p.z - z);
    if (d < distance) { distance = d; best = i / 1200; }
  }
  return best;
}
