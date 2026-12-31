import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDriverFace } from './driver-face';
import { createClothDetail, createContactShadow, createStrandDetail, createSurfaceDetail, createTireTreadDetail } from './surface-detail';

/** Local forward is -Z. The root stays level for the driving simulation. */
export const CHARACTERS = [
  { id: 'mochi', name: 'โมจิ', detail: 'หูกระต่าย · สีพีช', color: '#ef9e91', trim: '#cb706f', icon: '🐰', animal: 'bunny' },
  { id: 'mint', name: 'มินต์', detail: 'หูแมว · สีมิ้นต์', color: '#83cbb6', trim: '#428e80', icon: '🐱', animal: 'cat' },
  { id: 'cookie', name: 'คุกกี้', detail: 'หมาน้อยใส่แว่น · สีคาราเมล', color: '#d9af78', trim: '#99704f', icon: '🐶', animal: 'dog' },
  { id: 'cocoa', name: 'โกโก้', detail: 'หนุ่มหมี · สีแดงอิฐ', color: '#c65240', trim: '#7b2c28', icon: '🐻', animal: 'bear', fur: '#7d5236', boy: true },
  { id: 'tangmae', name: 'ตังเม', detail: 'หนุ่มหมู · สีฟ้าคราม', color: '#5d9bd6', trim: '#2d5a8f', icon: '🐷', animal: 'pig', fur: '#f2a5ab', boy: true },
] as const;
export type Character = { id: string; name: string; detail: string; color: string; trim: string; animal: 'bunny' | 'cat' | 'dog' | 'turtle' | 'bear' | 'pig'; icon?: string; fur?: string; boy?: boolean };
export const characterIcon = (id: string) => CHARACTERS.find(character => character.id === id)?.icon ?? '🐰';

/** A helmet cut away over the face, with a rolled rim that follows the opening. */
function createHelmetShell() {
  const radius = .72, depth = .93;
  // Angle down from the crown: high over the brow, low at the ears and nape.
  const edge = (around: number) => Math.PI * (.55 - .2 * THREE.MathUtils.smoothstep(-Math.sin(around), .25, .95));
  const at = (around: number, down: number, r: number) => new THREE.Vector3(Math.cos(around) * Math.sin(down) * r, Math.cos(down) * r, Math.sin(around) * Math.sin(down) * r * depth);
  const shell = new THREE.SphereGeometry(radius, 48, 24), position = shell.getAttribute('position'), uv = shell.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const around = uv.getX(i) * Math.PI * 2, p = at(around, (1 - uv.getY(i)) * edge(around), radius);
    position.setXYZ(i, p.x, p.y, p.z);
    // The shell is an ellipsoid, so its normal is exact and leaves no seam.
    const n = new THREE.Vector3(p.x, p.y, p.z / (depth * depth)).normalize();
    shell.getAttribute('normal').setXYZ(i, n.x, n.y, n.z);
  }
  // Same triangles seen from this parameterisation face inwards, so flip them.
  const index = shell.index!;
  for (let i = 0; i < index.count; i += 3) { const a = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, a); }
  const rimPath = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const around = i / 40 * Math.PI * 2; return at(around, edge(around), radius - .005); }), true);
  return { shell, rim: new THREE.TubeGeometry(rimPath, 90, .034, 10, true) };
}

/** Joins static parts that share a material, so a detailed kart stays cheap to draw. */
function mergeStaticParts(parent: THREE.Object3D, keep: ReadonlySet<THREE.Object3D>, retired: Set<THREE.BufferGeometry>) {
  const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of parent.children) if (child instanceof THREE.Mesh && !keep.has(child)) {
    const list = byMaterial.get(child.material) ?? [];
    list.push(child);
    byMaterial.set(child.material, list);
  }
  for (const [material, meshes] of byMaterial) {
    const parts = meshes.map(mesh => {
      mesh.updateMatrix();
      const part = (mesh.geometry as THREE.BufferGeometry).clone().applyMatrix4(mesh.matrix);
      if (!part.index) part.setIndex(Array.from({ length: part.getAttribute('position').count }, (_, i) => i));
      retired.add(mesh.geometry);
      mesh.removeFromParent();
      return part;
    });
    const joined = new THREE.Mesh(mergeGeometries(parts), material);
    parts.forEach(part => part.dispose());
    joined.castShadow = joined.receiveShadow = true;
    parent.add(joined);
  }
}

