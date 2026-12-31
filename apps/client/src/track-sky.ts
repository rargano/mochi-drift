import * as THREE from 'three';
import type { TrackDefinition } from '@mochi-drift/shared';

/** Sky, sun and image-based light for each track. */
type SkyLook = Readonly<{
  zenith: string; horizon: string; ground: string; sunColor: string;
  /** Offset from the kart to the light; the drawn sun uses the same direction. */
  sun: readonly [number, number, number];
  sunIntensity: number; fillIntensity: number; environmentIntensity: number; exposure: number;
  fogNear: number; fogFar: number;
  cloudLight: string; cloudShade: string; cloudAmount: number; stars?: boolean;
}>;
const SKY_LOOKS: Record<TrackDefinition['environment'], SkyLook> = {
  giza: {
    zenith: '#2468b5', horizon: '#e9dcc0', ground: '#c9a873', sunColor: '#ffe6bd',
    sun: [-26, 24, 24], sunIntensity: 3.3, fillIntensity: .3, environmentIntensity: .9, exposure: 1,
    fogNear: 80, fogFar: 300, cloudLight: '#fffaf0', cloudShade: '#d3c8b8', cloudAmount: .35,
  },
  benjakitti: {
    zenith: '#2670c6', horizon: '#d6e7ef', ground: '#8aa07a', sunColor: '#fff0d4',
    sun: [-26, 27, 21], sunIntensity: 3.1, fillIntensity: .35, environmentIntensity: 1, exposure: 1.05,
    fogNear: 80, fogFar: 300, cloudLight: '#ffffff', cloudShade: '#b4c3d1', cloudAmount: .85,
  },
  chiangmai: {
    zenith: '#070b22', horizon: '#3d3f70', ground: '#2a2230', sunColor: '#b4c6ff',
    sun: [-22, 32, 22], sunIntensity: 1.5, fillIntensity: 1.6, environmentIntensity: 2, exposure: 1.2,
    fogNear: 60, fogFar: 195, cloudLight: '#3b3f68', cloudShade: '#171b34', cloudAmount: .5, stars: true,
  },
  campus: {
    zenith: '#2b74c9', horizon: '#d3e8f3', ground: '#93a37c', sunColor: '#fff0d2',
    sun: [-25, 30, 20], sunIntensity: 3.1, fillIntensity: .35, environmentIntensity: .95, exposure: 1.05,
    fogNear: 65, fogFar: 185, cloudLight: '#ffffff', cloudShade: '#b6c4d2', cloudAmount: .85,
  },
  bangkok: {
    zenith: '#3d5796', horizon: '#f0b48c', ground: '#85705f', sunColor: '#ffcb94',
    sun: [-29, 18, -20], sunIntensity: 3, fillIntensity: .6, environmentIntensity: 1.1, exposure: 1.08,
    fogNear: 60, fogFar: 185, cloudLight: '#ffd3aa', cloudShade: '#94718a', cloudAmount: .85,
  },
  khaoyai: {
    zenith: '#1f66bb', horizon: '#dbe6e4', ground: '#7f9468', sunColor: '#ffeccb',
    sun: [-28, 24, 19], sunIntensity: 3.1, fillIntensity: .35, environmentIntensity: 1, exposure: 1.05,
    fogNear: 80, fogFar: 360, cloudLight: '#ffffff', cloudShade: '#aebccb', cloudAmount: .95,
  },
  phahon: {
    zenith: '#2a6fc0', horizon: '#dfe7ea', ground: '#8f8d84', sunColor: '#fff0d6',
    sun: [25, 28, 17], sunIntensity: 3.15, fillIntensity: .35, environmentIntensity: .95, exposure: 1.04,
    fogNear: 70, fogFar: 230, cloudLight: '#ffffff', cloudShade: '#b3bfcb', cloudAmount: .95,
  },
  korat: {
    zenith: '#2269bd', horizon: '#d5e6ef', ground: '#a59a82', sunColor: '#fff0d0',
    sun: [-27, 30, 17], sunIntensity: 3.2, fillIntensity: .35, environmentIntensity: .95, exposure: 1.04,
    fogNear: 65, fogFar: 185, cloudLight: '#ffffff', cloudShade: '#b9c4d0', cloudAmount: .9,
  },
  pattaya: {
    zenith: '#1f6fd0', horizon: '#b5def5', ground: '#8fb9b8', sunColor: '#fff0d2',
    sun: [-27, 27, 20], sunIntensity: 3.1, fillIntensity: .3, environmentIntensity: 1, exposure: 1.12,
    fogNear: 80, fogFar: 290, cloudLight: '#ffffff', cloudShade: '#dbe5ef', cloudAmount: .88,
  },
};
export function skyLookFor(track: TrackDefinition) { return SKY_LOOKS[track.environment]; }

