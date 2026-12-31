import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HUD, WHEEL_LOCK, cleanHud, preferredDevice, rememberHud, savedHud, steerFromWheel, turnWheel } from '../src/touch-controls.ts';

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
  assert.ok(steerFromWheel(-42) > .4 && steerFromWheel(-42) < .6);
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
