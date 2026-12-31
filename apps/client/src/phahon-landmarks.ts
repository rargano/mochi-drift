import * as THREE from 'three';
import { person, toHumanScale } from './people';
import { box, joinParts, pole, tint } from './prop-geometry';
import { GLASS } from './scenery-kit';
import { blob, slab, thaiRoof, tube } from './thai-landmarks';

/** Tinted car windows, without the curtains of building glass. */
const CAR_GLASS = '#222d34';
const lathe = (profile: readonly (readonly [number, number])[], color: string, sides = 48) => tint(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides), color);
const wheel = (x: number, z: number, r = .33, width = .22) => [tint(new THREE.CylinderGeometry(r, r, width, 16).rotateZ(Math.PI / 2).translate(x, r, z), '#17181a'), tint(new THREE.CylinderGeometry(r * .55, r * .55, width + .02, 10).rotateZ(Math.PI / 2).translate(x, r, z), '#b9bec2')];

/** The great white stupa of Wat Phra Si Mahathat, with a gilded tip. */
export function whiteStupa() {
  const white = '#f3f1ea', shade = '#dcd8cd', gold = '#d8a032';
  const parts = [lathe([[0, 0], [14.6, 0], [14.6, .7], [13.6, .7], [13.6, 1.3], [12.6, 1.3], [12.6, 1.8], [0, 1.8]], '#cfcabd'), lathe([[11.4, 1.8], [11.4, 6.4], [11.9, 6.6], [11.9, 7.1], [10.4, 7.2], [10.4, 7.9], [0, 7.9]], white)];
  // Arched niches around the lower drum.
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, turn = (g: THREE.BufferGeometry) => g.rotateY(a);
    parts.push(turn(box(.35, 3.2, 1.5, 11.35, 3.6, 0, i % 5 ? '#b9b3a4' : '#6b1f1c')), turn(tint(new THREE.CylinderGeometry(.75, .75, .35, 14).rotateZ(Math.PI / 2).translate(11.35, 5.2, 0), i % 5 ? '#b9b3a4' : '#6b1f1c')), turn(box(.5, 4.6, .45, 11.55, 4.1, 1.75, shade)));
  }
  for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2; parts.push(tint(new THREE.CylinderGeometry(.12, .16, .9, 6).translate(Math.cos(a) * 11.5, 7.5, Math.sin(a) * 11.5), white)); }
  parts.push(lathe([[9.4, 7.9], [9.6, 8.3], [9.2, 8.8], [9.3, 9.2], [8.8, 9.7], [8.9, 10.1], [8.3, 10.6], [8.2, 12.4], [7.6, 15], [6.5, 17.3], [5.1, 18.9], [4.1, 19.6], [0, 19.7]], white, 64));
  parts.push(box(5.2, 1.9, 5.2, 0, 20.5, 0, white), box(5.7, .35, 5.7, 0, 21.5, 0, shade), lathe([[2, 21.6], [2, 23], [2.3, 23.1], [2.2, 23.5]], white, 24));
  const rings: (readonly [number, number])[] = [];
  for (let i = 0; i < 12; i++) { const r = 2.1 - i * .135, y = 23.5 + i * .62; rings.push([r, y], [r + .06, y + .3], [r - .14, y + .56]); }
  parts.push(lathe(rings, '#eadfbf', 24), lathe([[.5, 30.9], [.58, 31.4], [.34, 33], [.16, 35.4], [.03, 37.6]], gold, 18), blob(gold, 0, 35.8, 0, .3, .24, .3));
  return joinParts(parts);
}

