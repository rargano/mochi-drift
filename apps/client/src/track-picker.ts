import { TRACKS, trackCenterline, trackLength } from '@mochi-drift/shared';
import type { TrackDefinition } from '@mochi-drift/shared';

const SVG = 'http://www.w3.org/2000/svg';

/** A schematic map from the same centerline used by the playable road. */
function trackMap(track: TrackDefinition) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const points = trackCenterline(track), xs = points.map(p => p.x), ys = points.map(p => -p.z);
  const pad = track.halfWidth + 4, left = Math.min(...xs) - pad, top = Math.min(...ys) - pad;
  svg.setAttribute('viewBox', [left, top, Math.max(...xs) + pad - left, Math.max(...ys) + pad - top].join(' '));
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${(-p.z).toFixed(2)}`).join(' ') + ' Z');
  const start = document.createElementNS(SVG, 'circle');
  start.setAttribute('cx', String(track.spawn.x));
  start.setAttribute('cy', String(-track.spawn.z));
  svg.append(path, start);
  return svg;
}

export function createTrackPicker(container: HTMLElement, onSelect: (track: TrackDefinition) => void, onLineup: (tracks: readonly TrackDefinition[]) => void) {
  // Fills the cell after the seven cards with the route of the chosen track.
  const detail = document.createElement('div');
  detail.className = 'track-detail';
  const description = document.createElement('p');
  /** Call for every change of track, including ones made outside this screen. */
  const show = (track: TrackDefinition) => {
    description.textContent = track.description;
    detail.replaceChildren(trackMap(track), description);
  };
  // A tournament picks several tracks, raced in the order they were chosen.
  let size = 0, lineup: TrackDefinition[] = [];
  const cards = new Map<TrackDefinition, { input: HTMLInputElement; badge: HTMLElement }>();
  function showLineup() {
    for (const [track, { input, badge }] of cards) {
      const order = lineup.indexOf(track);
      input.checked = order >= 0;
      badge.hidden = !size || order < 0;
      badge.textContent = String(order + 1);
    }
    onLineup(lineup);
  }
  function toggle(track: TrackDefinition) {
    if (lineup.includes(track)) lineup = lineup.filter(other => other !== track);
    // With every place taken, the newest choice replaces the last one.
    else lineup = [...lineup.slice(0, size - 1), track];
    showLineup();
  }
  for (const [index, track] of TRACKS.entries()) {
    const label = document.createElement('label');
    label.className = 'pick-card track-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'track';
    input.value = track.id;
    input.checked = index === 0;
    input.addEventListener('change', () => { if (size) { toggle(track); show(track); } else if (input.checked) onSelect(track); });
    const content = document.createElement('span');
    content.className = 'pick-card-content';
    const art = document.createElement('img');
    art.src = `/tracks/${track.id}.webp`;
    art.alt = '';
    art.width = 1600; art.height = 900;
    art.loading = 'lazy';
    const caption = document.createElement('span');
    caption.className = 'pick-card-caption';
    const title = document.createElement('strong');
    title.textContent = track.name;
    const meta = document.createElement('span');
    meta.textContent = `${track.difficulty} · รอบละ ${Math.round(trackLength(track) / 10) * 10} ม.`;
    caption.append(title, meta);
    const badge = document.createElement('span');
    badge.className = 'pick-order';
    badge.hidden = true;
    cards.set(track, { input, badge });
    content.append(art, badge, caption);
    label.append(input, content);
    container.append(label);
  }
  container.append(detail);
  show(TRACKS[0]);
  return {
    show,
    /** Any number of cards up to the lineup's length can be picked; call `setSingle` to go back to one. */
    setLineup(tracks: readonly TrackDefinition[]) {
      size = tracks.length;
      lineup = [...tracks];
      for (const { input } of cards.values()) input.type = 'checkbox';
      showLineup();
    },
    setSingle(selected: TrackDefinition) {
      size = 0;
      for (const [track, { input, badge }] of cards) { input.type = 'radio'; input.checked = track === selected; badge.hidden = true; }
    },
  };
}
