import * as THREE from 'three';
import { distanceToRoad, trackCenterline, type TrackDefinition } from '@mochi-drift/shared';
import { CLOUD_SHADE, addCloudUniforms } from './atmosphere';
import { createRoadDistanceField, patchWorldPosition, roadFieldSpan } from './shore-surface';

type LandEnvironment = Exclude<TrackDefinition['environment'], 'pattaya'>;
type Land = Readonly<{
  /** GLSL: set groundColor, groundRough and groundGlow from ground, verge, height and nearby. */
  shade: string;
  /** GLSL body returning a height used only for small surface bumps. */
  bumps: string;
  bumpStrength: number;
  /** Hills, in metres. The band beside the road always stays flat. */
  relief?: (x: number, z: number) => number;
}>;

function lattice(x: number, z: number) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
export function terrainNoise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz), b = lattice(ix + 1, iz), c = lattice(ix, iz + 1), d = lattice(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

const LANDS: Record<LandEnvironment, Land> = {
  giza: {
    bumps: 'float bend = surfaceNoise(p * .22) * 6.0; return sin(p.x * 1.7 + p.y * 3.1 + bend) * .13 + surfaceNoise(p * 2.0) * .22 + surfaceNoise(p * 9.0) * .1;', bumpStrength: .5,
    relief: (x, z) => {
      const crest = 1 - Math.abs(Math.sin(x * .045 + z * .028 + terrainNoise(x * .03, z * .03) * 4));
      // The plateau stays level around the Great Pyramid and the Sphinx.
      const open = THREE.MathUtils.smoothstep(Math.hypot(x, z), 40, 62) * THREE.MathUtils.smoothstep(Math.hypot(x + 24, z - 58), 18, 34);
      return crest * crest * 4.6 * (.45 + terrainNoise(x * .02 + 9, z * .02) * .9) * open;
    },
    shade: /* glsl */`
float broad = surfaceNoise(ground * .09), mid = surfaceNoise(ground * .5), fine = surfaceNoise(ground * 13.0);
groundColor = mix(vec3(.56, .39, .21), vec3(.78, .59, .36), broad * .55 + mid * .45);
groundColor *= .9 + fine * .2 * nearby;
// Bare limestone of the plateau shows through the sand.
float rock = smoothstep(.56, .66, surfaceNoise(ground * .17 + 7.0) * .7 + mid * .3);
groundColor = mix(groundColor, vec3(.5, .4, .27) * (.8 + fine * .35), rock * .7);
float pebbles = smoothstep(.74, .8, surfaceNoise(ground * 3.4)) * smoothstep(.45, .7, mid);
groundColor = mix(groundColor, vec3(.34, .25, .15), pebbles * .5 * nearby);
groundRough = .96;`,
  },
  benjakitti: {
    bumps: 'return surfaceNoise(p * 1.2 + landTime * vec2(.25, .2)) * .26 + surfaceNoise(p * vec2(17.0, 14.0)) * .12;', bumpStrength: .22,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .1), mid = surfaceNoise(ground * .9), blades = surfaceNoise(ground * vec2(21.0, 16.0));
groundColor = mix(vec3(.07, .165, .03), vec3(.14, .26, .055), broad * .6 + mid * .4) * (.72 + blades * .56 * (.35 + nearby * .65));
// The lake fills the middle of the lap, with reeds and mud along the bank.
float inside = step(length(ground / vec2(58.0, 37.0)), 1.0);
float lake = (verge - 9.0 + (surfaceNoise(ground * .2) - .5) * 3.0) * inside - (1.0 - inside) * 9.0;
groundColor = mix(groundColor, vec3(.17, .125, .07) * (.8 + blades * .4), smoothstep(-1.1, -.2, lake));
float water = smoothstep(0.0, .2, lake);
vec3 deep = mix(vec3(.075, .13, .085), vec3(.02, .07, .075), smoothstep(0.0, 6.0, lake));
// Lily pads gather on the western wetland.
vec2 pad = fract(ground * .8) - .5; vec2 cell = floor(ground * .8);
float lily = (1.0 - smoothstep(.24, .3, length(pad + (surfaceHash(cell) - .5) * .35))) * step(.62, surfaceNoise(ground * .16 + 2.0)) * step(ground.x, 4.0) * step(.3, surfaceHash(cell + 3.0));
groundColor = mix(groundColor, mix(deep, vec3(.09, .21, .045), lily), water);
groundRough = mix(.92, mix(.13, .7, lily), water);`,
  },
  chiangmai: {
    bumps: 'vec2 old = abs(p - vec2(-5.0, 45.0)) - vec2(21.0, 53.0); float wall = max(old.x, old.y); if (wall > 3.0 && wall < 10.0) return surfaceNoise(p * 1.1 + landTime * vec2(.25, .3)) * .3; return surfaceNoise(p * 8.0) * .1;', bumpStrength: .25,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .12), mid = surfaceNoise(ground * .8), fine = surfaceNoise(ground * 10.0);
// Herringbone-like brick paving, lawns away from the street.
vec2 brick = ground / vec2(.62, .31); brick.x += step(1.0, mod(brick.y, 2.0)) * .5;
vec2 joint = abs(fract(brick) - .5);
float seam = smoothstep(.43, .48, max(joint.x, joint.y)) * nearby;
groundColor = mix(vec3(.105, .06, .045), vec3(.17, .1, .072), surfaceHash(floor(brick)) * .5 + mid * .5) * (1.0 - seam * .4);
float lawn = smoothstep(.42, .48, surfaceNoise(ground * .055 + 3.0)) * smoothstep(5.4, 6.0, verge);
groundColor = mix(groundColor, mix(vec3(.022, .05, .016), vec3(.05, .088, .03), mid) * (.7 + fine * .6), lawn);
groundRough = .85;
// The square moat around the old city walls.
vec2 old = abs(ground - vec2(-5.0, 45.0)) - vec2(21.0, 53.0);
float wall = max(old.x, old.y), dry = 1.0 - smoothstep(5.2, 5.4, verge);
float bank = smoothstep(2.4, 2.5, wall) * (1.0 - smoothstep(10.5, 10.6, wall)) * (1.0 - dry);
float water = smoothstep(3.0, 3.1, wall) * (1.0 - smoothstep(10.0, 10.1, wall)) * smoothstep(5.8, 5.9, verge);
groundColor = mix(groundColor, vec3(.2, .13, .09), bank);
groundColor = mix(groundColor, vec3(.012, .03, .036), water);
groundRough = mix(groundRough, .07, water);
// Warm light from the lamps, and from the floodlit walls onto the water.
groundGlow = groundColor * vec3(1.0, .62, .3) * exp(-max(verge, 0.0) * .2) * 1.3 * (1.0 - water)
  + vec3(.55, .24, .07) * water * exp(-(wall - 3.0) * .3) * (.12 + .5 * smoothstep(.45, .75, surfaceNoise(vec2(ground.x + ground.y, wall * .5) * vec2(1.6, 1.0) + landTime * .2)));`,
  },
  bangkok: {
    bumps: 'if (p.y < -107.0) return surfaceNoise(p * .8 + landTime * vec2(.5, .1)) * .5 + surfaceNoise(p * 2.3 - landTime * vec2(.4, .3)) * .22; return surfaceNoise(p * 8.0) * .08;', bumpStrength: .3,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .13), mid = surfaceNoise(ground * .7), fine = surfaceNoise(ground * 10.0);
vec2 joint = abs(fract(ground / 1.6) - .5);
float seam = smoothstep(.47, .49, max(joint.x, joint.y)) * nearby;
groundColor = mix(vec3(.2, .185, .165), vec3(.31, .29, .26), broad * .6 + mid * .4) * (.86 + fine * .28) * (1.0 - seam * .35);
// Overgrown lots between the buildings, and the pale temple court.
float lawn = smoothstep(.52, .6, surfaceNoise(ground * .06 + 4.0)) * smoothstep(8.0, 10.0, verge);
groundColor = mix(groundColor, mix(vec3(.08, .15, .035), vec3(.15, .22, .06), mid) * (.75 + fine * .5), lawn);
float court = 1.0 - smoothstep(17.0, 17.3, length(ground - vec2(-22.0, 17.0)));
groundColor = mix(groundColor, mix(vec3(.5, .47, .41), vec3(.6, .57, .5), mid) * (1.0 - seam * .4), court);
groundRough = .85;
// Chao Phraya beyond the embankment.
float river = smoothstep(107.0, 107.4, -ground.y);
groundColor = mix(groundColor, mix(vec3(.1, .085, .05), vec3(.05, .07, .06), broad), river);
groundRough = mix(groundRough, .16, river);`,
  },
  korat: {
    bumps: 'if (p.x > 61.0 && p.x < 69.6 && p.y > 17.0 && p.y < 34.5) return surfaceNoise(p * 1.3 + landTime * vec2(.2, .3)) * .3; return surfaceNoise(p * 7.0) * .12;', bumpStrength: .25,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .1), mid = surfaceNoise(ground * .8), fine = surfaceNoise(ground * 11.0);
vec3 grass = mix(vec3(.09, .17, .035), vec3(.17, .25, .065), broad * .6 + mid * .4) * (.7 + fine * .55);
vec3 paving = mix(vec3(.36, .31, .25), vec3(.46, .41, .34), mid) * (.88 + fine * .24);
vec2 joint = abs(fract(ground / 1.5) - .5);
float seam = smoothstep(.47, .49, max(joint.x, joint.y)) * nearby;
float park = smoothstep(.44, .5, surfaceNoise(ground * .05 + 2.0)) * smoothstep(5.2, 5.6, verge);
groundColor = mix(paving * (1.0 - seam * .3), grass, park);
// Lan Ya Mo: ringed granite around the monument.
float plaza = length((ground - vec2(40.0, 42.0)) * vec2(1.0, 1.12));
float court = 1.0 - smoothstep(16.8, 17.0, plaza);
float ringed = smoothstep(.42, .46, abs(fract(plaza / 3.4) - .5));
vec3 granite = mix(vec3(.52, .48, .43), vec3(.36, .17, .12), ringed) * (.9 + fine * .2) * (1.0 - seam * .25);
groundColor = mix(groundColor, granite, court);
groundRough = mix(.9, .5, court);
// The old city moat, with stone edging.
vec2 bank = abs(ground - vec2(65.3, 25.8)) - vec2(4.3, 8.7);
float moat = max(bank.x, bank.y);
groundColor = mix(groundColor, vec3(.42, .37, .31), 1.0 - smoothstep(.55, .6, moat));
float water = 1.0 - smoothstep(-.05, .05, moat);
groundColor = mix(groundColor, vec3(.035, .085, .06), water);
groundRough = mix(groundRough, .08, water);`,
  },
  phahon: {
    bumps: 'if (abs(p.x - 44.0) < 5.6 && p.y > 44.0) return surfaceNoise(p * 1.1 + landTime * vec2(.1, .35)) * .35; return surfaceNoise(p * 8.0) * .09;', bumpStrength: .28,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .12), mid = surfaceNoise(ground * .75), fine = surfaceNoise(ground * 10.0);