/** Yingcharoen-style covered market, 34 m wide. Local -x faces the road. */
export function marketHall() {
  const parts = [box(15, .25, 36, 0, .12, 0, '#bdb7aa'), box(.4, 7, 35, 7, 3.5, 0, '#e0d6c0'), box(13, 5.2, .35, .5, 2.6, -17.3, '#d9ceb6'), box(13, 5.2, .35, .5, 2.6, 17.3, '#d9ceb6')];
  parts.push(slab([[-8.4, 6.3], [0, 9.6], [8, 6.6], [8, 6.3], [0, 9.2], [-8.4, 5.95]], 36.5, '#8e4a38'), box(.35, 2.2, 30, -7.3, 6.9, 0, '#f0ebdf'), box(.5, .25, 30.6, -7.35, 8.1, 0, '#b3261e'));
  for (let i = 0; i < 9; i++) for (const x of [-6.8, -1, 4]) parts.push(pole(.16, 6.5, x, 3.2, -16 + i * 4, '#9aa1a5'));
  const goods = ['#d8402f', '#f0b429', '#5f9a3a', '#e07b2a', '#8a3b7a', '#efe4c6', '#c4623f'], awnings = ['#c0392b', '#2f6f9f', '#2f8a55', '#e0a92e'];
  for (let i = 0; i < 8; i++) {
    const z = -14 + i * 4;
    parts.push(box(1.7, .85, 3.3, -5.7, .55, z, '#8a6a48'), tint(new THREE.BoxGeometry(2.6, .06, 3.8).rotateZ(.2).translate(-7.8, 3.3, z), awnings[i % 4]), box(3, 2.2, .1, -3.4, 1.4, z + 2, '#c9c0ac'));
    for (let k = 0; k < 10; k++) parts.push(blob(goods[(i * 3 + Math.floor(k / 2)) % 7], -6.2 + (k % 2) * .75, 1.06, z - 1.3 + Math.floor(k / 2) * .65, .3, .19, .27));
    for (let k = 0; k < 3; k++) parts.push(pole(.1, .3, -5.8, 3.4, z - 1 + k, '#fff1c4'));
  }
  return joinParts(parts);
}

/** Thai private school: open corridors stacked over an assembly floor. 28 m, local -x to the road. */
export function schoolBuilding(color: string, trim: string, floors = 4) {
  const width = 28, storey = 3.3, height = floors * storey, parts = [box(7.4, height, width, 1.2, height / 2, 0, color), box(11, .3, width + 1, 0, .15, 0, '#bfb9ac')];
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * storey;
    if (floor) { parts.push(box(2.2, .28, width, -3.5, y, 0, '#efece4'), box(.16, 1.05, width, -4.5, y + .65, 0, trim), box(.24, .1, width, -4.5, y + 1.22, 0, '#efece4')); }
    // Classroom doors and glass behind the corridor.
    for (let i = 0; i < 7; i++) { const z = -11.8 + i * 3.94; parts.push(box(.1, 1.35, 2.2, -2.52, y + 1.95, z + .5, GLASS), box(.12, 2.2, .85, -2.53, y + 1.25, z - 1.2, ['#7d4b2a', '#4a6a8a'][floor % 2]), box(.14, .08, 2.3, -2.55, y + 1.95, z + .5, '#efece4')); }
  }
  for (let i = 0; i <= 7; i++) parts.push(box(.42, height, .42, -4.4, height / 2, -width / 2 + .2 + i * (width - .4) / 7, '#f3f0e8'));
  for (const end of [-1, 1]) parts.push(box(6.4, height + 1.8, 3.4, -1.2, height / 2 + .9, end * (width / 2 + 1.7), trim), box(.1, height - 2, 1.1, -4.44, height / 2 + .6, end * (width / 2 + 1.7), GLASS));
  parts.push(slab([[-5.6, height], [-5.6, height + .3], [1, height + 2.7], [5.6, height + .3], [5.6, height], [1, height + 2.3]], width + .8, '#a8472f'), box(.5, 2, 13, -4.9, height + 1.2, 0, '#f3f0e8'));
  // Gate, fence and the flag court in front.
  for (const z of [-17, -4, 4, 17]) parts.push(box(.8, 2.7, .8, -10.6, 1.35, z, trim), box(1, .2, 1, -10.6, 2.8, z, '#efece4'));
  for (const side of [-1, 1]) for (let i = 0; i < 24; i++) parts.push(box(.05, 1.7, .05, -10.6, .95, side * (4.5 + i * .52), '#e9e6de'));
  for (const side of [-1, 1]) parts.push(box(.08, .08, 12.4, -10.6, 1.7, side * 10.5, '#e9e6de'), box(.3, .5, 12.4, -10.6, .25, side * 10.5, '#cfc8ba'));
  return joinParts(parts);
}
export function pupil(girl: boolean, color: string) {
  return person({ pose: girl ? 'stand' : 'walk', top: '#f6f5f0', bottom: color, legs: girl ? 'skirt' : 'shorts', hair: girl ? 'long' : 'short', shoes: '#1d1a1a', bag: girl ? '#b3261e' : '#28406b' });
}

