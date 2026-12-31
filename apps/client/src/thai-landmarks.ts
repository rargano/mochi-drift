import * as THREE from 'three';
import { terrainNoise } from './ground-surface';
import { toHumanScale } from './people';
import { box, joinParts, pole, tint } from './prop-geometry';
import { GLASS } from './scenery-kit';

const GOLD = '#d8a032', TILE = '#b9481f', LEAF_TILE = '#2f6b45', PLASTER = '#efe7d6';
type Point = readonly [number, number];

/** A flat outline given thickness, centred on z. */
export function slab(outline: readonly Point[], depth: number, color: string, hole?: THREE.Path) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  if (hole) shape.holes.push(hole);
  return tint(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -depth / 2), color);
}
export function tube(points: readonly (readonly [number, number, number])[], radius: number, color: string, sides = 8) {
  return tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), points.length * 4, radius, sides), color);
}
export function blob(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  return tint(new THREE.SphereGeometry(1, 16, 12).scale(sx, sy, sz).translate(x, y, z), color);
}

/** Steep, sweeping gables in overlapping tiers. The ridge runs along z. */
export function thaiRoof(width: number, height: number, length: number, base: number, tiers = 3, tile = TILE, edge = LEAF_TILE) {
  const parts: THREE.BufferGeometry[] = [];
  for (let tier = 0; tier < tiers; tier++) {
    const w = width * (1 - tier * .13) / 2, h = height * (1 - tier * .04), long = length * (1 - tier * .2), y = base + tier * height * .17;
    const gable = (k: number): Point[] => [[-w * k, 0], [-w * .62 * k, h * .24 * k], [-w * .3 * k, h * .6 * k], [0, h * k], [w * .3 * k, h * .6 * k], [w * .62 * k, h * .24 * k], [w * k, 0]];
    parts.push(slab(gable(1), long, tile).translate(0, y, 0));
    for (const end of [-1, 1]) {
      parts.push(slab(gable(1.05), .22, edge).translate(0, y, end * long / 2), slab(gable(.8), .12, GOLD).translate(0, y + .05, end * (long / 2 + .14)));
      // Chofa: the curved finial at each gable peak.
      parts.push(tube([[0, y + h * 1.02, end * long / 2], [0, y + h * 1.12, end * (long / 2 + .25)], [0, y + h * 1.32, end * (long / 2 + .12)]], .07, GOLD, 6));
    }
  }
  return parts;
}

/** Ordination hall: white walls, gold doors, a colonnade and a tiered roof. */
export function templeHall() {
  const parts = [box(13, .5, 20, 0, .25, 0, '#d9d0bf'), box(12, .5, 19, 0, .7, 0, PLASTER), box(7.4, 5.4, 14.4, 0, 3.6, 0, PLASTER), ...thaiRoof(11.6, 6, 18.4, 6.1)];
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) parts.push(box(.55, 5.2, .55, side * 4.9, 3.5, -8 + i * 2.67, PLASTER), box(.7, .4, .7, side * 4.9, 5.95, -8 + i * 2.67, GOLD));
  for (const end of [-1, 1]) {
    for (const x of [-3, -1.1, 1.1, 3]) parts.push(box(.5, 5.2, .5, x, 3.5, end * 8.7, PLASTER));
    parts.push(box(1.7, 3.2, .16, 0, 2.55, end * 7.28, GOLD), box(1.3, 2.8, .2, 0, 2.4, end * 7.3, '#6b1f1c'));
  }
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) parts.push(box(.14, 2.3, 1.1, side * 3.75, 3.2, -5.2 + i * 2.6, GOLD), box(.18, 1.9, .75, side * 3.77, 3.1, -5.2 + i * 2.6, '#7a2620'));
  return joinParts(parts);
}

/** Bell-shaped golden stupa, one unit tall. */
export function chedi() {
  const profile: Point[] = [[.46, 0], [.46, .05], [.41, .05], [.41, .1], [.36, .1], [.36, .15], [.31, .16], [.3, .2], [.27, .24], [.2, .34], [.165, .42], [.15, .46], [.17, .465], [.17, .5], [.1, .51], [.1, .55], [.085, .56], [.07, .66], [.045, .78], [.02, .92], [.004, 1]];
  return tint(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 32), GOLD);
}

