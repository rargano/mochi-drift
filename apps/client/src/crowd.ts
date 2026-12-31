import * as THREE from 'three';
import { distanceToRoad, trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { wave as roll } from './scenery-kit';
import { addStride } from './stride';

type Point = Readonly<{ x: number; z: number; y?: number }>;
export type Walker = Point & Readonly<{
  scale?: number;
  /** Walks here instead of along the road. */
  route?: readonly Point[];
  /** Metres behind the leader of a line that shares this spot. */
  behind?: number;
  /** Which way someone who only stands is looking. */
  turn?: number;
}>;
/** People (or animals, or bicycles) of one build, who keep moving. All figures of a group travel together. */
export type WalkerGroup = Readonly<{
  /** `turn` corrects models that do not face local -x. */
  figures: readonly { geometry: THREE.BufferGeometry; material: THREE.Material; turn?: number; tints?: readonly string[] }[];
  spots: readonly Walker[];
  /** Metres per second; nobody leaves their spot at 0. */
  speed: number;
  /** Leg swing in radians: about .42 for a walk and .72 for a run. */
  swing: number;
  /** Distance covered by one left and one right step. */
  cycle: number;
  /** Half the gap between the way out and the way back. */
  lane?: number;
  /** Farthest anyone goes from where they started. */
  reach?: number;
  /** Shortest clear way worth walking. */
  least?: number;
  /** Room they keep between themselves and the middle of a kart. */
  room?: number;
  tops?: readonly string[]; bottoms?: readonly string[];
}>;

const CELL = .5, STEP = .5, CLEAR_LOW = .6, CLEAR_HIGH = 2.1, KERB_GAP = .9;
/** Beyond SEEN people are a few pixels tall; within NEARBY they are kept even behind the camera. */
const SEEN = 150, NEARBY = 32;
/** People look this many seconds down a kart's path, jump aside at one speed (m/s) and stroll back at the other. */
const WARNING = .8, DODGE = 5.5, RETURN = 1.3, SETTLE = .7;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const cellKey = (x: number, z: number) => (Math.round(x / CELL) + 4096) * 8192 + Math.round(z / CELL) + 4096;

/** Points about 40 cm apart over the parts of a model low enough to walk into. */
function lowPoints(geometry: THREE.BufferGeometry, scale: number, lift: number) {
  const position = geometry.getAttribute('position'), index = geometry.index, seen = new Set<string>(), points: number[] = [];
  const low = (CLEAR_LOW - lift) / scale, high = (CLEAR_HIGH - lift) / scale, gap = .4 / scale;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3(), count = index?.count ?? position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k));
    if (Math.max(a.y, b.y, c.y) < low || Math.min(a.y, b.y, c.y) > high) continue;
    const parts = Math.min(160, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / gap));
    for (let u = 0; u <= parts; u++) for (let v = 0; v <= parts - u; v++) {
      p.copy(a).multiplyScalar(parts - u - v).addScaledVector(b, u).addScaledVector(c, v).divideScalar(parts);
      if (p.y < low || p.y > high) continue;
      const key = `${Math.round(p.x / gap)},${Math.round(p.z / gap)}`;
      if (!seen.has(key)) { seen.add(key); points.push(p.x, p.y, p.z); }
    }
  }
  return points;
}

/** Marks every half metre of ground near the road where a prop stands. */
export function findObstacles(objects: readonly THREE.Object3D[], path: Parameters<typeof distanceToRoad>[0], reach: number) {
  const taken = new Set<number>(), matrix = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  const shapes = new Map<THREE.BufferGeometry, { scale: number; lift: number; points: number[] }>();
  for (const root of objects) root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry as THREE.BufferGeometry, instances = object instanceof THREE.InstancedMesh ? object : undefined;
    object.updateMatrixWorld();
    geometry.computeBoundingSphere();
    for (let i = 0; i < (instances?.count ?? 1); i++) {
      if (instances) { instances.getMatrixAt(i, matrix); matrix.premultiply(object.matrixWorld); } else matrix.copy(object.matrixWorld);
      matrix.decompose(at, turn, size);
      const scale = Math.max(size.x, size.y, size.z), sphere = geometry.boundingSphere!;
      if (distanceToRoad(path, at) - sphere.center.length() * scale - sphere.radius * scale > reach) continue;
      // Copies differ a little in size and height; one outline serves them all.
      let shape = shapes.get(geometry);
      if (!shape || Math.abs(shape.scale / size.y - 1) > .35 || Math.abs(shape.lift - at.y) > .4) shapes.set(geometry, shape = { scale: size.y, lift: at.y, points: lowPoints(geometry, size.y, at.y) });
      for (let k = 0; k < shape.points.length; k += 3) { at.fromArray(shape.points, k).applyMatrix4(matrix); taken.add(cellKey(at.x, at.z)); }
    }
  });
  return (x: number, z: number) => {
    for (const dx of [-CELL, 0, CELL]) for (const dz of [-CELL, 0, CELL]) if (taken.has(cellKey(x + dx, z + dz))) return true;
    return false;
  };
}

