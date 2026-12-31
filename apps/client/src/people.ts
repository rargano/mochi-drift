import * as THREE from 'three';
import { distanceToRoad, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { joinParts, scatter, tint } from './prop-geometry';
import { alongRoad, wave, type Site } from './scenery-kit';

/**
 * Drivers are stylised, with heads a little larger than life. People and the things
 * they use are built at 1.75 m, then enlarged by this much to match the drivers.
 */
export const HUMAN_SCALE = 1.25;
export const toHumanScale = <T extends THREE.BufferGeometry>(geometry: T) => geometry.scale(HUMAN_SCALE, HUMAN_SCALE, HUMAN_SCALE) as T;

type P3 = readonly [number, number, number];
const ball = (color: string, [x, y, z]: P3, [sx, sy, sz]: P3, around = 8, down = 6) => tint(new THREE.SphereGeometry(1, around, down).scale(sx, sy, sz).translate(x, y, z), color);
/** A limb that thins from `from` to `to`, so arms and legs have a joint and a taper. */
export function taper(points: readonly P3[], from: number, to: number, color: string, sides = 6) {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), steps = points.length;
  const geometry = new THREE.TubeGeometry(path, steps, 1, sides), position = geometry.getAttribute('position'), p = new THREE.Vector3();
  for (let ring = 0; ring <= steps; ring++) {
    const centre = path.getPointAt(ring / steps), radius = from + (to - from) * ring / steps;
    for (let i = 0; i <= sides; i++) { const n = ring * (sides + 1) + i; p.fromBufferAttribute(position, n).sub(centre).multiplyScalar(radius).add(centre); position.setXYZ(n, p.x, p.y, p.z); }
  }
  return tint(geometry, color);
}

export type Hair = 'short' | 'long' | 'bun';
/** Head centred on `at`, looking along local -x. */
export function headParts([x, y, z]: P3, skin: string, hairColor: string, hair: Hair = 'short') {
  const parts = [
    ball(skin, [x, y, z], [.165, .2, .155], 10, 8), ball(skin, [x - .04, y - .1, z], [.11, .1, .105], 7, 5), ball(skin, [x - .165, y - .02, z], [.03, .035, .024], 6, 4),
    ball(hairColor, [x + .035, y + .055, z], [.175, .185, .172], 10, 6), ball(hairColor, [x - .07, y + .15, z], [.1, .06, .13], 8, 5),
    ball('#a4574a', [x - .143, y - .1, z], [.012, .009, .036], 6, 4),
  ];
  for (const side of [-1, 1]) parts.push(ball('#1d1613', [x - .152, y + .015, z + side * .06], [.012, .022, .02], 6, 4), ball(hairColor, [x - .145, y + .062, z + side * .062], [.014, .009, .033], 5, 3), ball(skin, [x + .01, y - .02, z + side * .158], [.03, .045, .018], 6, 4));
  if (hair === 'long') parts.push(ball(hairColor, [x + .1, y - .12, z], [.1, .24, .15], 8, 6));
  if (hair === 'bun') parts.push(ball(hairColor, [x + .19, y + .1, z], [.085, .085, .085], 7, 5));
  return parts;
}

