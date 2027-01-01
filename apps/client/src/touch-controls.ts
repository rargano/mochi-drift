/** On-screen steering wheel (called the joystick in the game's menus), pedals and item button for phones and tablets. */

const DEVICE_KEY = 'mochi-drift-device-v1';
/** The wheel turns this far each way; full lock steers as hard as a held arrow key. */
export const WHEEL_LOCK = 100;
const DEAD_ZONE = 4, FULL_STEER = 92, STEER_CURVE = 1.5;
/** Share of the wheel's width at which a finger turns it one to one; about where the rim is. */
const FULL_GRIP = .36;

export type DeviceMode = 'pc' | 'mobile';

/** The last choice wins; otherwise guess from whether the main pointer is a finger. */
export function preferredDevice(): DeviceMode {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved === 'pc' || saved === 'mobile') return saved;
  } catch { /* Storage may be disabled. */ }
  return matchMedia('(pointer: coarse)').matches ? 'mobile' : 'pc';
}
export function rememberDevice(mode: DeviceMode) {
  try { localStorage.setItem(DEVICE_KEY, mode); } catch { /* Storage may be disabled. */ }
}

const HUD_KEY = 'mochi-drift-hud-v1';
/** Percent values, within the ranges of the two sliders in the settings panel. */
export type HudLook = { size: number; opacity: number };
export const DEFAULT_HUD: Readonly<HudLook> = { size: 80, opacity: 75 };

/** Anything missing, damaged or out of range falls back to something playable. */
export function cleanHud(value: unknown): HudLook {
  const { size, opacity } = (value ?? {}) as Partial<HudLook>;
  const pick = (x: unknown, low: number, high: number, usual: number) => typeof x === 'number' && Number.isFinite(x) ? Math.min(high, Math.max(low, x)) : usual;
  return { size: pick(size, 60, 120, DEFAULT_HUD.size), opacity: pick(opacity, 20, 100, DEFAULT_HUD.opacity) };
}
export function savedHud(): HudLook {
  try { return cleanHud(JSON.parse(localStorage.getItem(HUD_KEY) ?? 'null')); } catch { return { ...DEFAULT_HUD }; }
}
export function rememberHud(look: HudLook) {
  try { localStorage.setItem(HUD_KEY, JSON.stringify(look)); } catch { /* Storage may be disabled. */ }
}

/** New wheel angle in degrees (clockwise positive) after a finger moves around the hub. */
export function turnWheel(angle: number, from: number, to: number, grip = 1) {
  const delta = (((to - from + 540) % 360 + 360) % 360 - 180) * grip;
  return Math.max(-WHEEL_LOCK, Math.min(WHEEL_LOCK, angle + delta));
}
/** Near the hub a small slide sweeps a wide angle, so the wheel turns by how far the thumb moved instead. */
export function wheelGrip(distance: number, width: number) {
  return Math.min(1, distance / (width * FULL_GRIP));
}
/** How quickly the kart takes up the wheel. Straightening is faster than turning in, so it does not slide on past a corner. */
export function wheelResponse(current: number, target: number) {
  return Math.abs(target) < Math.abs(current) || target * current < 0 ? 16 : 9;
}
/** Steering for a wheel angle: 1 is full left and -1 full right, matching the keyboard. Gentle around the middle, for small corrections. */
export function steerFromWheel(angle: number) {
  const size = Math.max(0, Math.abs(angle) - DEAD_ZONE) / (FULL_STEER - DEAD_ZONE);
  return size === 0 ? 0 : -Math.sign(angle) * Math.min(1, size) ** STEER_CURVE;
}

const PEDALS = ['gas', 'brake', 'drift'] as const;
type Pedal = typeof PEDALS[number];