const EYE_HEIGHT = -.07, EYE_TURN = .24, EYE_WIDE = .88, EYE_TALL = .66;
const bump = (x: number, y: number, wide: number, tall: number) => Math.exp(-((x / wide) ** 2) - (y / tall) ** 2);
/** Nose, brow, eye sockets, cheekbones and chin: how far the face stands out from a smooth oval. */
function relief(x: number, y: number) {
  const side = Math.abs(x);
  return .062 * bump(x, y + .2, .046, .036) + .03 * bump(x, y + .1, .036, .09) + .02 * bump(side - .04, y + .212, .024, .022)
    - .036 * bump(side - .2, y + .07, .1, .075) + .014 * bump(side - .19, y - .06, .13, .04) + .014 * bump(side - .27, y + .2, .1, .07)
    + .02 * bump(x, y + .32, .085, .036) - .012 * bump(x, y + .385, .08, .022) + .022 * bump(x, y + .46, .08, .05);
}

/** A smooth face that narrows from the temples to a small chin, with no separate cheeks. `surface` gives its front at a point. */
function createFaceShape(taper: number, blush: number) {
  const width = (v: number) => .505 * (1 - taper * THREE.MathUtils.smoothstep(-v, -.1, 1.15));
  const height = (v: number) => -.08 + v * (v < 0 ? .47 : .46);
  const depth = (w: number) => -.27 - Math.sign(w) * .385 * Math.abs(w) ** .82;
  // The seam is turned to the back of the head, under the hair.
  const geometry = new THREE.SphereGeometry(1, 104, 88).rotateY(Math.PI / 2);
  const position = geometry.attributes.position, colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const v = position.getY(i), x = position.getX(i) * width(v), y = height(v), front = -position.getZ(i);
    position.setXYZ(i, x, y, depth(front) - (front > 0 ? relief(x, y) * THREE.MathUtils.smoothstep(front, 0, .3) : 0));
    const pink = front > 0 ? blush * bump(Math.abs(x) - .29, y + .22, .12, .075) : 0;
    // Warmer at the nose and lips' edge, cooler in the sockets, as thin skin is.
    const warm = front > 0 ? pink * .5 + .22 * bump(x, y + .2, .07, .04) : 0, dim = front > 0 ? .1 * bump(Math.abs(x) - .2, y + .06, .12, .09) : 0;
    colors.set([1 - dim, 1 - warm * .4 - dim * 1.2, 1 - warm * .4 - dim], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // The back of the head is under the hair and helmet, so only the face is kept.
  const index = geometry.index!.array, kept: number[] = [];
  for (let i = 0; i < index.length; i += 3) if (position.getZ(index[i]) < -.12) kept.push(index[i], index[i + 1], index[i + 2]);
  geometry.setIndex(kept);
  return {
    geometry,
    surface(x: number, y: number) {
      const v = (y + .08) / (y < -.08 ? .47 : .46), u = x / width(v);
      return depth(Math.sqrt(Math.max(0, 1 - u * u - v * v))) - relief(x, y);
    },
  };
}

const DRIVER_SCALE = .84, SEAT_HEIGHT = 1.12;
export function createMochiKart(character: Character = CHARACTERS[0]) {
  const root = new THREE.Group();
  root.scale.setScalar(.8);
  root.name = `${character.id} kart`;
  const shell = new THREE.Group();
  root.add(shell);
  const shade = (color: string, amount: number) => new THREE.Color(color).lerp(new THREE.Color(amount < 0 ? '#1d1720' : '#ffffff'), Math.abs(amount));
  const material = (color: THREE.ColorRepresentation, roughness = .65) => new THREE.MeshStandardMaterial({ color, roughness });
  const weave = createSurfaceDetail(), tread = createTireTreadDetail();
  weave.repeat.set(3, 3); tread.repeat.set(7, 2);
  const strands = createStrandDetail(), cloth = createClothDetail(), contact = createContactShadow();
  strands.repeat.set(5, 1); cloth.repeat.set(15, 15);
  const paint = new THREE.MeshPhysicalMaterial({ color: shade(character.color, -.08), roughness: .36, metalness: .32, clearcoat: 1, clearcoatRoughness: .07 });
  const pale = material('#f3e2c9', .42);
  const trim = material(character.trim, .5);
  const rubber = material('#211f24', .9);
  rubber.bumpMap = tread; rubber.bumpScale = 1.6;
  const dark = material('#26242a', .7);
  const metal = new THREE.MeshStandardMaterial({ color: '#d4d9de', metalness: .95, roughness: .22 });
  const headlight = new THREE.MeshPhysicalMaterial({ color: '#cfdbe4', metalness: .55, roughness: .1, clearcoat: 1, emissive: '#d8ecfa', emissiveIntensity: .22 });
  const taillight = new THREE.MeshPhysicalMaterial({ color: '#a3121f', roughness: .16, clearcoat: 1, emissive: '#e01f2e', emissiveIntensity: .7 });
  const leather = material(shade(character.trim, -.45), .58);
  leather.bumpMap = weave; leather.bumpScale = .8;
  const suit = new THREE.MeshPhysicalMaterial({ color: shade(character.color, -.2), roughness: .88, sheen: .5, sheenRoughness: .6, sheenColor: shade(character.color, .4), bumpMap: cloth, bumpScale: .7 });
  const furColor = character.fur ?? (character.animal === 'dog' ? character.trim : character.color);
  const fur = new THREE.MeshPhysicalMaterial({ color: furColor, roughness: .95, sheen: 1, sheenRoughness: .4, sheenColor: shade(character.fur ?? character.color, .55), bumpMap: strands, bumpScale: 2.6 });
  const innerFur = new THREE.MeshPhysicalMaterial({ color: '#f6cdbf', roughness: .95, sheen: .8, sheenRoughness: .5, sheenColor: new THREE.Color('#fff0e8'), bumpMap: weave, bumpScale: 1.6 });
  const skin = new THREE.MeshPhysicalMaterial({ color: '#dba283', roughness: .52, sheen: .35, sheenRoughness: .45, sheenColor: new THREE.Color('#e88f74'), bumpMap: weave, bumpScale: .12 });
  // One smooth surface; the blush is tinted into it instead of being modelled on top.
  const faceSkin = skin.clone();
  faceSkin.vertexColors = true;
  const hair = new THREE.MeshPhysicalMaterial({ color: character.animal === 'cat' ? '#4a3128' : character.animal === 'dog' ? '#6d4a30' : character.animal === 'bear' ? '#2c1d17' : character.animal === 'pig' ? '#3b2a20' : '#5a3527', roughness: .4, sheen: .5, sheenRoughness: .3, sheenColor: new THREE.Color('#c58a62'), bumpMap: strands, bumpScale: 3.2, anisotropy: .6, anisotropyRotation: Math.PI / 2 });
  const ink = material('#1f161a', .35);
  const eyeWhite = new THREE.MeshPhysicalMaterial({ color: '#ebe4dd', roughness: .16, clearcoat: 1, clearcoatRoughness: .04 });
  const irisColor = character.animal === 'cat' ? '#2f7f78' : character.animal === 'turtle' ? '#5d7a34' : character.animal === 'dog' ? '#7b5226' : character.animal === 'bear' ? '#5b3a1e' : character.animal === 'pig' ? '#3f6a8c' : '#8a4538';
  const iris = new THREE.MeshPhysicalMaterial({ color: irisColor, roughness: .12, clearcoat: 1, clearcoatRoughness: .03 });
  const irisGlow = new THREE.MeshPhysicalMaterial({ color: shade(irisColor, .2), roughness: .12, clearcoat: 1, clearcoatRoughness: .03 });
  const sparkle = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const visor = new THREE.MeshPhysicalMaterial({ color: '#27313c', roughness: .06, metalness: .2, clearcoat: 1, transparent: true, opacity: .72 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#cfe4ea', roughness: .05, transparent: true, opacity: .36, side: THREE.DoubleSide, depthWrite: false });
  const lips = material(character.boy ? '#b06a5c' : '#b4564f', .38);
  const sphere = new THREE.SphereGeometry(1, 22, 15), bead = new THREE.SphereGeometry(1, 11, 8);

  function add<T extends THREE.BufferGeometry>(parent: THREE.Object3D, geometry: T, mat: THREE.Material, position: number[], rotation: number[] = [0, 0, 0]) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function ellipsoid(parent: THREE.Object3D, mat: THREE.Material, position: number[], scale: number[], rotation?: number[]) {
    const mesh = add(parent, Math.max(...scale) < .2 ? bead : sphere, mat, position, rotation);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    return mesh;
  }
  function rounded(parent: THREE.Object3D, mat: THREE.Material, position: number[], size: number[], radius: number, rotation?: number[]) {
    return add(parent, new RoundedBoxGeometry(size[0], size[1], size[2], Math.min(...size) < .1 ? 1 : 3, radius), mat, position, rotation);
  }
  function pipe(parent: THREE.Object3D, mat: THREE.Material, points: number[][], radius: number) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    return add(parent, new THREE.TubeGeometry(curve, Math.min(24, points.length * 5), radius, 8), mat, [0, 0, 0]);
  }

  // Chassis, painted bodywork and bonnet.
  rounded(shell, dark, [0, .42, 0], [2.0, .2, 3.6], .08);
  rounded(shell, paint, [0, .74, .1], [1.98, .58, 3.1], .26);
  ellipsoid(shell, paint, [0, .88, -1.2], [1.02, .5, 1.12]);
  ellipsoid(shell, trim, [0, .883, -1.2], [.2, .506, 1.128]);
  for (const side of [-1, 1]) {
    rounded(shell, paint, [side * 1.0, .72, .1], [.36, .42, 1.55], .16);
    rounded(shell, trim, [side * 1.17, .74, .1], [.05, .13, 1.3], .025);
    rounded(shell, dark, [side * .98, .8, -.68], [.24, .22, .06], .03);
    // Headlight in a chrome bezel.
    ellipsoid(shell, metal, [side * .66, .98, -1.99], [.225, .185, .1]);
    ellipsoid(shell, headlight, [side * .66, .985, -2.045], [.175, .14, .07]);
    // Tail lamps, twin exhausts and wing mirrors.
    rounded(shell, metal, [side * .68, .86, 1.655], [.46, .22, .06], .03);
    rounded(shell, taillight, [side * .68, .86, 1.69], [.39, .15, .05], .03);
    add(shell, new THREE.CylinderGeometry(.115, .1, .55, 18, 1, true), metal, [side * .3, .47, 1.82], [Math.PI / 2, 0, 0]);
    add(shell, new THREE.CircleGeometry(.1, 16), dark, [side * .3, .47, 1.98]);
    pipe(shell, metal, [[side * .78, 1.08, -.72], [side * .92, 1.32, -.78], [side * 1.02, 1.36, -.78]], .022);
    ellipsoid(shell, paint, [side * 1.08, 1.38, -.78], [.15, .1, .07]);
  }
  pipe(shell, metal, [[-.95, .5, -1.75], [-.8, .52, -2.24], [0, .53, -2.42], [.8, .52, -2.24], [.95, .5, -1.75]], .075);
  pipe(shell, metal, [[-.98, .56, 1.5], [-.86, .58, 1.86], [0, .6, 1.95], [.86, .58, 1.86], [.98, .56, 1.5]], .06);
  // Grille with slats.
  ellipsoid(shell, metal, [0, .8, -2.2], [.4, .21, .14]);
  ellipsoid(shell, dark, [0, .8, -2.25], [.34, .165, .115]);
  for (const y of [.73, .8, .87]) rounded(shell, metal, [0, y, -2.355], [.46, .024, .03], .01);
  // Number plate, seat and dashboard.
  rounded(shell, pale, [0, .86, 1.67], [.52, .26, .05], .03);
  rounded(shell, trim, [0, .86, 1.70], [.3, .07, .03], .012);
  rounded(shell, leather, [0, 1.05, .5], [1.24, .26, 1.1], .12);
  rounded(shell, leather, [0, 1.4, 1.02], [1.24, .95, .28], .13, [.12, 0, 0]);
  for (const side of [-1, 1]) rounded(shell, trim, [side * .56, 1.38, .93], [.16, .86, .26], .075, [.12, 0, 0]);
  rounded(shell, dark, [0, 1.17, -.62], [1.15, .2, .3], .09);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 5.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: contact, transparent: true, depthWrite: false, color: '#000000' }));
  ground.position.y = .06;
  root.add(ground);
  const wheels: THREE.Group[] = [];
  const frontAxles: THREE.Group[] = [];
  const tireProfile = [[.33, -.2], [.44, -.235], [.52, -.205], [.555, -.14], [.56, 0], [.555, .14], [.52, .205], [.44, .235], [.33, .2]].map(([r, y]) => new THREE.Vector2(r, y));
  const tireGeometry = new THREE.LatheGeometry(tireProfile, 28), barrel = new THREE.CylinderGeometry(.345, .345, .4, 28, 1, true), disc = new THREE.CylinderGeometry(.27, .27, .03, 24);
  const spoke = new RoundedBoxGeometry(.05, .29, .085, 1, .02), lip = new THREE.TorusGeometry(.335, .022, 8, 32);
  const rotor = new THREE.CylinderGeometry(.25, .25, .025, 28), wall = new THREE.TorusGeometry(.47, .012, 4, 40), brake = new THREE.MeshStandardMaterial({ color: '#8b8580', metalness: .9, roughness: .38 });
  for (const x of [-1.19, 1.19]) for (const z of [-1.12, 1.13]) {
    const axle = new THREE.Group();
    axle.position.set(x, .56, z);
    root.add(axle);
    const spin = new THREE.Group();
    axle.add(spin);
    const out = Math.sign(x);
    add(spin, tireGeometry, rubber, [0, 0, 0], [0, 0, Math.PI / 2]);
    add(spin, barrel, dark, [0, 0, 0], [0, 0, Math.PI / 2]);
    add(spin, rotor, brake, [out * .1, 0, 0], [0, 0, Math.PI / 2]);
    add(spin, wall, pale, [out * .222, 0, 0], [0, Math.PI / 2, 0]);
    add(spin, disc, metal, [out * .06, 0, 0], [0, 0, Math.PI / 2]);
    add(spin, lip, metal, [out * .205, 0, 0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7;
      add(spin, spoke, metal, [out * .17, Math.cos(a) * .19, Math.sin(a) * .19], [a, 0, 0]);
    }
    ellipsoid(spin, paint, [out * .19, 0, 0], [.055, .1, .1]);
    wheels.push(spin);
    if (z < 0) frontAxles.push(axle);
  }

  // Driver in a quilted race suit.
  const driver = new THREE.Group();
  // Scaled about the seat, so the driver and the wheel in their hands match people beside the road.
  driver.scale.setScalar(DRIVER_SCALE);
  driver.position.set(0, SEAT_HEIGHT * (1 - DRIVER_SCALE), .34 * (1 - DRIVER_SCALE));
  shell.add(driver);
  ellipsoid(driver, suit, [0, 1.55, .38], [.45, .6, .36]);
  rounded(driver, metal, [0, 1.52, .015], [.028, .5, .03], .01, [.12, 0, 0]);
  rounded(driver, leather, [0, 1.2, .36], [.86, .11, .74], .05);
  for (const side of [-1, 1]) {
    ellipsoid(driver, suit, [side * .395, 1.77, .3], [.18, .17, .18]);
    pipe(driver, suit, [[side * .43, 1.78, .28], [side * .545, 1.56, .04], [side * .44, 1.46, -.2], [side * .37, 1.47, -.32]], .118);
    pipe(driver, trim, [[side * .455, 1.93, .3], [side * .6, 1.76, .18], [side * .66, 1.6, .05]], .03);
    ellipsoid(driver, pale, [side * .37, 1.48, -.27], [.155, .15, .09]);
    ellipsoid(driver, leather, [side * .36, 1.5, -.39], [.15, .14, .15]);
    ellipsoid(driver, leather, [side * .27, 1.55, -.41], [.055, .085, .06], [0, 0, side * .5]);
    ellipsoid(driver, suit, [side * .27, 1.1, -.2], [.2, .19, .5]);
  }
  add(driver, new THREE.TorusGeometry(.37, .045, 12, 36), leather, [0, 1.47, -.45], [-.65, 0, 0]);
  rounded(driver, metal, [0, 1.47, -.45], [.68, .06, .03], .012, [-.65, 0, 0]);
  ellipsoid(driver, trim, [0, 1.48, -.435], [.1, .1, .04], [-.65, 0, 0]);
  pipe(driver, dark, [[0, 1.45, -.46], [0, 1.26, -.86]], .04);
  // Four-point harness, neck and gloved fingers around the rim.
  pipe(driver, skin, [[0, 1.86, .33], [0, 2.02, .3]], .15);
  for (const side of [-1, 1]) {
    pipe(driver, dark, [[side * .2, 1.98, .5], [side * .19, 1.98, .2], [side * .17, 1.74, .035], [side * .1, 1.44, .005], [side * .04, 1.28, .04]], .034);
    for (let finger = 0; finger < 4; finger++) ellipsoid(driver, leather, [side * (.43 - finger * .012), 1.575 - finger * .055, -.47 + finger * .03], [.04, .034, .062], [.5, side * .5, 0]);
    pipe(driver, trim, [[side * .37, 1.6, -.21], [side * .47, 1.52, -.2], [side * .4, 1.36, -.22]], .022);
  }
  rounded(driver, metal, [0, 1.3, .0], [.13, .1, .05], .02);
  // Low windscreen in a chrome frame, and panel gaps in the bodywork.
  const screen = new THREE.CylinderGeometry(.95, 1.0, .34, 24, 1, true, Math.PI - .72, 1.44);
  add(shell, screen, glass, [0, 1.36, .12]);
  pipe(shell, metal, Array.from({ length: 9 }, (_, i) => { const a = -.72 + i * .18; return [Math.sin(a) * .95, 1.53, .12 - Math.cos(a) * .95]; }), .016);
  for (const side of [-1, 1]) pipe(shell, metal, [[side * .627, 1.53, -.594], [side * .64, 1.36, -.61], [side * .66, 1.12, -.63]], .018);
  for (const side of [-1, 1]) {
    pipe(shell, dark, [[side * .985, .96, -.42], [side * 1.0, .8, -.46], [side * .99, .55, -.44]], .008);
    pipe(shell, dark, [[side * .985, .96, .72], [side * 1.0, .8, .76], [side * .99, .55, .74]], .008);
    rounded(shell, metal, [side * .995, .99, .5], [.04, .035, .2], .015);
  }

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 2.13, .3);
  head.scale.setScalar(.66);
  driver.add(head);
  ellipsoid(head, hair, [0, .15, .04], [.665, .67, .6]);
  const face = createFaceShape(character.boy ? .24 : .34, character.boy ? .22 : .62);
  add(head, face.geometry, faceSkin, [0, 0, 0]);
  /** Irises and highlights of both eyes, moved together when the driver looks aside. */
  const gaze = new THREE.Group();
  head.add(gaze);
  const lids: { lid: THREE.Mesh; crease: THREE.Mesh }[] = [];
  const lidShape = new THREE.SphereGeometry(1, 18, 12), creaseShape = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.128, .026, -.012], [-.065, -.01, -.058], [0, -.02, -.07], [.065, -.01, -.058], [.128, .026, -.012]].map(p => new THREE.Vector3(...p))), 14, .013, 6);
  // Helmet with a rolled rim and a centre stripe; the face stays open.
  const helmet = createHelmetShell();
  add(head, helmet.shell, paint, [0, .16, 0]);
  add(head, helmet.rim, trim, [0, .16, 0]);
  add(head, new THREE.TorusGeometry(.722, .045, 6, 36, Math.PI * .8).rotateZ(Math.PI * .155), trim, [0, .16, 0], [0, Math.PI / 2, 0]).scale.set(.93, 1, 1.6);
  // Smoked visor pushed up over the brow, on two pivots.
  const shield = new THREE.SphereGeometry(.755, 36, 8, Math.PI + .42, Math.PI - .84, Math.PI * .2, Math.PI * .17);
  add(head, shield, visor, [0, .16, 0]).scale.set(1, 1, .96);
  for (const side of [-1, 1]) {
    pipe(head, dark, [[side * .73, .05, -.02], [side * .7, .3, -.2], [side * .62, .5, -.32]], .03);
    ellipsoid(head, paint, [side * .62, -.06, .04], [.14, .3, .3]);
    ellipsoid(head, metal, [side * .735, -.04, .04], [.035, .17, .17]);
    ellipsoid(head, trim, [side * .76, -.04, .04], [.02, .11, .11]);
    pipe(head, leather, [[side * .6, -.26, -.08], [side * .42, -.5, -.26], [0, -.585, -.36]], .025);
    if (character.animal === 'bunny') {
      const tilt = -side * .16;
      ellipsoid(head, fur, [side * .33, 1.1, .03], [.175, .62, .11], [.12, 0, tilt]);
      ellipsoid(head, innerFur, [side * .33, 1.09, -.05], [.1, .48, .06], [.12, 0, tilt]);
    } else if (character.animal === 'cat') {
      // Rounded triangular ears with a tufted inside.
      const ear = new THREE.ConeGeometry(.29, .56, 24, 6);
      add(head, ear, fur, [side * .43, .86, .02], [.05, 0, -side * .3]).scale.set(1, 1, .5);
      add(head, new THREE.ConeGeometry(.19, .4, 20), innerFur, [side * .425, .82, -.075], [.05, 0, -side * .3]).scale.set(1, 1, .42);
    } else if (character.animal === 'dog') {
      ellipsoid(head, fur, [side * .74, .2, .04], [.16, .5, .26], [0, 0, side * .2]);
      ellipsoid(head, fur, [side * .6, .6, .04], [.2, .15, .22], [0, 0, side * -.6]);
      add(head, new THREE.TorusGeometry(.2, .02, 10, 40), metal, [side * .22, -.05, -.715]);
      pipe(head, metal, [[side * .41, -.03, -.7], [side * .54, .0, -.45], [side * .6, .02, -.15]], .014);
    } else if (character.animal === 'bear') {
      ellipsoid(head, fur, [side * .5, .78, .04], [.25, .25, .13], [.05, 0, -side * .35]);
      ellipsoid(head, innerFur, [side * .5, .775, -.055], [.155, .155, .07], [.05, 0, -side * .35]);
    } else if (character.animal === 'pig') {
      // Broad ears leaning forward.
      add(head, new THREE.ConeGeometry(.3, .44, 24, 5), fur, [side * .47, .8, -.02], [-.3, 0, -side * .62]).scale.set(1, 1, .4);
      add(head, new THREE.ConeGeometry(.19, .3, 18), innerFur, [side * .465, .775, -.09], [-.3, 0, -side * .62]).scale.set(1, 1, .36);
    }
    // Tall, clear eyes: a soft white, an iris that lightens towards the bottom, and a tapering upper lash.
    const x = side * .205, y = EYE_HEIGHT, z = face.surface(x, y), turn = [0, -side * EYE_TURN, 0];
    /** A point on the eye, measured outwards, upwards and towards the viewer. */
    const at = (out: number, up: number, front: number) => [x + side * out * EYE_WIDE, y + up * EYE_TALL, z - front + out * Math.sin(EYE_TURN)];
    const oval = (wide: number, tall: number, deep: number) => [wide * EYE_WIDE, tall * EYE_TALL, deep];
    ellipsoid(head, eyeWhite, at(0, 0, -.012), oval(.122, .15, .03), turn);
    ellipsoid(gaze, ink, at(-.008, -.002, -.004), oval(.09, .12, .029), turn);
    ellipsoid(gaze, iris, at(-.008, -.012, .001), oval(.083, .111, .029), turn);
    ellipsoid(gaze, irisGlow, at(-.008, -.062, .01), oval(.056, .05, .024), turn);
    ellipsoid(gaze, ink, at(-.008, .002, .014), oval(.037, .05, .023), turn);
    ellipsoid(gaze, sparkle, [x - .024, y + .03, z - .034], [.014, .015, .008]);
    ellipsoid(gaze, sparkle, [x + .02, y - .034, z - .032], [.006, .006, .005]);
    pipe(head, ink, [at(-.104, .085, .008), at(-.06, .134, .012), at(.01, .154, .012), at(.085, .12, .01), at(.128, .035, .006)], character.boy ? .0075 : .011);
    if (!character.boy) for (const [out, up] of [[.168, .085], [.172, .035]]) pipe(head, ink, [at(.1, .09, .01), at(.13, .05, .008), at(out, up, -.006)], .006);
    pipe(head, lips, [at(-.06, -.148, .004), at(0, -.158, .004), at(.07, -.14, .002)], .005);
    const lid = add(head, lidShape, skin, at(0, 0, -.02), turn), crease = add(head, creaseShape, ink, at(0, 0, 0), turn);
    crease.scale.set(EYE_WIDE, EYE_TALL, 1);
    lid.visible = crease.visible = false;
    lids.push({ lid, crease });
    // Brows lie on the skin itself, since the ridge under them stands proud of the eyes.
    pipe(head, hair, [[.128, .082], [.17, .1], [.225, .1], [.292, .07]].map(([out, up]) => [side * out, up, face.surface(out, up) - .004]), character.boy ? .017 : .0115);
    // Hair in overlapping locks instead of a single cap edge.
    ellipsoid(head, hair, [side * .045, .235, -.6], [.045, .15, .045], [.12, 0, side * .2]);
    ellipsoid(head, hair, [side * .13, .3, -.55], [.13, .17, .08], [.35, 0, side * .55]);
    ellipsoid(head, hair, [side * .31, .25, -.49], [.12, .2, .08], [.3, side * .4, side * .75]);
    ellipsoid(head, hair, [side * .44, .17, -.4], [.09, .22, .1], [.1, side * .7, side * .35]);
    ellipsoid(head, hair, [side * .515, character.boy ? .06 : -.1, -.24], [.075, character.boy ? .17 : .29, .12], [0, 0, side * .1]);
    if (character.animal === 'bunny') {
      ellipsoid(head, trim, [side * .5, -.36, .3], [.085, .085, .085]);
      ellipsoid(head, hair, [side * .6, -.56, .36], [.15, .25, .15], [0, 0, side * .35]);
    }
  }
  // Nostrils under the modelled nose, and full lips with a small smile between them.
  if (character.animal !== 'pig' && character.animal !== 'bear') for (const side of [-1, 1]) ellipsoid(head, lips, [side * .024, -.226, face.surface(side * .024, -.226) + .003], [.011, .005, .007]);
  for (const side of [-1, 1]) ellipsoid(head, lips, [side * .026, -.311, face.surface(side * .026, -.311) + .004], [.036, .0115, .012], [0, side * -.2, side * .16]);
  ellipsoid(head, lips, [0, -.336, face.surface(0, -.336) + .004], [.044, .014, .013]);
  pipe(head, leather, [[-.062, -.302], [-.03, -.322], [0, -.327], [.03, -.322], [.062, -.302]].map(([mx, my]) => [mx, my, face.surface(mx, my) - .0045]), .0035);
  if (character.animal === 'pig') {
    // A snout and a dark button nose, worn like the rest of the costume.
    add(head, new THREE.CylinderGeometry(.078, .09, .05, 30).rotateX(Math.PI / 2), fur, [0, -.195, face.surface(0, -.195) - .012]).scale.set(1.15, .8, 1);
    for (const side of [-1, 1]) ellipsoid(head, leather, [side * .032, -.195, face.surface(0, -.195) - .036], [.013, .022, .006]);
  } else if (character.animal === 'bear') ellipsoid(head, ink, [0, -.195, face.surface(0, -.195) - .004], [.05, .034, .026]);
  if (character.animal === 'pig') pipe(shell, fur, Array.from({ length: 16 }, (_, i) => { const a = i * .62; return [Math.cos(a) * .1, 1.34 + Math.sin(a) * .1, 1.2 + i * .022]; }), .03);
  // The badge and scarf are what the chase camera sees most.
  ellipsoid(head, metal, [0, .27, .655], [.2, .18, .03]);
  ellipsoid(head, pale, [0, .27, .668], [.17, .15, .03]);
  ellipsoid(head, trim, [0, .25, .69], [.075, .062, .015]);
  for (const [bx, by] of [[-.08, .33], [0, .355], [.08, .33]]) ellipsoid(head, trim, [bx, by, .688], [.028, .034, .012]);
  ellipsoid(head, hair, [0, character.boy ? -.24 : -.32, .4], [.46, character.boy ? .17 : .24, .22]);
  if (!character.boy) for (const offset of [-.28, 0, .28]) ellipsoid(head, hair, [offset, -.46, .46], [.15, .17, .12]);
  const scarf = add(driver, new THREE.TorusGeometry(.33, .11, 12, 32), pale, [0, 1.93, .36], [Math.PI / 2 + .12, 0, 0]);
  const scarfTail = ellipsoid(driver, pale, [.2, 1.76, .82], [.13, .33, .05]);
  scarfTail.rotation.z = -.3;
  if (character.animal === 'turtle') {
    ellipsoid(shell, trim, [0, 1.72, .98], [.66, .66, .34]);
    ellipsoid(shell, pale, [0, 1.72, .93], [.7, .7, .2]);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ellipsoid(shell, fur, [Math.cos(a) * .36, 1.72 + Math.sin(a) * .36, 1.2], [.15, .15, .06]); }
    ellipsoid(shell, fur, [0, 1.72, 1.29], [.19, .19, .06]);
  }
  if (character.animal === 'dog') pipe(head, metal, [[-.05, -.04, -.715], [0, -.02, -.725], [.05, -.04, -.715]], .014);

  const retired = new Set<THREE.BufferGeometry>([sphere, bead]);
  const moving = new Set<THREE.Object3D>([scarf, scarfTail, ...lids.flatMap(({ lid, crease }) => [lid, crease])]);
  for (const part of [shell, driver, head, gaze, ...wheels]) mergeStaticParts(part, moving, retired);
  // Hidden most of the time, or too small to throw a visible shadow.
  for (const { lid, crease } of lids) lid.castShadow = crease.castShadow = false;
  for (const part of gaze.children) part.castShadow = false;
  retired.delete(lidShape); retired.delete(creaseShape); retired.delete(scarf.geometry); retired.delete(scarfTail.geometry);
  retired.forEach(geometry => geometry.dispose());

  let time = 0;
  const expression = createDriverFace();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    root,
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      root.traverse(object => {
        if (object instanceof THREE.Mesh) {
          geometries.add(object.geometry);
          for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat);
        }
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(mat => mat.dispose());
      tread.dispose(); strands.dispose(); cloth.dispose(); contact.dispose();
      weave.dispose();
      root.removeFromParent();
    },
    update(dt: number, speed: number, steer: number) {
      time += dt;
      for (const wheel of wheels) wheel.rotation.x -= speed * dt / .56;
      for (const axle of frontAxles) axle.rotation.y = steer * .3;
      const lean = reducedMotion ? 0 : steer * Math.min(Math.abs(speed) / 18, 1) * .07;
      shell.rotation.z = THREE.MathUtils.damp(shell.rotation.z, lean, 8, dt);
      shell.position.y = reducedMotion ? 0 : Math.sin(time * 8) * Math.min(Math.abs(speed) / 18, 1) * .018;
      const look = reducedMotion ? undefined : expression.update(dt, speed, steer);
      head.rotation.set(look?.nod ?? 0, look?.turn ?? 0, -shell.rotation.z * .6 + (look?.tilt ?? 0));
      gaze.position.set(-(look?.gazeX ?? 0) * .024, (look?.gazeY ?? 0) * .02, 0);
      lids.forEach(({ lid, crease }, i) => {
        const shut = look?.lids[i] ?? 0;
        lid.visible = crease.visible = shut > .04;
        lid.scale.set(.138 * EYE_WIDE, (.012 + .158 * shut) * EYE_TALL, .084);
        lid.position.y = EYE_HEIGHT + .15 * EYE_TALL * (1 - shut);
        crease.position.y = lid.position.y - .16 * EYE_TALL * shut * (shut > .9 ? .35 : .8);
      });
      scarf.rotation.z = reducedMotion ? 0 : Math.sin(time * 7) * Math.min(Math.abs(speed) / 18, 1) * .035;
      scarfTail.rotation.x = reducedMotion ? 0 : Math.sin(time * 9) * Math.min(Math.abs(speed) / 18, 1) * .18;
    },
  };
}