/** Porcelain-covered spire in the manner of Wat Arun, about 40 m tall with four smaller spires. */
export function riversidePrang() {
  const spire = (x: number, z: number, size: number) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const w = (9 - i * 1.15) * size, y = i * 1.9 * size, h = 1.9 * size, tone = i % 2 ? '#c4b8a2' : '#d8cdb8';
      // Two crossed blocks give the stepped corners.
      parts.push(box(w * 1.12, h, w * .72, x, y + h / 2, z, tone), box(w * .72, h, w * 1.12, x, y + h / 2, z, tone), box(w * .95, h * .96, w * .95, x, y + h / 2, z, tone));
    }
    const profile: Point[] = [[2.0, 0], [2.15, 2], [2.1, 6], [1.9, 11], [1.5, 16], [.95, 20], [.4, 22.6], [.12, 23.2], [.1, 27]];
    const tower = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40), position = tower.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i), y = position.getY(i), pz = position.getZ(i), rib = 1 + .1 * Math.cos(Math.atan2(pz, px) * 8) + (Math.sin(y * 3.6) > .3 ? .05 : 0);
      position.setXYZ(i, px * rib, y, pz * rib);
    }
    tower.computeVertexNormals();
    const pale = new THREE.Color('#e4dac6'), shade = new THREE.Color('#a99d8c'), glaze = new THREE.Color('#8fa58c');
    parts.push(tint(tower.scale(size, size, size).translate(x, 11.4 * size, z), p => pale.clone().lerp(shade, terrainNoise(p.x * 3 + p.y, p.z * 3) * .7).lerp(glaze, terrainNoise(p.x * 5 + 9, p.y * 2) > .7 ? .5 : 0)));
    return parts;
  };
  return joinParts([box(30, 1.6, 30, 0, .8, 0, '#cbbfa9'), ...spire(0, 0, 1), ...[-1, 1].flatMap(x => [-1, 1].flatMap(z => spire(x * 11.5, z * 11.5, .42)))]);
}

/** Four wings around the constitution on its golden offering bowls. */
export function democracyMonument() {
  const parts = [0, 1, 2].map(i => tint(new THREE.CylinderGeometry(9.6 - i * 1.1, 9.8 - i * 1.1, .32, 40).translate(0, .16 + i * .32, 0), i % 2 ? '#d2c5aa' : '#e2d6bd'));
  const wing = new THREE.Shape();
  wing.moveTo(-1.5, 0); wing.lineTo(1.5, 0); wing.quadraticCurveTo(1.35, 6.5, .5, 11.6); wing.quadraticCurveTo(-.5, 11, -.8, 9.6); wing.quadraticCurveTo(-1.5, 5, -1.5, 0);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + i * Math.PI / 2;
    const place = (geometry: THREE.BufferGeometry) => geometry.translate(5.6, .9, 0).rotateY(angle);
    parts.push(place(tint(new THREE.ExtrudeGeometry(wing, { depth: .8, bevelEnabled: true, bevelSize: .1, bevelThickness: .1, bevelSegments: 1 }).translate(0, 0, -.4), '#ecdfc4')));
    parts.push(place(box(3.7, 1.5, 1.7, 0, .75, 0, '#d9ccb0')), place(box(2.2, 1.2, .1, 0, .85, .88, '#a88f63')), place(box(2.2, 1.2, .1, 0, .85, -.88, '#a88f63')));
  }
  parts.push(tint(new THREE.CylinderGeometry(1.7, 1.9, 3.4, 6).translate(0, 2.6, 0), '#ecdfc4'), tint(new THREE.ConeGeometry(2, 1, 6).translate(0, 4.8, 0), '#e2d3b2'));
  for (let i = 0; i < 6; i++) { const a = (i + .5) * Math.PI / 3; parts.push(tint(new THREE.BoxGeometry(.1, 2, .8).translate(1.56, 2.5, 0).rotateY(a), '#8a3a24')); }
  const bowl: Point[] = [[.75, 0], [.35, .3], [.3, .5], [.95, .95], [1, 1.1], [.5, 1.12], [.3, 1.3], [.62, 1.7], [.66, 1.82], [.05, 1.84]];
  parts.push(tint(new THREE.LatheGeometry(bowl.map(([r, y]) => new THREE.Vector2(r, y)), 24).translate(0, 5.1, 0), GOLD), box(.5, .28, .75, 0, 7.06, 0, '#b8862a'));
  return joinParts(parts);
}

