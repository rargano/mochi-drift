export type Point2 = Readonly<{ x: number; z: number }>;
export type TrackFrame = Point2 & Readonly<{ tx: number; tz: number; nx: number; nz: number; heading: number }>;
type OvalShape = Readonly<{ radiusX: number; radiusZ: number; wave: number }>;
/** Corner x, corner z and bend radius, in driving order. */
type RouteShape = Readonly<{ corners: readonly (readonly [number, number, number])[] }>;
export type TrackDefinition = Readonly<{
  id: string;
  name: string;
  description: string;
  difficulty: string;
  laps: number;
  halfWidth: number;
  shape: OvalShape | RouteShape;
  /** Raised when a road changes, so times from the old road are ranked separately. */
  routeVersion?: number;
  /** Covered stretch, as lap fractions; its walls leave less room beside the road. */
  tunnel?: Readonly<{ from: number; to: number }>;
  environment: 'giza' | 'pattaya' | 'benjakitti' | 'chiangmai' | 'campus' | 'bangkok' | 'korat' | 'khaoyai' | 'phahon';
  theme: Readonly<{ sky: string; grass: string; road: string; accent: string; foliage: string }>;
  checkpoints: readonly TrackFrame[];
  spawn: TrackFrame;
}>;

type Shape = Pick<TrackDefinition, 'shape'>;
function ovalPoint(shape: OvalShape, t: number): Point2 {
  // Insert two straight sections between the curved halves, starting at mid-straight.
  const s = Math.PI * .1;
  const u = ((t % 1) + 1) % 1 * (Math.PI * 2 + 4 * s);
  const extension = .05 * Math.PI * Math.sqrt(2 * (shape.radiusX ** 2 + shape.radiusZ ** 2));
  if (u < s) return { x: -extension * u / s, z: shape.radiusZ };
  if (u < s + Math.PI) {
    const a = u - s;
    return { x: -extension - Math.sin(a) * shape.radiusX * (1 + shape.wave * Math.sin(a) ** 2), z: Math.cos(a) * shape.radiusZ };
  }
  if (u < 3 * s + Math.PI) return { x: -extension + (u - s - Math.PI) / (2 * s) * 2 * extension, z: -shape.radiusZ };
  if (u < 3 * s + 2 * Math.PI) {
    const a = u - 3 * s - Math.PI;
    return { x: extension + Math.sin(a) * shape.radiusX * (1 + shape.wave * Math.sin(a) ** 2), z: -Math.cos(a) * shape.radiusZ };
  }
  return { x: extension * (1 - (u - 3 * s - 2 * Math.PI) / s), z: shape.radiusZ };
}


/** A run of road: straight when radius is 0, otherwise an arc about (x, z). */
type RoadPiece = Readonly<{ start: number; length: number; x: number; z: number; tx: number; tz: number; radius: number; turn: number }>;
type Route = Readonly<{ pieces: readonly RoadPiece[]; length: number }>;
const routes = new WeakMap<RouteShape, Route>();

/** Joins the corners with straights and true arcs, so every bend has a known radius. */
function buildRoute(shape: RouteShape): Route {
  const known = routes.get(shape);
  if (known) return known;
  const count = shape.corners.length;
  const bends = shape.corners.map(([x, z, radius], i) => {
    const [px, pz] = shape.corners[(i + count - 1) % count], [qx, qz] = shape.corners[(i + 1) % count];
    const reach = Math.hypot(x - px, z - pz), next = Math.hypot(qx - x, qz - z);
    const tx = (x - px) / reach, tz = (z - pz) / reach, ox = (qx - x) / next, oz = (qz - z) / next;
    const angle = Math.atan2(tx * oz - tz * ox, tx * ox + tz * oz);
    return { x, z, radius, angle, reach, tx, tz, trim: radius * Math.tan(Math.abs(angle) / 2) };
  });
  const pieces: RoadPiece[] = [];
  let length = 0;
  const add = (piece: Omit<RoadPiece, 'start'>) => { pieces.push({ ...piece, start: length }); length += piece.length; };
  bends.forEach((bend, i) => {
    const previous = bends[(i + count - 1) % count], straight = bend.reach - bend.trim - previous.trim;
    if (straight < 0) throw new Error(`Corner ${i} does not fit its road`);
    const from = { x: previous.x + bend.tx * previous.trim, z: previous.z + bend.tz * previous.trim };
    // The lap starts halfway down the first straight; its first half closes the loop.
    const skip = i === 0 ? straight / 2 : 0;
    add({ length: straight - skip, x: from.x + bend.tx * skip, z: from.z + bend.tz * skip, tx: bend.tx, tz: bend.tz, radius: 0, turn: 0 });
    const turn = Math.sign(bend.angle);
    add({ length: bend.radius * Math.abs(bend.angle), x: bend.x - bend.tx * bend.trim - bend.tz * turn * bend.radius, z: bend.z - bend.tz * bend.trim + bend.tx * turn * bend.radius, tx: bend.tx, tz: bend.tz, radius: bend.radius, turn });
  });
  const first = pieces[0], last = bends[count - 1], half = bends[0].reach - bends[0].trim - last.trim - first.length;
  add({ length: half, x: first.x - first.tx * half, z: first.z - first.tz * half, tx: first.tx, tz: first.tz, radius: 0, turn: 0 });
  const route = { pieces, length };
  routes.set(shape, route);
  return route;
}

