import * as THREE from 'three';

/** Small deterministic, seamless detail texture; no downloads or per-frame work. */
export function createSurfaceDetail() {
  const size = 128, data = new Uint8Array(size * size * 4);
  let seed = 731;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = 145 + (seed / 4294967296 - .5) * 65;
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Grippy tire tread, shared by the four tires of one kart. */
export function createTireTreadDetail() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const groove = x % 16 < 2 || (y + (Math.floor(x / 8) % 2) * 5) % 12 < 2;
    const value = groove ? 75 : 155;
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function detailTexture(size: number, value: (x: number, y: number) => number) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = THREE.MathUtils.clamp(value(x, y), 0, 255);
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return s - Math.floor(s); };

/** Fine strands running along v, for hair and plush fur. */
export function createStrandDetail() {
  return detailTexture(128, (x, y) => {
    const row = Math.floor(y / 16), blend = (y % 16) / 16, strand = hash(x, row) * (1 - blend) + hash(x, (row + 1) % 8) * blend;
    return 70 + strand * 110 + hash(x >> 2, 40) * 60;
  });
}
/** Twill cloth: diagonal ribs over a woven grid. */
export function createClothDetail() {
  return detailTexture(64, (x, y) => 125 + Math.sin((x + y) / 4 * Math.PI) * 45 + ((x >> 1) + (y >> 1)) % 2 * 24 + hash(x, y) * 26);
}
/** Dark, soft-edged patch under a kart, where the sky's light cannot reach. */
export function createContactShadow() {
  const texture = detailTexture(64, () => 0), data = texture.image.data as Uint8Array;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const u = Math.abs(x - 31.5) / 32, v = Math.abs(y - 31.5) / 32, edge = 1 - THREE.MathUtils.smoothstep(Math.pow(u ** 4 + v ** 4, .25), .45, 1);
    data[(y * 64 + x) * 4 + 3] = edge * 200;
  }
  return texture;
}
