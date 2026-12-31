import type { TrackDefinition } from '@mochi-drift/shared';

/**
 * Race music, played live by Web Audio from the notes below. No sound files.
 * Melodies are written as `degree:length`, with length in sixteenth notes, `.` for a
 * rest and degree 7 one octave above degree 0 of the scale.
 */
type Song = Readonly<{
  bpm: number; root: number; scale: readonly number[];
  verse: readonly number[]; chorus: readonly number[];
  riff: readonly string[]; hook: readonly string[];
  /** Hand-drum accents that give a track its flavour. */
  drum?: readonly number[];
}>;
const MINOR = [0, 2, 3, 5, 7, 8, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11], HIJAZ = [0, 1, 4, 5, 7, 8, 10];

const TURBO: Song = {
  bpm: 160, root: 57, scale: MINOR, verse: [0, 0, 5, 6], chorus: [5, 6, 4, 0],
  riff: ['7:2 .:1 7:1 9:2 7:2 10:2 9:2 7:2 6:2', '7:2 .:1 7:1 9:2 10:2 11:4 .:4', '9:2 .:1 9:1 10:2 9:2 7:4 5:4', '8:2 .:1 8:1 10:2 8:2 6:4 .:4'],
  hook: ['9:3 9:3 8:2 7:2 8:2 9:4', '10:3 10:3 9:2 8:2 9:2 10:4', '11:3 11:3 10:2 8:4 6:4', '7:6 .:2 7:2 8:2 9:2 10:2', '11:3 9:3 7:2 9:2 11:2 12:4', '13:3 11:3 10:2 8:2 10:2 13:4', '11:3 10:3 8:2 11:4 13:4', '14:8 .:4 11:2 13:2'],
};
const DESERT: Song = {
  bpm: 150, root: 52, scale: HIJAZ, verse: [0, 0, 1, 0], chorus: [1, 0, 3, 0], drum: [0, 3, 6, 7, 10, 12, 14],
  riff: ['7:3 8:1 9:2 8:2 7:4 .:4', '7:3 8:1 9:2 10:2 9:2 8:2 7:4', '8:3 9:1 10:2 9:2 8:4 .:4', '9:2 8:2 7:2 8:2 7:4 .:4'],
  hook: ['10:2 9:1 8:1 10:4 12:3 11:3 10:2', '11:4 9:2 8:2 7:4 9:4', '10:2 11:2 12:2 11:2 10:3 12:3 14:2', '11:8 .:2 9:2 10:2 11:2', '12:2 11:1 10:1 12:4 13:3 12:3 10:2', '11:3 12:3 11:2 9:4 8:4', '10:2 12:2 14:4 13:2 12:2 10:4', '11:2 10:2 9:2 8:2 7:8'],
};
/** Five-note Thai-style melody over a driving beat. */
const LANNA: Song = {
  bpm: 156, root: 59, scale: MINOR, verse: [0, 0, 5, 6], chorus: [0, 5, 2, 6], drum: [0, 4, 6, 10, 12, 14, 15],
  riff: ['7:2 9:2 10:2 11:2 .:2 11:2 10:2 9:2', '10:4 9:2 7:2 .:8', '9:2 10:2 11:2 13:2 .:2 11:2 10:2 9:2', '10:4 11:2 10:2 .:8'],
  hook: ['11:2 10:2 9:2 10:2 11:4 13:4', '11:2 10:2 9:2 7:2 9:8', '9:2 10:2 11:2 13:2 14:4 13:4', '11:3 10:3 9:2 10:4 .:4', '14:2 13:2 11:2 13:2 14:4 16:4', '14:2 13:2 11:2 10:2 9:4 7:4', '9:2 10:2 11:4 13:2 11:2 10:4', '11:2 10:2 9:2 6:2 7:8'],
};
const SUNNY: Song = {
  bpm: 164, root: 50, scale: MAJOR, verse: [0, 3, 5, 4], chorus: [0, 4, 5, 3],
  riff: ['7:2 9:2 11:2 9:2 .:2 9:2 11:4', '10:2 12:2 14:2 12:2 .:2 12:2 10:4', '12:2 14:2 12:2 9:2 .:2 9:2 12:4', '11:4 13:4 15:4 .:4'],
  hook: ['11:2 11:1 .:1 9:2 11:2 14:4 11:4', '13:3 11:3 8:2 11:4 .:4', '12:2 12:1 .:1 14:2 12:2 16:4 14:4', '14:3 12:3 10:2 12:4 11:4', '11:2 11:1 .:1 9:2 11:2 14:4 16:4', '15:3 13:3 11:2 13:2 15:2 13:4', '14:3 16:3 14:2 12:4 14:4', '17:3 16:3 14:2 14:8'],
};
export const SONGS: Record<TrackDefinition['environment'], Song> = {
  giza: DESERT, chiangmai: LANNA, khaoyai: LANNA, korat: TURBO, bangkok: TURBO, phahon: TURBO, pattaya: SUNNY, benjakitti: SUNNY, campus: SUNNY,
};

