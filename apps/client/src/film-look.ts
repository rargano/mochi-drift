import * as THREE from 'three';

// Replaces three's empty custom curve. AgX rolls bright colours off towards white as film does,
// where the previous curve kept paint and grass at full strength; a little contrast goes back in after it.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', /* glsl */`
vec3 CustomToneMapping( vec3 color ) {
  color = AgXToneMapping(color * 1.95);
  color = pow(color, vec3(1.42));
  float grey = dot(color, vec3(.2126, .7152, .0722));
  return clamp(mix(vec3(grey), color, 1.14), 0.0, 1.0);
}`);

/** One photographic look for the race and the character cards. */
export function applyFilmLook(renderer: THREE.WebGLRenderer, exposure: number) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = exposure;
}