vec2 joint = abs(fract(ground / 1.5) - .5);
float seam = smoothstep(.47, .49, max(joint.x, joint.y)) * nearby;
groundColor = mix(vec3(.235, .225, .205), vec3(.35, .335, .305), broad * .6 + mid * .4) * (.86 + fine * .28) * (1.0 - seam * .35);
vec3 grass = mix(vec3(.08, .16, .035), vec3(.16, .24, .06), broad * .6 + mid * .4) * (.72 + fine * .52);
groundColor = mix(groundColor, grass, smoothstep(.5, .57, surfaceNoise(ground * .06 + 9.0)) * smoothstep(6.6, 7.4, verge));
// Pale court of Wat Phra Si around the great stupa.
float court = 1.0 - smoothstep(21.0, 21.2, length(ground - vec2(119.0, 21.0)));
groundColor = mix(groundColor, mix(vec3(.52, .5, .46), vec3(.63, .61, .56), mid) * (1.0 - seam * .4), court * smoothstep(7.0, 7.3, verge));
// Kasetsart's trial plots: young rice in flooded rows between earth bunds.
vec2 plot = abs(ground - vec2(96.0, -82.0)) - vec2(23.0, 27.0);
float farm = (1.0 - smoothstep(0.0, .3, max(plot.x, plot.y))) * smoothstep(7.6, 8.2, verge);
vec2 bund = abs(fract((ground - vec2(96.0, -82.0)) / vec2(11.5, 13.5)) - .5) * vec2(11.5, 13.5);
float path = smoothstep(4.95, 5.2, max(bund.x, bund.y - 1.0));
float row = smoothstep(.12, .3, abs(fract(ground.x * 1.6) - .5)) * (.6 + fine * .5);
vec3 paddy = mix(vec3(.055, .06, .045), mix(vec3(.1, .27, .03), vec3(.2, .36, .055), mid), clamp(row, 0.0, 1.0));
groundColor = mix(groundColor, mix(paddy, vec3(.2, .15, .08) * (.8 + fine * .4), path), farm);
groundRough = mix(.88, .5, farm * (1.0 - path) * (1.0 - row));
// The khlong that the first new bridge crossed, between concrete banks.
float khlong = abs(ground.x - 44.0), reach = smoothstep(43.8, 44.0, ground.y) * smoothstep(6.9, 7.0, verge);
groundColor = mix(groundColor, vec3(.36, .35, .32) * (.75 + mid * .4), (1.0 - smoothstep(5.9, 6.0, khlong)) * reach);
float water = (1.0 - smoothstep(5.0, 5.08, khlong)) * reach;
groundColor = mix(groundColor, mix(vec3(.05, .058, .035), vec3(.03, .05, .04), broad), water);
groundRough = mix(groundRough, .09, water);`,
  },
  khaoyai: {
    bumps: 'return surfaceNoise(p * 1.2 + landTime * vec2(.3, .2)) * .3 + surfaceNoise(p * 6.0) * .1;', bumpStrength: .25,
    relief: (x, z) => THREE.MathUtils.smoothstep(Math.hypot(x, z), 76, 100) * terrainNoise(x * .03 + 4, z * .03) * 11,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .08), mid = surfaceNoise(ground * .8), blades = surfaceNoise(ground * vec2(19.0, 15.0));
groundColor = mix(vec3(.075, .15, .03), vec3(.2, .24, .07), broad * .65 + mid * .35) * (.7 + blades * .6 * (.35 + nearby * .65));
// Red Korat soil on the shoulder and on the exposed shore.
vec3 soil = mix(vec3(.3, .155, .075), vec3(.42, .25, .13), mid) * (.85 + blades * .3);
groundColor = mix(soil, groundColor, smoothstep(2.0, 3.4, verge + (mid - .5) * 1.6));
float shore = min(verge - 8.0, 62.0 - length(vec2(ground.x * .95, ground.y - 8.0))) + (surfaceNoise(ground * .16) - .5) * 3.0;
groundColor = mix(groundColor, soil * (1.0 - .35 * smoothstep(-.8, .3, shore)), smoothstep(-3.2, -1.6, shore + mid));
float water = smoothstep(.2, .45, shore);
groundColor = mix(groundColor, mix(vec3(.1, .17, .14), vec3(.018, .075, .1), smoothstep(0.0, 9.0, shore)), water);
groundRough = mix(.95, .24, water);`,
  },
  campus: {
    bumps: 'return surfaceNoise(p * 4.0) * .22 + surfaceNoise(p * vec2(19.0, 15.0)) * .28;', bumpStrength: .25,
    shade: /* glsl */`
float broad = surfaceNoise(ground * .1), mid = surfaceNoise(ground * .9), blades = surfaceNoise(ground * vec2(21.0, 16.0));
groundColor = mix(vec3(.085, .18, .035), vec3(.15, .27, .06), broad * .6 + mid * .4) * (.72 + blades * .56 * (.35 + nearby * .65));
vec2 joint = abs(fract(ground / 1.2) - .5);
float seam = smoothstep(.46, .485, max(joint.x, joint.y)) * nearby;
float paved = smoothstep(.6, .63, surfaceNoise(ground * .045 + 6.0));
groundColor = mix(groundColor, mix(vec3(.4, .36, .31), vec3(.5, .46, .4), mid) * (1.0 - seam * .3), paved);
groundRough = .92;
// Stadium: striped pitch with white markings inside a red running track.
vec2 field = abs(ground - vec2(0.0, 108.0)), pitch = vec2(27.0, 15.0);
float lane = length(max(field - vec2(20.0, 10.0), 0.0));
float infield = 1.0 - smoothstep(16.5, 16.6, lane);
float stripe = step(.5, fract(ground.x / 9.0));
vec3 turf = mix(vec3(.07, .2, .035), vec3(.11, .28, .055), stripe) * (.85 + blades * .3);
#define MARK(d) (1.0 - smoothstep(.09, .16, abs(d)))
float inside = step(field.x, pitch.x + .1) * step(field.y, pitch.y + .1);
float lines = max(max(MARK(field.x - pitch.x), MARK(field.y - pitch.y)), max(MARK(field.x), MARK(length(field) - 4.5)));
float penalty = max(MARK(field.x - 20.0) * step(field.y, 8.0), MARK(field.y - 8.0) * step(20.0, field.x));
float goalBox = max(MARK(field.x - 24.2) * step(field.y, 4.0), MARK(field.y - 4.0) * step(24.2, field.x));
turf = mix(turf, vec3(.85), max(lines, max(penalty, goalBox)) * inside);
float running = smoothstep(10.0, 10.1, lane);
vec3 rubber = mix(vec3(.42, .1, .055), vec3(.8), (1.0 - smoothstep(.03, .07, abs(fract((lane - 10.0) / 1.08 + .5) - .5) * 1.08)) * .8);
groundColor = mix(groundColor, mix(turf, rubber, running), infield);`,
  },
};