/** Out along one side of a line and back along the other, as evenly spaced x, y, z points. */
export function makeLoop(line: readonly Point[], lane: number, height = .2) {
  const corners: [number, number, number][] = [], last = line.length - 1;
  const ahead = (i: number) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(last, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.x - a.x) / d, (b.z - a.z) / d]; };
  const side = (i: number, way: number) => { const [tx, tz] = ahead(i); corners.push([line[i].x + tz * lane * way, line[i].z - tx * lane * way, line[i].y ?? height]); };
  const round = (i: number, way: number) => {
    const [tx, tz] = ahead(i);
    for (const angle of [-.25, 0, .25].map(t => t * Math.PI)) { const across = -Math.sin(angle) * lane * way, on = Math.cos(angle) * lane * way; corners.push([line[i].x + tz * across + tx * on, line[i].z - tx * across + tz * on, line[i].y ?? height]); }
  };
  for (let i = 0; i <= last; i++) side(i, 1);
  round(last, 1);
  for (let i = last; i >= 0; i--) side(i, -1);
  round(0, -1);
  const lengths = [0];
  corners.forEach((p, i) => { const q = corners[(i + 1) % corners.length]; lengths.push(lengths[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const total = lengths[corners.length], count = Math.max(8, Math.round(total / STEP)), points = new Float32Array(count * 3);
  for (let i = 0, k = 0; i < count; i++) {
    const s = i / count * total;
    while (lengths[k + 1] < s) k++;
    const t = (s - lengths[k]) / (lengths[k + 1] - lengths[k] || 1), p = corners[k], q = corners[(k + 1) % corners.length];
    points.set([p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t, p[1] + (q[1] - p[1]) * t], i * 3);
  }
  return { points, length: total };
}

/** Sets everyone walking on clear ground beside the road. Runs last, so it can see every prop. */
export function addCrowd(group: THREE.Group, track: TrackDefinition, path: Parameters<typeof distanceToRoad>[0], groups: readonly WalkerGroup[], props: readonly THREE.Object3D[]) {
  const blocked = findObstacles(props, path, track.halfWidth + 12), count = Math.ceil(trackLength(track)), frames = Array.from({ length: count }, (_, i) => trackFrame(track, i / count));
  const clear = (x: number, z: number) => distanceToRoad(path, { x, z }) > track.halfWidth + KERB_GAP && !blocked(x, z);
  // Each track dresses its people differently.
  const wardrobe = [...track.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 50;
  /** Per-person values, and the attributes that hold them for whoever is in view. */
  type Mover = {
    loop?: ReturnType<typeof makeLoop>; x: number; y: number; z: number; turn: number; scale: number; start: number; speed: number;
    /** Last known place. */
    at: { x: number; z: number };
    /** Stepping aside: how far from their usual place, how long until they go back, how much they have turned, and how hurried they are (0 to 1). */
    shift: { x: number; z: number }; wary: number; twist: number; hurry: number;
  };
  const calm = (spot: Point) => ({ at: { x: spot.x, z: spot.z }, shift: { x: 0, z: 0 }, wary: 0, twist: 0, hurry: 0 });
  type Look = { all: Float32Array; size: number; shown: THREE.InstancedBufferAttribute };
  const movers: { looks: Look[]; inView: number[]; meshes: { mesh: THREE.InstancedMesh; turn: number }[]; walkers: Mover[]; swing: number; steps: boolean; room: number }[] = [];

  function alongKerb(spot: Walker, lane: number, reach: number, least: number) {
    let near = 0, best = Infinity;
    frames.forEach((p, i) => { const d = Math.hypot(p.x - spot.x, p.z - spot.z); if (d < best) { best = d; near = i; } });
    const p = frames[near], offset = (spot.x - p.x) * p.nx + (spot.z - p.z) * p.nz, side = Math.sign(offset);
    let longest: { x: number; z: number }[] = [];
    // Someone whose way is blocked tries a little nearer to the kerb, or farther from it.
    for (const shift of [0, .6, -.6, 1.2, -1.2]) {
      const place = (i: number, extra = 0) => { const f = frames[(i % count + count) % count], d = offset + side * shift + extra; return { x: f.x + f.nx * d, z: f.z + f.nz * d }; };
      const fits = (i: number) => [-lane, 0, lane].every(extra => { const s = place(i, extra); return clear(s.x, s.z); });
      if (!fits(near)) continue;
      let from = near, to = near;
      while (near - from < reach && fits(from - 1)) from--;
      while (to - near < reach && fits(to + 1)) to++;
      if (to - from > longest.length) longest = Array.from({ length: to - from + 1 }, (_, i) => place(from + i));
      if (longest.length > Math.max(14, least)) break;
    }
    return longest.length >= least ? longest : undefined;
  }

  const color = new THREE.Color();
  groups.forEach(({ figures, spots, speed, swing, cycle, lane = .35, reach = 24, least = 5, room = 1.95, tops, bottoms }, n) => {
    const walkers = spots.flatMap((spot, i) => {
      if (!speed) return [{ x: spot.x, y: spot.y ?? .2, z: spot.z, turn: spot.turn ?? 0, scale: spot.scale ?? 1, start: 0, speed: 0, ...calm(spot) }];
      const line = spot.route ?? alongKerb(spot, lane, reach, least);
      // A post or cart may leave nowhere to go; those people simply are not there.
      if (!line) return [];
      const loop = makeLoop(line, lane, spot.y);
      return [{ loop, x: spot.x, y: spot.y ?? .2, z: spot.z, turn: 0, scale: spot.scale ?? 1, start: spot.behind === undefined ? roll(i, n + 1) * loop.length : -spot.behind, speed: speed * (spot.behind === undefined ? .88 + roll(i, n + 2) * .24 : 1), ...calm(spot) }];
    });
    if (!walkers.length) { for (const { geometry, material } of figures) { geometry.dispose(); material.dispose(); } return; }
    const pace = new Float32Array(walkers.length * 4), top = new Float32Array(walkers.length * 3).fill(-1), bottom = new Float32Array(walkers.length * 3).fill(-1);
    walkers.forEach((w, i) => {
      pace.set([swing ? w.speed / (cycle * w.scale) * Math.PI * 2 : 1.1 + roll(i, n + 7) * .5, roll(i, n + 3) * Math.PI * 2, swing, .72 + roll(i, n + 4) * .42], i * 4);
      if (tops) color.set(tops[Math.floor(roll(i, n + 5 + wardrobe) * tops.length)]).toArray(top, i * 3);
      if (bottoms) color.set(bottoms[Math.floor(roll(i, n + 6 + wardrobe) * bottoms.length)]).toArray(bottom, i * 3);
    });
    const look = (all: Float32Array, size: number): Look => ({ all, size, shown: new THREE.InstancedBufferAttribute(all.slice(), size) });
    const looks = [look(pace, 4), look(top, 3), look(bottom, 3)];
    const meshes = figures.map(({ geometry, material, turn = 0, tints }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, walkers.length);
      if (geometry.getAttribute('gait')) {
        geometry.setAttribute('pace', looks[0].shown);
        geometry.setAttribute('dyeTop', looks[1].shown);
        geometry.setAttribute('dyeBottom', looks[2].shown);
        mesh.customDepthMaterial = addStride(mesh);
      }
      if (tints) {
        const paint = new Float32Array(walkers.length * 3);
        walkers.forEach((_, i) => color.set(tints[Math.floor(roll(i, n + 8) * tints.length)]).toArray(paint, i * 3));
        looks.push(look(paint, 3));
        mesh.instanceColor = looks[looks.length - 1].shown;
      }
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = 'walkers';
      group.add(mesh);
      return { mesh, turn };
    });
    movers.push({ looks, inView: walkers.map((_, i) => i), meshes, walkers, swing, steps: swing > 0 || !speed, room });
  });

  type Crew = typeof movers[number];
  function stand(w: Crew['walkers'][number], i: number, x: number, y: number, z: number, turn: number, meshes: Crew['meshes']) {
    for (const { mesh, turn: extra } of meshes) {
      const c = Math.cos(turn + extra) * w.scale, s = Math.sin(turn + extra) * w.scale, m = mesh.instanceMatrix.array, o = i * 16;
      m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = w.scale; m[o + 6] = 0; m[o + 7] = 0;
      m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    }
  }
  let time = 0;
  /** Where someone is on their loop along one axis (x, y, z), `lead` metres farther on. */
  function at(w: Crew['walkers'][number], axis: number, lead = 0) {
    if (!w.loop) return [w.x, w.y, w.z][axis];
    const { points, length } = w.loop, n = points.length / 3, s = (((w.start + time * w.speed + lead) / length % 1) + 1) % 1 * n, k = Math.floor(s) % n, a = points[k * 3 + axis];
    return a + (points[(k + 1) % n * 3 + axis] - a) * (s - Math.floor(s));
  }
  const open = (x: number, z: number) => distanceToRoad(path, { x, z }) > track.halfWidth + .5;
  /** Karts as they are now, with the velocity (and `bend`, how fast it is turning) they have shown lately. */
  let karts: { x: number; z: number; vx: number; vz: number; speed: number; bend: number }[] = [];
  function watch(places: readonly Point[], dt: number) {
    karts = places.map(({ x, z }, i) => {
      const last = karts.length === places.length ? karts[i] : undefined, vx = last ? (x - last.x) / dt : 0, vz = last ? (z - last.z) / dt : 0, speed = Math.hypot(vx, vz);
      // Nothing drives this fast: the kart was put back on the road.
      if (speed > 60) return { x, z, vx: 0, vz: 0, speed: 0, bend: 0 };
      const steering = last && last.speed > 1 && speed > 1 ? angle(Math.atan2(vz, vx) - Math.atan2(last.vz, last.vx)) / dt : 0;
      return { x, z, vx, vz, speed, bend: THREE.MathUtils.damp(last?.bend ?? 0, steering, 10, dt) };
    });
  }
  /** Moves someone clear of any kart that is about to reach them. Their usual place is (x, z). */
  function dodge(w: Mover, x: number, z: number, room: number, dt: number) {
    let goalX = 0, goalZ = 0, threat = false;
    const px = x + w.shift.x, pz = z + w.shift.z, stray = (w.shift.x || w.shift.z) && !open(px, pz);
    for (const kart of karts) {
      const dx = px - kart.x, dz = pz - kart.z, away = Math.hypot(dx, dz);
      if (away > 40) continue;
      let nx = away > .01 ? dx / away : 1, nz = away > .01 ? dz / away : 0, clearance = away;
      if (kart.speed > 1) {
        // Its path is an arc while it steers, so a kart keeping to a bend alarms nobody on the outside.
        nx = -kart.vz / kart.speed; nz = kart.vx / kart.speed; clearance = dx * nx + dz * nz;
        let along = (dx * kart.vx + dz * kart.vz) / kart.speed;
        if (Math.abs(kart.bend) > .03) {
          const way = Math.sign(kart.bend), radius = Math.max(4, kart.speed / Math.abs(kart.bend)), cx = dx - nx * way * radius, cz = dz - nz * way * radius, out = Math.hypot(cx, cz) || 1;
          along = angle(Math.atan2(cz, cx) - Math.atan2(-nz * way, -nx * way)) * way * radius;
          nx = -way * cx / out; nz = -way * cz / out; clearance = way * (radius - out);
        }
        if (along < -room || along > room + (kart.speed + w.speed) * WARNING) continue;
        // To whichever side of its path they already are.
        if (clearance < 0) { nx = -nx; nz = -nz; clearance = -clearance; }
      }
      if (clearance > room + .4) continue;
      w.wary = SETTLE;
      if (clearance >= room) continue;
      threat = true;
      // Never into the road: beside the kerb they draw in as the kart brushes past, or else cross to its other side.
      // In a tight spot they squeeze past a prop rather than stay in front of the kart.
      const tight = room - .5, sides = [[nx, nz, room - clearance], [nx, nz, Math.max(0, tight - clearance)], [-nx, -nz, room + clearance], [-nx, -nz, tight + clearance]].filter(([sx, sz, by]) => open(px + sx * by, pz + sz * by));
      const [sx, sz, by] = sides.find(([sx, sz, by]) => !blocked(px + sx * by, pz + sz * by)) ?? sides[0] ?? [0, 0, 0];
      goalX += sx * by; goalZ += sz * by;
    }
    let mx = 0, mz = 0;
    if (stray) {
      // Their usual way has turned while they stood aside, so the road is now under them.
      const far = Math.hypot(w.shift.x, w.shift.z), step = Math.min(far, DODGE * dt);
      mx = -w.shift.x / far * step; mz = -w.shift.z / far * step;
    } else if (threat) {
      const far = Math.hypot(goalX, goalZ), step = Math.min(far, DODGE * dt);
      if (far) { mx = goalX / far * step; mz = goalZ / far * step; }
      if (!open(px + mx, pz + mz)) mx = mz = 0;
    } else if ((w.wary -= dt) <= 0) {
      w.wary = 0;
      const far = Math.hypot(w.shift.x, w.shift.z), step = Math.min(far, RETURN * dt);
      if (far) { mx = -w.shift.x / far * step; mz = -w.shift.z / far * step; }
    }
    w.shift.x += mx; w.shift.z += mz;
    return { vx: mx / dt, vz: mz / dt };
  }
  const ahead = new THREE.Vector3();
  /** `places` are the karts to look out for. Without a camera, everyone is placed. Otherwise those out of sight are left out, unless near enough to cast a shadow into view. */
  function update(dt: number, camera?: THREE.Camera, places: readonly Point[] = []) {
    time += dt;
    if (dt > 0) watch(places, dt);
    camera?.getWorldDirection(ahead);
    for (const mover of movers) {
      const { looks, inView, meshes, walkers } = mover;
      let shown = 0, changed = false;
      walkers.forEach((w, who) => {
        if (camera) {
          // Judged by where they were a frame ago.
          const dx = w.at.x - camera.position.x, dz = w.at.z - camera.position.z, away = Math.hypot(dx, dz);
          if (away > SEEN || away > NEARBY && dx * ahead.x + dz * ahead.z < away * .45) { w.at.x = at(w, 0); w.at.z = at(w, 2); w.shift.x = w.shift.z = w.wary = w.twist = w.hurry = 0; return; }
        }
        const i = shown++;
        if (inView[i] !== who) { inView[i] = who; changed = true; }
        const x = at(w, 0), y = at(w, 1), z = at(w, 2);
        // Looking a short way ahead and behind turns the body smoothly through corners.
        const turn = w.loop ? Math.atan2(at(w, 2, .35) - at(w, 2, -.35), at(w, 0, -.35) - at(w, 0, .35)) : w.turn;
        // Nobody on a raised walkway is in danger.
        if (dt > 0 && y < 2 && (karts.length || w.wary || w.shift.x || w.shift.z)) {
          const { vx, vz } = dodge(w, x, z, mover.room, dt), pace = Math.hypot(vx, vz);
          // They face the way they are really going, then turn back.
          const facing = pace > .1 ? angle(Math.atan2(vz + Math.sin(turn) * w.speed, -vx + Math.cos(turn) * w.speed) - turn) : 0;
          w.twist = angle(w.twist + angle(facing - w.twist) * (1 - Math.exp(-9 * dt)));
          const hurry = THREE.MathUtils.damp(w.hurry, Math.min(1, pace / 3), 10, dt);
          w.hurry = hurry < .01 ? 0 : hurry;
          if (mover.steps && (hurry > 0 || w.hurry)) {
            // Longer, quicker strides, kept just short of the shader's running pose.
            const steps = looks[0].all, limit = Math.max(mover.swing, Math.min(.58, mover.swing + .4));
            steps[who * 4 + 1] = (steps[who * 4 + 1] + w.hurry * 7 * dt) % (Math.PI * 2);
            steps[who * 4 + 2] = mover.swing + (limit - mover.swing) * w.hurry;
            changed = true;
          }
        }
        w.at.x = x + w.shift.x; w.at.z = z + w.shift.z;
        stand(w, i, w.at.x, y, w.at.z, turn + w.twist, meshes);
      });
      if (changed) for (const { all, size, shown: attribute } of looks) {
        for (let i = 0; i < shown; i++) for (let k = 0; k < size; k++) attribute.array[i * size + k] = all[inView[i] * size + k];
        attribute.needsUpdate = true;
      }
      for (const { mesh } of meshes) { mesh.count = shown; mesh.instanceMatrix.needsUpdate = true; }
    }
  }
  update(0);
  for (const { meshes } of movers) for (const { mesh } of meshes) { mesh.computeBoundingSphere(); mesh.boundingSphere!.radius += 60; }
  return update;
}
