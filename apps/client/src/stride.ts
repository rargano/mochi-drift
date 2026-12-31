import * as THREE from 'three';
import { skyTime } from './atmosphere';

/** What each dyed vertex belongs to, so one model can wear many clothes. */
export const DYE = { none: 0, top: 1, bottom: 2, skin: 3 } as const;

/**
 * Marks a limb that swings about `pivot`. `joint` is the height of its knee or elbow, negative for an arm.
 * `swing` is 1 or -1 for the two sides; an arm goes with the opposite leg.
 */
export function markLimb<T extends THREE.BufferGeometry>(geometry: T, swing: number, pivotX: number, pivotY: number, joint: number) {
  const count = geometry.getAttribute('position').count, gait = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) gait.set([swing, pivotX, pivotY, joint], i * 4);
  geometry.setAttribute('gait', new THREE.BufferAttribute(gait, 4));
  return geometry;
}
export function markDye<T extends THREE.BufferGeometry>(geometry: T, dye: number) {
  geometry.setAttribute('dye', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(dye), 1));
  return geometry;
}

const STRIDE = /* glsl */`
#include <common>
attribute vec4 gait, pace;
uniform float strideTime;
void turnLimb(inout vec3 p, inout vec3 n, vec2 pivot, float angle) {
  mat2 swing = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  p.xy = swing * (p.xy - pivot) + pivot;
  n.xy = swing * n.xy;
}
// Local -x is forward. The feet meet the ground because the hips sink as the legs part.
void stride(inout vec3 p, inout vec3 n) {
  float beat = strideTime * pace.x + pace.y, run = step(.6, pace.z);
  float side = sign(gait.x), leg = sin(beat) * side, coming = max(cos(beat) * side, 0.0);
  if (gait.w > 0.0) {
    float below = 1.0 - smoothstep(gait.w - .09, gait.w + .09, p.y);
    turnLimb(p, n, vec2(mix(gait.y, p.x, .5), gait.w), below * (.06 + coming * mix(.95, 1.75, run) * smoothstep(0.0, .42, pace.z)));
    turnLimb(p, n, gait.yz, -pace.z * leg * abs(gait.x) - coming * run * .25);
  } else if (gait.w < 0.0) {
    float below = 1.0 - smoothstep(-gait.w - .08, -gait.w + .08, p.y);
    turnLimb(p, n, vec2(gait.y, -gait.w), -below * mix(.22 + max(leg, 0.0) * .3, 1.45, run));
    turnLimb(p, n, gait.yz, -pace.z * .8 * leg * abs(gait.x) + run * .12);
  }
  // People standing about shift their weight.
  float idle = 1.0 - smoothstep(0.0, .2, pace.z);
  p.x += sin(beat) * .012 * p.y * idle; p.z += sin(beat * .6 + 1.0) * .018 * p.y * idle;
  float spread = sin(beat) * pace.z;
  p.y -= 1.1 * (1.0 - cos(spread)) - run * .07 * abs(cos(beat));
}`;

/** Gives a walkers' mesh its moving limbs and its clothes. Returns the material that moves its shadow the same way. */
export function addStride(mesh: THREE.InstancedMesh) {
  const material = mesh.material as THREE.Material, base = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `stride-${key}`;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.uniforms.strideTime = skyTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `${STRIDE}\nattribute float dye;\nvarying float vCloth;\nattribute vec3 dyeTop, dyeBottom;`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 stepped = position;\nstride(stepped, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = stepped;')
      .replace('#include <color_vertex>', /* glsl */`#include <color_vertex>
if (dye > 2.5) vColor.rgb *= pace.w;
else if (dye > 1.5) { if (dyeBottom.r >= 0.0) vColor.rgb = dyeBottom * color.rgb; }
else if (dye > .5 && dyeTop.r >= 0.0) vColor.rgb = dyeTop * color.rgb;
vCloth = step(.5, dye) * step(dye, 2.5);`)
      // Wear belongs to the clothes, not to the ground they pass over. Only cloth has folds.
      .replace('vWorn = vec4((modelMatrix * worn).xyz, position.y);', 'vWorn = vec4(position * vec3(1.6, .7, 1.6) + pace.y * 9.0, position.y);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCloth;')
      .replace('diffuseColor.rgb *= cloudShade(vWorn.xz);', '').replace('float relief = .007;', 'float relief = .028 * vCloth;');
  };
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  shadow.customProgramCacheKey = () => 'stride-shadow';
  shadow.onBeforeCompile = shader => {
    shader.uniforms.strideTime = skyTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', STRIDE)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 unused = vec3(0.0, 1.0, 0.0);\nstride(transformed, unused);');
  };
  return shadow;
}
