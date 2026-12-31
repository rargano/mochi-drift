import * as THREE from 'three';
import { distanceToRoad, trackCenterline, trackFrame, trackLength, type TrackDefinition, type TrackFrame } from '@mochi-drift/shared';
import { terrainHeight } from './ground-surface';
import { box, joinParts, pole, type Placement } from './prop-geometry';
import { CLOUD_SHADE, addCloudUniforms } from './atmosphere';
import { SURFACE_NOISE, patchWorldPosition } from './shore-surface';
import type { WalkerGroup } from './crowd';

/** Repeatable 0–1 variation. */
export const wave = (i: number, salt = 0) => { const s = Math.sin(i * 41.7 + salt * 17.3) * 9631.7; return s - Math.floor(s); };

/** Evenly spaced frames by distance travelled, matching the road's own coordinate. */
export function alongRoad(track: TrackDefinition, count: number, phase = .5): TrackFrame[] {
  const steps = Math.max(768, Math.ceil(trackLength(track))), lengths = [0];
  for (let i = 1; i <= steps; i++) {
    const a = trackFrame(track, (i - 1) / steps), b = trackFrame(track, i / steps);
    lengths.push(lengths[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  let step = 1;
  return Array.from({ length: count }, (_, i) => {
    const target = (i + phase) / count * lengths[steps];
    while (step < steps && lengths[step] < target) step++;
    return trackFrame(track, (step - (lengths[step] - target) / (lengths[step] - lengths[step - 1])) / steps);
  });
}
/** Lamps stand on alternating sides, so the count is even. */
export function lampCount(track: TrackDefinition) { return Math.round(trackLength(track) / 40) * 2; }

/** Paint a part this colour and `addGlass` turns it into window glass. */
export const GLASS = '#31434f';
/** Panes that mirror the sky, with a curtain or, when `lit`, a lamp behind some of them. Needs SURFACE_NOISE. */
export function addGlass(shader: { vertexShader: string; fragmentShader: string }, lit = 0) {
  const { r, g, b } = new THREE.Color(GLASS);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vPane;')
    .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
{
  vec4 pane = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  pane = instanceMatrix * pane;
  #endif
  vPane = vec4((modelMatrix * pane).xyz, 1.0 - step(.004, distance(color, vec3(${r.toFixed(5)}, ${g.toFixed(5)}, ${b.toFixed(5)}))));
}`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPane;')
    .replace('#include <metalnessmap_fragment>', /* glsl */`#include <metalnessmap_fragment>
if (vPane.w > .9) {
  vec3 room = floor(vec3(vPane.x + vPane.z, vPane.y, vPane.x - vPane.z) / vec3(1.9, 3.1, 1.9));
  float who = surfaceHash(room.xy + room.z * 7.1);
  float fold = .8 + .2 * sin((vPane.x + vPane.z) * 26.0);
  float curtain = step(.62, who) * step(.35, fract(vPane.y / 3.1 + who * .3));
  // Old glass is never quite flat, so each reflection wavers.
  float ripple = surfaceNoise(vec2(vPane.x + vPane.z, vPane.y) * 1.4 + who * 20.0);
  diffuseColor.rgb = mix(vec3(.24, .31, .36) * (.7 + ripple * .6), vec3(.5, .46, .39) * fold, curtain * .75);
  metalnessFactor = mix(.72, .1, curtain);
  roughnessFactor = mix(.07 + ripple * .1, .3, curtain);
  totalEmissiveRadiance += vec3(1.0, .66, .32) * step(1.0 - ${lit.toFixed(2)}, surfaceHash(room.zy + 3.7)) * (.35 + ripple * .5);
}`);
}

/** Painted props with uneven wear, and the soft darkening that gathers where they meet the ground. */
export function weatheredMaterial(roughness = .9, metalness = 0) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  material.customProgramCacheKey = () => 'weathered';
  material.onBeforeCompile = shader => {
    addGlass(shader);
    addCloudUniforms(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vWorn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vec4 worn = vec4(position, 1.0);
#ifdef USE_INSTANCING
worn = instanceMatrix * worn;
#endif
vWorn = vec4((modelMatrix * worn).xyz, position.y);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vWorn;\n${SURFACE_NOISE}\n${CLOUD_SHADE}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float wear = surfaceNoise(vWorn.xz * 1.3 + vWorn.y * vec2(.9, 1.7)) * .6 + surfaceNoise(vWorn.xz * 7.0 + vWorn.y * vec2(5.3, 6.1)) * .4;
diffuseColor.rgb *= .87 + wear * .22;
diffuseColor.rgb *= mix(.6, 1.0, smoothstep(-.05, .75, vWorn.w));
// Rain leaves streaks down anything taller than a person or a vehicle.
float run = surfaceNoise(vec2((vWorn.x + vWorn.z) * 2.4, vWorn.y * .2)) * .6 + surfaceNoise(vec2((vWorn.x - vWorn.z) * 5.5, vWorn.y * .45)) * .4;
diffuseColor.rgb *= mix(vec3(1.0), vec3(.62, .59, .54), smoothstep(.52, .84, run) * smoothstep(2.6, 5.0, vWorn.w) * .6);
diffuseColor.rgb *= cloudShade(vWorn.xz);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  // The same wear, felt as shallow dents, so flat paint catches the light unevenly.
  float relief = .007;
  vec3 stepX = dFdx(-vViewPosition), stepY = dFdy(-vViewPosition), alongX = cross(stepY, normal), alongY = cross(normal, stepX);
  float area = dot(stepX, alongX);
  normal = normalize(abs(area) * normal - sign(area) * (dFdx(wear) * alongX + dFdy(wear) * alongY) * relief * exp(-length(vViewPosition) * .05));
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (wear - .5) * .3, .08, 1.0);');
  };
  return material;
}

export type Site = ReturnType<typeof createSite>;
/** Placement helpers shared by every theme. */
export function createSite(track: TrackDefinition) {
  const path = trackCenterline(track);
  /** Pushes the skyline outwards on the larger tracks. */
  const reach = Math.max(0, Math.max(...path.map(p => Math.hypot(p.x, p.z))) - 72);
  const painted = weatheredMaterial;
  const beside = (p: TrackFrame, side: number, offset: number) => ({ x: p.x + p.nx * side * (track.halfWidth + offset), z: p.z + p.nz * side * (track.halfWidth + offset) });
  const groundAt = (x: number, z: number) => .1 + terrainHeight(track, distanceToRoad(path, { x, z }), x, z);
  function strew(count: number, near: number, far: number, size: (roll: number) => number, salt = 0): Placement[] {
    return alongRoad(track, count, .3).map((p, i) => {
      const spot = beside(p, wave(i, salt + 1) > .5 ? 1 : -1, near + wave(i, salt + 2) ** 1.6 * (far - near));
      const scale = size(wave(i, salt + 3));
      return { ...spot, y: groundAt(spot.x, spot.z) - scale * .12, turn: wave(i, salt + 4) * 6.3, scale: [scale, scale * (.75 + wave(i, salt + 5) * .5), scale * (.8 + wave(i, salt + 6) * .4)] as const };
    // On tight tracks an inward offset can land back on the road's far side.
    }).filter(spot => distanceToRoad(path, spot) > track.halfWidth + near * .8);
  }
  const ring = (count: number, radius: number, spread: number, salt = 0) => Array.from({ length: count }, (_, i) => {
    const angle = (i + wave(i, salt) * .7) / count * Math.PI * 2, r = radius + reach + wave(i, salt + 1) * spread;
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r, i };
  });
  return { path, reach, painted, beside, groundAt, strew, ring, /** Everyone who moves; set walking once all the props are standing. */ crowd: [] as WalkerGroup[] };
}

export function lampPost() {
  return joinParts([pole(.16, .5, 0, .25, 0, '#3a414d'), pole(.09, 5.5, 0, 2.75, 0, '#59626f', .06), box(2.3, .07, .08, -1.1, 5.55, 0, '#59626f'), box(1.05, .1, .36, -2.0, 5.6, 0, '#454d59')]);
}

/** Pavement slabs with joints, odd replacements, gum and damp. */
export function pavingMaterial(slab = .8) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 });
  material.customProgramCacheKey = () => `paving-${slab}`;
  material.onBeforeCompile = shader => {
    addCloudUniforms(shader);
    patchWorldPosition(shader, CLOUD_SHADE);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec2 slab = vSurfaceWorld.xz / ${slab.toFixed(2)};
slab.x += step(1.0, mod(slab.y, 2.0)) * .5;
vec2 gap = abs(fract(slab) - .5), blur = fwidth(slab);
float fade = 1.0 - smoothstep(.25, .8, max(blur.x, blur.y));
float joint = max(smoothstep(.475 - blur.x, .49 + blur.x, gap.x), smoothstep(.475 - blur.y, .49 + blur.y, gap.y)) * fade;
float tone = surfaceHash(floor(slab));
diffuseColor.rgb *= mix(1.0, .84 + tone * .26, fade) * (1.0 - joint * .5);
diffuseColor.rgb *= mix(1.0, .7, step(.955, tone) * fade);
float stain = surfaceNoise(vSurfaceWorld.xz * .6) * .6 + surfaceNoise(vSurfaceWorld.xz * 2.3) * .4;
diffuseColor.rgb *= .78 + stain * .4;
float spot = 1.0 - smoothstep(.05, .08, length(fract(vSurfaceWorld.xz * 1.7) - .5 - (surfaceHash(floor(vSurfaceWorld.xz * 1.7)) - .5) * .7));
diffuseColor.rgb *= 1.0 - spot * step(.7, surfaceHash(floor(vSurfaceWorld.xz * 1.7) + 9.0)) * fade * .35;
diffuseColor.rgb *= cloudShade(vSurfaceWorld.xz);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = .95 - smoothstep(.6, .85, stain) * .3;');
  };
  return material;
}

/** Window grid drawn in the shader. `glow` is how brightly the lit rooms shine. */
export function towerMaterial(color = '#59616f', glow = 1) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .1 });
  material.customProgramCacheKey = () => `tower-facade-${glow}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacade; varying vec3 vFacadeNormal; flat varying float vTower;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
vFacade = position; vFacadeNormal = normal; vTower = 0.0;
#ifdef USE_INSTANCING
vFacade *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vTower = mod(float(gl_InstanceID), 61.0);
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFacade; varying vec3 vFacadeNormal; flat varying float vTower;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float wall = 1.0 - step(.5, abs(vFacadeNormal.y));
// Each tower is one of three kinds: punched windows, ribbon glazing or a glass curtain wall.
float kind = surfaceHash(vec2(vTower, 11.0));
vec2 bay = kind < .4 ? vec2(1.6, 1.75) : kind < .72 ? vec2(2.7, 1.75) : vec2(1.35, 1.75);
vec2 gap = kind < .4 ? vec2(.2, .24) : kind < .72 ? vec2(.025, .27) : vec2(.035, .055);
vec2 grid = vec2(abs(vFacadeNormal.x) > .5 ? vFacade.z : vFacade.x, vFacade.y) / bay;
vec2 pane = fract(grid), width = fwidth(grid);
vec2 edge = smoothstep(gap - width, gap + width, pane) * (1.0 - smoothstep(1.0 - gap - width, 1.0 - gap + width, pane));
float far = smoothstep(.35, .9, max(width.x, width.y));
float glass = mix(edge.x * edge.y, (1.0 - gap.x * 2.0) * (1.0 - gap.y * 2.0), far) * wall * step(1.4, vFacade.y);
vec2 room = floor(grid) + vTower * 7.3 + vFacadeNormal.xz * 19.0;
float lit = mix(step(.7, surfaceHash(room)), .3, far);
vec3 lamp = mix(vec3(1.0, .62, .28), vec3(.55, .75, 1.0), step(.72, surfaceHash(room + 4.7)));
float weather = surfaceNoise(vec2(grid.x * 1.7 + vTower, vFacade.y * .09)) * .22;
vec3 cladding = diffuseColor.rgb * (.62 + surfaceHash(vec2(vTower, 2.0)) * .5 - weather) * mix(.7, 1.0, smoothstep(0.0, 9.0, vFacade.y));
// Panes differ slightly in tint, and some rooms have pale blinds.
vec3 pale = mix(vec3(.05, .085, .11), vec3(.1, .17, .22), surfaceHash(room + 2.3)) * (.8 + surfaceHash(vec2(vTower, 5.0)) * .7);
pale = mix(pale, vec3(.34, .33, .3), step(.86, surfaceHash(room + 6.1)) * (1.0 - far) * .7);
diffuseColor.rgb = mix(cladding, pale, glass);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, glass);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp * glass * lit * ${glow.toFixed(2)} * (.12 + surfaceHash(room + 9.1) * .55);`);
  };
  return material;
}

/** Rock with broken-up colour and relief, so close boulders do not look moulded. */
export function stoneMaterial(frequency = 2.6, relief = .42) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96 });
  material.customProgramCacheKey = () => `stone-${frequency}-${relief}`;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStone;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vStone = position;
#ifdef USE_INSTANCING
vStone = (instanceMatrix * vec4(position, 1.0)).xyz;
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vStone;\n${SURFACE_NOISE}
float stoneGrit(vec2 p) { return surfaceNoise(p) * .5 + surfaceNoise(p * 2.9 + 5.0) * .32 + surfaceNoise(p * 7.7) * .18; }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec3 rock = vStone * ${frequency.toFixed(3)};
vec2 face = rock.xz + rock.y * vec2(.73, 1.31);
float grit = stoneGrit(face);
diffuseColor.rgb *= .62 + grit * .78;`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  // The two axes match how \`face\` was unwrapped from the position.
  const float e = .05;
  vec2 slope = vec2(stoneGrit(face + vec2(e, 0)) - grit, stoneGrit(face + vec2(0, e)) - grit) / e * ${relief.toFixed(3)} * exp(-length(vViewPosition) * .012);
  vec3 world = inverseTransformDirection(normal, viewMatrix);
  world -= slope.x * vec3(1.0, .73, 0.0) + slope.y * vec3(0.0, 1.31, 1.0);
  normal = normalize((viewMatrix * vec4(normalize(world), 0.0)).xyz);
}`);
  };
  return material;
}

/** Adds single, unrepeated buildings and monuments. */
export function landmarkPlacer(group: THREE.Group) {
  return (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, z: number, turn = 0, y = .1) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.rotation.y = turn;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
}
/** Turn that points a model's front (local -x) from (x, z) towards a target. */
export const facing = (x: number, z: number, toX = 0, toZ = 0) => Math.atan2(toZ - z, x - toX);
