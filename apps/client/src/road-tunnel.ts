import * as THREE from 'three';
import { trackFrame, trackLength, vergeAt, TUNNEL_APPROACH, TUNNEL_VERGE, type TrackDefinition } from '@mochi-drift/shared';
import { box, joinParts } from './prop-geometry';
import { SURFACE_NOISE } from './shore-surface';
import { slab } from './thai-landmarks';

/** Headroom under the ceiling, and the height of the planted roof. */
export const TUNNEL_CEILING = 6.6;
const ROOF = 8.2, WALL = TUNNEL_VERGE + .55, SHOULDER = 2.6, FOOT = 8.4, LAMP_GAP = 6;

type Section = (lap: number) => readonly (readonly [number, number])[];
/** Runs a cross-section over part of the lap. `lane` holds [metres from the start, offset, height]. */
function sweepPart(track: TrackDefinition, from: number, to: number, side: 1 | -1, section: Section, color: string | ((i: number) => string) = '#ffffff', step = 1) {
  const length = trackLength(track), count = Math.max(2, Math.round((to - from) * length / step)), positions: number[] = [], colors: number[] = [], lane: number[] = [], tone = new THREE.Color();
  const rings = Array.from({ length: count + 1 }, (_, i) => {
    const lap = from + (to - from) * i / count, p = trackFrame(track, lap), points = section(lap);
    return (side > 0 ? points : [...points].reverse()).map(([offset, height]) => { const reach = side * (track.halfWidth + offset); return { at: [p.x + p.nx * reach, height, p.z + p.nz * reach], lane: [i / count * (to - from) * length, reach, height] }; });
  });
  for (let i = 0; i < count; i++) {
    tone.set(typeof color === 'string' ? color : color(i));
    for (let k = 0; k + 1 < rings[i].length; k++) for (const point of [rings[i][k], rings[i + 1][k], rings[i][k + 1], rings[i][k + 1], rings[i + 1][k], rings[i + 1][k + 1]]) {
      positions.push(...point.at); lane.push(...point.lane); colors.push(tone.r, tone.g, tone.b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Surfaces inside, lit only by the tunnel's own lamps and the daylight at its mouths, so no sunshine leaks in. */
function insideMaterial(length: number, halfWidth: number) {
  const material = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  material.customProgramCacheKey = () => `tunnel-${length.toFixed(1)}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 lane; varying vec3 vLane; varying vec3 vInward;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = lane; vInward = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLane; varying vec3 vInward;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', /* glsl */`
float along = vLane.x, across = vLane.y, up = vLane.z;
float isRoad = step(.7, vInward.y), isCeiling = step(vInward.y, -.7);
float grain = surfaceNoise(vec2(along, across + up * 2.0) * 34.0) * .6 + surfaceNoise(vec2(along, across) * 13.0) * .4, smear = surfaceNoise(vec2(along * .35, up * 1.4 + across * .8)) * .6 + surfaceNoise(vec2(along * 1.7, up * 2.0 + across * 2.3)) * .4;
// Glazed tiles with a coloured band, sooty towards the top and splashed near the road.
vec2 tile = vec2(along / .6, up / .3); tile.x += step(1.0, mod(tile.y, 2.0)) * .5;
vec2 joint = abs(fract(tile) - .5), blur = fwidth(tile);
float fade = 1.0 - smoothstep(.3, .9, max(blur.x, blur.y));
float seam = max(smoothstep(.47 - blur.x, .49, joint.x), smoothstep(.44 - blur.y, .48, joint.y)) * fade;
vec3 wall = mix(vec3(.62, .61, .56), vec3(.74, .72, .66), surfaceHash(floor(tile)) * fade + .5 * (1.0 - fade));
wall = mix(wall, vec3(.42, .035, .06), step(1.5, up) * step(up, 2.1));
wall = mix(wall, vec3(.72, .5, .12), step(2.1, up) * step(up, 2.25));
wall *= (1.0 - seam * .4) * (1.0 - smoothstep(.5, .9, smear) * .35) * mix(.45, 1.0, smoothstep(.1, 1.3, up + smear * .5)) * mix(1.0, .55, smoothstep(3.6, 6.4, up));
vec3 ceiling = vec3(.3, .29, .27) * (.75 + smear * .5) * (1.0 - .35 * step(.485, abs(fract(along / 3.0) - .5)));
float edge = abs(across);
vec3 road = mix(vec3(.1, .1, .105), vec3(.16, .16, .165), smear) * (.85 + grain * .3);
road *= 1.0 - .28 * exp(-pow(abs(edge - 2.9) / .75, 2.0));
float paint = max(1.0 - smoothstep(.12, .16, abs(edge - ${(halfWidth - .35).toFixed(2)})), (1.0 - smoothstep(.09, .13, edge)) * step(fract(along / 5.0), .5));
road = mix(road, vec3(.72, .7, .62), paint * (.72 + grain * .28));
road = mix(road, vec3(.3, .29, .27) * (.8 + grain * .3), step(${halfWidth.toFixed(2)}, edge));
vec3 surface = mix(mix(wall, ceiling, isCeiling), road, isRoad);
float lamps = 0.0;
for (int i = -1; i <= 1; i++) for (int s = -1; s <= 1; s += 2) {
  vec3 away = vec3((floor(along / ${LAMP_GAP.toFixed(1)}) + float(i) + .5) * ${LAMP_GAP.toFixed(1)} - along, float(s) * 3.0 - across, ${(TUNNEL_CEILING - .1).toFixed(2)} - up);
  lamps += 1.0 / (1.0 + dot(away, away) * .11);
}
float mouth = exp(-min(along, ${length.toFixed(2)} - along) * .2);
vec3 light = vec3(1.0, .8, .55) * lamps * .5 + vec3(.8, .92, 1.0) * mouth * 1.5 + .05;
diffuseColor.rgb = surface * light;
// Damp asphalt mirrors the rows of lamps.
diffuseColor.rgb += vec3(1.0, .78, .5) * isRoad * (1.0 - paint) * exp(-pow(abs(edge - 3.0) / .55, 2.0)) * (.03 + .07 * smoothstep(.35, .7, smear));`);
  };
  return material;
}

/** A driven-through tunnel with lamps, a planted roof, portals and the barriers that lead into it. */
export function addTunnel(group: THREE.Group, track: TrackDefinition, painted: (roughness?: number, metalness?: number) => THREE.Material, lawn: THREE.Material) {
  const { from, to } = track.tunnel!, length = trackLength(track), span = (to - from) * length, w = track.halfWidth;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true) => { const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = shadow; group.add(mesh); return mesh; };
  const inside = insideMaterial(span, w), sides = [1, -1] as const;
  for (const side of sides) {
    add(sweepPart(track, from, to, side, () => [[-w, .235], [0, .235], [.02, .34], [WALL, .34], [WALL, TUNNEL_CEILING - .7], [WALL - .8, TUNNEL_CEILING], [-w, TUNNEL_CEILING]]), inside, false);
    // Roof garden and the banks that bury the walls.
    add(sweepPart(track, from, to, side, () => [[-w, ROOF], [SHOULDER, ROOF]], '#9a948a'), painted(.9));
    const bank = add(sweepPart(track, from, to, side, () => [[SHOULDER, ROOF], [SHOULDER + 1.6, ROOF * .8], [SHOULDER + 3.8, ROOF * .34], [FOOT, .06]], i => ['#5f7f3c', '#577638', '#688743', '#5b7a39'][i * 7 % 4], 1.5), lawn);
    bank.castShadow = true;
    add(sweepPart(track, from, to, side, () => [[SHOULDER - .3, ROOF], [SHOULDER - .3, ROOF + .9], [SHOULDER, ROOF + .9], [SHOULDER, ROOF - .3]], '#d6d1c5'), painted(.8));
  }

  // Twin rows of lamps with their glare.
  const lamps: THREE.BufferGeometry[] = [], cases: THREE.BufferGeometry[] = [];
  for (let along = LAMP_GAP / 2; along < span; along += LAMP_GAP) for (const side of sides) {
    const p = trackFrame(track, from + along / length), place = (g: THREE.BufferGeometry) => g.rotateY(p.heading).translate(p.x + p.nx * side * 3, 0, p.z + p.nz * side * 3);
    lamps.push(place(box(.34, .05, 1.9, 0, TUNNEL_CEILING - .2, 0, '#ffe2b0'))); cases.push(place(box(.5, .14, 2.1, 0, TUNNEL_CEILING - .1, 0, '#5b5f63')));
  }
  add(joinParts(lamps), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdfae').multiplyScalar(2.6) }), false);
  add(joinParts(cases), painted(.6), false);

  for (const end of [0, 1]) {
    const p = trackFrame(track, end ? to : from), inner = w + WALL, top = w + SHOULDER, foot = w + FOOT, out = end ? -1 : 1;
    const hole = new THREE.Path([[-inner, 0], [inner, 0], [inner, TUNNEL_CEILING - .7], [inner - .8, TUNNEL_CEILING], [.8 - inner, TUNNEL_CEILING], [-inner, TUNNEL_CEILING - .7]].map(([x, y]) => new THREE.Vector2(x, y)));
    const face = [slab([[-foot, -.1], [foot, -.1], [top + 1.7, ROOF * .84], [top + .3, ROOF + 1.3], [-top - .3, ROOF + 1.3], [-top - 1.7, ROOF * .84]], .7, '#c4beb1', hole)];
    // Ribbed piers, a coping and a hazard band over the opening.
    for (const x of [-1, 1]) for (let i = 0; i < 3; i++) face.push(box(.5, ROOF - .6 - i * 1.7, .35, x * (inner + .6 + i * 1.25), (ROOF - .6 - i * 1.7) / 2, out * .45, '#aaa497'));
    face.push(box(top * 2 + 1.2, .4, 1.2, 0, ROOF + 1.45, 0, '#dcd7cb'));
    for (let i = 0; i < 16; i++) face.push(box(inner * 2 / 16, .42, .08, -inner + (i + .5) * inner / 8, TUNNEL_CEILING + .26, out * .4, i % 2 ? '#1d1e20' : '#e6b41e'));
    const portal = add(joinParts(face), painted(.85)); portal.position.set(p.x, .1, p.z); portal.rotation.y = p.heading;
  }
  // Concrete barriers close in from the verge to the walls.
  const lead = TUNNEL_APPROACH / length;
  for (const [a, b] of [[from - lead, from], [to, to + lead]]) for (const side of sides) {
    const rail = (lap: number) => { const o = vergeAt(track, lap) + .35; return [[o, .1], [o + .16, .45], [o + .2, 1.05], [o + .4, 1.05], [o + .6, .1]] as const; };
    add(sweepPart(track, a, b, side, rail, i => i % 4 < 2 ? '#d8d3c6' : '#c0392b', .9), painted(.8));
  }
}

/** Grass that needs no road field: used on the banks. */
export function bankMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 });
  material.customProgramCacheKey = () => 'tunnel-bank';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBank;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBank = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBank;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 turf = vBank.xz + vBank.y * .7;\ndiffuseColor.rgb *= .5 + surfaceNoise(turf * 14.0) * .55 + surfaceNoise(turf * 1.3) * .4;');
  };
  return material;
}
export { FOOT as TUNNEL_FOOT, ROOF as TUNNEL_ROOF };
