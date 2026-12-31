import type { TrackDefinition } from '@mochi-drift/shared';
export type RecordEntry = { name: string; track: string; mode: string; time: number; place: number; score: number };
const key = 'mochi-ranking-v1';
/** Added to the mode, so times set before a road changed are kept but not compared with the new one. */
export function routeSuffix(track: TrackDefinition | undefined) { return track?.routeVersion ? `-route${track.routeVersion}` : ''; }
function validRecord(r: unknown): r is RecordEntry {
  if (!r || typeof r !== 'object') return false;
  const entry = r as RecordEntry;
  return typeof entry.name === 'string' && entry.name.trim().length > 0 && entry.name.length <= 20 &&
    typeof entry.track === 'string' && typeof entry.mode === 'string' && Number.isFinite(entry.time) && entry.time > 0 &&
    Number.isInteger(entry.place) && entry.place >= 1 && entry.place <= 4 && entry.score === [0,100,70,50,25][entry.place];
}
export function readRecords(storageKey = key): RecordEntry[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.filter(validRecord).slice(0, 200);
  } catch { return []; }
}
export function saveRecord(record: RecordEntry, storageKey = key) {
  if (!validRecord(record)) return false;
  try { localStorage.setItem(storageKey, JSON.stringify([record, ...readRecords(storageKey)].slice(0, 200))); return true; } catch { return false; }
}
export function bestRecords(records: RecordEntry[], track: string, mode: string) {
  const sorted = records.filter(r => validRecord(r) && r.track === track && r.mode === mode).sort((a,b) => b.score - a.score || a.time - b.time);
  return sorted.filter((r,i) => sorted.findIndex(other => other.name === r.name) === i).slice(0,10);
}
export function renderRanking(container: HTMLElement, track: string, mode: string, storageKey = key) {
  container.replaceChildren();
  const heading = document.createElement('p'); heading.textContent = 'Ranking · สถิติในเบราว์เซอร์นี้ (ดีที่สุดต่อชื่อ)'; container.append(heading);
  const unique = bestRecords(readRecords(storageKey), track, mode);
  if (!unique.length) { const empty = document.createElement('p'); empty.textContent = 'ยังไม่มีสถิติ จบการแข่งขันเพื่อบันทึก'; container.append(empty); return; }
  const list = document.createElement('ol');
  for (const r of unique) { const row = document.createElement('li'); row.textContent = `${r.name} · ${r.score} คะแนน · ${r.time.toFixed(2)} วิ`; list.append(row); }
  container.append(list);
}
export function renderPodium(container: HTMLElement, finishers: {name: string; time: number; icon: string}[], waiting: boolean) {
  container.replaceChildren();
  const sorted = [...finishers].sort((a,b) => a.time-b.time).slice(0,3);
  const podium = document.createElement('div'); podium.className = 'podium';
  for (const place of [2,1,3]) {
    const winner = sorted[place-1];
    const column = document.createElement('div'); column.className = `podium-place place-${place}`;
    const portrait = document.createElement('span'); portrait.className = 'podium-avatar'; portrait.textContent = winner?.icon ?? '·';
    const name = document.createElement('strong'); name.textContent = winner?.name ?? (waiting ? 'รอเข้าเส้นชัย' : '—');
    const step = document.createElement('div'); step.className = 'podium-step'; step.textContent = `${['','🏆','🥈','🥉'][place]} ${place}`;
    column.append(portrait,name,step); podium.append(column);
  }
  const caption = document.createElement('p'); caption.textContent = waiting ? 'กำลังรอคู่แข่งเข้าเส้นชัย…' : 'ยินดีกับผู้รับถ้วย!';
  container.append(podium,caption);
}
