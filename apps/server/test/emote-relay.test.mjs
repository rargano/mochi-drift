import test from 'node:test';
import assert from 'node:assert/strict';
import { EMOTES, isValidEmoteId } from '@mochi-drift/shared';
import { RoomManager } from '../dist/room-manager.js';

test('there are six emoji messages, each with a face and a short text', () => {
  assert.deepEqual(EMOTES.map(emote => emote.text), ['สวัสดี', 'ขอบคุณ', 'ไปไหนละ', 'มาๆ', 'เราชนะแน่', 'ไม่ยอมหรอก']);
  assert.equal(new Set(EMOTES.map(emote => emote.id)).size, 6);
  assert.ok(EMOTES.every(emote => emote.face && isValidEmoteId(emote.id)));
});

test('an emoji message reaches the room once, and nothing else gets through', context => {
  context.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const sent = [], rooms = new RoomManager({ to: () => ({ emit() {} }) });
  const socket = id => ({ id, join() {}, leave() {}, to: code => ({ emit: (event, data) => sent.push([code, event, data]) }) });
  try {
    const a = socket('a'), { room } = rooms.createRoom(a, 'A', 'mochi');
    const expected = [room.roomCode, 'room:emote', { playerId: 'a', emote: 'hello' }];
    rooms.relayEmote(socket('outsider'), { emote: 'hello' });
    for (const bad of [null, undefined, 'hello', {}, { emote: '<b>' }, { emote: 1 }]) rooms.relayEmote(a, bad);
    assert.deepEqual(sent, []);
    rooms.relayEmote(a, { emote: 'hello', extra: 'x' });
    rooms.relayEmote(a, { emote: 'win' });
    assert.deepEqual(sent, [expected], 'a second message straight away is dropped');
    context.mock.timers.tick(700);
    rooms.relayEmote(a, { emote: 'hello' });
    assert.deepEqual(sent, [expected, expected]);
  } finally { rooms.dispose(); }
});