const FLAT_VERGE = 14, HILL_RAMP = 16;
/** Zero across the road, verge and prop area, then rising into the track's hills. */
export function terrainHeight(track: TrackDefinition, roadDistance: number, x: number, z: number) {
  const relief = track.environment === 'pattaya' ? undefined : LANDS[track.environment].relief;
  if (!relief) return 0;
  const ramp = THREE.MathUtils.smoothstep(roadDistance - track.halfWidth, FLAT_VERGE, FLAT_VERGE + HILL_RAMP);
  return relief(x, z) * ramp;
}

export function createGroundSurface(track: TrackDefinition) {
  if (track.environment === 'pattaya') throw new Error('The beach track uses createShoreSurface');
  const land = LANDS[track.environment];
  const span = roadFieldSpan(track), field = createRoadDistanceField(track), time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  material.customProgramCacheKey = () => `ground-${track.environment}-${span}`;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { roadField: { value: field }, landTime: time, roadHalfWidth: { value: track.halfWidth } });
    addCloudUniforms(shader);
    patchWorldPosition(shader, /* glsl */`${CLOUD_SHADE}
uniform sampler2D roadField; uniform float landTime, roadHalfWidth;
float landBumps(vec2 p) { ${land.bumps} }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec2 ground = vSurfaceWorld.xz;
float height = vSurfaceWorld.y;
float viewDistance = length(vViewPosition);
float nearby = exp(-viewDistance * .03);
float verge = texture2D(roadField, ground / ${span.toFixed(1)} + .5).r - roadHalfWidth;
vec3 groundColor = vec3(.5), groundGlow = vec3(0.0);
float groundRough = 1.0;
${land.shade}
// Broad drifts of tone, so open ground never reads as one flat sheet.
groundColor *= .8 + surfaceNoise(ground * .034 + 2.0) * .26 + surfaceNoise(ground * .23 + 8.0) * .14;
diffuseColor.rgb = groundColor * cloudShade(ground);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = groundRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += groundGlow;')
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
{
  const float e = .05;
  float h = landBumps(ground);
  vec2 slope = vec2(landBumps(ground + vec2(e, 0)) - h, landBumps(ground + vec2(0, e)) - h) / e * ${land.bumpStrength.toFixed(2)} * exp(-viewDistance * .04);
  vec3 world = inverseTransformDirection(normal, viewMatrix);
  normal = normalize((viewMatrix * vec4(normalize(world - vec3(slope.x, 0.0, slope.y)), 0.0)).xyz);
}`);
  };
  const cells = land.relief ? 120 : 1;
  const geometry = new THREE.PlaneGeometry(460, 460, cells, cells);
  geometry.rotateX(-Math.PI / 2);
  if (land.relief) {
    const position = geometry.getAttribute('position'), path = trackCenterline(track, 192);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      position.setY(i, terrainHeight(track, distanceToRoad(path, { x, z }), x, z));
    }
    geometry.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = .1;
  mesh.receiveShadow = true;
  return { mesh, textures: [field], update(dt: number) { time.value += dt; } };
}
