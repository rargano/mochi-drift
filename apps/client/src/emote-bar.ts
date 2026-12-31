import { EMOTES, isValidEmoteId, type EmoteId } from '@mochi-drift/shared';

const COOLDOWN_MS = 1000, SHOW_MS = 2800;

/** Runs once per press. A second finger never produces a click, so a phone player holding the pedals needs the pointer event. */
function onPress(button: HTMLElement, action: () => void) {
  let touchedAt = -Infinity;
  button.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    touchedAt = performance.now();
    action();
  });
  button.addEventListener('click', () => {
    // A focused button would swallow the space bar, which is the drift key.
    button.blur();
    if (performance.now() - touchedAt > 700) action();
  });
}

/** The emoji button with its six choices, and the bubbles that show what each player sent. */
export function createEmoteBar(root: HTMLElement, feed: HTMLElement, send: (emote: EmoteId) => boolean) {
  const toggle = root.querySelector<HTMLButtonElement>('#emote-toggle')!, menu = root.querySelector<HTMLElement>('#emote-menu')!;
  const lobbySlot = root.parentElement!, hiding = new Map<string, ReturnType<typeof setTimeout>>();
  let sentAt = -Infinity, racing = false;

  function open(value: boolean) {
    menu.hidden = !value;
    toggle.setAttribute('aria-expanded', String(value));
  }

  function show(side: 'me' | 'peer', name: string, id: unknown) {
    const emote = EMOTES.find(item => item.id === id);
    if (!emote) return;
    clearTimeout(hiding.get(side));
    feed.querySelector(`.${side}`)?.remove();
    const bubble = document.createElement('p'), face = document.createElement('span'), text = document.createElement('strong'), who = document.createElement('small');
    bubble.className = `emote-bubble ${side}`;
    face.textContent = emote.face;
    text.textContent = emote.text;
    who.textContent = name;
    bubble.append(face, text, who);
    feed.append(bubble);
    hiding.set(side, setTimeout(() => bubble.remove(), SHOW_MS));
  }

  function choose(id: EmoteId) {
    open(false);
    const now = performance.now();
    if (now - sentAt < COOLDOWN_MS || !send(id)) return;
    sentAt = now;
    show('me', 'คุณ', id);
  }

  EMOTES.forEach((emote, index) => {
    const button = document.createElement('button'), face = document.createElement('span'), text = document.createElement('small');
    button.type = 'button';
    button.setAttribute('aria-label', emote.text);
    button.setAttribute('aria-keyshortcuts', String(index + 1));
    face.textContent = emote.face;
    text.textContent = emote.text;
    button.append(face, text);
    onPress(button, () => choose(emote.id));
    menu.append(button);
  });
  onPress(toggle, () => open(menu.hidden));
  addEventListener('keydown', event => {
    if (root.hidden) return;
    if (event.code === 'Escape' && !menu.hidden) { open(false); return; }
    // In the lobby the digits may be meant for a form field.
    const digit = /^(?:Digit|Numpad)([1-6])$/.exec(event.code);
    if (!digit || !racing || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    choose(EMOTES[Number(digit[1]) - 1].id);
  });

  return {
    receive(name: string, id: unknown) { if (!root.hidden && isValidEmoteId(id)) show('peer', name, id); },
    place(visible: boolean, inRace: boolean) {
      root.hidden = !visible;
      racing = inRace;
      if (!visible) {
        open(false);
        hiding.forEach(clearTimeout);
        feed.replaceChildren();
      }
      const home = inRace ? document.getElementById('app')! : lobbySlot;
      if (root.parentElement !== home) { open(false); home.append(root); }
      root.classList.toggle('in-race', inRace);
    },
  };
}