/** Bars in play order. After the first pass the song repeats from the verse. */
type Part = 'intro' | 'verse' | 'chorus' | 'break' | 'final';
const FORM: readonly Part[] = [...Array<Part>(2).fill('intro'), ...Array<Part>(8).fill('verse'), ...Array<Part>(8).fill('chorus'), ...Array<Part>(2).fill('break'), ...Array<Part>(8).fill('final')];
const LOOP_FROM = 2;

export function parseBar(bar: string) {
  let step = 0;
  return bar.split(' ').map(token => {
    const [degree, length] = token.split(':'), note = { step, degree: degree === '.' ? undefined : Number(degree), length: Number(length) };
    step += note.length;
    return note;
  });
}
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const pitch = (song: Song, degree: number) => song.root + song.scale[((degree % 7) + 7) % 7] + Math.floor(degree / 7) * 12;

export function createRaceMusic(context: BaseAudioContext, output: AudioNode) {
  const bus = context.createGain(), glue = context.createDynamicsCompressor();
  bus.gain.value = 0;
  glue.threshold.value = -9; glue.knee.value = 6; glue.ratio.value = 2.5; glue.attack.value = .012; glue.release.value = .11;
  // Rounds off drum peaks, so the whole mix can sit louder without clipping.
  const soften = context.createWaveShaper(), curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * 2.4) * .8;
  soften.curve = curve;
  bus.connect(glue); glue.connect(soften); soften.connect(output);
  /** Everything but the drums dips on each kick, which makes the track pump. */
  const pumped = context.createGain(); pumped.connect(bus);
  const echo = context.createDelay(1), feedback = context.createGain(), wet = context.createGain();
  feedback.gain.value = .34; wet.gain.value = .26;
  echo.connect(feedback); feedback.connect(echo); echo.connect(wet); wet.connect(pumped);

  const hiss = context.createBuffer(1, context.sampleRate, context.sampleRate), samples = hiss.getChannelData(0);
  let seed = 77;
  for (let i = 0; i < samples.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; samples[i] = seed / 2147483648 - 1; }

  function envelope(at: number, peak: number, length: number, attack = .003) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, at); gain.gain.linearRampToValueAtTime(peak, at + attack); gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    return gain;
  }
  function osc(type: OscillatorType, frequency: number, at: number, length: number, into: AudioNode, detune = 0) {
    const node = context.createOscillator();
    node.type = type; node.frequency.setValueAtTime(frequency, at); node.detune.value = detune;
    node.connect(into); node.start(at); node.stop(at + length + .02);
    return node;
  }
  function noise(at: number, peak: number, length: number, kind: BiquadFilterType, frequency: number, attack = .001) {
    const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = envelope(at, peak, length, attack);
    source.buffer = hiss; source.loop = true; filter.type = kind; filter.frequency.setValueAtTime(frequency, at);
    source.connect(filter); filter.connect(gain); gain.connect(bus);
    source.start(at, (at * 7.3) % .9); source.stop(at + length + .02);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    return filter;
  }
  const free = (node: OscillatorNode, ...others: AudioNode[]) => { node.onended = () => { node.disconnect(); others.forEach(other => other.disconnect()); }; };

  function kick(at: number, beat: number) {
    const gain = envelope(at, 1.05, .27), body = osc('sine', 165, at, .28, gain);
    body.frequency.exponentialRampToValueAtTime(46, at + .09);
    gain.connect(bus); free(body, gain);
    noise(at, .22, .018, 'highpass', 3000);
    pumped.gain.setValueAtTime(.38, at); pumped.gain.linearRampToValueAtTime(1, at + beat * .62);
  }
  function snare(at: number, peak = .55) {
    noise(at, peak, .17, 'highpass', 1500); noise(at + .012, peak * .55, .1, 'bandpass', 1900);
    const gain = envelope(at, peak * .75, .11), body = osc('triangle', 210, at, .12, gain);
    body.frequency.exponentialRampToValueAtTime(150, at + .08);
    gain.connect(bus); free(body, gain);
  }
  function handDrum(at: number, high: boolean) {
    const gain = envelope(at, high ? .16 : .3, high ? .09 : .17), body = osc('sine', high ? 420 : 190, at, .18, gain);
    body.frequency.exponentialRampToValueAtTime(high ? 330 : 120, at + .07);
    gain.connect(bus); free(body, gain);
    if (high) noise(at, .1, .04, 'bandpass', 3200);
  }
  function bass(note: number, at: number, length: number) {
    const filter = context.createBiquadFilter(), gain = envelope(at, .42, length);
    filter.type = 'lowpass'; filter.Q.value = 5; filter.frequency.setValueAtTime(1500, at); filter.frequency.exponentialRampToValueAtTime(240, at + length);
    const saw = osc('sawtooth', hertz(note), at, length, filter), sub = osc('square', hertz(note), at, length, filter, 6);
    filter.connect(gain); gain.connect(pumped); free(sub); free(saw, filter, gain);
  }
  function stab(notes: readonly number[], at: number, length: number, peak: number, bright: number) {
    const filter = context.createBiquadFilter(), gain = envelope(at, peak, length, .006);
    filter.type = 'lowpass'; filter.Q.value = 1.2; filter.frequency.setValueAtTime(bright, at); filter.frequency.exponentialRampToValueAtTime(bright * .3, at + length);
    notes.forEach((note, i) => { for (const cents of [-9, 9]) { const saw = osc('sawtooth', hertz(note), at, length, filter, cents); if (i || cents > 0) free(saw); else free(saw, filter, gain); } });
    filter.connect(gain); gain.connect(pumped);
  }
  function lead(note: number, at: number, length: number, peak: number) {
    const filter = context.createBiquadFilter(), gain = context.createGain(), hold = Math.max(.05, length - .05);
    filter.type = 'lowpass'; filter.Q.value = 2; filter.frequency.setValueAtTime(5200, at); filter.frequency.exponentialRampToValueAtTime(2600, at + length);
    gain.gain.setValueAtTime(.0001, at); gain.gain.linearRampToValueAtTime(peak, at + .012); gain.gain.linearRampToValueAtTime(peak * .72, at + hold); gain.gain.linearRampToValueAtTime(.0001, at + length);
    const voices = ([['sawtooth', -7], ['sawtooth', 7], ['square', 0]] as const).map(([type, cents]) => ({ cents, node: osc(type, hertz(note), at, length, filter, cents) }));
    // Long notes gain a little vibrato near the end.
    if (length > .3) for (const { cents, node } of voices) {
      node.detune.setValueAtTime(cents, at + .15);
      for (let t = .195, up = true; t < length; t += .045, up = !up) node.detune.linearRampToValueAtTime(cents + (up ? 16 : -16), at + t);
    }
    filter.connect(gain); gain.connect(pumped); gain.connect(echo);
    free(voices[1].node); free(voices[2].node); free(voices[0].node, filter, gain);
  }
  function arp(note: number, at: number) {
    const gain = envelope(at, .055, .09), voice = osc('square', hertz(note), at, .1, gain);
    gain.connect(pumped); gain.connect(echo); free(voice, gain);
  }

  let song: Song | undefined, step = 0, nextAt = 0, finalLap = false, lifted = false;
  function playStep(current: Song, at: number, sixteenth: number) {
    const bar = Math.floor(step / 16), s = step % 16, beat = sixteenth * 4;
    const part = FORM[bar], inPart = bar - FORM.indexOf(part), full = part === 'chorus' || part === 'final', last = FORM[bar + 1] !== part;
    // The last lap moves up a tone.
    const shift = lifted ? 2 : 0;
    const chord = part === 'intro' ? current.verse[0] : part === 'break' ? current.chorus[inPart % 4] : (full ? current.chorus : current.verse)[inPart % 4];
    const triad = [chord, chord + 2, chord + 4].map(degree => pitch(current, degree) + shift + (current.root < 55 ? 12 : 0));

    // Drums.
    if (part === 'break') {
      if (s % 8 === 0 && inPart === 0) kick(at, beat);
      // Snare roll into the drop.
      if (inPart === 0 ? s % 4 === 0 && s > 7 : s < 8 ? s % 2 === 0 : true) snare(at, .16 + (inPart * 16 + s) / 32 * .4);
      if (step % 16 === 0 && inPart === 0) noise(at, .2, sixteenth * 32, 'bandpass', 500, sixteenth * 30).frequency.exponentialRampToValueAtTime(7000, at + sixteenth * 32);
    } else {
      if (s % 4 === 0) kick(at, beat);
      if (part !== 'intro' && s % 8 === 4) snare(at);
      if (last && part !== 'intro' && s > 11) snare(at, .26 + (s - 12) * .08);
      if (s % 4 === 2) noise(at, .2, .13, 'highpass', 7500); else noise(at, s % 2 ? .055 : .1, .035, 'highpass', 9000);
      if (inPart === 0 && s === 0) noise(at, .36, 1.5, 'highpass', 4800);
      if (current.drum?.includes(s)) handDrum(at, s % 4 !== 0);
    }

    // Octave-jumping bass on every eighth, with sixteenth pick-ups in the full sections.
    if (part !== 'break') {
      // Kept between A1 and G#2, where small speakers can still follow it.
      const low = 33 + (pitch(current, chord) + shift - 33) % 12;
      if (s % 2 === 0) bass(low + (s % 4 === 2 ? 12 : 0), at, sixteenth * 1.8);
      else if (full && (s === 7 || s === 15)) bass(low + 12, at, sixteenth * .9);
    }
    if (full ? [0, 3, 6, 10, 12].includes(s) : part === 'break' ? s === 0 : [2, 6, 10, 14].includes(s)) stab(triad, at, part === 'break' ? sixteenth * 14 : full ? sixteenth * 2.4 : sixteenth * 1.4, full ? .075 : .06, full ? 5200 : 2600);
    if (part === 'final' || (full && finalLap) || part === 'break') arp(triad[[0, 1, 2, 1][s % 4]] + 12 + (s % 8 > 3 ? 12 : 0), at);

    const tune = part === 'verse' ? current.riff[inPart % 4] : full ? current.hook[inPart % 8] : undefined;
    for (const note of tune ? parseBar(tune) : []) if (note.step === s && note.degree !== undefined) {
      const key = pitch(current, note.degree) + shift, length = note.length * sixteenth * .94;
      // Lead melodies sit between A4 and roughly C6 whichever key the song is in.
      lead(key, at, length, part === 'verse' ? .1 : .13);
      if (part === 'final') lead(key + 12, at, length, .05);
    }
  }
  return {
    play(environment: TrackDefinition['environment']) {
      song = SONGS[environment]; step = 0; nextAt = context.currentTime + .06; finalLap = lifted = false;
      echo.delayTime.value = 60 / song.bpm * .75;
      bus.gain.cancelScheduledValues(context.currentTime); bus.gain.setTargetAtTime(.42, context.currentTime, .01);
    },
    stop() { song = undefined; bus.gain.cancelScheduledValues(context.currentTime); bus.gain.setTargetAtTime(0, context.currentTime, .12); },
    /** Queues notes a little ahead of the clock. Call every frame while racing; not calling it pauses the song. */
    schedule(lastLap = false, ahead = .16) {
      if (!song) return;
      const now = context.currentTime;
      finalLap = lastLap;
      // After a pause, carry on from the same place rather than rushing to catch up.
      if (nextAt < now) nextAt = now + .03;
      while (nextAt < now + ahead) {
        if (step % 16 === 0) lifted = finalLap;
        const sixteenth = 15 / (song.bpm * (lifted ? 1.05 : 1));
        playStep(song, nextAt, sixteenth);
        nextAt += sixteenth;
        if (++step >= FORM.length * 16) step = LOOP_FROM * 16;
      }
    },
  };
}
