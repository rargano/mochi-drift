import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '@mochi-drift/shared';
import { buildStats } from '../src/stats-report.ts';

test('report includes every track, separates modes, and ignores unrelated records', () => {
  const records = [
    { name: 'Mochi', track: 'sweetway-practice', mode: 'solo-balanced-straights-v2', time: 40, place: 1, score: 100 },
    { name: 'Mint', track: 'sweetway-practice', mode: 'npc-1-x2-balanced-straights-v2', time: 50, place: 2, score: 70 },
    { name: 'Mochi', track: 'mint-garden', mode: 'solo-balanced-straights-v2', time: 60, place: 1, score: 100 },
    { name: 'Other', track: 'unknown', mode: 'solo-balanced-straights-v2', time: 10, place: 1, score: 100 },
    { name: 'Online', track: 'sweetway-practice', mode: 'online-v1', time: 30, place: 1, score: 100 },
  ];
  const all = buildStats(records, 'all');
  assert.equal(all.rows.length, TRACKS.length);
  assert.equal(all.total, 3);
  assert.equal(all.players, 2);
  assert.deepEqual({ solo: all.rows[0].solo, npc: all.rows[0].npc, best: all.rows[0].best, average: all.rows[0].averageScore },
    { solo: 1, npc: 1, best: 40, average: 85 });
  assert.equal(all.rows[4].count, 0);
  assert.equal(all.rows[4].best, null);
  const npc = buildStats(records, 'npc');
  assert.equal(npc.total, 1);
  assert.equal(npc.rows[0].best, 50);
  assert.equal(npc.rows[1].count, 0);
});