/** Sao Chingcha. Local x spans the opening, so the road can pass between its posts. */
export function giantSwing(span: number) {
  const red = '#ad2a1c', dark = '#7f1c14', parts: THREE.BufferGeometry[] = [], half = span / 2, height = 15;
  for (const side of [-1, 1]) {
    parts.push(box(2.3, .55, 5, side * (half + .3), .27, 0, '#ddd5c6'), box(1.9, .45, 4.3, side * (half + .3), .75, 0, '#efe8da'));
    // One leaning main post braced by two shorter ones.
    parts.push(tube([[side * (half + .3), .8, 0], [side * (half - .3), height * .55, 0], [side * (half - .8), height, 0]], .42, red, 14));
    for (const z of [-1.5, 1.5]) parts.push(tube([[side * (half + .5), .8, z], [side * (half + .1), 3.4, z * .75], [side * (half - .1), 6, z * .3]], .24, red, 10));
    parts.push(tint(new THREE.CylinderGeometry(.55, .66, .7, 14).translate(side * (half + .27), 1.3, 0), GOLD));
  }
  const inner = half - .8;
  parts.push(box(inner * 2 + 1.6, .5, .42, 0, height * .84, 0, red), box(inner * 2 + 2, .42, .5, 0, height * .95, 0, dark));
  const crest: Point[] = [[-inner - 1.3, 0], [-inner - 1.7, 1.2], [-inner * .72, .85], [-inner * .4, 1.7], [-inner * .16, 1.55], [0, 3], [inner * .16, 1.55], [inner * .4, 1.7], [inner * .72, .85], [inner + 1.7, 1.2], [inner + 1.3, 0]];
  parts.push(slab(crest, .34, red).translate(0, height, 0), slab(crest.map(([x, y]) => [x * .8, y * .62] as const), .42, GOLD).translate(0, height + .16, 0));
  return joinParts(parts);
}

/** Pratu Chumphon: a plastered gate with a timber lookout, between lengths of city wall. The road side is -x. */
export function chumphonGate() {
  const brick = '#b89a78', wood = '#6d3a22', parts: THREE.BufferGeometry[] = [];
  const arch = new THREE.Path(); arch.moveTo(-1.5, .02); arch.lineTo(-1.5, 3); arch.quadraticCurveTo(-1.4, 4.4, 0, 5); arch.quadraticCurveTo(1.4, 4.4, 1.5, 3); arch.lineTo(1.5, .02); arch.closePath();
  const turned = (geometry: THREE.BufferGeometry) => geometry.rotateY(Math.PI / 2);
  parts.push(turned(slab([[-4.8, 0], [-4.4, 6.4], [4.4, 6.4], [4.8, 0]], 4.2, '#e3d8c2', arch)));
  parts.push(box(4.7, .35, 9.3, 0, 6.55, 0, '#cbbd9f'), box(5, .3, 9.7, 0, 6.85, 0, '#e3d8c2'));
  for (const x of [-1.8, 1.8]) for (const z of [-3.7, -1.25, 1.25, 3.7]) parts.push(box(.28, 3.4, .28, x, 8.7, z, wood));
  parts.push(box(3.9, .16, 7.8, 0, 7.1, 0, wood), box(2.6, 1.5, 6.2, 0, 7.9, 0, '#8a5233'));
  for (const x of [-1.85, 1.85]) parts.push(box(.1, .14, 7.7, x, 8.1, 0, wood), box(.08, .8, 7.5, x, 7.6, 0, '#7d4529'));
  parts.push(...thaiRoof(6.2, 2.7, 9.6, 10.2, 2, '#a4502c', '#6d3a22'));
  for (const side of [-1, 1]) {
    const middle = side * 10.7;
    parts.push(box(2.4, 4, 12, 0, 2, middle, brick), box(2.7, .3, 12, 0, 4.1, middle, '#cdb491'));
    for (let i = 0; i < 9; i++) parts.push(turned(slab([[-.5, 0], [-.5, .75], [0, 1.25], [.5, .75], [.5, 0]], .5, brick)).translate(-.9, 4.2, middle - 5.4 + i * 1.35));
  }
  return joinParts(parts);
}

