import { io, type Socket } from 'socket.io-client';
import {
  TRACKS,
  type CharacterId,
  type ClientToServerEvents,
  type PeerRaceSnapshot,
  type PeerRaceRock,
  type RaceResult,
  type RoomAck,
  type RoomState,
  type ServerToClientEvents,
} from '@mochi-drift/shared';
import { createEmoteBar } from './emote-bar';
import { createVoiceBar } from './voice-bar';
import { createVoiceChat } from './voice-chat';
import { clearLobbyRecovery, readLobbyRecovery, writeLobbyRecovery } from './lobby-recovery';

export interface OnlineRaceContext {
  matchId: string;
  trackId: string;
  local: RoomState['players'][number];
  peer: RoomState['players'][number];
  gridIndex: number;
}

export interface OnlineRaceHooks {
  intro(complete: () => void): void;
  prepare(context: OnlineRaceContext): void;
  start(startTime: number): void;
  peerUpdate(snapshot: PeerRaceSnapshot): void;
  peerRock(rock: PeerRaceRock): void;
  result(result: RaceResult): void;
  abort(message: string): void;
  lobby(): void;
  pause(message: string): void;
  resume(startTime: number): void;
  /** The other player started or stopped talking. */
  peerSpeaking(speaking: boolean): void;
}

export interface OnlineController {
  sendState(snapshot: Omit<PeerRaceSnapshot, 'playerId'>): void;
  finish(matchId: string, time: number): void;
  throwRock(data: {matchId: string; throwId: string; x: number; z: number; heading: number}): void;
  leave(): void;
  returnToRoom(): void;
}

