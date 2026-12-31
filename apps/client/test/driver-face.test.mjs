import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/kart-model.ts';
import { createDriverFace } from '../src/driver-face.ts';

const seeded = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
for (const [speed, label] of [[0, 'standing'], [22, 'racing']]) test(`${label}, a driver looks both ways, blinks and winks`, () => {
  const { update } = createDriverFace(seeded(7));
  let left = 0, right = 0, blinks = 0, winks = 0, open = 0, last = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const face = update(1 / 60, speed, 0);
    assert.ok(Math.abs(face.turn) < .75 && face.lids.every(l => l >= 0 && l <= 1) && Math.abs(face.gazeX) <= 1);
    assert.ok(Math.abs(face.turn - last) < .1, 'the head never snaps');
    last = face.turn;
    left = Math.max(left, face.turn); right = Math.min(right, face.turn);
    if (Math.min(...face.lids) > .9) blinks++;
    if (Math.max(...face.lids) > .9 && Math.min(...face.lids) < .1) winks++;
    if (Math.max(...face.lids) < .1) open++;
  }
  assert.ok(left > .2 && right < -.2, `${left} ${right}`);
  assert.ok(blinks > 10 && winks > 10);
  assert.ok(open > 60 * 60 * .85, 'eyes are open most of the time');
});

test('the head follows the corner, and each driver has their own timing', () => {
  const a = createDriverFace(seeded(3)), b = createDriverFace(seeded(99));
  let turned = 0, apart = 0;
  for (let i = 0; i < 1200; i++) { turned += a.update(1 / 60, 20, 1).turn; apart += Math.abs(a.face.turn - b.update(1 / 60, 20, 1).turn); }
  assert.ok(turned / 1200 > .15 && apart > 10);
});

test('there are five drivers, with a bear and a pig among the boys', () => {
  assert.equal(new Set(CHARACTERS.map(c => c.id)).size, 5);
  assert.deepEqual(CHARACTERS.filter(c => c.boy).map(c => c.animal), ['bear', 'pig']);
});
