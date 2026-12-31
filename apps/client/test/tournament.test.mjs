import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '@mochi-drift/shared';
import { createNpcRacers } from '../src/npc-racers.ts';
import { PLAYER_ID, addRace, bestTournaments, createTournament, isComplete, racesDone, randomLineup, readTournaments, saveTournament } from '../src/tournament.ts';

globalThis.matchMedia ??= () => ({ matches: true });

const race = order => order.map((id, i) => ({ id, name: id, icon: '', time: 30 + i }));

test('points add up over the tracks and ties go to the lower total time', () => {
  const cup = createTournament(TRACKS.slice(0, 3));
  assert.equal(racesDone(cup), 0);
  addRace(cup, race([PLAYER_ID, 'fox', 'rabbit', 'turtle']));
  addRace(cup, race(['fox', PLAYER_ID, 'rabbit', 'turtle']));
  assert.equal(isComplete(cup), false);
  assert.deepEqual(cup.standings.map(s => s.points), [170, 170, 100, 50]);
  addRace(cup, race(['rabbit', PLAYER_ID, 'fox', 'turtle']));
  assert.ok(isComplete(cup));
  assert.deepEqual(cup.standings.map(s => [s.id, s.points]), [[PLAYER_ID, 240], ['fox', 220], ['rabbit', 200], ['turtle', 75]]);
  assert.deepEqual(cup.standings[0].places, [1, 2, 2]);
  addRace(cup, race(['turtle', 'fox', 'rabbit', PLAYER_ID]));
  assert.equal(cup.standings[0].points, 240, 'a finished tournament takes no more races');

  const tie = createTournament(TRACKS.slice(0, 2));
  addRace(tie, [{ id: 'a', name: 'a', icon: '', time: 10 }, { id: 'b', name: 'b', icon: '', time: 20 }]);
  addRace(tie, [{ id: 'b', name: 'b', icon: '', time: 10 }, { id: 'a', name: 'a', icon: '', time: 11 }]);
  assert.deepEqual(tie.standings.map(s => s.id), ['a', 'b']);
});

test('a player who shares a rival\'s name still gets separate points', () => {
  const cup = createTournament(TRACKS.slice(0, 1));
  addRace(cup, [{ id: PLAYER_ID, name: 'คุณเต่า', icon: '', time: 1 }, { id: 'turtle', name: 'คุณเต่า', icon: '', time: 2 }]);
  assert.equal(cup.standings.length, 2);
});

test('line-ups start with the chosen track and never repeat one', () => {
  for (const size of [1, 3, 5]) for (const first of TRACKS) for (const r of [0, .4, .99]) {
    const lineup = randomLineup(TRACKS, first, size, () => r);
    assert.equal(lineup[0], first);
    assert.equal(new Set(lineup).size, size);
  }
});

test('the rest of the field is timed at once and in a believable order', () => {
  for (const track of TRACKS) {
    const npc = createNpcRacers(track, () => .5);
    for (let i = 0; i < 60; i++) npc.update(1 / 60, 1);
    npc.finishNow(1);
    const times = Object.fromEntries(npc.finishers().map(f => [f.id, f.time]));
    assert.equal(npc.finishedCount(), 3);
    assert.ok(times.rabbit < times.fox && times.fox < times.turtle && Number.isFinite(times.turtle), track.id);
    npc.dispose();
  }
});

test('the tournament leaderboard keeps the best result per name and ignores damaged data', () => {
  let stored = null;
  globalThis.localStorage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const entry = { name: 'A', size: 3, difficulty: '1', points: 170, place: 2, time: 90 };
  assert.ok(saveTournament(entry)); assert.ok(saveTournament({ ...entry, points: 300, place: 1 }));
  assert.ok(saveTournament({ ...entry, name: 'B', points: 220 })); assert.ok(saveTournament({ ...entry, name: 'C', size: 5 , points: 200 }));
  assert.deepEqual(bestTournaments(readTournaments(), 3, '1').map(r => [r.name, r.points]), [['A', 300], ['B', 220]]);
  assert.equal(saveTournament({ ...entry, points: 301 }), false); assert.equal(saveTournament({ ...entry, size: 2 }), false);
  stored = '{broken'; assert.deepEqual(readTournaments(), []);
});