/** Pedestal, steps and offerings below the Thao Suranari statue, which stands at y = 6.15. */
export function monumentBase() {
  const parts = [box(12, .3, 12, 0, .15, 0, '#d8d0c2'), box(10.4, .3, 10.4, 0, .45, 0, '#b9a48e'), box(8.8, .3, 8.8, 0, .75, 0, '#d8d0c2')];
  const tiers: readonly (readonly [number, number, string])[] = [[4.6, .6, '#ece6da'], [3.9, .5, '#d5c9b6'], [3.1, 2.7, '#f1ece2'], [3.5, .35, '#d5c9b6'], [2.9, .35, '#ece6da'], [2.3, .55, '#f1ece2']];
  let y = .9;
  for (const [w, h, color] of tiers) { parts.push(box(w, h, w * .74, 0, y + h / 2, 0, color), box(w * .74, h, w, 0, y + h / 2, 0, color), box(w * .9, h, w * .9, 0, y + h / 2, 0, color)); y += h; }
  parts.push(box(.08, 1.3, 1.9, -1.58, 3.3, 0, '#7d6231'));
  // Marigold garlands and flower trays left by visitors.
  for (let i = 0; i < 9; i++) parts.push(tint(new THREE.TorusGeometry(.32, .12, 7, 16).rotateX(Math.PI / 2).translate(-3.1 - (i % 2) * .5, 1.02, -2.4 + i * .6), i % 3 ? '#f0a51c' : '#f4efe2'));
  for (const z of [-3.4, 3.4]) parts.push(box(.9, .7, 1.4, -3.5, 1.25, z, '#8f2f26'), blob('#e5588a', -3.5, 1.75, z - .3, .3, .25, .3), blob('#f3b32a', -3.5, 1.75, z + .3, .32, .28, .32));
  for (const x of [-5.7, 5.7]) for (let i = 0; i < 7; i++) if (x > 0 || i < 2 || i > 4) parts.push(pole(.09, 1, x, .8, -5.7 + i * 1.9, '#c9a24a'));
  return joinParts(parts);
}

/** Bronze likeness facing -x: right hand on a lowered sword, left hand at the waist. */
export function monumentStatue() {
  const bronze = '#7a5a2c', worn = '#a07c40', parts: THREE.BufferGeometry[] = [];
  const cloth: Point[] = [[0, 0], [.62, 0], [.66, .1], [.56, .9], [.5, 1.6], [.42, 2.0], [0, 2.0]];
  parts.push(tint(new THREE.LatheGeometry(cloth.map(([r, y]) => new THREE.Vector2(r, y)), 28).scale(.78, 1, 1), p => new THREE.Color(bronze).lerp(new THREE.Color(worn), Math.max(0, Math.sin(Math.atan2(p.z, p.x) * 12)) * .5)));
  parts.push(blob(bronze, 0, 2.45, 0, .33, .66, .44), blob(worn, 0, 2.86, 0, .3, .26, .56), blob(bronze, 0, 1.98, 0, .37, .12, .46));
  // Shoulder cloth crossing the chest.
  parts.push(tube([[.12, 3.02, .4], [-.27, 2.8, .16], [-.37, 2.45, -.12], [-.2, 2.1, -.42]], .1, worn), tube([[.12, 3.02, .4], [.32, 2.6, .34], [.36, 1.9, .3], [.38, 1.3, .3]], .1, worn));
  parts.push(pole(.14, .35, 0, 3.18, 0, bronze), blob(worn, -.02, 3.56, 0, .24, .31, .23), blob(bronze, .05, 3.68, 0, .26, .25, .25), blob(worn, -.25, 3.53, 0, .05, .07, .04));
  // Facing -x puts its right hand on the -z side.
  parts.push(tube([[0, 2.92, -.5], [-.12, 2.45, -.74], [-.3, 2.12, -.72]], .12, bronze), blob(worn, -.36, 2.08, -.72, .12, .12, .11));
  parts.push(tube([[0, 2.92, .5], [.02, 2.42, .92], [-.12, 2.12, .52]], .12, bronze), blob(worn, -.16, 2.1, .47, .1, .11, .11));
  parts.push(tube([[-.38, 2.42, -.72], [-.4, 1.95, -.72]], .05, worn), box(.12, .06, .34, -.4, 1.93, -.72, worn), tube([[-.4, 1.9, -.72], [-.46, 1, -.74], [-.6, .04, -.78]], .045, worn, 6));
  for (const z of [-.2, .2]) parts.push(blob(bronze, -.46, .06, z, .24, .08, .12));
  return joinParts(parts);
}