export type Pose = 'walk' | 'run' | 'stand' | 'photo' | 'phone';
export type Outfit = Readonly<{
  pose?: Pose; skin?: string; hairColor?: string; hair?: Hair; top: string; bottom: string; shoes?: string;
  legs?: 'trousers' | 'shorts' | 'skirt' | 'bare'; sleeves?: 'short' | 'long' | 'none'; sunHat?: string; cap?: string; bag?: string;
  /** Left then right: shoulder, elbow, wrist; and hip, knee, ankle. */
  arms?: readonly [readonly P3[], readonly P3[]]; stance?: readonly [readonly P3[], readonly P3[]];
}>;
/** Shoulder, elbow, wrist for the left (side 1) and right arm. */
function armPath(pose: Pose, side: number): readonly P3[] {
  const s = side * .21, out = side * .29;
  if (pose === 'photo') return [[0, 1.37, s], [-.12, 1.2, side * .33], [-.27, 1.47, side * .09]];
  if (pose === 'phone' && side > 0) return [[0, 1.37, s], [-.03, 1.12, side * .31], [-.27, 1.2, side * .16]];
  if (pose === 'run') return side > 0 ? [[0, 1.37, s], [.21, 1.16, out], [.03, 1.02, side * .24]] : [[0, 1.37, s], [-.13, 1.12, out], [-.36, 1.25, side * .17]];
  const swing = pose === 'walk' ? side * .15 : 0;
  return [[0, 1.37, s], [swing * .4 + .02, 1.1, out], [swing - .05, .86, side * .27]];
}
function legPath(pose: Pose, side: number): readonly P3[] {
  if (pose === 'run') return side > 0 ? [[0, .9, .09], [-.33, .66, .1], [-.17, .27, .1]] : [[0, .9, -.09], [.13, .5, -.1], [.5, .36, -.1]];
  if (pose === 'walk') return side > 0 ? [[0, .9, .09], [-.13, .5, .1], [-.2, .1, .1]] : [[0, .9, -.09], [.02, .49, -.1], [.22, .15, -.1]];
  return [[0, .9, side * .09], [-.01, .5, side * .1], [side * .025, .09, side * .115]];
}
const between = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Jointed figure with a face and clothes, facing local -x. Already at the game's human scale. */
export function person({ pose = 'stand', skin = '#c98f68', hairColor = '#1d1512', hair = 'short', top, bottom, shoes = '#e9e6de', legs = 'trousers', sleeves = 'short', sunHat, cap, bag, arms, stance }: Outfit) {
  const lean = pose === 'run' ? -.07 : 0;
  // Chest and waist in one lofted shape, flatter front to back than side to side.
  const torso = new THREE.LatheGeometry([[0, .86], [.15, .87], [.16, .98], [.145, 1.08], [.175, 1.25], [.185, 1.34], [.13, 1.42], [.055, 1.45], [0, 1.45]].map(([r, y]) => new THREE.Vector2(r, y)), 10).scale(.8, 1, 1.22);
  const parts = [tint(torso, top), taper([[0, 1.42, 0], [-.01, 1.5, 0], [-.015, 1.56, 0]], .062, .055, skin), ...headParts([-.025, 1.66, 0], skin, hairColor, hair), ball(legs === 'bare' ? top : bottom, [0, .9, 0], [.145, .12, .19])];
  for (const side of [-1, 1]) {
    const [shoulder, elbow, wrist] = arms?.[side > 0 ? 0 : 1] ?? armPath(pose, side), sleeve = sleeves === 'none' ? skin : top;
    parts.push(ball(sleeve, shoulder, [.075, .075, .07], 6, 4), taper([shoulder, between(shoulder, elbow, .5), elbow], .064, .046, sleeve), taper([elbow, between(elbow, wrist, .5), wrist], .046, .032, sleeves === 'long' ? top : skin), ball(skin, [wrist[0] - .02, wrist[1] - (pose === 'stand' || pose === 'walk' ? .05 : -.02), wrist[2]], [.036, .062, .042], 6, 4));
    const [hip, knee, ankle] = stance?.[side > 0 ? 0 : 1] ?? legPath(pose, side), covered = legs === 'trousers';
    if (legs === 'shorts') parts.push(taper([hip, between(hip, knee, .45), between(hip, knee, .82)], .098, .1, bottom));
    parts.push(taper([hip, between(hip, knee, .5), knee], covered ? .096 : .085, covered ? .074 : .06, covered ? bottom : skin), taper([knee, between(knee, ankle, .4), ankle], covered ? .072 : .064, covered ? .058 : .036, covered ? bottom : skin));
    const toe = pose === 'run' && side < 0 ? .1 : pose === 'walk' && side < 0 ? .04 : 0;
    parts.push(ball(shoes, [ankle[0] - .045, ankle[1] - .05 + toe * .2, ankle[2]], [.125, .05, .052], 7, 4));
  }
  if (legs === 'skirt') parts.push(tint(new THREE.CylinderGeometry(.155, .27, .46, 14).scale(.9, 1, 1).translate(0, .7, 0), bottom));
  if (sunHat) parts.push(tint(new THREE.CylinderGeometry(.3, .33, .025, 16).translate(-.01, 1.77, 0), sunHat), ball(sunHat, [0, 1.79, 0], [.175, .13, .17]));
  if (cap) parts.push(ball(cap, [.01, 1.74, 0], [.182, .135, .172]), ball(cap, [-.19, 1.745, 0], [.12, .018, .11], 8, 4));
  if (bag) parts.push(ball(bag, [.2, 1.17, 0], [.1, .21, .155]), ...[-1, 1].map(side => taper([[.1, 1.4, side * .12], [-.13, 1.38, side * .12], [-.15, 1.15, side * .13]], .02, .02, bag, 4)));
  if (pose === 'photo') parts.push(tint(new THREE.BoxGeometry(.05, .1, .17).translate(-.31, 1.52, 0), '#1b1c20'));
  if (pose === 'phone') parts.push(tint(new THREE.BoxGeometry(.02, .14, .075).translate(-.31, 1.25, .15), '#1b1c20'));
  const figure = joinParts(parts);
  if (lean) figure.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, lean, 0, 0, 0));
  return toHumanScale(figure);
}

