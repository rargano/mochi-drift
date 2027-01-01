import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HUD, WHEEL_LOCK, cleanHud, createTouchControls, preferredDevice, rememberHud, savedHud, steerFromWheel, turnWheel, wheelGrip, wheelResponse } from '../src/touch-controls.ts';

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

/** Just enough of a page for the pedals: each part has a box on screen and can be touched. */
function fakeControls() {
  const parts = new Map();
  const part = (name, left = 0, parentElement = null) => {
    const handlers = {}, classes = new Set();
    const element = {
      parentElement, style: {}, classes, captured: [],
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, on) => on ? classes.add(c) : classes.delete(c) },
      addEventListener: (type, f) => (handlers[type] ??= []).push(f),
      setPointerCapture: id => element.captured.push(id), setAttribute() {},
      getBoundingClientRect: () => ({ left, right: left + 80, top: 0, bottom: 80, width: 80, height: 80 }),
      append(child) { child.parentElement = element; },
      fire: (type, pointerId, clientX = left + 40) => handlers[type]?.forEach(f => f({ pointerId, clientX, clientY: 40 })),
    };
    parts.set(name, element);
    return element;
  };
  const right = part('.touch-pedals');
  part('.touch-tilt');
  for (const name of ['.touch-wheel', '.touch-wheel svg', '.touch-item', '.tilt-center', '.tilt-gauge i', '.touch-reset']) part(name);
  ['brake', 'gas', 'drift'].forEach((name, i) => part(`[data-pedal="${name}"]`, 500 + i * 100, right));
  const touch = createTouchControls({ querySelector: selector => parts.get(selector), addEventListener() {} }, {});
  const get = selector => parts.get(selector);
  return { touch, get, drift: get('[data-pedal="drift"]'), gas: get('[data-pedal="gas"]'), brake: get('[data-pedal="brake"]') };
}
test('the drift button sits on the left while tilting, and above the pedals with the joystick', () => {
  const { touch, get, drift, gas, brake } = fakeControls();
  assert.equal(drift.parentElement, get('.touch-pedals'));
  touch.setTilting(true);
  assert.equal(drift.parentElement, get('.touch-tilt'));
  for (const pedal of [gas, brake]) assert.equal(pedal.parentElement, get('.touch-pedals'));
  touch.setTilting(false);
  assert.equal(drift.parentElement, get('.touch-pedals'));
});
for (const tilting of [true, false]) test(`two thumbs hold the throttle and drift together (${tilting ? 'tilting' : 'joystick'})`, () => {
  const { touch, drift, gas } = fakeControls();
  touch.setTilting(tilting);
  gas.fire('pointerdown', 1);
  drift.fire('pointerdown', 2);
  assert.deepEqual([touch.throttle(), touch.drift()], [true, true]);
  drift.fire('pointerup', 2);
  assert.deepEqual([touch.throttle(), touch.drift()], [true, false]);
  gas.fire('pointerup', 1);
  assert.equal(touch.throttle(), false);
});
test('a thumb still slides from the throttle to the brake', () => {
  const { touch, gas, brake } = fakeControls();
  gas.fire('pointerdown', 1);
  gas.fire('pointermove', 1, 540);
  assert.deepEqual([touch.throttle(), touch.brake()], [false, true]);
  assert.ok(brake.classes.has('is-pressed') && !gas.classes.has('is-pressed'));
});
test('a drift held while the button changes sides does not stay stuck', () => {
  const { touch, drift } = fakeControls();
  touch.setTilting(true);
  drift.fire('pointerdown', 7);
  assert.equal(touch.drift(), true);
  touch.setTilting(true);
  assert.equal(touch.drift(), true, 'nothing moved, so nothing is let go');
  touch.setTilting(false);
  assert.equal(touch.drift(), false);
});
