import * as THREE from 'three';
import { CLOUD_SHADE, addCloudUniforms } from './atmosphere';
import { distanceToRoad, trackCenterline, type TrackDefinition } from '@mochi-drift/shared';

export const SURFACE_NOISE = /* glsl */`
float surfaceHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float surfaceNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(surfaceHash(i), surfaceHash(i + vec2(1, 0)), f.x), mix(surfaceHash(i + vec2(0, 1)), surfaceHash(i + 1.0), f.x), f.y);
}`;
/** Passes world position to the fragment stage of a standard material. */
export function patchWorldPosition(shader: { vertexShader: string; fragmentShader: string }, extraFragment = '') {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSurfaceWorld;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vSurfaceWorld;\n${SURFACE_NOISE}\n${extraFragment}`);
}

const FIELD_SPAN = 240, FIELD_CELL = 1.25;
/** Width of ground covered by the distance field; long roads need a wider one. */
export function roadFieldSpan(track: TrackDefinition) {
  const extent = Math.max(...trackCenterline(track).map(p => Math.max(Math.abs(p.x), Math.abs(p.z))));
  return Math.max(FIELD_SPAN, Math.ceil((extent + 45) / 10) * 20);
}
/** Distance from the road centre, so one surface can draw beach, wet sand, foam and depth. */
export function createRoadDistanceField(track: TrackDefinition) {
  const path = trackCenterline(track);
  const FIELD_SPAN = roadFieldSpan(track), FIELD_SIZE = FIELD_SPAN / FIELD_CELL;
  const data = new Uint16Array(FIELD_SIZE * FIELD_SIZE);
  for (let row = 0; row < FIELD_SIZE; row++) for (let column = 0; column < FIELD_SIZE; column++) {
    const x = ((column + .5) / FIELD_SIZE - .5) * FIELD_SPAN, z = ((row + .5) / FIELD_SIZE - .5) * FIELD_SPAN;
    data[row * FIELD_SIZE + column] = THREE.DataUtils.toHalfFloat(distanceToRoad(path, { x, z }));
  }
  const texture = new THREE.DataTexture(data, FIELD_SIZE, FIELD_SIZE, THREE.RedFormat, THREE.HalfFloatType);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createShoreSurface(track: TrackDefinition) {
  const field = createRoadDistanceField(track);
  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { shoreField: { value: field }, shoreTime: time, shoreEdge: { value: track.halfWidth + 10 } });
    addCloudUniforms(shader);
    patchWorldPosition(shader, /* glsl */`${CLOUD_SHADE}
uniform sampler2D shoreField; uniform float shoreTime, shoreEdge;
float waveHeight(vec2 p) {
  return surfaceNoise(p * .55 + shoreTime * vec2(.35, .2)) * .6 + surfaceNoise(p * 1.25 - shoreTime * vec2(.3, .5)) * .3
    + surfaceNoise(p * 3.1 + shoreTime * vec2(-.6, .7)) * .12;
}
float sandHeight(vec2 p) {
  float bend = surfaceNoise(p * .35) * 5.0;
  return sin(p.x * 2.1 + p.y * 3.3 + bend) * .1 + surfaceNoise(p * 2.2) * .4 + surfaceNoise(p * 9.0) * .12;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec2 ground = vSurfaceWorld.xz;
float viewDistance = length(vViewPosition);
float roadDistance = texture2D(shoreField, ground / ${FIELD_SPAN.toFixed(1)} + .5).r;
// Positive values are under water. The slow term is the swash moving up the beach.
float depth = roadDistance - shoreEdge + (surfaceNoise(ground * .16) - .5) * 4.5 + sin(shoreTime * .7 + surfaceNoise(ground * .1) * 6.0) * .35;
float water;
float grain = surfaceNoise(ground * 14.0) * .5 + surfaceNoise(ground * 31.0) * .5;
// Pattaya city stands on dry land north of the beach road.
depth = min(depth, ground.y + 38.0 + (surfaceNoise(ground * .05) - .5) * 5.0);
water = smoothstep(-.12, .12, depth);
float wet = smoothstep(-2.0, -.2, depth) * (1.0 - water);
vec3 sand = mix(vec3(.7, .52, .31), vec3(.86, .69, .45), surfaceNoise(ground * .45));
sand *= .9 + grain * .2 * exp(-viewDistance * .03);
sand = mix(sand, sand * vec3(.52, .5, .5), wet);
// Paved hotel fronts behind the road.
float town = smoothstep(-40.5, -41.0, ground.y);
vec2 joint = abs(fract(ground / 1.4) - .5);
sand = mix(sand, mix(vec3(.36, .33, .29), vec3(.45, .42, .37), surfaceNoise(ground * .7)) * (1.0 - smoothstep(.46, .49, max(joint.x, joint.y)) * .3 * exp(-viewDistance * .03)), town);
vec3 sea = mix(vec3(.2, .58, .55), vec3(.02, .24, .36), smoothstep(0.0, 9.0, depth));
sea = mix(sea, vec3(.008, .1, .2), smoothstep(8.0, 28.0, depth));
sea = mix(sand * .75, sea, smoothstep(0.0, 1.8, depth) * .85 + .15);
float lace = surfaceNoise(ground * 2.6 + shoreTime * .25) * .6 + surfaceNoise(ground * 6.5 - shoreTime * .3) * .4;
float foam = smoothstep(.0, .12, depth) * (1.0 - smoothstep(.25, .8, depth + lace * .5));
float breaker = 1.0 - smoothstep(0.0, .55, abs(depth - 3.2 - sin(shoreTime * .45 + ground.x * .08) * .9));
foam = max(foam, breaker * smoothstep(.5, .72, lace) * .75);
diffuseColor.rgb = mix(mix(sand, sea, water), vec3(.93, .97, .97), foam * .9) * cloudShade(ground);`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`#include <roughnessmap_fragment>
roughnessFactor = mix(mix(.95, .38, wet), mix(.16, .8, foam), water);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  float reach = exp(-viewDistance * mix(.045, .02, water));
  const float e = .06;
  float slopeX, slopeZ;
  if (water > .5) {
    float h = waveHeight(ground);
    slopeX = (waveHeight(ground + vec2(e, 0)) - h) / e * .34; slopeZ = (waveHeight(ground + vec2(0, e)) - h) / e * .34;
  } else {
    float h = sandHeight(ground);
    slopeX = (sandHeight(ground + vec2(e, 0)) - h) / e * .38 * (1.0 - wet * .7); slopeZ = (sandHeight(ground + vec2(0, e)) - h) / e * .38 * (1.0 - wet * .7);
  }
  normal = normalize((viewMatrix * vec4(normalize(vec3(-slopeX * reach, 1.0, -slopeZ * reach)), 0.0)).xyz);
}`);
  };
  const geometry = new THREE.CircleGeometry(240, 96);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = .1;
  mesh.receiveShadow = true;
  return { mesh, textures: [field], update(dt: number) { time.value += dt; } };
}

type Asphalt = Readonly<{ dark: string; light: string; dust: string; dustAmount: number; wet?: number }>;
/** Linear RGB, matching the values used inside the shaders. */
const ASPHALTS: Record<TrackDefinition['environment'], Asphalt> = {
  pattaya: { dark: '.165, .176, .19', light: '.215, .225, .235', dust: '.62, .49, .32', dustAmount: .55 },
  giza: { dark: '.17, .155, .135', light: '.25, .228, .195', dust: '.72, .54, .32', dustAmount: .75 },
  benjakitti: { dark: '.12, .122, .128', light: '.175, .177, .182', dust: '.26, .25, .2', dustAmount: .3 },
  chiangmai: { dark: '.05, .056, .07', light: '.085, .092, .11', dust: '.1, .1, .11', dustAmount: .2, wet: 1 },
  bangkok: { dark: '.095, .098, .105', light: '.15, .152, .158', dust: '.24, .215, .18', dustAmount: .4, wet: .45 },
  khaoyai: { dark: '.12, .121, .126', light: '.175, .175, .178', dust: '.4, .29, .2', dustAmount: .4 },
  phahon: { dark: '.115, .117, .123', light: '.172, .173, .177', dust: '.3, .27, .22', dustAmount: .35 },
  korat: { dark: '.135, .135, .138', light: '.195, .192, .188', dust: '.42, .3, .2', dustAmount: .45 },
  campus: { dark: '.13, .132, .138', light: '.185, .186, .19', dust: '.36, .32, .24', dustAmount: .3 },
};

const CITY_STREETS = new Set<TrackDefinition['environment']>(['bangkok', 'korat', 'chiangmai', 'campus', 'pattaya', 'phahon']);

/** Worn asphalt: aggregate, cracks, patches, dust at the edges and rubber on the racing lines. */
export function createAsphaltMaterial(track: TrackDefinition, lampSpacing = 0) {
  const { halfWidth } = track, look = ASPHALTS[track.environment];
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .9 });
  material.customProgramCacheKey = () => `asphalt-${track.id}`;
  material.onBeforeCompile = shader => {
    addCloudUniforms(shader);
    patchWorldPosition(shader, `varying vec2 vRoad;\n${CLOUD_SHADE}`);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 roadCoord;\nvarying vec2 vRoad;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = roadCoord;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec2 ground = vSurfaceWorld.xz;
float nearby = exp(-length(vViewPosition) * .035);
float stones = surfaceNoise(ground * 29.0) * .5 + surfaceNoise(ground * 67.0) * .5;
float patches = surfaceNoise(ground * .3) * .6 + surfaceNoise(ground * 1.3) * .4;
vec3 asphalt = mix(vec3(${look.dark}), vec3(${look.light}), patches);
asphalt *= 1.0 + (stones - .5) * .8 * nearby;
float close = 1.0 - smoothstep(.02, .12, max(fwidth(ground.x), fwidth(ground.y)));
// Repairs: rectangles of newer, darker surface sealed with a bead of tar.
vec2 bay = vec2(vRoad.x + ${(halfWidth).toFixed(2)}, vRoad.y) / vec2(${(halfWidth * 2 / 3).toFixed(3)}, 11.0);
vec2 plot = floor(bay), inside = fract(bay);
float dug = step(.8, surfaceHash(plot + 5.0));
vec2 low = vec2(.08, .1) + vec2(surfaceHash(plot + 1.0), surfaceHash(plot + 2.0)) * vec2(.16, .4), rim = min(inside - low, 1.0 - vec2(.08, .1) - inside) * vec2(${(halfWidth * 2 / 3).toFixed(3)}, 11.0);
float repair = dug * smoothstep(0.0, .03, min(rim.x, rim.y)), seal = dug * (1.0 - smoothstep(.05, .09, abs(min(rim.x, rim.y))));
asphalt *= 1.0 - repair * .2;
// Fine cracks wander across older stretches; some have been filled with tar.
float ridge = abs(surfaceNoise(ground * .62) * .6 + surfaceNoise(ground * 2.1 + 4.0) * .28 + surfaceNoise(ground * 6.5) * .12 - .5);
float aged = smoothstep(.46, .62, surfaceNoise(ground * .085 + 21.0)) * (1.0 - repair);
float crack = (1.0 - smoothstep(.002, .009, ridge)) * aged * close;
float tar = max(seal, (1.0 - smoothstep(.012, .018, ridge)) * step(.66, surfaceNoise(ground * .085 + 21.0)) * (1.0 - repair));
asphalt = mix(asphalt, vec3(.022, .023, .026), max(crack * .8, tar * .72));
// Long noise along the lap makes the marks start, fade and wander.
float wander = (surfaceNoise(vec2(vRoad.y * .06, 3.0)) - .5) * 2.4;
float rubber = 0.0;
for (int lane = 0; lane < 3; lane++) {
  float centre = (float(lane) - 1.0) * 2.7 + wander;
  float tyres = abs(abs(vRoad.x - centre) - .72);
  float strength = smoothstep(.42, .75, surfaceNoise(vec2(vRoad.y * .11, float(lane) * 9.0 + 1.0)));
  rubber = max(rubber, (1.0 - smoothstep(.1, .26, tyres)) * strength);
}
rubber *= .72 + stones * .28;
asphalt = mix(asphalt, vec3(.028, .03, .034), rubber * .72);
float edge = smoothstep(${(halfWidth - 2.4).toFixed(2)}, ${halfWidth.toFixed(2)}, abs(vRoad.x) + (surfaceNoise(ground * 1.1) - .5) * 1.8);
asphalt = mix(asphalt, vec3(${look.dust}), edge * ${look.dustAmount.toFixed(2)} * smoothstep(.25, .75, stones + edge * .3));
${CITY_STREETS.has(track.environment) ? `// Cast-iron covers in the wheel tracks.
float block = floor(vRoad.y / 34.0);
vec2 cover = vec2(vRoad.x - (surfaceHash(vec2(block, 3.0)) - .5) * ${(halfWidth * 1.1).toFixed(2)}, (fract(vRoad.y / 34.0) - .5) * 34.0);
float disc = length(cover), iron = 1.0 - smoothstep(.44, .46, disc);
float ribs = step(.5, fract(cover.x * 7.0)) * .5 + step(.5, fract(cover.y * 7.0)) * .5;
asphalt = mix(asphalt, vec3(.085, .08, .075) * (.6 + ribs * .7), iron);
asphalt *= 1.0 - (1.0 - smoothstep(.02, .05, abs(disc - .47))) * .6;` : 'float iron = 0.0;'}
float puddle = ${(look.wet ?? 0).toFixed(1)} * smoothstep(.5, .64, surfaceNoise(ground * .33 + 3.0));
asphalt *= 1.0 - puddle * .45;
diffuseColor.rgb = asphalt * cloudShade(ground);`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
${lampSpacing ? `// Warm pools under the street lamps, which alternate sides of the road.
float lampIndex = floor(vRoad.y / ${lampSpacing.toFixed(4)});
vec2 fromLamp = vec2(vRoad.x - (mod(lampIndex, 2.0) * 2.0 - 1.0) * ${(halfWidth - .5).toFixed(2)}, (fract(vRoad.y / ${lampSpacing.toFixed(4)}) - .5) * ${lampSpacing.toFixed(4)});
totalEmissiveRadiance += asphalt * vec3(1.0, .7, .4) * 3.4 * exp(-dot(fromLamp, fromLamp) * .028);` : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(mix(.9, .74, rubber), .66, max(tar, iron)), .08, puddle);')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  const float e = .02;
  float h = surfaceNoise(ground * 24.0);
  vec2 slope = vec2(surfaceNoise((ground + vec2(e, 0)) * 24.0) - h, surfaceNoise((ground + vec2(0, e)) * 24.0) - h) / e * .013 * nearby;
  normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x * (1.0 - puddle), 1.0, -slope.y * (1.0 - puddle))), 0.0)).xyz);
}`);
  };
  return material;
}

/** Road paint that tyres have scuffed and chipped down to the asphalt. */
export function createRoadPaint(track: TrackDefinition, glow: number) {
  const material = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: .7, emissive: '#e9e6dc', emissiveIntensity: glow });
  material.customProgramCacheKey = () => `road-paint-${track.environment}`;
  material.onBeforeCompile = shader => {
    addCloudUniforms(shader);
    patchWorldPosition(shader, CLOUD_SHADE);
    shader.vertexShader = shader.vertexShader.replace('vSurfaceWorld = (modelMatrix * vec4(position, 1.0)).xyz;', `
#ifdef USE_INSTANCING
vSurfaceWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
#else
vSurfaceWorld = (modelMatrix * vec4(position, 1.0)).xyz;
#endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
// Only paint lying on the road wears; posts and banners share this material.
float lying = 1.0 - smoothstep(.3, .4, vSurfaceWorld.y);
float chip = surfaceNoise(vSurfaceWorld.xz * 6.0) * .45 + surfaceNoise(vSurfaceWorld.xz * 21.0) * .35 + surfaceNoise(vSurfaceWorld.xz * .5) * .2;
float gone = smoothstep(.62, .72, chip) * lying;
diffuseColor.rgb = mix(diffuseColor.rgb * (.82 + chip * .2), vec3(${ASPHALTS[track.environment].light}), gone * .8) * cloudShade(vSurfaceWorld.xz);`);
  };
  return material;
}
