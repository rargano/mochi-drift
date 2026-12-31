import { trackCenterline, type TrackDefinition } from '@mochi-drift/shared';
const maps = new WeakMap<TrackDefinition, {points: ReturnType<typeof trackCenterline>; scale: number}>();
export function drawMinimap(canvas: HTMLCanvasElement, track: TrackDefinition, cars: {x: number; z: number}[]) {
  const ctx = canvas.getContext('2d'); if (!ctx) return;
  let map = maps.get(track);
  if (!map) {
    const points = trackCenterline(track);
    const extent = Math.max(...points.map(p => Math.max(Math.abs(p.x), Math.abs(p.z)))) + track.halfWidth + 5;
    map = {points, scale: 82 / extent}; maps.set(track, map);
  }
  const {points, scale} = map;
  ctx.clearRect(0, 0, 180, 180);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach((p, i) => { const x = 90 + p.x * scale, y = 90 - p.z * scale; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath(); ctx.strokeStyle = track.theme.accent; ctx.lineWidth = track.halfWidth * 2 * scale; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.fillRect(86 + track.spawn.x * scale, 87 - track.spawn.z * scale, 8, 5);
  const colors = ['#e64777', '#4e9453', '#dd872e', '#9a6cce'];
  for (let i = cars.length - 1; i >= 0; i--) {
    ctx.beginPath(); ctx.arc(90 + cars[i].x * scale, 90 - cars[i].z * scale, i === 0 ? 5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = colors[i]; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  }
}
