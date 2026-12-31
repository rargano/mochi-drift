import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HUD, WHEEL_LOCK, cleanHud, preferredDevice, rememberHud, savedHud, steerFromWheel, turnWheel, wheelGrip, wheelResponse } from '../src/touch-controls.ts';

test('the wheel follows the finger across the ±180° seam and stops at full lock', () => {
  assert.equal(turnWheel(0, -90, -60), 30);
  assert.equal(turnWheel(10, 175, -175), 20);
  assert.equal(turnWheel(10, -175, 175), 0);
  assert.equal(turnWheel(90, 0, 60), WHEEL_LOCK);
  assert.equal(turnWheel(-90, 0, -60), -WHEEL_LOCK);
});
test('steering is proportional, ignores tiny turns, and matches the keyboard direction', () => {
  assert.equal(steerFromWheel(0), 0);
  assert.equal(steerFromWheel(3), 0);
  assert.equal(steerFromWheel(-WHEEL_LOCK), 1);
  assert.equal(steerFromWheel(WHEEL_LOCK), -1);
  assert.ok(steerFromWheel(-20) < .12, 'a small turn is a small correction');
  assert.ok(steerFromWheel(-55) > .35 && steerFromWheel(-55) < .6);
  for (let angle = 5; angle < WHEEL_LOCK; angle++) assert.ok(steerFromWheel(-angle - 1) >= steerFromWheel(-angle));
});
test('sliding near the hub does not spin the wheel, and the rim still turns it one to one', () => {
  assert.equal(wheelGrip(80, 160), 1);
  assert.ok(wheelGrip(20, 160) < .4);
  // The same 10 px slide turns the wheel about as much near the hub as on the rim.
  const slide = radius => turnWheel(0, 0, 10 / radius * 180 / Math.PI, wheelGrip(radius, 160));
  assert.ok(Math.abs(slide(22) - slide(57)) < 1);
});
test('the kart straightens faster than it turns in', () => {
  assert.ok(wheelResponse(.8, 0) > wheelResponse(0, .8));
  assert.ok(wheelResponse(.5, -.5) > wheelResponse(.5, .9));
});
test('device choice: a saved one wins, otherwise a finger means mobile', () => {
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.localStorage = { getItem: () => 'pc' };
  assert.equal(preferredDevice(), 'pc');
  globalThis.localStorage = { getItem: () => null };
  assert.equal(preferredDevice(), 'mobile');
  globalThis.localStorage = { getItem() { throw new Error('blocked'); } };
  assert.equal(preferredDevice(), 'mobile');
});

test('HUD size and strength are remembered, and damaged values stay playable', () => {
  const store = new Map(), before = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try {
    assert.deepEqual(savedHud(), DEFAULT_HUD);
    rememberHud({ size: 65, opacity: 40 });
    assert.deepEqual(savedHud(), { size: 65, opacity: 40 });
    assert.deepEqual(cleanHud({ size: 5, opacity: 900 }), { size: 60, opacity: 100 });
    assert.deepEqual(cleanHud({ size: 'x', opacity: NaN }), DEFAULT_HUD);
    store.set([...store.keys()][0], '{broken');
    assert.deepEqual(savedHud(), DEFAULT_HUD);
  } finally { globalThis.localStorage = before; }
});
