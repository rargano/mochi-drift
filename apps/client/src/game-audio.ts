import type { TrackDefinition } from '@mochi-drift/shared';
import { createRaceMusic } from './race-music';

export function createGameAudio() {
  let context: AudioContext | undefined;
  let master: GainNode, engine: OscillatorNode, engineGain: GainNode;
  let music: ReturnType<typeof createRaceMusic> | undefined;
  let enabled = true, ducked = false;
  const level = () => !enabled || document.hidden ? 0 : ducked ? .1 : .35;
  // RAF can stop entirely in a hidden tab; silence independently of the game loop.
  document.addEventListener('visibilitychange', () => {
    if (context) master.gain.setTargetAtTime(level(), context.currentTime, .02);
  });
  function tone(frequency: number, duration = .15, delay = 0, type: OscillatorType = 'sine') {
    if (!context || !enabled || document.hidden) return;
    const osc = context.createOscillator(), gain = context.createGain();
    osc.type = type; osc.frequency.value = frequency;
    const now = context.currentTime + delay;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.09, now + .015); gain.gain.exponentialRampToValueAtTime(.001, now + duration);
    osc.connect(gain); gain.connect(master); osc.start(now); osc.stop(now + duration);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
  return {
    start() {
      try {
        if (!context) {
          context = new AudioContext(); master = context.createGain(); master.gain.value = level(); master.connect(context.destination);
          engine = context.createOscillator(); engine.type = 'triangle'; engineGain = context.createGain(); engineGain.gain.value = 0;
          engine.connect(engineGain); engineGain.connect(master); engine.start();
          music = createRaceMusic(context, master);
        }
        void context.resume().catch(() => {});
      } catch { /* Audio is optional; racing remains available. */ }
    },
    toggle() { enabled = !enabled; if (context) master.gain.setTargetAtTime(level(), context.currentTime, .05); return enabled; },
    /** Lowers everything while a friend is talking. */
    duck(on: boolean) { if (on === ducked) return; ducked = on; if (context) master.gain.setTargetAtTime(level(), context.currentTime, on ? .06 : .3); },
    effect(kind: 'hit' | 'boost' | 'finish' | 'start') {
      if (kind === 'hit') { tone(90, .2, 0, 'sawtooth'); tone(55, .12, .05, 'triangle'); }
      else if (kind === 'boost') [330,660,990].forEach((f,i) => tone(f,.2,i*.07,'triangle'));
      else if (kind === 'finish') [523,659,784,1047].forEach((f,i) => tone(f,.4,i*.15));
      else tone(880,.25);
    },
    /** Starts the track's song from the top, or fades the music out. */
    playMusic(environment: TrackDefinition['environment']) { music?.play(environment); },
    stopMusic() { music?.stop(); },
    update(speed: number, active: boolean, lastLap = false) {
      if (!context) return;
      const audible = active && !document.hidden;
      engine.frequency.setTargetAtTime(65 + Math.abs(speed) * 8, context.currentTime, .1);
      engineGain.gain.setTargetAtTime(audible ? .045 : 0, context.currentTime, .05);
      if (audible) music?.schedule(lastLap);
    },
  };
}
