import type { TrackDefinition } from '@mochi-drift/shared';

/** Same points as a single race. */
export const RACE_POINTS = [100, 70, 50, 25] as const;
export const TOURNAMENT_SIZES = [1, 3, 5] as const;
export const PLAYER_ID = 'player';

export type Finisher = { id: string; name: string; icon: string; time: number };
export type Standing = { id: string; name: string; icon: string; points: number; time: number; places: number[] };
export type Tournament = { readonly tracks: readonly TrackDefinition[]; readonly standings: Standing[] };

export function createTournament(tracks: readonly TrackDefinition[]): Tournament { return { tracks, standings: [] }; }
export const racesDone = (tournament: Tournament) => tournament.standings[0]?.places.length ?? 0;
export const isComplete = (tournament: Tournament) => racesDone(tournament) >= tournament.tracks.length;

/** Points decide the order; equal points go to the lower total time. */
export function addRace(tournament: Tournament, finishers: readonly Finisher[]) {
  if (isComplete(tournament)) return;
  [...finishers].sort((a, b) => a.time - b.time).forEach((racer, i) => {
    let standing = tournament.standings.find(s => s.id === racer.id);
    if (!standing) tournament.standings.push(standing = { id: racer.id, name: racer.name, icon: racer.icon, points: 0, time: 0, places: [] });
    standing.points += RACE_POINTS[i] ?? 0;
    standing.time += racer.time;
    standing.places.push(i + 1);
  });
  tournament.standings.sort((a, b) => b.points - a.points || a.time - b.time);
}

/** The chosen track first, then different tracks in random order. */
export function randomLineup(tracks: readonly TrackDefinition[], first: TrackDefinition, size: number, random = Math.random) {
  const rest = tracks.filter(track => track !== first);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return [first, ...rest].slice(0, size);
}

export type TournamentRecord = { name: string; size: number; difficulty: string; points: number; place: number; time: number };
const KEY = 'mochi-tournament-v1';
function validRecord(value: unknown): value is TournamentRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as TournamentRecord;
  return typeof r.name === 'string' && r.name.trim().length > 0 && r.name.length <= 20 && typeof r.difficulty === 'string' &&
    TOURNAMENT_SIZES.some(size => size === r.size) && Number.isInteger(r.place) && r.place >= 1 && r.place <= 4 &&
    Number.isFinite(r.time) && r.time > 0 && Number.isInteger(r.points) && r.points >= 25 * r.size && r.points <= 100 * r.size;
}
export function readTournaments(key = KEY): TournamentRecord[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data.filter(validRecord).slice(0, 200) : [];
  } catch { return []; }
}
export function saveTournament(record: TournamentRecord, key = KEY) {
  if (!validRecord(record)) return false;
  try { localStorage.setItem(key, JSON.stringify([record, ...readTournaments(key)].slice(0, 200))); return true; } catch { return false; }
}
/** Best result for each name. Tournaments differ in track length, so time only breaks ties. */
export function bestTournaments(records: readonly TournamentRecord[], size: number, difficulty: string) {
  const sorted = records.filter(r => r.size === size && r.difficulty === difficulty).sort((a, b) => b.points - a.points || a.place - b.place || a.time - b.time);
  return sorted.filter((r, i) => sorted.findIndex(other => other.name === r.name) === i).slice(0, 10);
}
export function renderTournamentRanking(container: HTMLElement, size: number, difficulty: string, key = KEY) {
  const heading = document.createElement('p');
  heading.textContent = `Leaderboard ทัวร์นาเมนต์ ${size} สนาม · ในเบราว์เซอร์นี้`;
  const best = bestTournaments(readTournaments(key), size, difficulty);
  if (!best.length) {
    const empty = document.createElement('p');
    empty.textContent = 'ยังไม่มีใครแข่งจบ มาเป็นคนแรกกัน';
    container.replaceChildren(heading, empty);
    return;
  }
  const list = document.createElement('ol');
  for (const r of best) { const row = document.createElement('li'); row.textContent = `${r.name} · ${r.points} คะแนน · ${r.place === 1 ? 'แชมป์ 🏆' : `อันดับ ${r.place}`}`; list.append(row); }
  container.replaceChildren(heading, list);
}

const cell = (tag: 'th' | 'td', text: string) => { const element = document.createElement(tag); element.textContent = text; if (tag === 'th') element.setAttribute('scope', 'col'); return element; };
/** Points table after each race: the place on every track so far, then the total. */
export function renderStandings(container: HTMLElement, tournament: Tournament) {
  const done = racesDone(tournament), table = document.createElement('table'), head = document.createElement('tr'), body = document.createElement('tbody');
  table.className = 'standings';
  const caption = document.createElement('caption');
  caption.textContent = isComplete(tournament) ? `คะแนนรวม ${done} สนาม` : `คะแนนรวมหลังสนามที่ ${done} จาก ${tournament.tracks.length}`;
  head.append(cell('th', 'อันดับ'), cell('th', 'นักแข่ง'));
  tournament.tracks.forEach((track, i) => { const th = cell('th', `ส.${i + 1}`); th.title = track.name; th.setAttribute('aria-label', `อันดับที่สนาม ${track.name}`); head.append(th); });
  head.append(cell('th', 'คะแนน'));
  tournament.standings.forEach((racer, i) => {
    const row = document.createElement('tr');
    if (racer.id === PLAYER_ID) row.className = 'is-player';
    row.append(cell('td', String(i + 1)), cell('td', `${racer.icon} ${racer.name}`));
    tournament.tracks.forEach((_, n) => row.append(cell('td', racer.places[n] ? `ที่ ${racer.places[n]}` : '–')));
    row.append(cell('td', String(racer.points)));
    body.append(row);
  });
  const thead = document.createElement('thead');
  thead.append(head);
  table.append(caption, thead, body);
  container.replaceChildren(table);
}
