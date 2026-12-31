import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanVoiceSignal, createVoiceLimiter, voiceIceServers } from '../dist/voice-relay.js';
import { RoomManager } from '../dist/room-manager.js';

test('voice signals keep only known, reasonably sized fields', () => {
  assert.deepEqual(cleanVoiceSignal({ kind: 'hello', reply: true, mic: false, extra: 'x' }), { kind: 'hello', reply: true, mic: false });
  assert.deepEqual(cleanVoiceSignal({ kind: 'offer', call: 'a-1', sdp: 'v=0' }), { kind: 'offer', call: 'a-1', sdp: 'v=0' });
  assert.deepEqual(cleanVoiceSignal({ kind: 'ice', call: 'a', candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 }), { kind: 'ice', call: 'a', candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 });
  for (const bad of [null, 'x', {}, { kind: 'eval' }, { kind: 'hello' }, { kind: 'offer', call: 'a', sdp: 'x'.repeat(20_001) }, { kind: 'offer', call: '<b>', sdp: 'x' }, { kind: 'ice', call: 'a', candidate: 'c', sdpMid: {}, sdpMLineIndex: 0 }]) assert.equal(cleanVoiceSignal(bad), undefined);
});

test('a flood of signals is cut off, then allowed again', () => {
  let time = 0; const limiter = createVoiceLimiter(() => time);
  assert.equal(Array.from({ length: 200 }, () => limiter.allow('a')).filter(Boolean).length, 150);
  assert.equal(limiter.allow('b'), true);
  time = 10_000;
  assert.equal(limiter.allow('a'), true);
});

test('a relay is offered only when fully configured', () => {
  assert.equal(voiceIceServers({}).length, 1);
  assert.equal(voiceIceServers({ TURN_URLS: 'turn:x' }).length, 1);
  assert.deepEqual(voiceIceServers({ STUN_URLS: '', TURN_URLS: 'turn:x, turns:y', TURN_USERNAME: 'u', TURN_PASSWORD: 'p' }), [{ urls: ['turn:x', 'turns:y'], username: 'u', credential: 'p' }]);
  assert.deepEqual(voiceIceServers({ STUN_URLS: '', TURN_URLS: 'relay.example.com:3478', TURN_USERNAME: 'u', TURN_PASSWORD: 'p' })[0].urls, ['turn:relay.example.com:3478']);
});

test('voice reaches only the other player in the same room, in the lobby too', () => {
  const sent = [], fakeIo = { to: () => ({ emit() {} }) };
  const rooms = new RoomManager(fakeIo);
  const socket = id => ({ id, join() {}, leave() {}, to: code => ({ emit: (event, data) => sent.push([id, code, event, data]) }) });
  try {
    const a = socket('a'), outsider = socket('z'), hello = { kind: 'hello', reply: true, mic: true };
    const { room } = rooms.createRoom(a, 'A', 'mochi');
    rooms.relayVoice(outsider, hello);
    rooms.relayVoice(a, { kind: 'nonsense' });
    assert.deepEqual(sent, []);
    assert.deepEqual(rooms.voiceServers(outsider), []);
    assert.ok(rooms.voiceServers(a).length);
    rooms.relayVoice(a, hello);
    assert.deepEqual(sent, [['a', room.roomCode, 'voice:signal', hello]]);
  } finally { rooms.dispose(); }
});