/** Shop-house, local -x facing the road. White parts take the instance colour. */
export function shophouse(floors: number, seed: number) {
  const width = 4.4, storey = 3.1, height = floors * storey, front = -4, trim = '#d9d4c8', parts = [box(8, height, width, 0, height / 2, 0, '#ffffff')];
  parts.push(box(.1, 2.5, 3.7, front - .02, 1.3, 0, seed % 2 ? '#3b2c22' : '#7f878c'), box(.14, .3, 3.9, front - .04, 2.65, 0, '#575c60'));
  if (seed % 2) for (let i = 0; i < 4; i++) parts.push(box(.5, .5 + (i % 2) * .5, .7, front - .2, .35 + (i % 2) * .2, -1.35 + i * .9, ['#c9483a', '#e0b13c', '#4f86a8', '#7aa05a'][i]));
  else for (let i = 0; i < 6; i++) parts.push(box(.04, .05, 3.7, front - .09, .4 + i * .4, 0, '#6a7276'));
  parts.push(tint(new THREE.BoxGeometry(1.7, .07, 4.2).rotateZ(.22).translate(front - .85, 2.75, 0), ['#b2392f', '#2f6f8f', '#3f7d4f'][seed % 3]));
  for (let floor = 1; floor < floors; floor++) {
    const y = floor * storey;
    parts.push(box(.5, .16, width, front - .2, y, 0, trim));
    for (const z of [-1.05, 1.05]) {
      parts.push(box(.1, 1.7, 1.55, front - .02, y + 1.6, z, trim), box(.12, 1.45, 1.3, front - .04, y + 1.6, z, GLASS), box(.14, 1.45, .06, front - .05, y + 1.6, z, trim), box(.14, .06, 1.3, front - .05, y + 1.85, z, trim));
    }
    parts.push(box(.05, .08, width, front - .43, y + .85, 0, '#4b5054'));
    for (let i = 0; i < 9; i++) parts.push(box(.04, .8, .04, front - .43, y + .45, -2 + i * .5, '#4b5054'));
    if ((floor + seed) % 2) parts.push(box(.4, .5, .8, front - .32, y + .4, 1.4, '#e7e7e2'), box(.05, .4, .4, front - .54, y + .4, 1.4, '#8c9194'));
  }
  // Plain service windows, pipes and a door at the back.
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * storey + 1.7;
    parts.push(box(.08, 1.1, 1.0, 4.02, y, -1.1, GLASS), box(.12, .1, 1.2, 4.05, y - .6, -1.1, trim), box(.08, .6, .6, 4.02, y + .2, .7, GLASS));
    if (floor && (floor + seed) % 2 === 0) parts.push(box(.4, .5, .8, 4.2, y - .6, .7, '#e7e7e2'));
  }
  parts.push(pole(.06, height, 4.08, height / 2, 1.7, '#9aa0a3'), pole(.05, height, 4.08, height / 2, 1.9, '#8a7f70'));
  parts.push(box(.35, .9, width, front + .1, height + .35, 0, '#ffffff'), box(.5, .14, width, front + .08, height + .85, 0, trim), box(8, .1, width, 0, height + .05, 0, '#8d8a82'));
  parts.push(tint(new THREE.CylinderGeometry(.6, .6, 1.5, 12).translate(1.4, height + 1.2, seed % 2 ? -.9 : .9), '#b9c2c7'), box(2.4, 2, 2, 2.4, height + 1, seed % 2 ? 1 : -1, '#cfc9bc'));
  return joinParts(parts);
}

