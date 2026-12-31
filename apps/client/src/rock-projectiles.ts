import * as THREE from 'three';

type RockSource = 'local' | 'peer';
type Projectile = { mesh: THREE.Group; velocity: THREE.Vector3; life: number; source: RockSource };

/** Metres per second: well over twice a kart's top speed, so a rock always catches what it is aimed at. */
export const ROCK_SPEED = 62;
const ROCK_LIFE = 1.5, STEP = .8, PLAYER_HIT_RADIUS = 1.7, LAUNCH_GAP = 1.8;

/** Rocks fly dead straight and level from the kart's nose, with no drop and no bounce. */
export function createRockProjectiles() {
  const group = new THREE.Group();
  const geometry = new THREE.DodecahedronGeometry(.42, 0), trailGeometry = new THREE.ConeGeometry(.3, 5, 10, 1, true);
  trailGeometry.rotateX(Math.PI / 2).translate(0, 0, 2.6);
  const material = new THREE.MeshStandardMaterial({ color: '#6f7079', roughness: .95, flatShading: true });
  const trailMaterial = new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: .34, depthWrite: false });
  const projectiles: Projectile[] = [];

  function remove(projectile: Projectile) {
    projectile.mesh.removeFromParent();
    const index = projectiles.indexOf(projectile);
    if (index >= 0) projectiles.splice(index, 1);
  }

  return {
    group,
    throw(x: number, z: number, heading: number, source: RockSource) {
      const mesh = new THREE.Group(), rock = new THREE.Mesh(geometry, material);
      rock.castShadow = true;
      mesh.add(rock, new THREE.Mesh(trailGeometry, trailMaterial));
      const forward = new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading));
      mesh.position.set(x, .85, z).addScaledVector(forward, LAUNCH_GAP);
      mesh.rotation.y = heading;
      group.add(mesh);
      projectiles.push({ mesh, velocity: forward.multiplyScalar(ROCK_SPEED), life: ROCK_LIFE, source });
    },
    update(dt: number, playerPosition: THREE.Vector3, hitNpc: (position: THREE.Vector3) => string | undefined, hitPlayer: () => void) {
      for (const projectile of [...projectiles]) {
        const { mesh, velocity, source } = projectile;
        projectile.life -= dt;
        mesh.children[0].rotation.x -= dt * 16;
        // A rock covers metres per frame, so test along its whole path rather than only where it lands.
        const steps = Math.max(1, Math.ceil(ROCK_SPEED * dt / STEP));
        let hit = false;
        for (let i = 0; i < steps && !hit; i++) {
          mesh.position.addScaledVector(velocity, dt / steps);
          if (source === 'local') hit = Boolean(hitNpc(mesh.position));
          else if (Math.hypot(mesh.position.x - playerPosition.x, mesh.position.z - playerPosition.z) < PLAYER_HIT_RADIUS) { hit = true; hitPlayer(); }
        }
        if (hit || projectile.life <= 0) remove(projectile);
      }
    },
    reset() { for (const projectile of [...projectiles]) remove(projectile); },
    dispose() {
      for (const projectile of [...projectiles]) remove(projectile);
      for (const resource of [geometry, trailGeometry, material, trailMaterial]) resource.dispose();
      group.removeFromParent();
    },
  };
}