/** Kasetsart's main hall under a Thai roof, 32 m wide, with its gate. Local -x to the road. */
export function kasetHall() {
  const parts = [box(13, 1.1, 34, 0, .55, 0, '#c9c3b4'), box(10, 9, 30, .6, 5.6, 0, '#efe9da')];
  for (let i = 0; i < 9; i++) { const z = -14.4 + i * 3.6; parts.push(box(.75, 8.6, .75, -5.3, 5.4, z, '#f8f5ec'), box(1, .5, 1, -5.3, 9.6, z, '#c9a24a')); if (i < 8) for (const y of [3.4, 7.2]) parts.push(box(.14, 2.6, 2.1, -4.44, y, z + 1.8, GLASS), box(.18, .1, 2.2, -4.46, y, z + 1.8, '#efe9da')); }
  parts.push(...thaiRoof(14.5, 6.4, 33, 10.1, 3, '#2f6b45', '#1f4d33'));
  for (const g of thaiRoof(11, 5.4, 9, 9.6, 2, '#2f6b45', '#1f4d33')) parts.push(g.rotateY(Math.PI / 2).translate(-4.4, 0, 0));
  for (let i = 0; i < 5; i++) parts.push(box(2.6 - i * .4, .22, 10, -7.2 + i * .2, .11 + i * .22, 0, '#d8d2c4'));
  return joinParts(parts);
}
export function kasetGate() {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) parts.push(box(1.8, 6.4, 1.8, 0, 3.2, side * 6.4, '#0f5a3c'), box(2.2, .4, 2.2, 0, 6.5, side * 6.4, '#e9e3d2'), tint(new THREE.ConeGeometry(1.35, 2.1, 4, 1, false, Math.PI / 4).translate(0, 7.7, side * 6.4), '#c9a24a'), box(.8, 2.4, 9, 0, 1.2, side * 12, '#e9e3d2'), box(1, .25, 9.2, 0, 2.5, side * 12, '#0f5a3c'));
  parts.push(box(.9, 1.7, 11.4, 0, 5.2, 0, '#e9e3d2'));
  return joinParts(parts);
}

/** Major Cineplex Ratchayothin: a glazed drum on the corner of a big dark box. 31 m, local -x to the road. */
export function cineplex() {
  const red = '#b5121b', dark = '#33343b', parts = [box(16, 19, 31, 0, 9.5, 0, dark), box(17.4, .4, 32.4, 0, .2, 0, '#bdb8ac'), box(16.4, .7, 31.4, 0, 19.2, 0, '#d9d6cf')];
  // Ribbed cladding, a red fascia and a lit canopy over the doors.
  for (let i = 0; i < 40; i++) parts.push(box(.16, 9, .3, -8.05, 13.4, -15.1 + i * .775, i % 4 ? '#474952' : '#5a5d68'));
  for (const end of [-1, 1]) for (let i = 0; i < 20; i++) parts.push(box(.3, 9, .16, -7.4 + i * .775, 13.4, end * 15.55, i % 4 ? '#474952' : '#5a5d68'));
  parts.push(box(16.7, 1.3, 31.7, 0, 8, 0, red), box(16.9, .16, 31.9, 0, 8.75, 0, '#f1c04a'), box(16.9, .16, 31.9, 0, 7.25, 0, '#f1c04a'), box(3.6, .5, 22, -9.6, 5.2, -2, red), box(3.3, .12, 21.6, -9.6, 4.9, -2, '#fff0c9'));
  for (let i = 0; i < 9; i++) parts.push(box(.12, 4.3, 2.3, -8.06, 2.4, -14 + i * 2.65, GLASS), box(.2, 4.5, .16, -8.1, 2.4, -12.7 + i * 2.65, '#c9cdd0'));
  for (let i = 0; i < 4; i++) parts.push(pole(.2, 5, -11, 2.5, -11.5 + i * 6.3, '#d9d6cf'));
  const drum = (r: number, h: number, y: number, color: string) => tint(new THREE.CylinderGeometry(r, r, h, 36).translate(-5.2, y, 12.6), color);
  parts.push(drum(5.6, 21, 10.5, '#dad6cb'));
  for (let floor = 0; floor < 5; floor++) parts.push(drum(5.68, 2.5, 2.4 + floor * 3.7, '#33505f'), drum(5.85, .3, 4.1 + floor * 3.7, '#f0ede5'));
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; parts.push(box(.14, 18, .14, -5.2 + Math.cos(a) * 5.72, 9.8, 12.6 + Math.sin(a) * 5.72, '#c9cdd0')); }
  parts.push(drum(6.3, .8, 21.4, red), drum(5, 1.4, 22.4, '#efece4'), drum(6.4, .18, 21.9, '#f1c04a'));
  // Roof plant.
  for (let i = 0; i < 4; i++) parts.push(box(2.6, 1.5, 2.6, 3, 20.2, -11 + i * 5, '#aeb3b6'));
  return joinParts(parts);
}
/** Tall sign tower beside the cinema. */
export function signTower() {
  const parts = [box(1.3, 25, 3.6, 0, 12.5, 0, '#8e0f17'), box(1.5, .5, 4, 0, 25.2, 0, '#f1c04a')];
  for (const side of [-1, 1]) parts.push(box(1.5, 25, .25, 0, 12.5, side * 1.85, '#f1c04a'));
  return joinParts(parts);
}