function routeFrame(shape: RouteShape, t: number): TrackFrame {
  const { pieces, length } = buildRoute(shape), distance = (((t % 1) + 1) % 1) * length;
  let index = pieces.length - 1;
  while (index > 0 && pieces[index].start > distance) index--;
  const piece = pieces[index], along = distance - piece.start;
  let { x, z, tx, tz } = piece;
  if (piece.radius) {
    const angle = piece.turn * along / piece.radius, cos = Math.cos(angle), sin = Math.sin(angle);
    [tx, tz] = [tx * cos - tz * sin, tx * sin + tz * cos];
    x += tz * piece.turn * piece.radius;
    z -= tx * piece.turn * piece.radius;
  } else { x += tx * along; z += tz * along; }
  return { x, z, tx, tz, nx: tz, nz: -tx, heading: Math.atan2(-tx, -tz) };
}

export function trackFrame({ shape }: Shape, t: number): TrackFrame {
  if ('corners' in shape) return routeFrame(shape, t);
  const p = ovalPoint(shape, t);
  const before = ovalPoint(shape, t - .00001);
  const after = ovalPoint(shape, t + .00001);
  const length = Math.hypot(after.x - before.x, after.z - before.z);
  const tx = (after.x - before.x) / length;
  const tz = (after.z - before.z) / length;
  return { ...p, tx, tz, nx: tz, nz: -tx, heading: Math.atan2(-tx, -tz) };
}

const lengths = new WeakMap<OvalShape, number>();
/** Metres in one lap along the centre of the road. */
export function trackLength({ shape }: Shape): number {
  if ('corners' in shape) return buildRoute(shape).length;
  let length = lengths.get(shape);
  if (length === undefined) {
    length = 0;
    let last = ovalPoint(shape, 0);
    for (let i = 1; i <= 768; i++) { const p = ovalPoint(shape, i / 768); length += Math.hypot(p.x - last.x, p.z - last.z); last = p; }
    lengths.set(shape, length);
  }
  return length;
}

function defineTrack(config: Omit<TrackDefinition, 'checkpoints' | 'spawn'>): TrackDefinition {
  // One gate roughly every 55 m keeps long roads honest without crowding short ones.
  const gates = Math.max(8, Math.round(trackLength(config) / 55));
  return { ...config, checkpoints: Array.from({ length: gates }, (_, i) => trackFrame(config, i / gates)), spawn: trackFrame(config, 0) };
}

