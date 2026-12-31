import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { getTrack, trackFrame } from '@mochi-drift/shared';
import { RoomManager } from '../dist/room-manager.js';
import { driveCircuit } from './race-helper.mjs';

function waitEvent(socket, event, predicate = () => true, timeout = 6000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, handler); reject(Error(`${event} timed out`)); }, timeout);
    function handler(data) {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    }
    socket.on(event, handler);
  });
}

async function raceFixture(inactivityMs = 30_000) {
  const http = createServer();
  const server = new Server(http);
  const rooms = new RoomManager(server, 20_000, 3000, inactivityMs);
  server.on('connection', socket => {
    socket.on('room:create', (data, ack) => ack(rooms.createRoom(socket, data.playerName, data.character)));
    socket.on('room:join', (data, ack) => ack(rooms.joinRoom(socket, data.roomCode, data.playerName, data.character)));
    socket.on('room:ready', data => rooms.setReady(socket, data.ready));
    socket.on('room:loaded', () => rooms.confirmLoaded(socket));
    socket.on('race:update', data => rooms.relayRaceState(socket, data));
    socket.on('race:finish', data => rooms.finishRace(socket, data));
    socket.on('disconnect', () => rooms.handleDisconnect(socket));
  });
  await new Promise((resolve, reject) => { http.once('error', reject); http.listen(0, '127.0.0.1', resolve); });
  const clients = [];
  async function connect() {
    const socket = io(`http://127.0.0.1:${http.address().port}`, {transports: ['websocket'], reconnection: false});
    clients.push(socket);
    await waitEvent(socket, 'connect');
    return socket;
  }
  async function start() {
    const a = await connect();
    const b = await connect();
    const created = await a.emitWithAck('room:create', {playerName: 'Host', character: 'cookie'});
    assert.equal(created.ok, true);
    assert.equal((await b.emitWithAck('room:join', {roomCode: created.room.roomCode, playerName: 'Guest', character: 'mint'})).ok, true);
    const loading = waitEvent(a, 'room:state', state => state.phase === 'loading');
    a.emit('room:ready', {ready: true}); b.emit('room:ready', {ready: true});
    const matchId = (await loading).matchId;
    const racing = waitEvent(a, 'room:state', state => state.phase === 'racing');
    a.emit('room:loaded'); b.emit('room:loaded');
    await racing;
    return {a, b, matchId, code: created.room.roomCode, trackId: created.room.trackId};
  }
  async function close() {
    clients.forEach(socket => socket.disconnect());
    rooms.dispose();
    await server.close();
  }
  return {rooms, start, close};
}

test('jittered/stale sequence and spoofed lap are ignored; a reset cannot claim a checkpoint or a finish', async () => {
  const fixture = await raceFixture();
  try {
    const {a, b, matchId, code, trackId} = await fixture.start();
    const track = getTrack(trackId);
    const peerUpdates = [];
    b.on('race:peer-update', update => peerUpdates.push(update));
    const snapshot = (sequence, t, lap = 0) => {
      const point = trackFrame(track, t);
      return {matchId, sequence, x: point.x, z: point.z, heading: point.heading, speed: 12, lap};
    };
    a.emit('race:update', snapshot(0, .08));
    const reset = waitEvent(b, 'race:peer-update', update => update.sequence === 1);
    a.emit('race:update', snapshot(1, .17)); // Jumps across checkpoint 1, farther than a valid segment.
    await reset;
    assert.equal(fixture.rooms.rooms.get(code).raceProgress.get(a.id).progress.nextCheckpoint, 1);

    a.emit('race:update', snapshot(1, .18)); // Stale packet.
    a.emit('race:update', snapshot(2, .18, 3)); // Impossible lap jump.
    const accepted = waitEvent(b, 'race:peer-update', update => update.sequence === 2);
    a.emit('race:update', snapshot(2, .18));
    await accepted;
    assert.deepEqual(peerUpdates.map(update => update.sequence), [0, 1, 2]);
    assert.equal(fixture.rooms.rooms.get(code).raceProgress.get(a.id).progress.completedLaps, 0);

    // Simulated network jitter: the newer packet arrives first; the delayed
    // older packet must not rewind the peer or server checkpoint state.
    const jittered = waitEvent(b, 'race:peer-update', update => update.sequence === 4);
    setTimeout(() => a.emit('race:update', snapshot(3, .181)), 80);
    setTimeout(() => a.emit('race:update', snapshot(4, .182)), 15);
    await jittered;
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.deepEqual(peerUpdates.map(update => update.sequence), [0, 1, 2, 4]);

    const error = waitEvent(b, 'room:error');
    const waiting = waitEvent(b, 'room:state', state => state.phase === 'waiting');
    a.emit('race:finish', {matchId, time: 1});
    assert.match((await error).message, /เช็กพอยต์/);
    assert.equal((await waiting).matchId, null);
    assert.equal(fixture.rooms.getRoom(code).players.length, 2);
  } finally {
    await fixture.close();
  }
});

test('a connected player with no race snapshots aborts the match, even after the peer finishes', async () => {
  const fixture = await raceFixture(1000);
  try {
    const {a, b, matchId, code, trackId} = await fixture.start();
    const lastSequence = getTrack(trackId).laps * 64 + 1;
    const received = waitEvent(b, 'race:peer-update', update => update.sequence === lastSequence);
    driveCircuit(a, matchId, trackId);
    await received;
    a.emit('race:finish', {matchId, time: 42});
    const error = await waitEvent(a, 'room:error', data => data.message.includes('Guest'), 3000);
    assert.match(error.message, /ไม่มีข้อมูลการขับ/);
    const waiting = fixture.rooms.getRoom(code);
    assert.equal(waiting.phase, 'waiting');
    assert.equal(waiting.matchId, null);
    assert.ok(waiting.players.every(player => !player.ready));
  } finally {
    await fixture.close();
  }
});