/** Three-wheeler, driving towards local -z. White parts take the instance colour. */
export function tukTuk() {
  const steel = '#c9cdd0', parts = [box(1.35, .18, 2.5, 0, .5, .1, '#2b2d31'), box(1.35, .6, 1.0, 0, .85, .85, '#ffffff'), box(1.3, .5, .3, 0, 1.1, 1.25, '#23252a'), box(1.2, .22, .6, 0, .95, .72, '#a52b2b'), box(.95, .6, .5, 0, .85, -.95, '#ffffff'), box(1, .5, .05, 0, 1.45, -1.05, '#a9c4cf')];
  parts.push(box(1.5, .1, 2.5, 0, 2.12, .15, '#e3b430'), box(1.56, .16, 2.56, 0, 2.02, .15, '#ffffff'), box(.8, .2, .08, 0, 2.32, -1, '#e8e2d2'));
  for (const x of [-.66, .66]) { for (const z of [-.95, .1, 1.3]) parts.push(pole(.035, 1.2, x, 1.45, z, steel)); parts.push(pole(.02, 1.4, x, 1.2, .5, steel).translate(0, 0, 0)); }
  const wheel = (x: number, z: number) => tint(new THREE.CylinderGeometry(.3, .3, .16, 14).rotateZ(Math.PI / 2).translate(x, .3, z), '#17181a');
  parts.push(wheel(0, -1.1), wheel(-.62, .85), wheel(.62, .85), blob('#fff3cf', 0, .95, -1.23, .13, .13, .06), blob('#d63a2c', -.5, .8, 1.37, .08, .08, .04), blob('#d63a2c', .5, .8, 1.37, .08, .08, .04));
  return toHumanScale(joinParts(parts));
}

/** Two-bench pickup, driving towards local -z. */
export function songthaew() {
  const parts = [box(1.8, .5, 4.6, 0, .75, 0, '#ffffff'), box(1.7, .65, 1.4, 0, 1.3, -.75, '#ffffff'), box(1.72, .45, 1.1, 0, 1.4, -.75, '#2c3a44'), box(1.55, .5, .06, 0, 1.35, -1.47, '#2c3a44'), box(1.7, .1, .9, 0, 1.05, -1.8, '#ffffff'), box(1.9, .12, 2.5, 0, 2.2, 1.05, '#ffffff'), box(1.92, .22, 2.52, 0, 2.05, 1.05, '#d8a032')];
  for (const x of [-.82, .82]) { parts.push(box(.3, .1, 2.2, x * .8, 1.25, 1.1, '#8a2f2a')); for (const z of [-.05, 1.1, 2.2]) parts.push(pole(.04, 1.1, x, 1.55, z, '#c9cdd0')); }
  for (const x of [-.8, .8]) for (const z of [-1.5, 1.4]) parts.push(tint(new THREE.CylinderGeometry(.36, .36, .24, 16).rotateZ(Math.PI / 2).translate(x, .36, z), '#17181a'));
  for (const x of [-.65, .65]) parts.push(blob('#fff3cf', x, .85, -2.3, .16, .12, .05), box(.25, .18, .05, x, .85, 2.31, '#c22f2a'));
  return toHumanScale(joinParts(parts));
}