export const TRACKS: readonly TrackDefinition[] = [
  defineTrack({
    id: 'sweetway-practice', name: 'พีระมิดกีซ่า', description: 'วิ่งวนรอบมหาพีระมิดคูฟู ผ่านสฟิงซ์ กองคาราวานอูฐ และเต็นท์ของที่ระลึก', difficulty: 'ง่าย', environment: 'giza',
    laps: 3, halfWidth: 6.5, shape: { radiusX: 30.6, radiusZ: 30.6, wave: 0 },
    theme: { sky: '#cfe0ea', grass: '#d9bd86', road: '#8d8173', accent: '#c8842a', foliage: '#6f8a4a' },
  }),
  defineTrack({
    id: 'mint-garden', name: 'ชายหาดพัทยา', description: 'ซิ่งเลียบหาด ผ่านร่มชายหาด ซุ้มวอล์กกิ้งสตรีท โรงแรมริมทะเล และป้ายเมืองพัทยาบนเขา', difficulty: 'ปานกลาง', environment: 'pattaya',
    laps: 3, halfWidth: 6, shape: { radiusX: 46.8, radiusZ: 28.8, wave: 0 },
    theme: { sky: '#bde7fa', grass: '#eed9a0', road: '#b9d7de', accent: '#347fab', foliage: '#58a88b' },
  }),
  defineTrack({
    id: 'lavender-loop', name: 'สวนเบญจกิติ', description: 'วิ่งรอบบึงน้ำกลางกรุง ลอดสกายวอล์ก ผ่านเกาะต้นไม้ เรือเป็ด และตึกสูงรอบสวน', difficulty: 'ท้าทาย', environment: 'benjakitti',
    laps: 3, halfWidth: 5, shape: { radiusX: 43.2, radiusZ: 40.32, wave: .12 },
    theme: { sky: '#cfe6f4', grass: '#7fae5c', road: '#74777c', accent: '#2f8f6b', foliage: '#4f8a3f' },
  }),
  defineTrack({
    id: 'midnight-city', name: 'เชียงใหม่ยามค่ำคืน', description: 'ลอดประตูท่าแพและกำแพงเมืองเก่า เลียบคูเมือง ผ่านเจดีย์หลวงและถนนคนเดินใต้โคมยี่เป็ง', difficulty: 'ท้าทาย', environment: 'chiangmai',
    laps: 3, halfWidth: 6, routeVersion: 2, shape: { corners: [
      [84, 62, 15], [84, 18, 12], [38, 18, 12], [38, -16, 12], [88, -22, 14], [88, -66, 16], [12, -66, 14], [12, -32, 12],
      [-22, -28, 12], [-26, -66, 13], [-88, -66, 16], [-88, -14, 13], [-46, -8, 12], [-46, 26, 12], [-90, 24, 13], [-90, 62, 15],
    ] },
    theme: { sky: '#1b2247', grass: '#2c3a2e', road: '#4b4a55', accent: '#ffab4a', foliage: '#3f5a3c' },
  }),
  defineTrack({
    id: 'silver-circuit', name: 'ถนนในมหาวิทยาลัย', description: 'ซิ่งรอบมหาวิทยาลัย ผ่านสนามฟุตบอล ชมรมเทควันโด โรงอาหารกลาง และตึกคณะ', difficulty: 'ปานกลาง', environment: 'campus',
    laps: 3, halfWidth: 7, routeVersion: 2, shape: { corners: [
      [92, 68, 24], [98, 10, 18], [46, 30, 15], [26, -6, 15], [92, -24, 17], [86, -74, 20], [18, -66, 16],
      [-8, 32, 14.5], [-40, 28, 14.5], [-24, -68, 16], [-92, -74, 20], [-58, -24, 15], [-98, 6, 16], [-88, 68, 24],
    ] },
    theme: { sky: '#cfe4f4', grass: '#7fae62', road: '#6b7078', accent: '#7a4fb5', foliage: '#5e9a45' },
  }),
  defineTrack({
    id: 'bangkok-city', name: 'กรุงเทพมหานคร', description: 'ซิ่งยามเย็นผ่านตึกแถว เสาชิงช้า อนุสาวรีย์ประชาธิปไตย และพระปรางค์ริมเจ้าพระยา', difficulty: 'ท้าทายมาก', environment: 'bangkok',
    laps: 3, halfWidth: 6, shape: { corners: [
      [96, 72, 20], [48, 74, 13], [44, 36, 12], [10, 36, 12], [8, 74, 13], [-44, 72, 14], [-50, 30, 12], [-98, 34, 14], [-94, -18, 14], [-52, -12, 12],
      [-48, -46, 12], [-92, -50, 13], [-84, -82, 14], [34, -80, 15], [40, -46, 12], [0, -40, 12], [-4, -2, 12], [58, -4, 13], [72, -78, 14], [98, -70, 12],
    ] },
    theme: { sky: '#f6c9a4', grass: '#7d7a72', road: '#5d6068', accent: '#d9912b', foliage: '#5f8250' },
  }),
  defineTrack({
    id: 'korat-yamo', name: 'โคราช ลานย่าโม', description: 'รอบลานอนุสาวรีย์ท้าวสุรนารี ประตูชุมพล และคูเมืองเก่า สลับซอยตึกแถวกลางเมือง', difficulty: 'ท้าทาย', environment: 'korat',
    laps: 3, halfWidth: 6, shape: { corners: [
      [92, 66, 18], [92, -4, 15], [38, -8, 12], [36, -42, 12], [92, -42, 14], [88, -78, 14], [-2, -76, 14], [-8, -38, 12],
      [-42, -40, 12], [-48, -78, 14], [-94, -74, 16], [-90, -24, 15], [-26, -14, 13], [-30, 28, 13], [-92, 26, 14], [-94, 66, 16],
    ] },
    theme: { sky: '#cfe6f5', grass: '#a9a08a', road: '#6a6b70', accent: '#d9632b', foliage: '#5e8f49' },
  }),
  defineTrack({
    id: 'khaoyai-mittraphap', name: 'เขาใหญ่ ลำตะคอง', description: 'ถนนมิตรภาพเลียบอ่างเก็บน้ำลำตะคอง ลอดทางรถไฟยกระดับ ผ่านกังหันลมและแนวเขาใหญ่', difficulty: 'ปานกลาง', environment: 'khaoyai',
    laps: 3, halfWidth: 7, shape: { corners: [
      [88, 70, 24], [94, 22, 19], [60, 6, 18], [64, -32, 17], [96, -48, 17], [84, -84, 19], [40, -80, 19], [20, -52, 18],
      [-14, -54, 18], [-34, -86, 19], [-84, -82, 22], [-92, -36, 19], [-58, -20, 17], [-62, 18, 17], [-96, 36, 18], [-84, 72, 20],
    ] },
    theme: { sky: '#cfe3ee', grass: '#7f9a58', road: '#6a6b70', accent: '#1f8a5b', foliage: '#4f7f3f' },
  }),
  defineTrack({
    id: 'phanmai-major', name: 'พานใหม่-เมเจอร์', description: 'ซิ่งใต้รถไฟฟ้าจากตลาดสะพานใหม่ ผ่านวัดพระศรีฯ ม.เกษตร สุดารักษ์ อรรถมิตร ลอดอุโมงค์ไปออกเมเจอร์รัชโยธิน', difficulty: 'ท้าทายมาก', environment: 'phahon',
    laps: 3, halfWidth: 6, tunnel: { from: .5945, to: .6585 }, shape: { corners: [
      [94, 76, 18], [94, 40, 13], [66, 35, 12], [66, 8, 12], [96, 0, 13], [92, -36, 14], [62, -38, 12], [58, -79, 14], [26, -80, 13], [22, -44, 12],
      [-10, -42, 12], [-14, -80, 13], [-52, -82, 14], [-56, -46, 12], [-94, -44, 15], [-92, -6, 15], [-54, -4, 45], [-10, -13, 45], [38, -6, 13],
      [38, 22, 12], [9, 23, 12], [8, 48, 12], [-48, 48, 12], [-52, 25, 12], [-91, 24, 13], [-94, 76, 18],
    ] },
    theme: { sky: '#cfe2f0', grass: '#7f8a6a', road: '#5f6268', accent: '#c8283c', foliage: '#55863f' },
  }),
];

