import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { RoomManager } from '../dist/room-manager.js';
import { circuitSnapshots } from './race-helper.mjs';

function waitEvent(socket, event, predicate = () => true, timeout = 6000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(Error(`${event} timed out`));
    }, timeout);
    function onEvent(data) {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(data);
    }
    socket.on(event, onEvent);
  });
}

test('a race pauses for transient disconnect, recovers the same player, then expires a missing player', async () => {
  const http = createServer();
  const server = new Server(http);
  const rooms = new RoomManager(server, 1000, 120);
  server.on('connection', socket => {
    socket.on('room:create', (data, ack) => ack(rooms.createRoom(socket, data.playerName, data.character)));
    socket.on('room:join', (data, ack) => ack(rooms.joinRoom(socket, data.roomCode, data.playerName, data.character)));
    socket.on('room:recover', (data, ack) => {
      const result = rooms.recoverRoom(socket, data.roomCode, data.token);
      ack(result);
      if (result.ok) rooms.resumeIfReady(socket);
    });
    socket.on('room:ready', data => rooms.setReady(socket, data.ready));
    socket.on('room:loaded', () => rooms.confirmLoaded(socket));
    socket.on('race:update', data => rooms.relayRaceState(socket, data));
    socket.on('race:rock', data => rooms.relayRock(socket, data));
    socket.on('race:finish', data => rooms.finishRace(socket, data));
    socket.on('room:leave', () => rooms.leaveRoom(socket));
    socket.on('disconnect', () => rooms.handleDisconnect(socket));
  });
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const clients = [];
  async function connect() {
    const socket = io(`http://127.0.0.1:${http.address().port}`, { transports: ['websocket'], reconnection: false });
    clients.push(socket);
    await waitEvent(socket, 'connect');
    return socket;
  }
  try {
    const host = await connect();
    const guest = await connect();
    const created = await host.emitWithAck('room:create', { playerName: 'Host', character: 'cookie' });
    const joined = await guest.emitWithAck('room:join', { roomCode: created.room.roomCode, playerName: 'Guest', character: 'mint' });
    assert.equal(created.ok, true);
    assert.equal(joined.ok, true);
    assert.equal(created.recoveryToken.length, 64);
    assert.equal(joined.recoveryToken.length, 64);
    assert.notEqual(created.recoveryToken, joined.recoveryToken);
    const code = created.room.roomCode;
    const originalHostId = created.room.players[0].id;

    const loading = waitEvent(guest, 'room:state', state => state.phase === 'loading');
    host.emit('room:ready', { ready: true });
    guest.emit('room:ready', { ready: true });
    const matchId = (await loading).matchId;
    host.emit('room:loaded');
    guest.emit('room:loaded');
    await waitEvent(guest, 'room:state', state => state.phase === 'racing');

    const paused = waitEvent(guest, 'room:state', state => state.phase === 'paused');
    host.disconnect();
    const pausedState = await paused;
    assert.equal(pausedState.players.length, 2);
    assert.equal(pausedState.players.find(player => player.id === originalHostId).connected, false);
    assert.equal(pausedState.hostId, originalHostId);
    const intruder = await connect();
    assert.equal((await intruder.emitWithAck('room:recover', { roomCode: code, token: 'wrong-token' })).ok, false);
    assert.equal((await intruder.emitWithAck('room:join', { roomCode: code, playerName: 'Intruder', character: 'mochi' })).ok, false);

    const recovered = await connect();
    const resume = waitEvent(guest, 'room:resume');
    const recoveryAck = await recovered.emitWithAck('room:recover', { roomCode: code, token: created.recoveryToken });
    assert.equal(recoveryAck.ok, true);
    assert.equal(recoveryAck.room.phase, 'paused');
    assert.equal(recoveryAck.room.players.find(player => player.id === originalHostId).connected, true);
    assert.equal(recoveryAck.room.hostId, originalHostId);
    assert.equal(recoveryAck.recoveryToken, created.recoveryToken);
    assert.notEqual(recovered.id, originalHostId);
    const resumeEvent = await resume;
    assert.equal(resumeEvent.matchId, matchId);
    assert.ok(resumeEvent.startTime > Date.now());
    await waitEvent(guest, 'room:state', state => state.phase === 'racing');
    const firstSnapshot = circuitSnapshots(matchId, created.room.trackId)[0];
    const peerUpdate = waitEvent(guest, 'race:peer-update');
    recovered.emit('race:update', firstSnapshot);
    assert.equal((await peerUpdate).playerId, originalHostId);
    const delayedRock = waitEvent(guest, 'race:peer-rock');
    const delayedAt = Date.now();
    setTimeout(() => recovered.emit('race:rock', {
      matchId, throwId: 'after-reconnect-rock', x: firstSnapshot.x, z: firstSnapshot.z, heading: firstSnapshot.heading,
    }), 180);
    const rockEvent = await delayedRock;
    assert.ok(Date.now() - delayedAt >= 150);
    assert.equal(rockEvent.playerId, originalHostId);
    assert.equal(rockEvent.throwId, 'after-reconnect-rock');
    assert.equal((await intruder.emitWithAck('room:recover', { roomCode: code, token: created.recoveryToken })).ok, false);

    const removed = waitEvent(recovered, 'room:player-left', event => event.playerId === joined.room.players[1].id);
    const waiting = waitEvent(recovered, 'room:state', state => state.phase === 'waiting' && state.players.length === 1);
    const results = [];
    recovered.on('race:result', result => results.push(result));
    guest.disconnect();
    assert.equal((await waitEvent(recovered, 'room:state', state => state.phase === 'paused')).players.length, 2);
    assert.equal((await removed).reason, 'ผู้เล่นหลุดการเชื่อมต่อ');
    const finalState = await waiting;
    assert.equal(finalState.hostId, originalHostId);
    assert.equal(finalState.matchId, null);
    assert.deepEqual(results, []);
    assert.equal((await intruder.emitWithAck('room:recover', { roomCode: code, token: joined.recoveryToken })).ok, false);

    // Losing a player during asset loading must return the remaining player to
    // the lobby immediately instead of leaving the room stuck in Loading.
    const newcomer = await connect();
    assert.equal((await newcomer.emitWithAck('room:join', {
      roomCode: code, playerName: 'New guest', character: 'mint',
    })).ok, true);
    const loadingAgain = waitEvent(recovered, 'room:state', state => state.phase === 'loading');
    recovered.emit('room:ready', {ready: true});
    newcomer.emit('room:ready', {ready: true});
    await loadingAgain;
    const loadingError = waitEvent(recovered, 'room:error', event => event.message.includes('หลุด'));
    const backToLobby = waitEvent(recovered, 'room:state', state => state.phase === 'waiting');
    newcomer.disconnect();
    assert.match((await loadingError).message, /หลุด/);
    assert.equal((await backToLobby).matchId, null);
  } finally {
    clients.forEach(socket => socket.disconnect());
    rooms.dispose();
    await server.close();
  }
});
