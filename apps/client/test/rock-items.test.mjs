import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TRACKS } from '@mochi-drift/shared';
import { createTrackItems } from '../src/track-items.ts';
import { createRockProjectiles } from '../src/rock-projectiles.ts';
import { createNpcRacers } from '../src/npc-racers.ts';

globalThis.matchMedia ??= () => ({ matches: true });

test('rock pickup can be collected only when the kart has an empty slot', () => {
  const items = createTrackItems(TRACKS[0]);
  const rock = items.group.children.at(-1).position;
  const result = items.update(1 / 60, {x: rock.x - .5, z: rock.z}, {x: rock.x + .5, z: rock.z}, true);
  assert.equal(result.rocks, 1);
  items.dispose();

  const fullItems = createTrackItems(TRACKS[0]);
  const fullRock = fullItems.group.children.at(-1).position;
  const fullResult = fullItems.update(1 / 60, {x: fullRock.x - .5, z: fullRock.z}, {x: fullRock.x + .5, z: fullRock.z}, false);
  assert.equal(fullResult.rocks, 0);
  fullItems.dispose();
});

test('an incoming rock calls the player hit handler once', () => {
  const projectiles = createRockProjectiles();
  projectiles.throw(0, 2, 0, 'peer');
  let hits = 0;
  const player = new THREE.Vector3(0, .3, -2);
  for (let i = 0; i < 30; i++) projectiles.update(1 / 60, player, () => undefined, () => { hits++; });
  assert.equal(hits, 1);
  projectiles.dispose();
});

test('a thrown rock flies dead straight and level at high speed', () => {
  const projectiles = createRockProjectiles(), heading = .7, seen = [];
  projectiles.throw(3, -4, heading, 'local');
  for (let i = 0; i < 60; i++) projectiles.update(1 / 60, new THREE.Vector3(), p => { seen.push(p.clone()); return undefined; }, () => {});
  const first = seen[0], last = seen.at(-1), length = first.distanceTo(last);
  assert.ok(length > 55, `only flew ${length.toFixed(1)} m in a second`);
  for (const p of seen) {
    assert.equal(p.y, first.y);
    const side = (p.x - first.x) * Math.cos(heading) - (p.z - first.z) * Math.sin(heading);
    assert.ok(Math.abs(side) < 1e-6);
  }
  projectiles.dispose();
});

test('a rock hits a moving rival far ahead even on a slow computer, and only once', () => {
  for (const fps of [20, 60, 144]) {
    const track = TRACKS[0], npc = createNpcRacers(track, () => .5), projectiles = createRockProjectiles();
    // Let the field spread out, then fire from 10 m behind each kart in turn.
    for (let i = 0; i < 5 * 60; i++) npc.update(1 / 60, 1);
    for (const [i, body] of npc.bodies.entries()) {
      const heading = body.root.rotation.y, from = body.root.position;
      projectiles.throw(from.x + Math.sin(heading) * 10, from.z + Math.cos(heading) * 10, heading, 'local');
      let hits = 0;
      for (let frame = 0; frame < fps * 1.5; frame++) {
        npc.update(1 / fps, 1);
        projectiles.update(1 / fps, new THREE.Vector3(999, 0, 999), p => { const name = npc.hitByRock(p); if (name) hits++; return name; }, () => {});
      }
      assert.equal(hits, 1, `kart ${i} at ${fps} fps`);
    }
    npc.dispose(); projectiles.dispose();
  }
});