/** Street-food cart under an umbrella. White parts take the instance colour. */
export function foodCart() {
  const parts = [box(.9, .75, 1.7, 0, .85, 0, '#c9ced1'), box(1.0, .06, 1.85, 0, 1.25, 0, '#e4e7e8'), box(.7, .5, .8, 0, 1.52, -.4, '#a9c4cf'), pole(.03, 1.9, 0, 2, .5, '#8d9296'), tint(new THREE.ConeGeometry(1.5, .55, 10).translate(0, 3.05, .3), '#ffffff'), tint(new THREE.CylinderGeometry(.22, .18, .3, 12).translate(0, 1.42, .5), '#7c8184')];
  for (const x of [-.4, .4]) for (const z of [-.65, .65]) parts.push(tint(new THREE.CylinderGeometry(.24, .24, .06, 12).rotateZ(Math.PI / 2).translate(x, .24, z), '#222326'));
  for (let i = 0; i < 3; i++) parts.push(tint(new THREE.CylinderGeometry(.17, .14, .42, 8).translate(1.3, .22, -.8 + i * .8), ['#c33a32', '#2f6f9f', '#c33a32'][i]));
  return toHumanScale(joinParts(parts));
}

export function utilityPole() {
  return joinParts([pole(.17, 8, 0, 4, 0, '#a7a39a', .12), box(1.7, .12, .12, 0, 7.5, 0, '#8f8b83'), box(1.4, .1, .1, 0, 6.7, 0, '#8f8b83'), tint(new THREE.CylinderGeometry(.27, .27, .85, 12).translate(.42, 5.9, 0), '#7f878c'), box(.3, .5, .22, -.28, 4.6, 0, '#6f7478')]);
}

export function flagPole() {
  const parts = [pole(.05, 5.4, 0, 2.7, 0, '#e8e6e0'), blob(GOLD, 0, 5.45, 0, .09, .09, .09)];
  // Red, white, double-width blue, white, red.
  let y = 5.25;
  for (const [h, color] of [[.2, '#b3202c'], [.2, '#f4f2ec'], [.4, '#28306b'], [.2, '#f4f2ec'], [.2, '#b3202c']] as const) { parts.push(box(.03, h, 1.8, 0, y - h / 2, .95, color)); y -= h; }
  return joinParts(parts);
}

/** Long-tail boat, bow towards local -x. */
export function longTailBoat() {
  const hull = slab([[-6.4, 1.5], [-5, .55], [-3, .1], [4, .05], [4.8, .7], [3, .62], [-3.4, .66]], 1.5, '#7a4a28');
  const parts = [hull, box(5, .08, 1.6, .4, 1.95, 0, '#c9483a'), box(5.1, .12, 1.7, .4, 1.86, 0, '#e8e2d2'), tube([[4.4, .9, 0], [6, .7, 0], [8, -.1, 0]], .06, '#8d9296'), box(.7, .5, .5, 4.3, .95, 0, '#4b5054')];
  for (const x of [-1.9, .4, 2.7]) for (const z of [-.7, .7]) parts.push(pole(.035, 1.3, x, 1.25, z, '#e8e2d2'));
  parts.push(tint(new THREE.TorusGeometry(.24, .1, 6, 14).rotateY(Math.PI / 2).translate(-6, 1.15, 0), '#f0a51c'));
  return joinParts(parts);
}

/** Elevated railway along z, with a train on it. */
export function skytrain(length: number) {
  const parts = [box(8.2, .9, length, 0, 9.4, 0, '#b5b1a8'), box(.3, 1, length, -4.1, 10.1, 0, '#c6c2b8'), box(.3, 1, length, 4.1, 10.1, 0, '#c6c2b8')];
  for (let z = -length / 2 + 10; z < length / 2; z += 22) parts.push(box(1.8, 8.6, 1.8, 0, 4.3, z, '#a9a59c'), box(6.4, 1, 2.2, 0, 8.6, z, '#a9a59c'));
  for (let car = 0; car < 4; car++) {
    const z = -30 + car * 15.6;
    parts.push(box(2.9, 2.9, 15, -1.8, 11.6, z, '#eef0f1'), box(2.96, .5, 15.02, -1.8, 10.6, z, '#1f3f8a'), box(2.97, .22, 15.02, -1.8, 10.98, z, '#c9343a'), box(2.98, 1, 13.6, -1.8, 12, z, '#25323c'));
  }
  return joinParts(parts);
}
