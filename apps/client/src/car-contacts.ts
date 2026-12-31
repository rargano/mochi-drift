import * as THREE from 'three';
export type CarBody = { root: THREE.Object3D; impulse: THREE.Vector3 };
export function createCarContacts() {
  const cooldown = new Map<string, number>();
  return {
    reset() { cooldown.clear(); },
    update(dt: number, bodies: CarBody[]) {
      for (const [key, time] of cooldown) { if (time <= dt) cooldown.delete(key); else cooldown.set(key, time - dt); }
      let playerHit = false;
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j], key = `${i}:${j}`;
        const normal = a.root.position.clone().sub(b.root.position); normal.y = 0;
        if (normal.lengthSq() > 2.25 * 2.25 || cooldown.has(key)) continue;
        if (normal.lengthSq() < .0001) normal.set(1, 0, 0); else normal.normalize();
        a.impulse.addScaledVector(normal, 7);
        b.impulse.addScaledVector(normal, -7);
        a.impulse.clampLength(0, 11); b.impulse.clampLength(0, 11);
        cooldown.set(key, .65);
        if (i === 0) playerHit = true;
      }
      return playerHit;
    },
  };
}
