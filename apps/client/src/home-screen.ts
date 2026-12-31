import { TRACKS, getTrack, trackLength, type TrackDefinition } from '@mochi-drift/shared';

const ROTATE_MS = 7000;
/** Title screen art. The ranking menu, thumbnails and backdrop always show the same track. */
export function createHomeScreen(rankingTrack: HTMLSelectElement) {
  const $ = (id: string) => document.getElementById(id)!;
  const screen = $('start-screen'), backdrop = $('home-backdrop'), strip = $('home-tracks');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const images = new Map<string, HTMLImageElement>(), cards = new Map<string, HTMLButtonElement>();
  let picked: TrackDefinition | undefined;

  /** Slides the row, never the page, until the shown track's card is in the middle. */
  function centre(card: HTMLElement | undefined) {
    if (!card || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({ left: card.offsetLeft - (strip.clientWidth - card.offsetWidth) / 2, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }
  function show(track: TrackDefinition) {
    let image = images.get(track.id);
    if (!image) {
      image = new Image();
      image.alt = '';
      image.src = `/tracks/${track.id}.webp`;
      images.set(track.id, image);
      backdrop.append(image);
    }
    const next = image;
    // Keep the old picture until the new one can be drawn, so the page never flashes empty.
    next.decode().catch(() => undefined).then(() => {
      if (rankingTrack.value !== track.id) return;
      for (const other of images.values()) other.classList.toggle('is-shown', other === next);
    });
    for (const [id, card] of cards) card.setAttribute('aria-pressed', String(id === track.id));
    centre(cards.get(track.id));
    strip.style.setProperty('--accent', track.theme.accent);
    $('home-track-name').textContent = track.name;
    $('home-track-meta').textContent = `${track.difficulty} · รอบละ ${Math.round(trackLength(track) / 10) * 10} ม.`;
    $('home-track-description').textContent = track.description;
  }
  function choose(track: TrackDefinition) {
    rankingTrack.value = track.id;
    rankingTrack.dispatchEvent(new Event('change'));
  }

  for (const track of TRACKS) {
    rankingTrack.append(new Option(track.name, track.id));
    const card = document.createElement('button'), thumb = document.createElement('img'), name = document.createElement('span');
    card.type = 'button';
    card.className = 'home-card';
    thumb.src = `/tracks/${track.id}-small.webp`;
    thumb.alt = '';
    thumb.width = 400; thumb.height = 225;
    name.textContent = track.name;
    card.append(thumb, name);
    card.addEventListener('click', () => { picked = track; choose(track); });
    cards.set(track.id, card);
    strip.append(card);
  }
  rankingTrack.addEventListener('change', event => {
    // A real change comes from the menu; ours comes from the timer or a card.
    if (event.isTrusted) picked = getTrack(rankingTrack.value);
    show(getTrack(rankingTrack.value));
  });
  show(getTrack(rankingTrack.value));

  // Tour the tracks until the player shows a preference.
  setInterval(() => {
    if (picked || screen.hidden || document.hidden || reducedMotion.matches || screen.contains(document.activeElement) && document.activeElement !== $('start-button')) return;
    choose(TRACKS[(TRACKS.findIndex(track => track.id === rankingTrack.value) + 1) % TRACKS.length]);
  }, ROTATE_MS);

  /** The track the player deliberately chose, or nothing if they left the tour running. */
  return { chosen: () => picked };
}
