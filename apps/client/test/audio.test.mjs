import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '@mochi-drift/shared';
import { createGameAudio } from '../src/game-audio.ts';
import { SONGS, createRaceMusic, parseBar } from '../src/race-music.ts';

const param=()=>({value:0, setValueAtTime(v){this.value=v;},linearRampToValueAtTime(v){this.value=v;},exponentialRampToValueAtTime(v){assert.ok(v>0);this.value=v;},setTargetAtTime(v){this.value=v;},cancelScheduledValues(){}});
const node=(extra={})=>({connect(){},disconnect(){},...extra});
/** The parts of an audio context that the music needs. */
const musicNodes={
  sampleRate:8000,
  createDynamicsCompressor:()=>node({threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}),
  createWaveShaper:()=>node(), createDelay:()=>node({delayTime:param()}), createBiquadFilter:()=>node({frequency:param(),Q:param()}),
  createBuffer:(_,length)=>({getChannelData:()=>new Float32Array(length)}),
  createBufferSource:()=>node({start(){},stop(){}}),
};

test('audio starts once, schedules effects, mutes and silences hidden tabs', () => {
  const gains=[], oscillators=[], events = new Map(); let contexts=0;
  globalThis.document={hidden:false,addEventListener:(e,f)=>events.set(e,f)};
  globalThis.AudioContext=class {
    currentTime=0; destination={};
    constructor(){contexts++;Object.assign(this,musicNodes);}
    resume(){return Promise.resolve();}
    createGain(){const n={gain:param(),connect(){},disconnect(){}};gains.push(n);return n;}
    createOscillator(){const n={frequency:param(),detune:param(),connect(){},disconnect(){},start(t){this.started=t??0;},stop(t){this.stopped=t;}};oscillators.push(n);return n;}
  };
  const audio=createGameAudio(); audio.start(); audio.start(); assert.equal(contexts,1);
  audio.playMusic('giza'); audio.update(18,true); assert.equal(oscillators[0].frequency.value,209); assert.ok(gains[1].gain.value>0);
  for(const effect of ['start','boost','hit','finish']) audio.effect(effect);
  assert.ok(oscillators.length>=12);
  assert.ok(oscillators.slice(1).every(n=>n.stopped>n.started));
  audio.update(18,false); assert.equal(gains[1].gain.value,0);
  document.hidden=true; events.get('visibilitychange')(); assert.equal(gains[0].gain.value,0);
  document.hidden=false; events.get('visibilitychange')(); assert.equal(gains[0].gain.value,.35);
  assert.equal(audio.toggle(),false); assert.equal(gains[0].gain.value,0);
  const count=oscillators.length; audio.effect('boost'); assert.equal(oscillators.length,count);
  assert.equal(audio.toggle(),true); assert.equal(gains[0].gain.value,.35);
});
test('unavailable audio does not prevent racing', () => {
  globalThis.document={hidden:false,addEventListener(){}};
  globalThis.AudioContext=class {constructor(){throw new Error('unavailable');}};
  const audio=createGameAudio();
  assert.doesNotThrow(()=>{audio.start();audio.playMusic('giza');audio.update(10,true);audio.stopMusic();audio.effect('finish');audio.toggle();});
});

test('every track has a song whose bars are complete and whose downbeats fit the chords', () => {
  for (const track of TRACKS) {
    const song = SONGS[track.environment];
    assert.ok(song.bpm >= 145, track.id);
    assert.equal(song.riff.length, 4); assert.equal(song.hook.length, 8);
    const pitch = degree => song.scale[degree % 7];
    [[song.riff, song.verse], [song.hook, song.chorus]].forEach(([bars, chords]) => bars.forEach((bar, i) => {
      const notes = parseBar(bar), chord = chords[i % 4], triad = [0, 2, 4].map(step => pitch(chord + step));
      assert.equal(notes.reduce((sum, n) => sum + n.length, 0), 16, `${track.id} "${bar}"`);
      // A semitone above a chord note on the first beat would sound like a mistake.
      const first = pitch(notes[0].degree);
      assert.ok(triad.every(tone => (first - tone + 12) % 12 !== 1), `${track.id} bar ${i + 1} clashes`);
    }));
  }
});
test('music keeps playing past its loop, pauses with the game and stops at the finish', () => {
  const starts = [];
  const context = { ...musicNodes, currentTime: 0, createGain: () => node({ gain: param() }), createOscillator: () => node({ frequency: param(), detune: param(), start(at) { starts.push(at); }, stop() {} }) };
  const music = createRaceMusic(context, node());
  music.schedule(); assert.equal(starts.length, 0);
  music.play('bangkok');
  for (let i = 0; i < 90 * 20; i++) { context.currentTime = i / 20; music.schedule(i > 1200); }
  for (let from = 0; from < 85; from += 5) assert.ok(starts.some(at => at >= from && at < from + 5), `silent at ${from}s`);
  // A long pause must not be followed by a burst of missed notes.
  const before = starts.length; context.currentTime = 200; music.schedule();
  assert.ok(starts.length - before < 60); assert.ok(starts.slice(before).every(at => at >= 200));
  music.stop(); const stopped = starts.length; context.currentTime = 201; music.schedule(); assert.equal(starts.length, stopped);
});
