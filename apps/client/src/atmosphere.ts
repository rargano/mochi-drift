import * as THREE from 'three';
import type { TrackDefinition } from '@mochi-drift/shared';

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> };

/** Shared by every material of the track on screen, so shadows, leaves and grass all move together. */
export const skyTime = { value: 0 };
const cloudAmount = { value: 0 };
const CLOUDS: Record<TrackDefinition['environment'], number> = { giza: .16, pattaya: .26, benjakitti: .32, chiangmai: 0, campus: .32, bangkok: .2, korat: .3, khaoyai: .38, phahon: .3 };

export function setAtmosphere(track: TrackDefinition) { cloudAmount.value = CLOUDS[track.environment]; }
export function updateAtmosphere(dt: number) { skyTime.value += dt; }

/** Needs SURFACE_NOISE. `cloudShade(world.xz)` multiplies a surface's colour. */
export const CLOUD_SHADE = /* glsl */`
uniform float skyTime, cloudAmount;
float cloudShade(vec2 p) {
  p = p * .017 + skyTime * vec2(.02, .009);
  return 1.0 - cloudAmount * smoothstep(.42, .66, surfaceNoise(p) * .68 + surfaceNoise(p * 2.7 + 5.0) * .32);
}`;
export function addCloudUniforms(shader: Shader) { Object.assign(shader.uniforms, { skyTime, cloudAmount }); }

/** Sways instanced plants. `reach` is the sideways travel in metres one metre above `root`. */
export function addWind(shader: Shader, reach: number, root = 0) {
  shader.uniforms.skyTime = skyTime;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float skyTime;')
    .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
{
  vec2 stands = vec2(0.0);
  #ifdef USE_INSTANCING
  stands = instanceMatrix[3].xz;
  #endif
  float gust = .55 + .45 * sin(skyTime * .5 + dot(stands, vec2(.045, .06)));
  float lift = max(position.y - ${root.toFixed(2)}, 0.0) * ${reach.toFixed(3)} * gust;
  float beat = skyTime * 1.7 + dot(stands, vec2(.31, .23));
  transformed.x += (sin(beat) + sin(beat * 2.7 + position.z * 3.0) * .4) * lift;
  transformed.z += (cos(beat * .8) + sin(beat * 3.1 + position.x * 3.0) * .4) * lift * .7;
}`);
}

const WING = [[0, 0, -.22, 0], [0, 0, .2, 0], [.55, 0, -.02, .6], [.55, 0, -.02, .6], [0, 0, .2, 0], [1.05, 0, .16, 1]];
/** A loose flock high above the lap. One draw call; the wings beat in the shader. */
export function createBirds(track: TrackDefinition, count = 14) {
  const positions: number[] = [], flaps: number[] = [];
  for (const side of [-1, 1]) for (const [x, y, z, flap] of side > 0 ? WING : [...WING].reverse()) { positions.push(x * side, y, z); flaps.push(flap); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('flap', new THREE.Float32BufferAttribute(flaps, 1));
  geometry.computeVertexNormals();
  const gulls = track.environment === 'pattaya';
  const material = new THREE.MeshStandardMaterial({ color: gulls ? '#f4f6f7' : '#3b3a3d', roughness: .9, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.skyTime = skyTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float flap; uniform float skyTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += flap * sin(skyTime * 8.0 + float(gl_InstanceID) * 1.7) * .45 * smoothstep(-.5, .4, sin(skyTime * .6 + float(gl_InstanceID)));');
  };
  const mesh = new THREE.InstancedMesh(geometry, material, count), object = new THREE.Object3D();
  mesh.name = 'birds';
  mesh.frustumCulled = false;
  const reach = Math.max(...track.checkpoints.map(p => Math.hypot(p.x, p.z)));
  let time = 0;
  const update = (dt: number) => {
    time += dt;
    for (let i = 0; i < count; i++) {
      const flock = i % 2, angle = time * (flock ? .075 : -.06) + flock * 2.4 + i * .035, radius = reach * (.45 + flock * .3) + (i % 5) * 2.6;
      object.position.set(Math.cos(angle) * radius, 19 + flock * 7 + Math.sin(time * .5 + i) * 1.2 + (i % 3), Math.sin(angle) * radius);
      object.rotation.set(0, flock ? Math.PI - angle : -angle, (flock ? 1 : -1) * .2);
      object.updateMatrix();
      mesh.setMatrixAt(i, object.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}
