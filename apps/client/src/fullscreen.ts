/** Full screen for the whole page. Safari before 16.4 only knows the webkit names, and iPhones offer neither. */
type Page = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?(): void };
type Root = HTMLElement & { webkitRequestFullscreen?(): void };

/** Every button given shows the same state. They stay hidden where the browser cannot go full screen. */
export function createFullscreen(buttons: Iterable<HTMLButtonElement>, onEnter: () => void, page: Page = document) {
  const all = [...buttons], root = page.documentElement as Root;
  const supported = Boolean(page.fullscreenEnabled || page.webkitFullscreenEnabled);
  const active = () => Boolean(page.fullscreenElement ?? page.webkitFullscreenElement);
  let leftByChoice = false;

  function draw() {
    const full = active(), name = full ? 'ย่อจอ' : 'เต็มจอ';
    for (const button of all) {
      button.classList.toggle('is-full', full);
      button.setAttribute('aria-label', name);
      button.title = name;
      const label = button.querySelector('span');
      if (label) label.textContent = name;
    }
  }
  async function enter() {
    if (!supported || active()) return;
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
      else root.webkitRequestFullscreen?.();
    } catch { /* Refused: the buttons still show the real state. */ }
  }
  async function toggle() {
    leftByChoice = active();
    if (!leftByChoice) {
      await enter();
      onEnter();
      return;
    }
    try {
      if (page.exitFullscreen) await page.exitFullscreen();
      else page.webkitExitFullscreen?.();
    } catch { /* Already left, for example with Escape. */ }
  }

  for (const button of all) {
    button.hidden = !supported;
    button.addEventListener('click', event => {
      // A button that keeps the focus would take the arrow keys and Space away from the kart.
      if (event.detail > 0) button.blur();
      void toggle();
    });
  }
  for (const type of ['fullscreenchange', 'webkitfullscreenchange']) page.addEventListener(type, draw);
  draw();
  return {
    supported,
    /** For a race that opens full screen by itself: does nothing once the player has chosen the small view. */
    async enterForRace() { if (!leftByChoice) await enter(); },
  };
}
