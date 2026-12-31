/** Steering by leaning the phone like a steering wheel, as an alternative to the on-screen joystick. */

const STEER_KEY = 'mochi-drift-steer-v1';
const DEAD_ZONE = 2, FULL_LEAN = 27, STEER_CURVE = 1.3, MAX_CENTER = 20, FIRST_READING_MS = 1500;

export type SteerMode = 'joystick' | 'tilt';
/** Sensitivity in percent, within the range of its slider. */
export type SteerChoice = { mode: SteerMode; sensitivity: number };
export type TiltProblem = 'denied' | 'missing';

export function cleanSteerChoice(value: unknown): SteerChoice {
  const { mode, sensitivity } = (value ?? {}) as Partial<SteerChoice>;
  return {
    mode: mode === 'tilt' ? 'tilt' : 'joystick',
    sensitivity: typeof sensitivity === 'number' && Number.isFinite(sensitivity) ? Math.min(150, Math.max(60, sensitivity)) : 100,
  };
}
export function savedSteerChoice(): SteerChoice {
  try { return cleanSteerChoice(JSON.parse(localStorage.getItem(STEER_KEY) ?? 'null')); } catch { return cleanSteerChoice(null); }
}
export function rememberSteerChoice(choice: SteerChoice) {
  try { localStorage.setItem(STEER_KEY, JSON.stringify(choice)); } catch { /* Storage may be disabled. */ }
}

/**
 * How far the right edge of the picture leans down, in degrees. It compares that edge with gravity, so it does not matter
 * whether the phone stands upright or lies back in the hands. `screenAngle` is how far the page is turned on the device.
 */
export function leanAngle(beta: number, gamma: number, screenAngle: number) {
  const rad = Math.PI / 180, b = beta * rad, g = gamma * rad, s = screenAngle * rad;
  const upAlongRightEdge = -Math.cos(b) * Math.sin(g) * Math.cos(s) - Math.sin(b) * Math.sin(s);
  return -Math.asin(Math.max(-1, Math.min(1, upAlongRightEdge))) / rad;
}
/** Steering for a lean: 1 is full left and -1 full right, matching the joystick and the keyboard. */
export function steerFromLean(lean: number, center: number, sensitivity: number) {
  const turn = lean - center, full = FULL_LEAN * 100 / sensitivity;
  const size = Math.max(0, Math.abs(turn) - DEAD_ZONE) / (full - DEAD_ZONE);
  return size === 0 ? 0 : -Math.sign(turn) * Math.min(1, size) ** STEER_CURVE;
}

type AskingEvent = typeof DeviceOrientationEvent & { requestPermission?(): Promise<PermissionState> };
const screenAngle = () => typeof window.orientation === 'number' ? window.orientation : screen.orientation?.angle ?? 0;

export function createTiltSteering(onReading: () => void) {
  let lean: number | undefined, center = 0, sensitivity = 100, listening = false, attempt = 0;
  let firstReading: (() => void) | undefined;

  function read(event: DeviceOrientationEvent) {
    // A computer without the sensor may still send one empty event.
    if (event.beta === null || event.gamma === null) return;
    lean = leanAngle(event.beta, event.gamma, screenAngle());
    firstReading?.();
    onReading();
  }
  function stop() {
    attempt++;
    removeEventListener('deviceorientation', read);
    listening = false;
    lean = undefined;
    center = 0;
  }
  return {
    /** Must run inside a tap: iPhones only ask for permission then. Resolves with what went wrong, if anything. */
    async start(): Promise<TiltProblem | undefined> {
      if (listening && lean !== undefined) return undefined;
      if (typeof DeviceOrientationEvent === 'undefined') return 'missing';
      stop();
      const mine = attempt;
      try {
        const answer = await (DeviceOrientationEvent as AskingEvent).requestPermission?.();
        if (answer && answer !== 'granted') return 'denied';
      } catch { return 'denied'; }
      if (mine !== attempt) return undefined;
      addEventListener('deviceorientation', read);
      listening = true;
      const heard = await new Promise<boolean>(resolve => {
        const timer = setTimeout(() => resolve(false), FIRST_READING_MS);
        firstReading = () => { clearTimeout(timer); resolve(true); };
      });
      firstReading = undefined;
      if (mine !== attempt || heard) return undefined;
      stop();
      return 'missing';
    },
    stop,
    steer: () => lean === undefined ? 0 : steerFromLean(lean, center, sensitivity),
    /** The way the phone is held right now becomes straight ahead. */
    setCenter() { center = Math.max(-MAX_CENTER, Math.min(MAX_CENTER, lean ?? 0)); onReading(); },
    setSensitivity(value: number) { sensitivity = value; },
  };
}
