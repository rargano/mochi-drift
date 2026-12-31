import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { RoomManager } from '../dist/room-manager.js';
import { driveCircuit, circuitSnapshots } from './race-helper.mjs';

test('two socket clients race, rematch in the same room, and recover after host leaves', async () => {
  const http = createServer(); const server = new Server(http); const rooms = new RoomManager(server);
  server.on('connection', s => {
    s.on('room:create', (d, ack) => ack(rooms.createRoom(s,d.playerName,d.character)));
    s.on('room:join', (d, ack) => ack(rooms.joinRoom(s,d.roomCode,d.playerName,d.character)));
    s.on('room:track', d => rooms.setTrack(s,d.trackId));
    s.on('room:ready', d => rooms.setReady(s,d.ready));
    s.on('room:loaded', () => rooms.confirmLoaded(s));
    s.on('race:update', d => rooms.relayRaceState(s,d));
    s.on('race:rock', d => rooms.relayRock(s,d));
    s.on('race:finish', d => rooms.finishRace(s,d));
    s.on('room:rematch', () => rooms.requestRematch(s));
    s.on('room:leave', () => rooms.leaveRoom(s));
    s.on('disconnect', () => rooms.handleDisconnect(s));
  });
  await new Promise((resolve,reject) => { http.once('error', reject); http.listen(0,'127.0.0.1',resolve); }).catch(error => { rooms.dispose(); throw error; });
  const clients = [];
  const connect = async () => {
    const c = io(`http://127.0.0.1:${http.address().port}`, {transports:['websocket'],reconnection:false}); clients.push(c);
    await new Promise((resolve,reject) => {c.once('connect',resolve);c.once('connect_error',reject);}); return c;
  };
  const waitState = (c, predicate) => new Promise((resolve,reject) => {
    const timer=setTimeout(()=>{c.off('room:state',handler);reject(Error('state timeout'));},6000);
    function handler(state) {if(predicate(state)){clearTimeout(timer);c.off('room:state',handler);resolve(state);}}
    c.on('room:state',handler);
  });
  try {
    const a = await connect(), b = await connect(), third = await connect();
    const created = await a.emitWithAck('room:create',{playerName:'Host',character:'cookie'});
    assert.equal(created.ok,true); const code=created.room.roomCode;
    assert.equal((await b.emitWithAck('room:join',{roomCode:'ZZZZ',playerName:'Guest',character:'mint'})).ok,false);
    assert.equal((await b.emitWithAck('room:join',{roomCode:code,playerName:'Guest',character:'cookie'})).ok,false);
    assert.equal((await b.emitWithAck('room:join',{roomCode:code,playerName:'Guest',character:'mint'})).ok,true);
    assert.equal((await third.emitWithAck('room:join',{roomCode:code,playerName:'Third',character:'mochi'})).ok,false);
    let changed = waitState(b,s=>s.trackId==='silver-circuit');
    a.emit('room:track',{trackId:'silver-circuit'}); await changed;
    b.emit('room:track',{trackId:'mint-garden'});
    a.emit('room:ready',{ready:true});
    changed=waitState(b,s=>s.trackId==='mint-garden');
    a.emit('room:track',{trackId:'mint-garden'}); assert.ok((await changed).players.every(p=>!p.ready));
    let loading = waitState(a,s=>s.phase==='loading');
    a.emit('room:ready',{ready:true}); b.emit('room:ready',{ready:true});
    const loadingState=await loading; assert.equal(loadingState.trackId,'mint-garden'); assert.ok(loadingState.matchId);
    const countdownEvent = new Promise(resolve => b.once('room:countdown',resolve));
    a.emit('room:loaded'); b.emit('room:loaded');
    const countdown = await countdownEvent; assert.equal(countdown.matchId,loadingState.matchId);
    await waitState(a,s=>s.phase==='racing');
    const peerUpdate = new Promise(resolve => b.once('race:peer-update',resolve));
    const first = circuitSnapshots(loadingState.matchId, loadingState.trackId)[0];
    a.emit('race:update',first);
    assert.deepEqual(await peerUpdate,{...first,playerId:a.id});
    const peerRock = new Promise(resolve => b.once('race:peer-rock',resolve));
    const rock = {matchId:loadingState.matchId,throwId:'test-rock-1',x:first.x,z:first.z,heading:first.heading};
    a.emit('race:rock',rock);
    assert.deepEqual(await peerRock,{...rock,playerId:a.id});
    let rejectedRockRelayed = false;
    b.once('race:peer-rock', () => { rejectedRockRelayed = true; });
    a.emit('race:rock',{...rock,throwId:'test-rock-too-soon',x:first.x + 40});
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.equal(rejectedRockRelayed,false);
    a.emit('room:rematch');
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.equal(rooms.getRoom(code).phase,'racing');
    assert.equal(rooms.getRoom(code).matchId,loadingState.matchId);
    const results=[]; a.on('race:result',result=>results.push(result));
    const finishedState = waitState(a,s=>s.phase==='finished');
    driveCircuit(a, loadingState.matchId, loadingState.trackId, 1);
    driveCircuit(b, loadingState.matchId, loadingState.trackId);
    a.emit('race:finish',{matchId:loadingState.matchId,time:42});
    b.emit('race:finish',{matchId:loadingState.matchId,time:44});
    const finished = await finishedState;
    assert.equal(finished.players.length,2); assert.deepEqual(results.map(result=>result.place),[1,2]);

    const rematchStatePromise = waitState(b,s=>s.phase==='waiting' && s.matchId===null);
    a.emit('room:rematch');
    const rematchState = await rematchStatePromise;
    assert.equal(rematchState.roomCode,code);
    assert.equal(rematchState.trackId,'mint-garden');
    assert.equal(rematchState.players.length,2);
    assert.ok(rematchState.players.every(player=>!player.ready));

    // A late result from the completed match must not affect the rematch lobby.
    a.emit('race:finish',{matchId:loadingState.matchId,time:1});
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.equal(rooms.getRoom(code).phase,'waiting');
    assert.equal(rooms.getRoom(code).matchId,null);

    const oneReady = waitState(b,s=>s.phase==='waiting' && s.players.find(player=>player.id===a.id)?.ready===true);
    a.emit('room:ready',{ready:true});
    await oneReady;
    a.emit('room:rematch');
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.equal(rooms.getRoom(code).players.find(player=>player.id===a.id).ready,true);

    loading = waitState(a,s=>s.phase==='loading');
    a.emit('room:ready',{ready:true}); b.emit('room:ready',{ready:true});
    const secondLoadingState = await loading;
    assert.ok(secondLoadingState.matchId);
    assert.notEqual(secondLoadingState.matchId,loadingState.matchId);

    const secondCountdownEvent = new Promise(resolve => b.once('room:countdown',resolve));
    a.emit('room:loaded'); b.emit('room:loaded');
    const secondCountdown = await secondCountdownEvent;
    assert.equal(secondCountdown.matchId,secondLoadingState.matchId);
    await waitState(a,s=>s.phase==='racing');

    const secondFinishedState = waitState(b,s=>s.phase==='finished');
    a.emit('race:finish',{matchId:loadingState.matchId,time:1});
    driveCircuit(a, secondLoadingState.matchId, secondLoadingState.trackId);
    driveCircuit(b, secondLoadingState.matchId, secondLoadingState.trackId);
    a.emit('race:finish',{matchId:secondLoadingState.matchId,time:45});
    b.emit('race:finish',{matchId:secondLoadingState.matchId,time:46});
    await secondFinishedState;

    const departureErrors=[];
    b.on('room:error',error=>departureErrors.push(error));
    changed=waitState(b,s=>s.players.length===1 && s.hostId===b.id);
    a.emit('room:leave'); assert.equal((await changed).trackId,'mint-garden');
    await new Promise(resolve=>setTimeout(resolve,25));
    assert.deepEqual(departureErrors,[]);
    b.disconnect();
  } finally {
    clients.forEach(c=>c.disconnect()); rooms.dispose(); await server.close();
  }
});
