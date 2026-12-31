import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceChat, voiceMessage } from '../src/voice-chat.ts';

const links = [], mics = [];
let micError;
class FakeConnection {
  connectionState = 'new'; closed = false; transceivers = [];
  constructor() { links.push(this); }
  add(track) { const t = { direction: 'recvonly', sender: { track, replaceTrack: async x => { t.sender.track = x; } } }; this.transceivers.push(t); return t; }
  addTransceiver(track) { return this.add(typeof track === 'string' ? null : track); }
  getTransceivers() { return this.transceivers; }
  async createOffer() { return { type: 'offer', sdp: 'offer' }; }
  async createAnswer() { return { type: 'answer', sdp: 'answer' }; }
  async setLocalDescription() { this.local = true; this.settle(); }
  async setRemoteDescription(d) { this.remote = d; if (d.type === 'offer') this.add(null); this.settle(); }
  async addIceCandidate() {}
  settle() { if (this.local && this.remote) this.become('connected'); }
  become(state) { this.connectionState = state; this.onconnectionstatechange?.(); }
  close() { this.closed = true; }
}
globalThis.RTCPeerConnection = FakeConnection;
globalThis.MediaStream = class { constructor(tracks) { this.tracks = tracks; } };
globalThis.AudioContext = class {
  resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  createAnalyser() { return { fftSize: 0, getFloatTimeDomainData() {} }; }
};
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { async getUserMedia() {
  if (micError) throw micError;
  const track = { live: true, stop() { this.live = false; } }; mics.push(track);
  return { getAudioTracks: () => [track] };
} } } });

function pair() {
  links.length = mics.length = 0; micError = undefined;
  const sides = {}, log = [];
  const make = (me, other) => createVoiceChat({ send: signal => { log.push([me, signal.kind]); setTimeout(() => sides[other].receive(signal)); }, iceServers: async () => [], changed() {} });
  sides.a = make('a', 'b'); sides.b = make('b', 'a');
  sides.a.setPeer('a', 'b'); sides.b.setPeer('b', 'a');
  return { ...sides, log, done() { sides.a.stop(); sides.b.stop(); } };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 40));

test('nothing is opened until both players press the button, whoever presses first', async () => {
  for (const [first, second] of [['a', 'b'], ['b', 'a']]) {
    const p = pair();
    await p[first].toggleMic(); await settle();
    assert.equal(links.length, 0);
    assert.equal(p[first].view().status, 'waiting');
    assert.equal(p[second].view().peerJoined, true);
    assert.equal(p[second].view().mic, false);
    await p[second].toggleMic(); await settle();
    assert.equal(p.a.view().status, 'connected');
    assert.equal(p.b.view().status, 'connected');
    const open = links.filter(link => !link.closed);
    assert.equal(open.length, 2);
    assert.ok(open.every(link => link.transceivers[0].sender.track?.live), 'both microphones are attached');
    p.done();
  }
});

test('pressing at the same moment still ends with one live link each', async () => {
  const p = pair();
  await Promise.all([p.a.toggleMic(), p.b.toggleMic()]); await settle();
  assert.deepEqual([p.a.view().status, p.b.view().status], ['connected', 'connected']);
  assert.equal(links.filter(link => !link.closed).length, 2);
  p.done();
});

test('muting really releases the microphone and keeps the link', async () => {
  const p = pair();
  await p.a.toggleMic(); await p.b.toggleMic(); await settle();
  await p.a.toggleMic(); await settle();
  assert.equal(mics[0].live, false);
  assert.equal(p.a.view().status, 'connected');
  assert.equal(p.b.view().peerMic, false);
  await p.a.toggleMic(); await settle();
  assert.equal(mics.at(-1).live, true);
  assert.equal(p.b.view().peerMic, true);
  p.done();
});

test('a different person in the room never inherits an open microphone', async () => {
  const p = pair();
  await p.a.toggleMic(); await p.b.toggleMic(); await settle();
  p.a.setPeer('a', undefined);
  assert.equal(mics[0].live, false);
  assert.equal(p.a.view().status, 'off');
  p.a.setPeer(undefined, 'c');
  await p.a.toggleMic();
  assert.equal(p.a.view().status, 'off', 'nobody to call before this player knows their own id');
  p.a.setPeer('a', 'c');
  assert.equal(p.a.view().mic, false);
  p.done();
});

test('a refused microphone can still listen, and a blocked network stops retrying', async () => {
  const p = pair();
  micError = Object.assign(new Error(), { name: 'NotAllowedError' });
  await p.a.toggleMic(); micError = undefined; await p.b.toggleMic(); await settle();
  assert.equal(p.a.view().status, 'connected');
  assert.match(voiceMessage(p.a.view()), /ฟังเพื่อนได้/);
  const settleOriginal = FakeConnection.prototype.settle;
  FakeConnection.prototype.settle = function () { if (this.local && this.remote) setTimeout(() => this.become('failed')); };
  try {
    for (const link of links.filter(x => !x.closed)) link.become('failed');
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual([p.a.view().status, p.b.view().status], ['failed', 'failed']);
    assert.ok(links.length <= 8, `${links.length} connections tried`);
  } finally { FakeConnection.prototype.settle = settleOriginal; }
  p.done();
});
