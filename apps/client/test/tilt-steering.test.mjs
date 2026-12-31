import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSteerChoice, createTiltSteering, leanAngle, rememberSteerChoice, savedSteerChoice, steerFromLean } from '../src/tilt-steering.ts';

const near = (a, b) => assert.ok(Math.abs(a - b) < .01, `${a} is not ${b}`);
test('leaning the right edge down is positive whichever way round the phone is held', () => {
  near(leanAngle(20, -90, 90), 20);    // Landscape, standing upright.
  near(leanAngle(-20, -90, 90), -20);
  near(leanAngle(20, -45, 90), 20);    // Lying back in the hands.
  near(leanAngle(20, 45, 90), 20);
  near(leanAngle(-20, 90, -90), 20);   // Turned the other way: iPhones say -90, other phones 270.
  near(leanAngle(-20, 90, 270), 20);
  near(leanAngle(0, -60, 90), 0);
});
test('a small shake does nothing, a full lean is full lock, and sensitivity changes how far that is', () => {
  assert.equal(steerFromLean(1.5, 0, 100), 0);
  assert.equal(steerFromLean(30, 0, 100), -1);
  assert.equal(steerFromLean(-30, 0, 100), 1);
  assert.ok(Math.abs(steerFromLean(12, 0, 150)) > Math.abs(steerFromLean(12, 0, 100)));
  assert.ok(Math.abs(steerFromLean(30, 0, 60)) < 1);
  assert.equal(steerFromLean(10, 10, 100), 0, 'the chosen centre is straight ahead');
});
test('the choice is remembered, and damaged values fall back to the joystick', () => {
  const store = new Map(), before = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try {
    assert.deepEqual(savedSteerChoice(), { mode: 'joystick', sensitivity: 100 });
    rememberSteerChoice({ mode: 'tilt', sensitivity: 120 });
    assert.deepEqual(savedSteerChoice(), { mode: 'tilt', sensitivity: 120 });
    assert.deepEqual(cleanSteerChoice({ mode: 'x', sensitivity: 900 }), { mode: 'joystick', sensitivity: 150 });
  } finally { globalThis.localStorage = before; }
});
test('the sensor is used only when allowed and present, and can be re-centred', async () => {
  const listeners = new Set(), old = {};
  const fake = { window: { orientation: 90 }, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f), DeviceOrientationEvent: class {} };
  for (const key in fake) { old[key] = globalThis[key]; globalThis[key] = fake[key]; }
  const lean = beta => listeners.forEach(f => f({ beta, gamma: -90 }));
  try {
    const tilt = createTiltSteering(() => {});
    fake.DeviceOrientationEvent.requestPermission = async () => 'denied';
    assert.equal(await tilt.start(), 'denied');
    assert.equal(listeners.size, 0);
    fake.DeviceOrientationEvent.requestPermission = async () => 'granted';
    let starting = tilt.start(); await new Promise(r => setTimeout(r, 5)); lean(15);
    assert.equal(await starting, undefined);
    assert.ok(tilt.steer() < 0);
    tilt.setCenter(); assert.equal(tilt.steer(), 0);
    tilt.stop(); assert.equal(listeners.size, 0); assert.equal(tilt.steer(), 0);
    assert.equal(await tilt.start(), 'missing', 'no reading ever arrives');
    assert.equal(listeners.size, 0);
  } finally { for (const key in old) globalThis[key] = old[key]; }
});
