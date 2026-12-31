import * as THREE from 'three';

/** What a driver's head and eyes are doing. Turns are radians, positive to the driver's left. */
export type Face = { turn: number; nod: number; tilt: number; gazeX: number; gazeY: number; lids: [left: number, right: number] };

/** Closes quickly, rests, then opens a little slower. `age` runs from 0 to `length` seconds. */
const lid = (age: number, length: number) => age < 0 || age > length ? 0 : THREE.MathUtils.smoothstep(age, 0, length * .3) * (1 - THREE.MathUtils.smoothstep(age, length * .6, length));

/**
 * Gives one driver a life of their own: glances to either side, blinks and the odd wink.
 * While driving the head follows the corner and glances are short; standing still they look around.
 */
export function createDriverFace(random = Math.random) {
  const between = (a: number, b: number) => a + random() * (b - a);
  const face: Face = { turn: 0, nod: 0, tilt: 0, gazeX: 0, gazeY: 0, lids: [0, 0] };
  let side = random() < .5 ? -1 : 1, target = 0, nodTarget = 0, hold = between(.3, 1.6), blink = -between(.6, 3), wink = -between(2.5, 6), winking = 0;
  return {
    face,
    update(dt: number, speed: number, steer: number) {
      const pace = Math.min(Math.abs(speed) / 14, 1);
      hold -= dt;
      if (hold <= 0) {
        if (target) { target = 0; nodTarget = 0; hold = between(.6, 1.6) + pace * between(1, 2.4); }
        else { side = random() < .75 ? -side : side; target = side * between(.34, .62) * (1 - pace * .35); nodTarget = between(-.09, .06); hold = between(.7, 1.5) * (1 - pace * .45); }
      }
      const wanted = THREE.MathUtils.clamp(target + steer * .34 * pace, -.72, .72);
      // Eyes arrive before the head does, as they do in life.
      face.gazeX = THREE.MathUtils.damp(face.gazeX, THREE.MathUtils.clamp((wanted - face.turn) * 2.2 + target * .5, -1, 1), 16, dt);
      face.gazeY = THREE.MathUtils.damp(face.gazeY, nodTarget * 5, 12, dt);
      face.turn = THREE.MathUtils.damp(face.turn, wanted, 6.5, dt);
      face.nod = THREE.MathUtils.damp(face.nod, nodTarget, 5, dt);
      blink += dt; wink += dt;
      if (blink > .2) blink = -between(1.6, 4.2);
      if (wink > .62) wink = -between(5, 11);
      if (wink >= 0 && wink < dt) winking = random() < .5 ? 0 : 1;
      const both = lid(blink, .2), one = lid(wink, .62);
      face.lids[0] = Math.max(both, winking === 0 ? one : 0);
      face.lids[1] = Math.max(both, winking === 1 ? one : 0);
      face.tilt = THREE.MathUtils.damp(face.tilt, one > 0 ? (winking ? -.13 : .13) : 0, 9, dt);
      return face;
    },
  };
}