export const TRACK_CONFIG = TRACKS[0];
export function getTrack(id: string): TrackDefinition {
  return TRACKS.find(track => track.id === id) ?? TRACK_CONFIG;
}
const centerlines = new WeakMap<TrackDefinition, Map<number, readonly TrackFrame[]>>();
/** Shared and cached: the server and several drawing passes ask for the same line repeatedly. */
export function trackCenterline(track: TrackDefinition, segments = Math.max(192, Math.ceil(trackLength(track) / 2.2))): readonly TrackFrame[] {
  const cached = centerlines.get(track) ?? new Map<number, readonly TrackFrame[]>();
  centerlines.set(track, cached);
  let line = cached.get(segments);
  if (!line) cached.set(segments, line = Array.from({ length: segments }, (_, i) => trackFrame(track, i / segments)));
  return line;
}
export function distanceToRoad(points: readonly Point2[], position: Point2): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(position.x - a.x - t * dx, position.z - a.z - t * dz));
  }
  return best;
}

/** Width of ground beside the road that can be driven on, before water and buildings. */
export const VERGE_WIDTH = 7;
/** Room beside the road inside a tunnel, and the metres over which barriers narrow the verge to it. */
export const TUNNEL_VERGE = 1.1, TUNNEL_APPROACH = 26;
/** Metres along the road to the tunnel: 0 inside it, Infinity on tracks without one. */
export function tunnelDistance(track: TrackDefinition, lap: number): number {
  if (!track.tunnel) return Infinity;
  const { from, to } = track.tunnel, at = ((lap % 1) + 1) % 1;
  if (at >= from && at <= to) return 0;
  const before = (from - at + 1) % 1, after = (at - to + 1) % 1;
  return Math.min(before, after) * trackLength(track);
}
/** Width of drivable ground beside the road at a point of the lap. */
export function vergeAt(track: TrackDefinition, lap: number): number {
  return TUNNEL_VERGE + (VERGE_WIDTH - TUNNEL_VERGE) * Math.min(1, tunnelDistance(track, lap) / TUNNEL_APPROACH);
}

/** A checkpoint counts only when the movement crosses its plane forward, on the road or its verge. */
export function crossedCheckpoint(track: TrackDefinition, index: number, before: Point2, after: Point2): boolean {
  const gate = track.checkpoints[index];
  if (!gate) return false;
  const a = (before.x - gate.x) * gate.tx + (before.z - gate.z) * gate.tz;
  const b = (after.x - gate.x) * gate.tx + (after.z - gate.z) * gate.tz;
  if (a >= 0 || b < 0) return false;
  const t = -a / (b - a);
  const x = before.x + (after.x - before.x) * t - gate.x;
  const z = before.z + (after.z - before.z) * t - gate.z;
  return Math.abs(x * gate.nx + z * gate.nz) <= track.halfWidth + VERGE_WIDTH + .01;
}
