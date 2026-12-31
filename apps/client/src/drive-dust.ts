import * as THREE from 'three';
import type { TrackDefinition } from '@mochi-drift/shared';

const COUNT = 72, LIFE = .9;
const GROUND: Record<TrackDefinition['environment'], string> = { giza: '#d8b98a', pattaya: '#dcc49a', benjakitti: '#a8a184', chiangmai: '#4a3f42', campus: '#b3ab90', bangkok: '#b39c86', korat: '#b9a184', khaoyai: '#b98a64', phahon: '#a89f90' };

/** Soft puffs thrown up by the wheels: dust beside the road, tyre smoke in a drift. One draw call. */
export function createDriveDust() {
  const positions = new Float32Array(COUNT * 3).fill(-50), colors = new Float32Array(COUNT * 4), grow = new Float32Array(COUNT);
  const puffs = Array.from({ length: COUNT }, () => ({ age: LIFE, vx: 0, vy: 0, vz: 0, strength: 0 }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  geometry.setAttribute('grow', new THREE.BufferAttribute(grow, 1));
  const material = new THREE.PointsMaterial({ size: 1, vertexColors: true, transparent: true, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float grow;').replace('gl_PointSize = size;', 'gl_PointSize = size * grow;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(.1, .5, length(gl_PointCoord - .5));');
  };
  const points = new THREE.Points(geometry, material), color = new THREE.Color();
  points.frustumCulled = false;
  let next = 0, waiting = 0;
  const hide = () => { for (const puff of puffs) puff.age = LIFE; positions.fill(-50); geometry.getAttribute('position').needsUpdate = true; };
  return {
    points,
    /** `amount` runs from 0 to 1 and sets how thick the trail is. */
    update(dt: number, kart: THREE.Object3D, speed: number, amount: number, track: TrackDefinition, offRoad: boolean) {
      waiting += dt * 46 * Math.min(1, amount);
      const sin = Math.sin(kart.rotation.y), cos = Math.cos(kart.rotation.y);
      for (; waiting >= 1; waiting--) {
        const i = next++ % COUNT, side = i % 2 ? 1 : -1, puff = puffs[i];
        positions.set([kart.position.x + cos * side * .95 + sin * 1.25, .35, kart.position.z - sin * side * .95 + cos * 1.25], i * 3);
        Object.assign(puff, { age: 0, strength: offRoad ? .5 : .34, vx: (Math.random() - .5) * 1.6 - sin * speed * .12, vy: .7 + Math.random() * 1.1, vz: (Math.random() - .5) * 1.6 - cos * speed * .12 });
        color.set(offRoad ? GROUND[track.environment] : track.environment === 'chiangmai' ? '#5a5d70' : '#d9dade').toArray(colors, i * 4);
      }
      let live = false;
      puffs.forEach((puff, i) => {
        if (puff.age >= LIFE) return;
        live = true;
        puff.age += dt;
        const t = Math.min(1, puff.age / LIFE);
        positions[i * 3] += puff.vx * dt; positions[i * 3 + 1] += puff.vy * dt * (1 - t); positions[i * 3 + 2] += puff.vz * dt;
        grow[i] = .7 + t * 2.1;
        colors[i * 4 + 3] = puff.strength * (1 - t) * Math.min(1, t * 8);
      });
      points.visible = live;
      if (live) for (const name of ['position', 'color', 'grow']) geometry.getAttribute(name).needsUpdate = true;
    },
    reset() { waiting = 0; hide(); },
    dispose() { geometry.dispose(); material.dispose(); points.removeFromParent(); },
  };
}
