import assert from 'node:assert/strict';
import test from 'node:test';
import { TUNNEL_APPROACH, TUNNEL_VERGE, tunnelDistance, vergeAt, isValidCharacterId, TRACKS, getTrack, trackFrame, trackLength, trackCenterline, distanceToRoad, VERGE_WIDTH, crossedCheckpoint, createRaceProgress, enterCheckpoint } from '../dist/index.js';

test('selection resolves each track and unknown ids fall back safely', () => {
  assert.equal(new Set(TRACKS.map(t => t.id)).size, 9);
  for (const track of TRACKS) assert.equal(getTrack(track.id), track);
  assert.equal(getTrack('missing'), TRACKS[0]);
});

test('selected track changes the playable road, not only its label', () => {
  const position = trackFrame(TRACKS[1], .25);
  assert.ok(distanceToRoad(trackCenterline(TRACKS[0]), position) > TRACKS[0].halfWidth);
  assert.ok(distanceToRoad(trackCenterline(TRACKS[1]), position) < .01);
  assert.notDeepEqual(trackFrame(TRACKS[1], .25), trackFrame(TRACKS[2], .25));
});

for (const track of TRACKS) {
  test(`${track.id}: forward circuit completes exactly three laps`, () => {
    let progress = createRaceProgress();
    let before = trackFrame(track, .0001);
    for (let step = 1; step <= 3 * 192; step++) {
      const after = trackFrame(track, step / 192 + .0001);
      if (crossedCheckpoint(track, progress.nextCheckpoint, before, after)) {
        progress = enterCheckpoint(progress, progress.nextCheckpoint, track);
      }
      if (step < 3 * 192) assert.equal(progress.finished, false);
      before = after;
    }
    assert.equal(progress.completedLaps, 3);
    assert.equal(progress.finished, true);
  });

  test(`${track.id}: backwards crossings and off-road cuts do not count`, () => {
    for (let i = 0; i < track.checkpoints.length; i++) {
      const gate = track.checkpoints[i];
      const before = { x: gate.x - gate.tx, z: gate.z - gate.tz };
      const after = { x: gate.x + gate.tx, z: gate.z + gate.tz };
      assert.equal(crossedCheckpoint(track, i, before, after), true);
      assert.equal(crossedCheckpoint(track, i, after, before), false);
      const offset = p => ({ x: p.x + gate.nx * (track.halfWidth + VERGE_WIDTH + 1), z: p.z + gate.nz * (track.halfWidth + VERGE_WIDTH + 1) });
      assert.equal(crossedCheckpoint(track, i, offset(before), offset(after)), false);
    }
  });

  test(`${track.id}: spawn and full centerline lie on the road`, () => {
    const points = trackCenterline(track);
    assert.ok(distanceToRoad(points, track.spawn) < .01);
    for (let i = 0; i < 192; i++) {
      const frame = trackFrame(track, (i + .5) / 192);
      assert.ok(distanceToRoad(points, frame) < .1);
      assert.ok(Math.abs(Math.hypot(frame.tx, frame.tz) - 1) < 1e-8);
    }
  });
}

test('restarting or changing track has fresh progress', () => {
  let progress = createRaceProgress();
  progress = enterCheckpoint(progress, 1, TRACKS[0]);
  assert.equal(progress.nextCheckpoint, 2);
  progress = createRaceProgress();
  assert.deepEqual(progress, { completedLaps: 0, nextCheckpoint: 1, finished: false });
});

test('the six long routes are winding, fit the world and keep neighbouring roads apart', () => {
  const long = TRACKS.filter(track => 'corners' in track.shape);
  assert.deepEqual(long.map(track => track.environment), ['chiangmai', 'campus', 'bangkok', 'korat', 'khaoyai', 'phahon']);
  for (const track of long) {
    const length = trackLength(track), line = trackCenterline(track);
    assert.ok(length > 700, `${track.id} is ${length} m`);
    assert.ok(track.shape.corners.length >= 14);
    // At 90 km/h the steering turns in about 14.5 m, so tighter bends only need a short lift.
    assert.ok(track.shape.corners.every(([, , radius]) => radius >= 12));
    assert.ok(track.checkpoints.length > 8);
    for (let i = 0; i < line.length; i++) {
      const next = line[(i + 1) % line.length], gap = Math.hypot(next.x - line[i].x, next.z - line[i].z);
      assert.ok(Math.abs(gap - length / line.length) < .1, 'no jump where the lap closes');
      assert.ok(Math.abs(line[i].x) < 105 && Math.abs(line[i].z) < 105);
      for (let j = i + 1; j < line.length; j++) {
        const along = Math.min(j - i, line.length - j + i) * length / line.length;
        if (along > 55) assert.ok(Math.hypot(line[j].x - line[i].x, line[j].z - line[i].z) > track.halfWidth * 2 + 10, `${track.id} roads too close`);
      }
    }
  }
});

for (const track of TRACKS) test(`${track.id}: a lap driven along either verge counts, and no gate reaches another stretch of road`, () => {
  const steps = 3000, at = (i, offset) => { const p = trackFrame(track, i / steps); return { x: p.x + p.nx * offset, z: p.z + p.nz * offset }; };
  const edge = track.halfWidth + VERGE_WIDTH - .5;
  for (const offset of [-edge, 0, edge]) {
    let progress = createRaceProgress();
    // From just before the line, then a full race.
    for (let i = -20; i < steps * track.laps + 20 && !progress.finished; i++)
      if (crossedCheckpoint(track, progress.nextCheckpoint, at(i, offset), at(i + 1, offset))) progress = enterCheckpoint(progress, progress.nextCheckpoint, track);
    assert.ok(progress.finished, `offset ${offset}`);
  }
  for (const [index] of track.checkpoints.entries()) for (const offset of [-track.halfWidth, 0, track.halfWidth]) {
    let crossings = 0;
    for (let i = 0; i < steps; i++) if (crossedCheckpoint(track, index, at(i + .5, offset), at(i + 1.5, offset))) crossings++;
    assert.equal(crossings, 1, `gate ${index} at offset ${offset}`);
  }
});

test('only the tunnel narrows the verge, and it does so gradually', () => {
  const track = getTrack('phanmai-major'), { from, to } = track.tunnel, length = trackLength(track);
  assert.ok((to - from) * length > 50 && from > .4 && to < .7, 'a long tunnel in the middle of the lap');
  assert.equal(vergeAt(track, (from + to) / 2), TUNNEL_VERGE);
  assert.equal(vergeAt(track, 0), VERGE_WIDTH);
  assert.ok(Math.abs(tunnelDistance(track, from - 10 / length) - 10) < 1e-6);
  for (let i = 0; i < 2000; i++) assert.ok(Math.abs(vergeAt(track, i / 2000) - vergeAt(track, (i + 1) / 2000)) <= VERGE_WIDTH / TUNNEL_APPROACH * length / 2000 + 1e-9);
  assert.equal(vergeAt(TRACKS[0], .3), VERGE_WIDTH);
});

test('all five drivers can join an online room', () => {
  for (const id of ['mochi', 'mint', 'cookie', 'cocoa', 'tangmae']) assert.ok(isValidCharacterId(id));
  assert.equal(isValidCharacterId('turtle'), false);
});
