import * as THREE from 'three';
import { CAR_CONFIG, trackCenterline, trackLength, type TrackDefinition } from '@mochi-drift/shared';
import { createMochiKart } from './kart-model';

export function createNpcRacers(track: TrackDefinition, random = Math.random) {
  const group = new THREE.Group();
  const path = trackCenterline(track, Math.max(384, Math.ceil(trackLength(track) / 1.5)));
  const lengths = [0];
  for (let i = 0; i < path.length; i++) lengths.push(lengths[i] + Math.hypot(path[(i + 1) % path.length].x - path[i].x, path[(i + 1) % path.length].z - path[i].z));
  const total = lengths[path.length];
  let elapsed = 0;
  const definitions = [
    { id: 'turtle', name: 'คุณเต่า', detail: 'ง่าย', color: '#89b477', trim: '#507c51', animal: 'turtle' as const },
    { id: 'fox', name: 'คุณจิ้งจอก', detail: 'กลาง', color: '#e9a363', trim: '#ac6548', animal: 'cat' as const },
    { id: 'rabbit', name: 'คุณกระต่าย', detail: 'ยาก', color: '#d9c9ed', trim: '#987bac', animal: 'bunny' as const },
  ];
  // Each racer draws one of three paces for this race. Bands do not overlap,
  // so the original turtle < fox < rabbit difficulty ordering remains clear.
  const paceBands = [[.70, .75, .80], [.82, .86, .90], [.92, .96, 1]] as const;
  const racers = definitions.map((definition, i) => {
    const model = createMochiKart(definition);
    group.add(model.root);
    const paceLevel = Math.min(2, Math.max(0, Math.floor(random() * 3)));
    return { model, definition, paceLevel, pace: paceBands[i][paceLevel], distance: -4 - i * 4, lane: (i - 1) * 2.5, target: (i - 1) * 2.5, timer: 1 + i, speed: 0, slowTime: 0, finished: false, finishTime: Infinity, heading: 0, steer: 0, offset: new THREE.Vector3(), impulse: new THREE.Vector3() };
  });
  function position(racer: typeof racers[number]) {
    const d = ((racer.distance % total) + total) % total;
    let index = 0;
    while (index < path.length - 1 && lengths[index + 1] < d) index++;
    const a = path[index], b = path[(index + 1) % path.length];
    const t = (d - lengths[index]) / (lengths[index + 1] - lengths[index]);
    // Blend the direction too, or karts away from the centre jerk through tight bends.
    const nx = THREE.MathUtils.lerp(a.nx, b.nx, t), nz = THREE.MathUtils.lerp(a.nz, b.nz, t), width = Math.hypot(nx, nz);
    racer.model.root.position.set(THREE.MathUtils.lerp(a.x, b.x, t) + nx / width * racer.lane, .19, THREE.MathUtils.lerp(a.z, b.z, t) + nz / width * racer.lane);
    racer.model.root.rotation.y = Math.atan2(nz, -nx);
    racer.model.root.position.add(racer.offset);
  }
  racers.forEach(position);
  for (const racer of racers) racer.heading = racer.model.root.rotation.y;
  return {
    group,
    bodies: racers.map(r => ({ root: r.model.root, impulse: r.impulse })),
    /** Once per drawn frame, in every phase of a race: drivers keep looking about on the grid and after the flag. */
    animate(dt: number, moving: boolean) {
      if (dt <= 0) return;
      for (const racer of racers) {
        const heading = racer.model.root.rotation.y, change = Math.atan2(Math.sin(heading - racer.heading), Math.cos(heading - racer.heading));
        racer.heading = heading;
        racer.steer = THREE.MathUtils.damp(racer.steer, THREE.MathUtils.clamp(change / dt * .8, -1, 1), 8, dt);
        racer.model.update(dt, moving && !racer.finished ? racer.speed : 0, racer.steer);
      }
    },
    update(dt: number, difficulty: number) {
      elapsed += dt;
      for (const racer of racers) {
        racer.slowTime = Math.max(0, racer.slowTime - dt);
        racer.offset.addScaledVector(racer.impulse, dt);
        racer.impulse.multiplyScalar(Math.exp(-4 * dt));
        racer.offset.multiplyScalar(Math.exp(-1.4 * dt));
        if (racer.finished) { position(racer); continue; }
        racer.timer -= dt;
        if (racer.timer <= 0) {
          racer.target = (random() * 2 - 1) * (track.halfWidth - 2);
          racer.timer = 2 + random() * 3;
        }
        racer.lane = THREE.MathUtils.damp(racer.lane, racer.target, .7, dt);
        const targetSpeed = CAR_CONFIG.topSpeed * Math.min(1, racer.pace * (1 + (difficulty - 1) * .25)) * (racer.slowTime > 0 ? .42 : 1);
        racer.speed = Math.min(targetSpeed, racer.speed + CAR_CONFIG.acceleration * dt);
        racer.distance = Math.min(total * track.laps, racer.distance + racer.speed * dt);
        racer.finished = racer.distance >= total * track.laps;
        if (racer.finished) racer.finishTime = elapsed;
        position(racer);
      }
    },
    /** Plays the rest of the race out at once, so final times are known without waiting. */
    finishNow(difficulty: number) { for (let i = 0; i < 20000 && racers.some(r => !r.finished); i++) this.update(1 / 30, difficulty); },
    standings() { return racers.map(r => `${r.definition.name} (สปีด ${r.paceLevel + 1}/3): ${r.finished ? 'เข้าเส้นชัย' : `รอบ ${Math.max(1, Math.floor(r.distance / total) + 1)}/${track.laps}`}`).join(' · '); },
    paceLevels() { return racers.map(r => ({ name: r.definition.name, level: r.paceLevel + 1, topSpeedKmh: Math.round(CAR_CONFIG.topSpeed * r.pace * 3.6) })); },
    finishedCount() { return racers.filter(r => r.finished).length; },
    finishers() { return racers.filter(r => r.finished).map(r => ({ id: r.definition.id, name: r.definition.name, time: r.finishTime, icon: r.definition.id === 'turtle' ? '🐢' : r.definition.id === 'fox' ? '🦊' : '🐇' })); },
    hitByRock(position: THREE.Vector3) {
      const racer = racers.find(candidate => !candidate.finished && Math.hypot(candidate.model.root.position.x - position.x, candidate.model.root.position.z - position.z) < 1.9);
      if (!racer) return undefined;
      racer.slowTime = 2.25;
      racer.speed *= .32;
      return racer.definition.name;
    },
    dispose() { racers.forEach(r => r.model.dispose()); group.removeFromParent(); },
  };
}
