import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TRACKS, distanceToRoad, trackCenterline } from '@mochi-drift/shared';
import { createTrackView } from '../src/track-view.ts';
import { createRoadDistanceField } from '../src/shore-surface.ts';
import { terrainHeight } from '../src/ground-surface.ts';
import { CHARACTERS, createMochiKart } from '../src/kart-model.ts';
import { skyLookFor } from '../src/track-sky.ts';

const beach = TRACKS.find(track => track.environment === 'pattaya');

test('beach distance field matches the real road position', () => {
  const field = createRoadDistanceField(beach);
  const { data, width } = field.image;
  const path = trackCenterline(beach);
  for (const [column, row] of [[96, 96], [40, 96], [96, 30], [150, 120]]) {
    const at = index => ((index + .5) / width - .5) * 240;
    const stored = THREE.DataUtils.fromHalfFloat(data[row * width + column]);
    assert.ok(Math.abs(stored - distanceToRoad(path, { x: at(column), z: at(row) })) < .2);
  }
  field.dispose();
});

test('leaving a track releases every geometry and material it made', () => {
  for (const track of TRACKS) {
    const view = createTrackView(track), owned = new Set();
    let released = 0;
    view.group.traverse(object => { if (object instanceof THREE.Mesh) { owned.add(object.geometry); owned.add(object.material); } });
    for (const item of owned) item.addEventListener('dispose', () => released++);
    view.update(.1);
    view.dispose();
    assert.equal(released, owned.size, track.id);
  }
});

test('every track has a sky, and its props stay off the road', () => {
  const matrix = new THREE.Matrix4(), spot = new THREE.Vector3();
  for (const track of TRACKS) {
    assert.ok(skyLookFor(track).sunIntensity > 0);
    const view = createTrackView(track), path = trackCenterline(track);
    let props = 0;
    view.group.traverse(object => {
      if (!(object instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);
        spot.setFromMatrixPosition(matrix);
        assert.ok(Number.isFinite(spot.x + spot.y + spot.z));
        // Centre-line dashes are the only instances allowed on the driving surface.
        if (object.name === 'centre dashes') continue;
        // Lanterns may hang over the road, above the 7.6 m chase camera.
        if (spot.y > 8) continue;
        assert.ok(distanceToRoad(path, spot) > track.halfWidth, `${track.id} prop on road`);
        props++;
      }
    });
    assert.ok(props > 50, `${track.id} has roadside props`);
    view.dispose();
  }
});

test('hills never rise where a kart can drive before it is reset', () => {
  for (const track of TRACKS) for (let x = -80; x <= 80; x += 7) for (let z = -80; z <= 80; z += 7) {
    assert.ok(terrainHeight(track, track.halfWidth + 14, x, z) === 0);
    assert.ok(terrainHeight(track, track.halfWidth + 16, x, z) < .6);
  }
});

test('karts merge into few draw calls and release every resource', () => {
  globalThis.matchMedia = () => ({ matches: false });
  for (const character of CHARACTERS) {
    const kart = createMochiKart(character), owned = new Set();
    let meshes = 0, released = 0;
    kart.root.traverse(object => { if (object instanceof THREE.Mesh) { meshes++; owned.add(object.geometry); owned.add(object.material); } });
    assert.ok(meshes < 68, `${character.id} uses ${meshes} meshes`);
    for (const item of owned) item.addEventListener('dispose', () => released++);
    kart.update(.016, 20, .5);
    kart.dispose();
    assert.equal(released, owned.size);
  }
});
