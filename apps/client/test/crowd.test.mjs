import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TRACKS, distanceToRoad, trackCenterline, trackFrame, trackLength } from '@mochi-drift/shared';
import { createTrackView } from '../src/track-view.ts';
import { findObstacles, makeLoop } from '../src/crowd.ts';

const places = view => {
  const matrix = new THREE.Matrix4(), found = [];
  view.group.traverse(object => { if (object.name === 'walkers') for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, matrix); found.push(new THREE.Vector3().setFromMatrixPosition(matrix)); } });
  return found;
};

test('people walk on every track, and never step onto the road', () => {
  for (const track of TRACKS) {
    const view = createTrackView(track), path = trackCenterline(track), before = places(view);
    let moved = 0;
    for (let second = 0; second < 40; second++) {
      for (let i = 0; i < 4; i++) view.update(.25);
      for (const [i, p] of places(view).entries()) {
        assert.ok(Number.isFinite(p.x + p.y + p.z));
        assert.ok(p.y > 5 || distanceToRoad(path, p) > track.halfWidth + .3, `${track.id}: walker ${i} on the road`);
        if (second === 1 && p.distanceTo(before[i]) > 1) moved++;
      }
    }
    assert.ok(moved > 15, `${track.id}: only ${moved} of ${before.length} people walk`);
    view.dispose();
  }
});
test('a loop goes out and comes back without jumps', () => {
  const { points, length } = makeLoop([{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 10, z: 0 }], .4), n = points.length / 3;
  assert.ok(length > 20 && length < 24);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; assert.ok(Math.hypot(points[j * 3] - points[i * 3], points[j * 3 + 2] - points[i * 3 + 2]) < .6); }
});
test('only things at body height are in the way', () => {
  const path = [{ x: -50, z: 0 }, { x: 50, z: 0 }], post = new THREE.Mesh(new THREE.BoxGeometry(.3, 4, .3)), roof = new THREE.Mesh(new THREE.BoxGeometry(4, .3, 4)), mat = new THREE.Mesh(new THREE.BoxGeometry(3, .2, 3));
  post.position.set(0, 2, 5); roof.position.set(10, 6, 5); mat.position.set(20, .1, 5);
  const blocked = findObstacles([post, roof, mat], path, 20);
  assert.equal(blocked(0, 5), true); assert.equal(blocked(2, 5), false); assert.equal(blocked(10, 5), false); assert.equal(blocked(20, 5), false);
});
test('people out of sight are not drawn, and those in view keep their own clothes', () => {
  const track = TRACKS.find(t => t.environment === 'bangkok'), view = createTrackView(track), camera = new THREE.PerspectiveCamera();
  const drawn = () => { let n = 0; view.group.traverse(o => { if (o.name === 'walkers') n += o.count; }); return n; };
  const dressed = () => { const found = new Map(), m = new THREE.Matrix4(); view.group.traverse(o => { if (o.name !== 'walkers') return; const { dyeTop, pace } = o.geometry.attributes; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); found.set(`${m.elements[12].toFixed(3)},${m.elements[14].toFixed(3)}`, `${dyeTop.getX(i)},${dyeTop.getY(i)},${pace.getY(i)}`); } }); return found; };
  const everyone = drawn(), clothes = dressed();
  const p = track.checkpoints[0]; camera.position.set(p.x, 6, p.z); camera.lookAt(0, 1, 0); camera.updateMatrixWorld();
  view.update(0, camera);
  assert.ok(drawn() > 0 && drawn() < everyone * .85, `${drawn()} of ${everyone}`);
  for (const [place, look] of dressed()) assert.equal(look, clothes.get(place));
  view.update(0);
  assert.equal(drawn(), everyone);
  view.dispose();
});
/** Drives beside the kerb of a track, where people walk, and counts those the kart touches. */
function driveBeside(track, dodging) {
  const view = createTrackView(track), path = trackCenterline(track), length = trackLength(track), groups = [], touched = new Set();
  view.group.traverse(object => { if (object.name === 'walkers') groups.push(object); });
  let onRoad = 0;
  for (let gone = 0; gone < Math.min(length, 260); gone += 14 / 60) {
    const p = trackFrame(track, gone / length), kart = { x: p.x + p.nx * (track.halfWidth + 2.4), z: p.z + p.nz * (track.halfWidth + 2.4) };
    view.update(1 / 60, undefined, dodging ? [kart] : []);
    groups.forEach((mesh, group) => { for (let i = 0; i < mesh.count; i++) {
      const [x, y, z] = [12, 13, 14].map(k => mesh.instanceMatrix.array[i * 16 + k]), away = Math.hypot(x - kart.x, z - kart.z);
      if (y > 2 || away > 12) continue;
      if (away < 1.25) touched.add(`${group}:${i}`);
      if (distanceToRoad(path, { x, z }) < track.halfWidth + .4) onRoad++;
    } });
  }
  view.dispose();
  return { touched: touched.size, onRoad };
}
test('people step out of the way of a kart on the pavement, but never into the road', () => {
  for (const environment of ['giza', 'benjakitti', 'bangkok']) {
    const track = TRACKS.find(t => t.environment === environment), before = driveBeside(track, false), after = driveBeside(track, true);
    assert.ok(before.touched >= 10, `${environment}: ${before.touched} people in the way`);
    assert.ok(after.touched <= before.touched * .2, `${environment}: ${after.touched} of ${before.touched} still hit`);
    assert.equal(after.onRoad, 0);
  }
});
test('someone who stepped aside goes back to where they were', () => {
  const track = TRACKS.find(t => t.environment === 'bangkok'), view = createTrackView(track), still = [];
  view.group.traverse(object => { if (object.name === 'walkers' && object.geometry.attributes.pace.getZ(0) === 0) still.push(object); });
  const place = () => new THREE.Vector3(still[0].instanceMatrix.array[12], 0, still[0].instanceMatrix.array[14]), home = place();
  for (let i = 0; i < 30; i++) view.update(1 / 60, undefined, [{ x: home.x + .5, z: home.z }]);
  assert.ok(Math.hypot(place().x - home.x - .5, place().z - home.z) > 1.4, 'clear of the kart');
  for (let i = 0; i < 300; i++) view.update(1 / 60, undefined, [{ x: 900, z: 900 }]);
  assert.ok(place().distanceTo(home) < .01);
  view.dispose();
});