const SKINS = ['#d8a27a', '#b97f58', '#c98f68', '#a56f4b'];
/** Everyday townspeople on the pavements, clear of props already standing there. */
export function addTownsfolk(group: THREE.Group, track: TrackDefinition, { path, beside }: Site, material: () => THREE.Material, density = 1) {
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), taken: { x: number; z: number }[] = [];
  group.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh)) return;
    for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, matrix); at.setFromMatrixPosition(matrix); if (at.y < 1 && distanceToRoad(path, at) < track.halfWidth + 6) taken.push({ x: at.x, z: at.z }); }
  });
  const spots = alongRoad(track, Math.round(trackLength(track) / 7 * density), .35).flatMap((p, i) => {
    const side = wave(i, 201) > .5 ? 1 : -1, spot = beside(p, side, 1.7 + wave(i, 202) * 2.2);
    if (distanceToRoad(path, spot) < track.halfWidth + 1.5 || taken.some(t => Math.hypot(t.x - spot.x, t.z - spot.z) < 2.3)) return [];
    const kind = Math.floor(wave(i, 203) * 6), walking = kind < 3;
    // Walkers follow the pavement; the rest watch the race.
    return [{ ...spot, y: .2, kind, turn: walking ? p.heading + (wave(i, 204) > .5 ? 1 : -1) * Math.PI / 2 : p.heading + (side > 0 ? Math.PI : 0) + (wave(i, 205) - .5), scale: .94 + wave(i, 206) * .12 }];
  });
  const outfits: Outfit[] = [
    { pose: 'walk', top: '#e9e4d8', bottom: '#2f3c55', bag: '#7a4a2c' }, { pose: 'walk', top: '#c8574a', bottom: '#3a3532', legs: 'skirt', hair: 'long' }, { pose: 'walk', top: '#4c7f8f', bottom: '#8a7a5e', legs: 'shorts', cap: '#2c3f5e' },
    { pose: 'photo', top: '#e3b04a', bottom: '#4a5568', legs: 'shorts', hair: 'bun' }, { pose: 'phone', top: '#6f9a6a', bottom: '#26303f' }, { pose: 'stand', top: '#8c6bb0', bottom: '#d8cfbd', legs: 'skirt', hair: 'long' },
  ];
  outfits.forEach((outfit, kind) => { const mine = spots.filter(s => s.kind === kind); if (mine.length) group.add(scatter(person({ skin: SKINS[kind % 4], ...outfit }), material(), mine)); });
}
