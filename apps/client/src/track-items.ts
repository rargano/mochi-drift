import * as THREE from 'three';
import { trackFrame, trackLength, type TrackDefinition } from '@mochi-drift/shared';

export function createTrackItems(track: TrackDefinition) {
  const group = new THREE.Group();
  const boostMaterial = new THREE.MeshStandardMaterial({ color: '#ffd35f', emissive: '#b87612', emissiveIntensity: .3 });
  const coneMaterial = new THREE.MeshStandardMaterial({ color: '#ed927d' });
  const white = new THREE.MeshStandardMaterial({ color: '#fff8df' });
  const pickupGeometry = new THREE.OctahedronGeometry(.7);
  const coneGeometry = new THREE.ConeGeometry(.7, 1.5, 12);
  const baseGeometry = new THREE.CylinderGeometry(.85, .85, .16, 12);
  const ringGeometry = new THREE.TorusGeometry(.38, .1, 6, 16);
  const rockGeometry = new THREE.DodecahedronGeometry(.62, 0);
  const rockSpotGeometry = new THREE.SphereGeometry(.18, 6, 4);
  const rockMaterial = new THREE.MeshStandardMaterial({ color: '#777984', roughness: .92, flatShading: true });
  const rockSpotMaterial = new THREE.MeshStandardMaterial({ color: '#b9bac1', roughness: 1, flatShading: true });
  const items: { mesh: THREE.Group; kind: 'boost' | 'obstacle' | 'rock'; cooldown: number }[] = [];
  const obstacleCount = track.id === 'sweetway-practice' ? 3 : track.id === 'mint-garden' ? 4 : 5;
  function add(kind: 'boost' | 'obstacle' | 'rock', t: number, offset: number) {
    const p = trackFrame(track, t);
    const mesh = new THREE.Group();
    mesh.position.set(p.x + p.nx * offset, 0, p.z + p.nz * offset);
    if (kind === 'boost') {
      const gem = new THREE.Mesh(pickupGeometry, boostMaterial);
      gem.position.y = 1.3;
      mesh.add(gem);
    } else if (kind === 'obstacle') {
      const cone = new THREE.Mesh(coneGeometry, coneMaterial);
      cone.position.y = .85;
      const base = new THREE.Mesh(baseGeometry, coneMaterial);
      base.position.y = .12;
      const ring = new THREE.Mesh(ringGeometry, white);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = .85;
      mesh.add(cone, base, ring);
    } else {
      const rock = new THREE.Mesh(rockGeometry, rockMaterial);
      rock.position.y = .86;
      rock.rotation.set(.2, .4, -.12);
      const spot = new THREE.Mesh(rockSpotGeometry, rockSpotMaterial);
      spot.scale.set(1.5, .45, .7);
      spot.position.set(.12, 1.13, .43);
      mesh.add(rock, spot);
    }
    mesh.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = true; });
    group.add(mesh);
    items.push({ mesh, kind, cooldown: 0 });
  }
  if (trackLength(track) > 500) {
    // Long roads: seven groups, each with the three kinds a third of a group apart.
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : -1;
      add('boost', (i + .3) / 7, -side * track.halfWidth * .3);
      add('obstacle', (i + .63) / 7, side * track.halfWidth * .35);
      if (i % 2 === 0) add('rock', (i + .92) / 7, side * track.halfWidth * .18);
    }
    return finish();
  }
  for (let i = 0; i < 4; i++) add('boost', .065 + i * .25, (i % 2 ? -1 : 1) * track.halfWidth * .3);
  for (let i = 0; i < obstacleCount; i++) add('obstacle', .18 + i * .16, (i % 2 ? 1 : -1) * track.halfWidth * .35);
  for (let i = 0; i < 3; i++) add('rock', .12 + i * .31, (i % 2 ? 1 : -1) * track.halfWidth * .18);
  return finish();

  function finish() {
    let elapsed = 0;
    return {
      group,
      reset() { for (const item of items) { item.cooldown = 0; item.mesh.visible = true; } },
      update(dt: number, before: { x: number; z: number }, after: { x: number; z: number }, canCollectRock = true) {
        elapsed += dt;
        let boosts = 0, hits = 0, rocks = 0;
        const dx = after.x - before.x, dz = after.z - before.z;
        const distanceSquared = dx * dx + dz * dz;
        for (const item of items) {
          item.cooldown = Math.max(0, item.cooldown - dt);
          if (item.kind === 'boost' || item.kind === 'rock') {
            item.mesh.visible = item.cooldown === 0;
            item.mesh.rotation.y = elapsed * (item.kind === 'boost' ? 1 : .7);
          }
          if (item.cooldown > 0 || distanceSquared === 0) continue;
          if (item.kind === 'rock' && !canCollectRock) continue;
          const p = item.mesh.position;
          const t = THREE.MathUtils.clamp(((p.x - before.x) * dx + (p.z - before.z) * dz) / distanceSquared, 0, 1);
          if (Math.hypot(before.x + t * dx - p.x, before.z + t * dz - p.z) > 1.65) continue;
          if (item.kind === 'boost') { boosts++; item.cooldown = 7; item.mesh.visible = false; }
          else if (item.kind === 'rock') { rocks++; item.cooldown = 9; item.mesh.visible = false; }
          else { hits++; item.cooldown = 1.5; }
        }
        return { boosts, hits, rocks };
      },
      dispose() {
        for (const geometry of [pickupGeometry, coneGeometry, baseGeometry, ringGeometry, rockGeometry, rockSpotGeometry]) geometry.dispose();
        for (const material of [boostMaterial, coneMaterial, white, rockMaterial, rockSpotMaterial]) material.dispose();
        group.removeFromParent();
      },
    };
  }
}
