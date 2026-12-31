import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_CONFIG, TRACKS, trackCenterline, distanceToRoad, tunnelDistance, vergeAt, VERGE_WIDTH } from '@mochi-drift/shared';
import { followEdge, offRoadSpeed } from '../src/off-road.ts';

test('off the road a kart slows down but keeps driving, from a standstill or from full speed', () => {
  for (const fps of [30, 60, 144]) for (const start of [0, CAR_CONFIG.topSpeed]) {
    let speed = start;
    for (let i = 0; i < fps * 4; i++) speed = offRoadSpeed(Math.min(CAR_CONFIG.topSpeed, speed + CAR_CONFIG.acceleration / fps), 1 / fps);
    assert.ok(speed * 3.6 > 45 && speed * 3.6 < 55, `${fps} fps from ${start}: ${(speed * 3.6).toFixed(1)} km/h`);
  }
  assert.equal(offRoadSpeed(-4, 1 / 60), -4);
});

for (const track of TRACKS) test(`${track.id}: driving straight off either side slides along the edge and never stops`, () => {
  const road = trackCenterline(track), limit = track.halfWidth + VERGE_WIDTH;
  for (let start = 0; start < road.length; start += 12) for (const side of [-1, 1]) {
    const p = road[start];
    let position = { x: p.x, z: p.z }, heading = Math.atan2(-p.nx * side, -p.nz * side);
    for (let i = 0; i < 240; i++) {
      position = { x: position.x - Math.sin(heading) * 14 / 60, z: position.z - Math.cos(heading) * 14 / 60 };
      const edge = followEdge(road, position, heading, limit, 1 / 60);
      if (edge) { position = { x: edge.x, z: edge.z }; heading = edge.heading; }
      assert.ok(distanceToRoad(road, position) <= limit + 1e-6);
    }
    // Four seconds on, it must still be covering ground rather than pushing against the edge.
    const before = position;
    for (let i = 0; i < 60; i++) {
      position = { x: position.x - Math.sin(heading) * 14 / 60, z: position.z - Math.cos(heading) * 14 / 60 };
      const edge = followEdge(road, position, heading, limit, 1 / 60);
      if (edge) { position = { x: edge.x, z: edge.z }; heading = edge.heading; }
    }
    assert.ok(Math.hypot(position.x - before.x, position.z - before.z) > 6, `stuck at ${start} side ${side}`);
  }
});

test('a kart hugging the barrier is led into the tunnel without passing through its wall', () => {
  const track = TRACKS.find(t => t.tunnel), road = trackCenterline(track), steps = road.length;
  for (const side of [-1, 1]) {
    const first = Math.round((track.tunnel.from - .04) * steps), p = road[first];
    let position = { x: p.x + p.nx * side * 12.9, z: p.z + p.nz * side * 12.9 }, heading = p.heading, inside = 0, lap = 0;
    for (let i = 0; i < 900 && lap < track.tunnel.to + .03; i++) {
      const before = position;
      position = { x: position.x - Math.sin(heading) * 14 / 60, z: position.z - Math.cos(heading) * 14 / 60 };
      const edge = followEdge(road, position, heading, at => track.halfWidth + vergeAt(track, at), 1 / 60);
      if (edge) { position = { x: edge.x, z: edge.z }; heading = edge.heading; }
      assert.ok(Math.hypot(position.x - before.x, position.z - before.z) < .6, 'no sideways jump');
      let best = Infinity;
      road.forEach((q, k) => { const d = Math.hypot(q.x - position.x, q.z - position.z); if (d < best) { best = d; lap = k / steps; } });
      if (tunnelDistance(track, lap) === 0) { inside++; assert.ok(distanceToRoad(road, position) < track.halfWidth + 1.5); }
    }
    assert.ok(inside > 60, `side ${side} drove ${inside} frames inside`);
  }
});