export function initLobby(hooks: OnlineRaceHooks): OnlineController {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const panel = el('online-lobby');
  const home = el('start-screen');
  const setup = el('online-setup');
  const roomView = el('online-room');
  const error = el('online-error');
  const status = el('online-status');
  const track = el<HTMLSelectElement>('online-track');
  const character = el<HTMLSelectElement>('online-character');
  const create = el<HTMLButtonElement>('online-create');
  const join = el<HTMLButtonElement>('online-join');
  const ready = el<HTMLButtonElement>('online-ready');
  let socket: Socket<ServerToClientEvents, ClientToServerEvents> | undefined;
  let room: RoomState | undefined;
  let pending = false;
  let generation = 0;
  let preparedMatchId: string | undefined;
  let racing = false;
  let recoveryToken: string | undefined;
  let recoveryRoomCode: string | undefined;
  let localPlayerId: string | undefined;
  let recovering = false;
  let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  let intentionalDisconnect = false;
  let pendingFinish: {matchId: string; time: number} | undefined;

  for (const candidate of TRACKS) track.add(new Option(candidate.name, candidate.id));
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('qa') === '1') {
    const testDrop = document.createElement('button');
    testDrop.type = 'button';
    testDrop.textContent = 'QA: จำลองเน็ตหลุด';
    testDrop.onclick = () => socket?.io.engine.close();
    testDrop.style.cssText = 'position:fixed;right:12px;top:12px;z-index:1000;font-size:12px;padding:6px';
    document.body.append(testDrop);
  }

  const voice = createVoiceChat({
    send: signal => { if (socket?.connected) socket.emit('voice:signal', signal); },
    iceServers: async () => socket ? await socket.timeout(4000).emitWithAck('voice:servers') : [],
    changed(view) { voiceBar.render(view); hooks.peerSpeaking(view.peerSpeaking); },
  });
  const voiceBar = createVoiceBar(el('voice-bar'), voice);
  voiceBar.render(voice.view());
  const emoteBar = createEmoteBar(el('emote-bar'), el('emote-feed'), emote => {
    if (!socket?.connected || !room) return false;
    socket.emit('room:emote', { emote });
    return true;
  });
  function syncTalk() {
    voice.setPeer(localPlayerId, room?.players.find(player => player.id !== localPlayerId)?.id);
    voiceBar.place(room?.players.length === 2, panel.hidden);
    emoteBar.place(room?.players.length === 2, panel.hidden);
  }

  function busy(value: boolean) {
    pending = value;
    create.disabled = join.disabled = value;
  }

  function prepareRace(state: RoomState) {
    if (!localPlayerId || !state.matchId || preparedMatchId === state.matchId) return;
    const local = state.players.find(player => player.id === localPlayerId);
    const peer = state.players.find(player => player.id !== localPlayerId);
    if (!local || !peer) return;
    preparedMatchId = state.matchId;
    hooks.prepare({matchId: state.matchId, trackId: state.trackId, local, peer, gridIndex: state.players.indexOf(local)});
    panel.hidden = true;
    syncTalk();
    if (state.phase === 'loading') socket?.emit('room:loaded');
  }

  function saveRecovery(state: RoomState) {
    if (!recoveryToken || !localPlayerId) return;
    recoveryRoomCode = state.roomCode;
    writeLobbyRecovery({roomCode: state.roomCode, token: recoveryToken, playerId: localPlayerId, phase: state.phase});
  }

  function render(state: RoomState) {
    room = state;
    saveRecovery(state);
    if (['loading', 'countdown', 'racing', 'paused'].includes(state.phase)) prepareRace(state);
    if (state.phase === 'racing') racing = true;
    if (state.phase === 'finished' || state.phase === 'waiting') racing = false;
    setup.hidden = true;
    roomView.hidden = false;
    el('online-code').textContent = state.roomCode;
    track.value = state.trackId;
    track.disabled = localPlayerId !== state.hostId || state.phase !== 'waiting';
    syncTalk();
    const list = el('online-players');
    list.replaceChildren();
    for (const player of state.players) {
      const row = document.createElement('li');
      const characterLabel = {mochi: '🐰 โมจิ', mint: '🐱 มินต์', cookie: '🐶 คุกกี้', cocoa: '🐻 โกโก้', tangmae: '🐷 ตังเม'}[player.character];
      row.textContent = `${player.id === state.hostId ? '👑 ' : ''}${player.name} · ${characterLabel} · ${!player.connected ? 'กำลังกลับเข้าห้อง…' : player.ready ? '✓ พร้อม' : 'รอพร้อม'}`;
      list.append(row);
    }
    const me = state.players.find(player => player.id === localPlayerId);
    ready.textContent = me?.ready ? 'ยกเลิกพร้อม' : 'พร้อม';
    ready.disabled = state.players.length !== 2 || state.players.some(player => !player.connected) || state.phase !== 'waiting';
    if (state.phase === 'loading') status.textContent = 'กำลังโหลดสนามให้ทั้งสองคน…';
    else if (state.phase === 'countdown') status.textContent = 'เตรียมออกตัวพร้อมกัน…';
    else if (state.phase === 'paused') status.textContent = 'พักการแข่งขัน · รอผู้เล่นกลับเข้าห้อง';
    else if (state.phase === 'finished') status.textContent = 'การแข่งขันจบแล้ว';
    else if (state.players.some(player => !player.connected)) status.textContent = 'รอผู้เล่นกลับเข้าห้อง…';
    else if (state.players.length < 2) status.textContent = 'ส่งรหัสให้เพื่อน · รออีก 1 คน';
    else status.textContent = 'เลือกสนามแล้วกดพร้อมทั้งสองคน';
  }

  function reset(clearSaved = true) {
    if (recoveryTimer) clearTimeout(recoveryTimer);
    recoveryTimer = undefined;
    recovering = false;
    recoveryToken = undefined;
    recoveryRoomCode = undefined;
    localPlayerId = undefined;
    pendingFinish = undefined;
    room = undefined;
    voice.stop();
    voiceBar.place(false, false);
    emoteBar.place(false, false);
    preparedMatchId = undefined;
    racing = false;
    setup.hidden = false;
    roomView.hidden = true;
    busy(false);
    if (clearSaved) clearLobbyRecovery();
  }

  function connect() {
    if (socket) return socket;
    intentionalDisconnect = false;
    const connected = io(import.meta.env.VITE_SERVER_URL || location.origin, {
      reconnection: true, reconnectionAttempts: 12, reconnectionDelay: 1000, reconnectionDelayMax: 2000, timeout: 5000,
    });
    socket = connected;
    function abandon(message: string) {
      const wasRacing = !!preparedMatchId;
      intentionalDisconnect = true;
      connected.disconnect();
      socket = undefined;
      reset();
      error.textContent = message;
      if (wasRacing) hooks.abort(message);
    }
    connected.on('connect', () => {
      if (!recovering || !recoveryRoomCode || !recoveryToken) return;
      const lastRoom = recoveryRoomCode;
      connected.timeout(7000).emit('room:recover', {roomCode: lastRoom, token: recoveryToken}, (requestError: Error | null, result: RoomAck) => {
        if (!recovering || socket !== connected) return;
        if (requestError) {
          abandon('กลับเข้าห้องไม่สำเร็จ');
          return;
        }
        if (!result.ok) {
          abandon(result.error);
          return;
        }
        if (recoveryTimer) clearTimeout(recoveryTimer);
        recoveryTimer = undefined;
        recovering = false;
        recoveryToken = result.recoveryToken;
        if (!result.room.players.some((player: RoomState['players'][number]) => player.id === localPlayerId)) {
          abandon('ไม่พบผู้เล่นเดิมในห้อง กรุณาเข้าห้องใหม่');
          return;
        }
        error.textContent = '';
        render(result.room);
        voice.resync();
      });
    });
    connected.on('room:state', state => {
      render(state);
      if (state.phase === 'paused' && preparedMatchId === state.matchId) hooks.pause('รอเพื่อนกลับ…');
      if (state.phase === 'racing' && pendingFinish?.matchId === state.matchId && connected.connected) {
        connected.emit('race:finish', pendingFinish);
      }
    });
    connected.on('room:countdown', data => {
      if (data.matchId === preparedMatchId) hooks.start(data.startTime);
    });
    connected.on('room:resume', data => {
      if (data.matchId === preparedMatchId) hooks.resume(data.startTime);
    });
    connected.on('race:peer-update', hooks.peerUpdate);
    connected.on('race:peer-rock', hooks.peerRock);
    connected.on('voice:signal', signal => void voice.receive(signal));
    connected.on('room:emote', data => emoteBar.receive(room?.players.find(player => player.id === data.playerId)?.name ?? 'เพื่อน', data.emote));
    connected.on('race:result', result => {
      if (pendingFinish?.matchId === result.matchId && result.playerId === localPlayerId) pendingFinish = undefined;
      hooks.result(result);
    });
    connected.on('connect_error', () => {
      if (recovering) return;
      error.textContent = 'เชื่อมต่อไม่ได้ กรุณาตรวจว่าเซิร์ฟเวอร์เกมเปิดอยู่ แล้วลองใหม่';
      busy(false);
      intentionalDisconnect = true;
      connected.disconnect();
      socket = undefined;
    });
    connected.on('disconnect', () => {
      if (intentionalDisconnect || socket !== connected) return;
      if (!room || !recoveryToken) {
        abandon('การเชื่อมต่อสิ้นสุด กรุณาสร้างหรือเข้าห้องใหม่');
        return;
      }
      recovering = true;
      error.textContent = 'เน็ตขาดชั่วคราว กำลังกลับเข้าห้อง…';
      if (preparedMatchId) hooks.pause('กำลังเชื่อมต่อกลับ…');
      if (recoveryTimer) clearTimeout(recoveryTimer);
      recoveryTimer = setTimeout(() => abandon('กลับเข้าห้องไม่ทันเวลา กรุณาสร้างหรือเข้าห้องใหม่'), 22_000);
    });
    connected.io.on('reconnect_failed', () => {
      if (recovering) abandon('กลับเข้าห้องไม่สำเร็จ กรุณาสร้างหรือเข้าห้องใหม่');
    });
    connected.on('room:error', data => {
      error.textContent = data.message;
      if (preparedMatchId) hooks.abort(data.message);
      if (data.message.includes('หมดเวลา')) reset();
    });
    connected.on('room:player-left', data => {
      error.textContent = data.reason;
      if (preparedMatchId) hooks.abort(data.reason);
    });
    return connected;
  }

  function request(kind: 'create' | 'join') {
    if (pending) return;
    const name = el<HTMLInputElement>('player-name').value.trim();
    const roomCode = el<HTMLInputElement>('online-input').value.trim().toUpperCase();
    if (!name || name.length > 20) {
      error.textContent = 'กรุณากลับไปใส่ชื่อ 1–20 ตัวอักษร';
      return;
    }
    if (kind === 'join' && !/^[A-Z]{4}$/.test(roomCode)) {
      error.textContent = 'ใส่รหัสห้องภาษาอังกฤษ 4 ตัว';
      return;
    }
    error.textContent = '';
    busy(true);
    const connected = connect();
    const token = ++generation;
    const ack = (requestError: Error | null, result: RoomAck) => {
      if (token !== generation) return;
      busy(false);
      if (requestError) {
        error.textContent = 'ไม่ได้รับคำตอบ กรุณาลองเชื่อมต่อใหม่';
        connected.disconnect();
        socket = undefined;
        return;
      }
      if (!result.ok) error.textContent = result.error;
      else {
        recoveryToken = result.recoveryToken;
        localPlayerId = connected.id;
        recoveryRoomCode = result.room.roomCode;
        render(result.room);
      }
    };
    const payload = {playerName: name, character: character.value as CharacterId};
    if (kind === 'create') connected.timeout(7000).emit('room:create', payload, ack);
    else connected.timeout(7000).emit('room:join', {...payload, roomCode}, ack);
  }

  create.onclick = () => request('create');
  join.onclick = () => request('join');
  ready.onclick = () => socket?.emit('room:ready', {ready: !room?.players.find(player => player.id === localPlayerId)?.ready});
  track.onchange = () => socket?.emit('room:track', {trackId: track.value});
  el<HTMLInputElement>('online-input').oninput = event => {
    const input = event.currentTarget as HTMLInputElement;
    input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '');
  };
  el('online-leave').onclick = () => {
    socket?.emit('room:leave');
    intentionalDisconnect = true;
    socket?.disconnect();
    socket = undefined;
    reset();
    error.textContent = '';
  };
  el('online-back').onclick = () => {
    generation++;
    socket?.emit('room:leave');
    intentionalDisconnect = true;
    socket?.disconnect();
    socket = undefined;
    reset();
    panel.hidden = true;
    home.hidden = false;
    el('online-open').focus();
  };
  el('online-open').onclick = () => {
    const name = el<HTMLInputElement>('player-name');
    name.value = name.value.trim();
    if (!name.reportValidity() || !name.value) {
      name.focus();
      return;
    }
    hooks.intro(() => {
      home.hidden = true;
      panel.hidden = false;
      error.textContent = '';
      character.focus();
    });
  };

  const saved = readLobbyRecovery();
  if (saved) {
    home.hidden = true;
    panel.hidden = false;
    if (saved.phase === 'waiting' || saved.phase === 'finished') {
      recoveryToken = saved.token;
      recoveryRoomCode = saved.roomCode;
      localPlayerId = saved.playerId;
      recovering = true;
      setup.hidden = false;
      roomView.hidden = true;
      error.textContent = `กำลังกลับเข้าห้อง ${saved.roomCode} หลังรีเฟรช…`;
      connect();
    } else {
      clearLobbyRecovery();
      error.textContent = 'หน้าเว็บถูกรีเฟรชระหว่างแข่ง จึงกู้ตำแหน่งรถเดิมไม่ได้ ห้องจะคืนสู่ Lobby ภายใน 20 วินาที';
    }
  }

  return {
    sendState(snapshot) {
      if (socket?.connected && racing) socket.emit('race:update', snapshot);
    },
    finish(matchId, time) {
      pendingFinish = {matchId, time};
      if (socket?.connected && racing) socket.emit('race:finish', pendingFinish);
    },
    throwRock(data) {
      if (socket?.connected && racing) socket.emit('race:rock', data);
    },
    returnToRoom() {
      if (!socket?.connected || !room || !['waiting', 'finished'].includes(room.phase)) {
        hooks.abort('เชื่อมต่อห้องเดิมไม่ได้ กรุณากลับหน้าแรกแล้วเข้าห้องใหม่');
        return;
      }
      preparedMatchId = undefined;
      racing = false;
      hooks.lobby();
      panel.hidden = false;
      home.hidden = true;
      syncTalk();
      error.textContent = '';
      if (room.phase === 'finished') socket.emit('room:rematch');
      else render(room);
      el('online-leave').focus();
    },
    leave() {
      generation++;
      socket?.emit('room:leave');
      intentionalDisconnect = true;
      socket?.disconnect();
      socket = undefined;
      reset();
      panel.hidden = true;
    },
  };
}
