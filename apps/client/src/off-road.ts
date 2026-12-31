import type { Point2 } from '@mochi-drift/shared';

/** Karts keep their speed up to this pace off the road. With the throttle held, drag settles them near 50 km/h. */
export const OFF_ROAD_SPEED = 10;
const SLOWING = 3, TURN_RATE = 2.4;

/** Eases a fast kart down to the off-road pace and leaves slower ones alone, so throttle always works. */
export function offRoadSpeed(speed: number, dt: number) {
  const limited = OFF_ROAD_SPEED + (Math.abs(speed) - OFF_ROAD_SPEED) * Math.exp(-SLOWING * dt);
  return Math.abs(speed) > OFF_ROAD_SPEED ? Math.sign(speed) * limited : speed;
}

/**
 * Keeps a kart inside the verge without stopping or teleporting it: it slides along
 * the outer edge while its nose is turned back along the road. Returns nothing when
 * the kart is already inside. The limit may vary around the lap, as at a tunnel.
 */
export function followEdge(road: readonly Point2[], position: Point2, heading: number, limitAt: number | ((lap: number) => number), dt: number) {
  let lap = 0, best = Infinity, x = 0, z = 0, tx = 0, tz = 0;
  for (let i = 0; i < road.length; i++) {
    const a = road[i], b = road[(i + 1) % road.length], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.z - a.z) * dz) / (dx * dx + dz * dz)));
    const px = a.x + dx * t, pz = a.z + dz * t, away = Math.hypot(position.x - px, position.z - pz);
    if (away < best) { best = away; x = px; z = pz; tx = dx; tz = dz; lap = (i + t) / road.length; }
  }
  const limit = typeof limitAt === 'number' ? limitAt : limitAt(lap);
  if (best <= limit) return undefined;
  const length = Math.hypot(tx, tz), nx = (position.x - x) / best, nz = (position.z - z) / best;
  // Aim a little inwards of the direction of the race.
  const targetX = tx / length - nx * .35, targetZ = tz / length - nz * .35;
  const wanted = Math.atan2(-targetX, -targetZ);
  const turn = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  return { x: x + nx * limit, z: z + nz * limit, heading: heading + Math.sign(turn) * Math.min(Math.abs(turn), TURN_RATE * dt) };
}
