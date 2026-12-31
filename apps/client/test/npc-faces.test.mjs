import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '@mochi-drift/shared';
import { createNpcRacers } from '../src/npc-racers.ts';

test('computer drivers look around on the grid, while racing and after the flag', () => {
  globalThis.matchMedia = () => ({ matches: false });
  const npc = createNpcRacers(TRACKS[0]), heads = [];
  npc.group.traverse(o => { if (o.type === 'Group' && Math.abs(o.position.y - 2.17) < .001) heads.push(o); });
  assert.equal(heads.length, 3);
  const swing = step => {
    const range = heads.map(() => [Infinity, -Infinity]);
    for (let i = 0; i < 900; i++) { step(); heads.forEach((h, k) => { range[k][0] = Math.min(range[k][0], h.rotation.y); range[k][1] = Math.max(range[k][1], h.rotation.y); }); }
    return Math.min(...range.map(([a, b]) => b - a));
  };
  assert.ok(swing(() => npc.animate(1 / 60, false)) > .25);
  assert.ok(swing(() => { npc.update(1 / 60, 1); npc.animate(1 / 60, true); }) > .25);
  npc.finishNow(1);
  assert.ok(swing(() => npc.animate(1 / 60, true)) > .25);
  npc.dispose();
});