/** The Elephant Building: three linked towers with an eye, an ear and a tusk. Seen face-on along z. */
export function elephantBuilding() {
  const wall = '#e6e1d3', band = '#8fa3ad', parts: THREE.BufferGeometry[] = [];
  const tower = (x: number, width: number, height: number) => {
    parts.push(box(width, height, 15, x, height / 2, 0, wall));
    for (let y = 3; y < height - 2; y += 3.2) for (const z of [-7.55, 7.55]) for (let i = 0; i < 4; i++) parts.push(box(width / 4 - .7, 1.9, .12, x - width / 2 + (i + .5) * width / 4, y, z, GLASS));
    for (let y = 3; y < height - 2; y += 3.2) for (const side of [-1, 1]) parts.push(box(.12, 1.9, 13, x + side * (width / 2 + .02), y, 0, GLASS));
  };
  tower(-27, 13, 58); tower(0, 13, 58); tower(27, 11, 50);
  // The head and back bridge the towers at the top.
  parts.push(box(67, 15, 15.4, 0, 62, 0, wall), box(48, 7, 15.2, -9, 72.5, 0, wall), box(28, 5, 15, -17, 78, 0, wall));
  for (let floor = 0; floor < 4; floor++) for (const z of [-7.75, 7.75]) parts.push(box(65, 1.7, .12, 0, 56.6 + floor * 3.5, z, band));
  for (const z of [-7.9, 7.9]) {
    parts.push(tint(new THREE.CylinderGeometry(3.3, 3.3, .7, 28).rotateX(Math.PI / 2).translate(21.5, 64, z), '#26292e'), tint(new THREE.CylinderGeometry(1.5, 1.5, .9, 20).rotateX(Math.PI / 2).translate(21.5, 64, z), '#efece4'));
    parts.push(slab([[-4, 75], [10, 73], [12, 60], [5, 50], [-3, 54]], .9, '#b9b3a4').translate(0, 0, z));
    parts.push(tube([[21, 54, z * 1.05], [23, 47, z * 1.12], [28, 43, z * 1.12]], 1.05, '#f8f6ee', 10));
  }
  return joinParts(parts);
}