export function createTouchControls(root: HTMLElement, actions: { throwRock(): void; reset(): void; centerTilt(): void }) {
  const find = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const wheel = find<HTMLElement>('.touch-wheel'), face = find<SVGElement>('.touch-wheel svg');
  const pedalArea = find<HTMLElement>('.touch-pedals'), tiltArea = find<HTMLElement>('.touch-tilt'), item = find<HTMLButtonElement>('.touch-item');
  const pedals = new Map(PEDALS.map(name => [name, find<HTMLElement>(`[data-pedal="${name}"]`)]));
  const pressed = new Map<number, Pedal>();
  let wheelPointer: number | undefined, wheelAngle = 0, fingerAngle: number | undefined, fingerGrip = 1;

  const held = (name: Pedal) => [...pressed.values()].includes(name);
  function drawPedals() { for (const [name, element] of pedals) element.classList.toggle('is-pressed', held(name)); }
  function drawWheel() { face.style.transform = `rotate(${wheelAngle}deg)`; }

  /** Finger direction around the hub. Too close to the hub it jumps about, so it is ignored. */
  function angleAt(event: PointerEvent) {
    const box = wheel.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top - box.height / 2;
    const distance = Math.hypot(x, y);
    fingerGrip = wheelGrip(distance, box.width);
    return distance < box.width * .12 ? undefined : Math.atan2(y, x) * 180 / Math.PI;
  }
  function releaseWheel() {
    wheelPointer = fingerAngle = undefined;
    wheelAngle = 0;
    wheel.classList.remove('is-held');
    drawWheel();
  }
  wheel.addEventListener('pointerdown', event => {
    if (wheelPointer !== undefined) return;
    wheelPointer = event.pointerId;
    wheel.setPointerCapture(event.pointerId);
    wheel.classList.add('is-held');
    fingerAngle = angleAt(event);
  });
  wheel.addEventListener('pointermove', event => {
    if (event.pointerId !== wheelPointer) return;
    const next = angleAt(event);
    if (next !== undefined && fingerAngle !== undefined) wheelAngle = turnWheel(wheelAngle, fingerAngle, next, fingerGrip);
    fingerAngle = next;
    drawWheel();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    wheel.addEventListener(type, event => { if (event.pointerId === wheelPointer) releaseWheel(); });
  }

  /** A thumb can slide from one pedal to another without lifting. */
  function press(event: PointerEvent) {
    for (const [name, element] of pedals) {
      const box = element.getBoundingClientRect();
      if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) {
        pressed.set(event.pointerId, name);
        drawPedals();
        return;
      }
    }
  }
  // Each pedal listens for itself, so it works on either side of the screen.
  for (const pedal of pedals.values()) {
    pedal.addEventListener('pointerdown', event => {
      pedal.setPointerCapture(event.pointerId);
      press(event);
    });
    pedal.addEventListener('pointermove', event => { if (pressed.has(event.pointerId)) press(event); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      pedal.addEventListener(type, event => { if (pressed.delete(event.pointerId)) drawPedals(); });
    }
  }

  // Act on touch, not on release, so a throw leaves when the thumb lands.
  item.addEventListener('pointerdown', () => actions.throwRock());
  item.addEventListener('click', event => { if (event.detail === 0) actions.throwRock(); });
  find<HTMLButtonElement>('.tilt-center').addEventListener('click', () => actions.centerTilt());
  const tiltDot = find<HTMLElement>('.tilt-gauge i');
  find<HTMLButtonElement>('.touch-reset').addEventListener('click', () => actions.reset());
  root.addEventListener('contextmenu', event => event.preventDefault());

  function clear() {
    pressed.clear();
    drawPedals();
    releaseWheel();
  }

  return {
    steer: () => steerFromWheel(wheelAngle),
    // Drifting only works at speed, so its button keeps the throttle down too.
    throttle: () => held('gas') || held('drift') && !held('brake'),
    brake: () => held('brake'),
    drift: () => held('drift'),
    /** Shows how far a leaning phone is steering: 1 is full left. */
    drawTilt(steer: number) { tiltDot.style.transform = `translateX(${-steer * 100}%)`; },
    show(visible: boolean) { if (root.hidden === visible) root.hidden = !visible; },
    setRock(ready: boolean) {
      item.classList.toggle('is-ready', ready);
      item.setAttribute('aria-label', ready ? 'ปาก้อนหิน' : 'ยังไม่มีก้อนหิน');
    },
    /** Leaning leaves the left thumb free, so drifting moves over to it. With the joystick it stays above the pedals. */
    setTilting(tilting: boolean) {
      const drift = pedals.get('drift')!, side = tilting ? tiltArea : pedalArea;
      if (drift.parentElement === side) return;
      // A moved button never hears the finger lift.
      clear();
      side.append(drift);
    },
    clear,
  };
}
