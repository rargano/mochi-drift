import { TRACKS } from '@mochi-drift/shared';
import { readRecords, routeSuffix, type RecordEntry } from './rankings';

type ViewMode = 'all' | 'solo' | 'npc';
type ReportRow = { trackId: string; trackName: string; solo: number; npc: number; count: number; best: number | null; averageScore: number | null };

export function buildStats(records: RecordEntry[], mode: ViewMode) {
  const valid = records.filter(record => TRACKS.some(track => track.id === record.track) &&
    (record.mode.startsWith('solo-') || record.mode.startsWith('npc-')) &&
    (mode === 'all' || record.mode.startsWith(`${mode}-`)));
  const rows: ReportRow[] = TRACKS.map(track => {
    const finishes = valid.filter(record => record.track === track.id);
    const current = finishes.filter(record => record.mode.endsWith(routeSuffix(track)));
    return {
      trackId: track.id,
      trackName: track.name,
      solo: finishes.filter(record => record.mode.startsWith('solo-')).length,
      npc: finishes.filter(record => record.mode.startsWith('npc-')).length,
      count: finishes.length,
      best: current.length ? Math.min(...current.map(record => record.time)) : null,
      averageScore: finishes.length ? Math.round(finishes.reduce((sum, record) => sum + record.score, 0) / finishes.length) : null,
    };
  });
  return { rows, records: valid, total: valid.length, players: new Set(valid.map(record => record.name)).size };
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const formatTime = (time: number | null) => time === null ? '—' : `${time.toFixed(2)} วินาที`;
const trackNames = new Map(TRACKS.map(track => [track.id, track.name]));

export function initStatsReport() {
  const page = $('stats-page');
  const home = $('start-screen');
  const login = $('stats-login') as HTMLFormElement;
  const report = $('stats-report');
  const message = $('stats-message');
  const mode = $('stats-mode') as HTMLSelectElement;
  const username = $('stats-username') as HTMLInputElement;
  const password = $('stats-password') as HTMLInputElement;

  async function request(path: string, options?: RequestInit) {
    const response = await fetch(`/api/admin/${path}`, { credentials: 'same-origin', cache: 'no-store', ...options });
    const body = await response.json() as { authenticated?: boolean; error?: string };
    if (!response.ok) throw new Error(body.error ?? 'เซิร์ฟเวอร์ไม่พร้อม กรุณาลองใหม่');
    return body;
  }

  function render() {
    const stats = buildStats(readRecords(), mode.value as ViewMode);
    const cards = $('stats-cards');
    cards.replaceChildren();
    for (const [label, value] of [
      ['จบการแข่งขัน', `${stats.total} ครั้ง`],
      ['นักแข่ง', `${stats.players} ชื่อ`],
      ['สนาม', `${stats.rows.filter(row => row.count > 0).length} / ${TRACKS.length}`],
    ]) {
      const card = document.createElement('div');
      const caption = document.createElement('span'); caption.textContent = label;
      const number = document.createElement('strong'); number.textContent = value;
      card.append(caption, number); cards.append(card);
    }
    const chart = $('stats-chart'); chart.replaceChildren();
    const max = Math.max(1, ...stats.rows.map(row => row.count));
    for (const row of stats.rows) {
      const line = document.createElement('div'); line.className = 'stats-chart-row';
      const label = document.createElement('span'); label.textContent = row.trackName;
      const bars = document.createElement('div'); bars.className = 'stats-bars';
      bars.setAttribute('aria-label', `${row.trackName} ฝึกคนเดียว ${row.solo} ครั้ง แข่งกับ NPC ${row.npc} ครั้ง`);
      const solo = document.createElement('span'); solo.className = 'stats-bar-solo'; solo.style.width = `${row.solo / max * 100}%`;
      const npc = document.createElement('span'); npc.className = 'stats-bar-npc'; npc.style.width = `${row.npc / max * 100}%`;
      bars.append(solo, npc);
      const count = document.createElement('strong'); count.textContent = `${row.count}`;
      line.append(label, bars, count); chart.append(line);
    }
    const summary = $('stats-summary-body'); summary.replaceChildren();
    for (const row of stats.rows) {
      const tr = document.createElement('tr');
      for (const value of [row.trackName, `${row.count}`, formatTime(row.best), row.averageScore === null ? '—' : `${row.averageScore}`]) {
        const td = document.createElement('td'); td.textContent = value; tr.append(td);
      }
      summary.append(tr);
    }
    const details = $('stats-records-body'); details.replaceChildren();
    for (const record of stats.records) {
      const tr = document.createElement('tr');
      for (const value of [trackNames.get(record.track) ?? record.track, record.name,
        record.mode.startsWith('solo-') ? 'คนเดียว' : 'NPC', `${record.place}`, formatTime(record.time), `${record.score}`]) {
        const td = document.createElement('td'); td.textContent = value; tr.append(td);
      }
      details.append(tr);
    }
    $('stats-empty').hidden = stats.records.length > 0;
    $('stats-scope').textContent = 'สถิติที่บันทึกในเบราว์เซอร์นี้ · สูงสุด 200 ผลล่าสุด';
  }

  function showAuthenticated() {
    password.value = '';
    login.hidden = true;
    report.hidden = false;
    message.textContent = '';
    render();
  }
  function showLogin() {
    report.hidden = true;
    login.hidden = false;
    password.value = '';
    username.focus();
  }

  $('stats-open').addEventListener('click', async () => {
    home.hidden = true; page.hidden = false; message.textContent = 'กำลังตรวจสิทธิ์…';
    try {
      const session = await request('session');
      if (page.hidden) return;
      if (session.authenticated) showAuthenticated();
      else { message.textContent = ''; showLogin(); }
    } catch {
      if (page.hidden) return;
      message.textContent = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจว่าเกมออนไลน์เปิดอยู่'; showLogin();
    }
  });
  $('stats-close').addEventListener('click', () => {
    page.hidden = true; home.hidden = false; message.textContent = '';
    $('stats-open').focus();
  });
  login.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = login.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit.disabled = true; message.textContent = 'กำลังเข้าสู่ระบบ…';
    try {
      await request('login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: username.value.trim(), password: password.value }) });
      if (!page.hidden) showAuthenticated();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'เข้าสู่ระบบไม่สำเร็จ';
      password.value = ''; password.focus();
    } finally { submit.disabled = false; }
  });
  mode.addEventListener('change', render);
  $('stats-logout').addEventListener('click', async () => {
    try { await request('logout', { method: 'POST' }); }
    catch { message.textContent = 'ออกจากระบบไม่สำเร็จ กรุณาลองใหม่'; return; }
    showLogin();
  });
}