/** City taxi in one of the two-tone liveries, driving towards local -z. */
export function taxi(lower: string, upper: string) {
  const parts = [box(1.72, .5, 4.3, 0, .58, 0, lower), slab([[-1.5, .8], [-1.05, 1.42], [.95, 1.42], [1.6, .8]], 1.5, CAR_GLASS).rotateY(-Math.PI / 2).translate(0, 0, .1), box(1.5, .07, 2, 0, 1.44, .05, upper), box(1.68, .12, 1.1, 0, .85, -1.55, upper), box(1.68, .12, .7, 0, .85, 1.75, upper), box(.62, .16, .26, 0, 1.56, -.1, '#f3e9c4')];
  for (const x of [-.74, .74]) { for (const z of [-.95, .1, 1.05]) parts.push(box(.06, .62, .08, x, 1.12, z, upper)); parts.push(blob('#fff6dc', x * .85, .66, -2.13, .2, .1, .06), box(.34, .13, .06, x * .85, .7, 2.16, '#c22f2a'), box(.12, .1, .2, x * 1.28, .95, -.85, lower), ...wheel(x * 1.02, -1.35), ...wheel(x * 1.02, 1.35)); }
  parts.push(box(1.3, .16, .06, 0, .46, -2.16, '#26282c'), box(1.76, .12, 4.32, 0, .34, 0, '#26282c'));
  return toHumanScale(joinParts(parts));
}
/** City bus with open windows, driving towards local -z. White parts take the instance colour. */
export function cityBus() {
  const parts = [box(2.4, 1.15, 10.4, 0, .98, 0, '#ffffff'), box(2.4, .5, 10.4, 0, 2.75, 0, '#ffffff'), box(2.34, .95, 10.2, 0, 2.03, 0, CAR_GLASS), box(2.42, .22, 10.42, 0, 1.3, 0, '#efe7d2'), box(2.2, .12, 9.8, 0, 3.06, 0, '#d9d5ca'), box(2.1, 1.3, .1, 0, 2, -5.2, CAR_GLASS), box(1.5, .3, .1, 0, 2.8, -5.23, '#1d1e20'), box(2.2, .2, .2, 0, .5, -5.2, '#3a3d42')];
  for (const x of [-1.18, 1.18]) { for (let i = 0; i < 9; i++) parts.push(box(.08, .98, .12, x, 2.03, -4.8 + i * 1.2, '#ffffff')); parts.push(blob('#fff6dc', x * .75, .85, -5.2, .18, .16, .06), box(.25, .3, .06, x * .8, 1, 5.22, '#c22f2a'), ...wheel(x * .93, -3.4, .48, .3), ...wheel(x * .93, 3, .48, .3)); }
  return joinParts(parts);
}

/** Straddling station box on the viaduct, 46 m along x. `deck` is the height of the track bed. */
export function skyStation(deck: number) {
  const parts: THREE.BufferGeometry[] = [box(46, .5, 3.2, 0, deck + .9, -5.6, '#c9c5bb'), box(46, .5, 3.2, 0, deck + .9, 5.6, '#c9c5bb')];
  for (const side of [-1, 1]) {
    parts.push(box(46, 1.1, .16, 0, deck + 1.7, side * 7.1, '#e9e6de'), box(46, .22, .2, 0, deck + 1.7, side * 7.12, '#3f8f3a'), slab([[-23, 0], [-23, .3], [23, .3], [23, 0]], 8.4, '#dfe3e4').rotateX(side * -.16).translate(0, deck + 6.4, side * 3.9));
    for (let i = 0; i < 8; i++) { const x = -21 + i * 6; parts.push(pole(.14, 5, x, deck + 3.6, side * 6.6, '#8d959a'), tube([[x, deck + 5, side * 6.6], [x, deck + 6.1, side * 4], [x, deck + 7, 0]], .1, '#8d959a', 5)); }
  }
  for (let i = 0; i < 11; i++) parts.push(box(.05, .5, 1.1, -20 + i * 4, deck + 4.9, 5.6, i % 2 ? '#2f6fae' : '#efece4'));
  return joinParts(parts);
}
/** Four-car train along x, on rails at y = 0. */
export function skyTrainCars() {
  const parts: THREE.BufferGeometry[] = [];
  for (let car = 0; car < 4; car++) {
    const x = (car - 1.5) * 15.4;
    parts.push(box(15, 2.7, 2.7, x, 1.95, 0, '#f1f2f3'), box(15.02, .42, 2.76, x, .95, 0, '#1f3f8a'), box(15.03, .18, 2.77, x, 1.28, 0, '#c9343a'), box(13.6, 1, 2.78, x, 2.35, 0, GLASS), box(14, .3, 2.2, x, 3.4, 0, '#b9bec2'));
    for (const z of [-4.6, 0, 4.6]) parts.push(box(1.3, 2, 2.8, x + z, 1.9, 0, '#d7dadc'), box(1.05, 1, 2.82, x + z, 2.3, 0, GLASS));
  }
  for (const end of [-1, 1]) parts.push(box(.12, 1.2, 2.2, end * 30.7, 2.4, 0, '#20262c'), box(.14, .3, 1.8, end * 30.7, 1.1, 0, '#c9343a'));
  return joinParts(parts);
}