const vertexShader = /* glsl */`
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const fragmentShader = /* glsl */`
uniform vec3 zenith, horizon, ground, sunColor, sunDirection, cloudLight, cloudShade;
uniform float time, sunDisc, cloudAmount, stars, haze;
varying vec3 vDirection;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return v; }
void main() {
  vec3 dir = normalize(vDirection);
  float up = max(dir.y, 0.0);
  vec3 color = mix(horizon, zenith, 1.0 - exp(-up * 3.2));
  float toSun = max(dot(dir, sunDirection), 0.0);
  color += sunColor * (pow(toSun, 10.0) * .16 + pow(toSun, 160.0) * .7) * mix(1.0, .3, stars);
  if (stars > .5) {
    vec2 field = dir.xz / (up + .35) * 90.0, cell = floor(field);
    float seed = hash(cell), spot = length(fract(field) - .5 - (vec2(hash(cell + 3.1), hash(cell + 8.7)) - .5) * .6);
    color += vec3(.85, .92, 1.0) * step(.965, seed) * (1.0 - smoothstep(.04, .16, spot)) * (.3 + hash(cell + 1.7)) * smoothstep(.05, .3, up);
  }
  // A flat cloud layer seen in perspective, thinning into the horizon haze.
  vec2 sheet = dir.xz / (up + .13) * 1.5 + time * vec2(.006, .002);
  float body = fbm(sheet);
  float cover = smoothstep(.5, .74, body) * smoothstep(.02, .2, up);
  float shade = smoothstep(.5, .9, fbm(sheet + sunDirection.xz * .16));
  vec3 cloud = mix(cloudLight, cloudShade, shade);
  color = mix(color, cloud, cover * cloudAmount);
  color += sunColor * smoothstep(mix(.9994, .9986, stars), mix(.9998, .9989, stars), toSun) * sunDisc * (1.0 - cover);
  color = mix(color, ground, smoothstep(0.0, -.12, dir.y));
  // Light from the sky is mixed by haze and by everything it bounces off, so shade is only faintly blue.
  color = mix(color, vec3(dot(color, vec3(.2126, .7152, .0722))), haze);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createTrackSky(renderer: THREE.WebGLRenderer, look: SkyLook) {
  const uniforms = {
    zenith: { value: new THREE.Color(look.zenith) }, horizon: { value: new THREE.Color(look.horizon) },
    ground: { value: new THREE.Color(look.ground) }, sunColor: { value: new THREE.Color(look.sunColor) },
    sunDirection: { value: new THREE.Vector3(...look.sun).normalize() }, time: { value: 0 },
    cloudLight: { value: new THREE.Color(look.cloudLight) }, cloudShade: { value: new THREE.Color(look.cloudShade) },
    cloudAmount: { value: look.cloudAmount }, stars: { value: look.stars ? 1 : 0 },
    // The directional light already supplies the sharp highlight, so the baked light stays soft.
    sunDisc: { value: 0 }, haze: { value: look.stars ? .2 : .5 },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), material);
  dome.frustumCulled = false;
  // Drawn after the solid scenery, so hidden sky pixels cost nothing.
  dome.renderOrder = 1;

  const bakeScene = new THREE.Scene();
  bakeScene.add(dome);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(bakeScene, 0, .1, 400);
  generator.dispose();
  bakeScene.remove(dome);
  uniforms.sunDisc.value = look.stars ? 1.6 : 14;
  uniforms.haze.value = 0;

  return {
    dome, texture: target.texture,
    update(camera: THREE.Camera, dt: number) { dome.position.copy(camera.position); uniforms.time.value += dt; },
    dispose() { dome.removeFromParent(); dome.geometry.dispose(); material.dispose(); target.dispose(); },
  };
}
