import * as THREE from 'three';
import { distanceToRoad, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { joinParts, scatter, tint } from './prop-geometry';
import { alongRoad, wave, type Site } from './scenery-kit';
import { DYE, markDye, markLimb } from './stride';

/**
 * Drivers are stylised, with heads a little larger than life. People and the things
 * they use are built at 1.75 m, then enlarged by this much to match the drivers.
 */
export const HUMAN_SCALE = 1.25;
export function toHumanScale<T extends THREE.BufferGeometry>(geometry: T) {
  // Joints grow with the figure; the first number is only the side they swing to.
  const gait = geometry.getAttribute('gait');
  if (gait) for (let i = 0; i < gait.count; i++) gait.setXYZW(i, gait.getX(i), gait.getY(i) * HUMAN_SCALE, gait.getZ(i) * HUMAN_SCALE, gait.getW(i) * HUMAN_SCALE);
  return geometry.scale(HUMAN_SCALE, HUMAN_SCALE, HUMAN_SCALE) as T;
}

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
/** Shoulder, elbow, wrist for the left (side 1) and right arm. Walkers hang theirs straight: `stride` swings them. */
function armPath(pose: Pose, side: number): readonly P3[] {
  const s = side * .195, out = side * .265;
  if (pose === 'photo') return [[0, 1.37, s], [-.12, 1.2, side * .3], [-.25, 1.45, side * .09]];
  if (pose === 'phone' && side > 0) return [[0, 1.37, s], [-.03, 1.12, side * .29], [-.27, 1.2, side * .15]];
  return [[0, 1.37, s], [.015, 1.1, out], [-.02, .85, side * .25]];
}
function legPath(side: number, moving: boolean): readonly P3[] {
  return moving ? [[0, .9, side * .085], [-.005, .5, side * .085], [.01, .09, side * .08]] : [[0, .9, side * .09], [-.01, .5, side * .1], [side * .025, .09, side * .115]];
}
const between = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Skin over oval slices: height, half depth, half width, and how far forward each sits. */
function loft(slices: readonly (readonly [number, number, number, number])[], color: string, around = 12) {
  const positions: number[] = [], index: number[] = [];
  slices.forEach(([y, depth, width, forward], ring) => {
    for (let i = 0; i <= around; i++) {
      const a = i / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      // Squarer than an ellipse, as chests and shoulders are.
      positions.push(Math.sign(c) * Math.abs(c) ** .86 * depth - forward, y, Math.sign(s) * Math.abs(s) ** .86 * width);
      if (ring && i < around) { const n = ring * (around + 1) + i, below = n - around - 1; index.push(below, n, below + 1, below + 1, n, n + 1); }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return tint(geometry, color);
}
/** Slightly darker or lighter cloth of the same garment, for hems, collars and folds. */
const shaded = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;
const HEAD_SIZE = .8, HEAD_AT = [-.025, 1.655, 0] as const;

/** Jointed figure with a face and clothes, facing local -x. Already at the game's human scale. */
export function person({ pose = 'stand', skin = '#c98f68', hairColor = '#1d1512', hair = 'short', top, bottom, shoes = '#e9e6de', legs = 'trousers', sleeves = 'short', sunHat, cap, bag, arms, stance }: Outfit) {
  const moving = pose === 'walk' || pose === 'run', lean = pose === 'run' ? -.09 : 0, parts: THREE.BufferGeometry[] = [];
  const wear = (dye: number, ...pieces: THREE.BufferGeometry[]) => { for (const piece of pieces) parts.push(markDye(piece, dye)); };
  // Shirt from its loose hem to the slope of the shoulders, then collar, belt and hips.
  wear(DYE.top, loft([[.84, .125, .185, 0], [.87, .13, .19, 0], [1.0, .115, .17, .004], [1.12, .122, .178, .01], [1.25, .132, .2, .016], [1.34, .122, .212, .008], [1.4, .095, .175, 0], [1.44, .068, .1, -.004], [1.465, .058, .066, -.004]], top), loft([[1.45, .066, .074, -.004], [1.485, .064, .07, 0]], shaded(top, .82), 10));
  wear(DYE.bottom, ball(legs === 'bare' ? top : bottom, [.012, .88, 0], [.13, .12, .178], 10, 6));
  wear(DYE.skin, taper([[.005, 1.42, 0], [-.005, 1.5, 0], [-.015, 1.56, 0]], .056, .05, skin));
  // Head, hair and hat are modelled large and brought down to a natural size together.
  const head = headParts([HEAD_AT[0], HEAD_AT[1], HEAD_AT[2]], skin, hairColor, hair).map(part => { const colors = part.getAttribute('color'), c = new THREE.Color(skin); return markDye(part, Math.abs(colors.getX(0) - c.r) < .001 && Math.abs(colors.getZ(0) - c.b) < .001 ? DYE.skin : DYE.none); });
  if (sunHat) head.push(tint(new THREE.CylinderGeometry(.3, .33, .025, 16).translate(-.01, 1.77, 0), sunHat), ball(sunHat, [0, 1.79, 0], [.175, .13, .17]));
  if (cap) head.push(ball(cap, [.01, 1.74, 0], [.182, .135, .172], 10, 6), ball(cap, [-.19, 1.745, 0], [.12, .018, .11], 8, 4));
  parts.push(...head.map(part => part.translate(-HEAD_AT[0], -HEAD_AT[1], 0).scale(HEAD_SIZE, HEAD_SIZE, HEAD_SIZE * .96).translate(HEAD_AT[0], HEAD_AT[1] - .005, 0)));
  for (const side of [-1, 1]) {
    const [shoulder, elbow, wrist] = arms?.[side > 0 ? 0 : 1] ?? armPath(pose, side), sleeve = sleeves === 'none' ? skin : top, sleeveDye = sleeves === 'none' ? DYE.skin : DYE.top;
    const hanging = moving || pose === 'stand', palm: P3 = [wrist[0] - .012, wrist[1] - (hanging ? .06 : -.03), wrist[2]];
    const arm = [
      markDye(ball(sleeve, shoulder, [.068, .068, .062], 8, 5), sleeveDye),
      ...(sleeves === 'short' ? [markDye(taper([shoulder, between(shoulder, elbow, .35), between(shoulder, elbow, .68)], .064, .066, sleeve, 8), DYE.top), markDye(taper([between(shoulder, elbow, .5), between(shoulder, elbow, .8), elbow], .046, .041, skin, 7), DYE.skin)] : [markDye(taper([shoulder, between(shoulder, elbow, .5), elbow], .058, .046, sleeve, 8), sleeveDye)]),
      markDye(taper([elbow, between(elbow, wrist, .35), wrist], .044, .027, sleeves === 'long' ? top : skin, 7), sleeves === 'long' ? DYE.top : DYE.skin),
      markDye(ball(skin, palm, [.022, .058, .036], 7, 5), DYE.skin), markDye(ball(skin, [palm[0] - .03, palm[1] + .022, palm[2] - side * .012], [.013, .034, .013], 5, 4), DYE.skin),
    ];
    const [hip, knee, ankle] = stance?.[side > 0 ? 0 : 1] ?? legPath(side, moving), covered = legs === 'trousers', cloth = covered ? DYE.bottom : DYE.skin, colour = covered ? bottom : skin;
    const calf = between(knee, ankle, .32), leg = [
      markDye(taper([hip, between(hip, knee, .5), knee], covered ? .092 : .082, covered ? .068 : .053, colour, 8), cloth),
      markDye(taper([knee, [calf[0] + .012, calf[1], calf[2]], ankle], covered ? .068 : .058, covered ? .058 : .034, colour, 8), cloth),
      ball(shoes, [ankle[0] - .05, ankle[1] - .042, ankle[2]], [.12, .044, .046], 9, 5), ball(shaded(shoes, .45), [ankle[0] - .05, ankle[1] - .066, ankle[2]], [.13, .02, .05], 9, 4),
    ];
    if (legs === 'shorts') leg.push(markDye(taper([hip, between(hip, knee, .45), between(hip, knee, .84)], .094, .098, bottom, 8), DYE.bottom));
    if (moving) for (const part of arm) markLimb(part, -side, shoulder[0], shoulder[1], -elbow[1]);
    // Even someone standing may have to step out of a kart's way.
    if (!stance) for (const part of leg) markLimb(part, side, hip[0], hip[1], knee[1]);
    parts.push(...arm, ...leg);
  }
  if (legs === 'skirt') wear(DYE.bottom, loft([[.47, .235, .255, 0], [.6, .205, .228, 0], [.76, .156, .188, 0], [.85, .118, .168, 0]], bottom, 14));
  if (bag) parts.push(ball(bag, [.19, 1.17, 0], [.095, .2, .145], 10, 7), ball(shaded(bag, .75), [.27, 1.09, 0], [.04, .09, .1], 7, 5), ...[-1, 1].map(side => taper([[.1, 1.41, side * .115], [-.125, 1.37, side * .115], [-.14, 1.15, side * .125]], .018, .018, bag, 4)));
  if (pose === 'photo') parts.push(tint(new THREE.BoxGeometry(.05, .1, .17).translate(-.31, 1.52, 0), '#1b1c20'));
  if (pose === 'phone') parts.push(tint(new THREE.BoxGeometry(.02, .14, .075).translate(-.31, 1.25, .15), '#1b1c20'));
  const figure = joinParts(parts);
  if (lean) figure.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, lean, 0, 0, 0));
  return toHumanScale(figure);
}

const TOPS = ['#e9e4d8', '#b5564a', '#46707f', '#d2a24c', '#5f8560', '#7d6697', '#2e3f5c', '#c9ccd0', '#8c3f4d', '#33363b', '#9db4c4', '#c98a63'], BOTTOMS = ['#2f3c55', '#3a3532', '#85765b', '#4a5568', '#23272f', '#6b6f73', '#5a4636'];
/** Everyday townspeople: some stroll the pavements, the rest stand and watch, clear of props already there. */
export function addTownsfolk(group: THREE.Group, track: TrackDefinition, { path, beside, crowd }: Site, material: () => THREE.Material, density = 1) {
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), taken: { x: number; z: number }[] = [];
  group.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh)) return;
    for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, matrix); at.setFromMatrixPosition(matrix); if (at.y < 1 && distanceToRoad(path, at) < track.halfWidth + 6) taken.push({ x: at.x, z: at.z }); }
  });
  const spots = alongRoad(track, Math.round(trackLength(track) / 5.5 * density), .35).flatMap((p, i) => {
    const side = wave(i, 201) > .5 ? 1 : -1, spot = beside(p, side, 1.7 + wave(i, 202) * 2.2), kind = Math.floor(wave(i, 203) * 8);
    if (distanceToRoad(path, spot) < track.halfWidth + 1.5 || kind > 4 && taken.some(t => Math.hypot(t.x - spot.x, t.z - spot.z) < 2.3)) return [];
    return [{ ...spot, y: .2, kind, turn: p.heading + (side > 0 ? Math.PI : 0) + (wave(i, 205) - .5), scale: .92 + wave(i, 206) * .13 }];
  });
  const plain = { top: '#ffffff', bottom: '#ffffff' }, outfits: Outfit[] = [
    { ...plain, pose: 'walk', bag: '#7a4a2c', shoes: '#4a3a30' }, { ...plain, pose: 'walk', legs: 'skirt', hair: 'long', shoes: '#b08a6a' }, { ...plain, pose: 'walk', legs: 'shorts', cap: '#2c3f5e' },
    { ...plain, pose: 'walk', sleeves: 'long', shoes: '#26211f' }, { ...plain, pose: 'walk', hair: 'bun', hairColor: '#3a241a' },
    { ...plain, pose: 'photo', legs: 'shorts', hair: 'bun' }, { ...plain, pose: 'phone' }, { ...plain, legs: 'skirt', hair: 'long' },
  ];
  outfits.forEach((outfit, kind) => crowd.push({
    figures: [{ geometry: person(outfit), material: material() }], spots: spots.filter(s => s.kind === kind),
    ...(outfit.pose === 'walk' ? WALK : STAND), tops: TOPS, bottoms: BOTTOMS,
  }));
}
/** How fast people go, how far their legs swing, and the ground one pair of steps covers. */
export const WALK = { speed: 1.45, swing: .4, cycle: 1.85 }, RUN = { speed: 3.3, swing: .72, cycle: 3.3 }, STAND = { speed: 0, swing: 0, cycle: 1 };
