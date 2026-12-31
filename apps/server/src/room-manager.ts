import type { Server, Socket } from 'socket.io';
import type {
  CharacterId,
  ClientToServerEvents,
  PlayerInfo,
  RoomAck,
  RoomState,
  RaceFinish,
  RaceSnapshot,
  ServerToClientEvents,
  RaceProgress,
  Point2,
  IceServer,
  RaceRockThrow,
} from '@mochi-drift/shared';
import { TRACKS, createRaceProgress, crossedCheckpoint, distanceToRoad, enterCheckpoint, getTrack, isValidCharacterId, isValidEmoteId, isValidPlayerName, isValidRoomCode, trackCenterline, VERGE_WIDTH } from '@mochi-drift/shared';
import { cleanVoiceSignal, createVoiceLimiter, voiceIceServers } from './voice-relay.js';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

// ─── Types ──────────────────────────────────────────────────────────

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type TypedServer = Server<ClientToServerEvents, ServerToClientEvents>;

interface MutableRoom {
  roomCode: string;
  trackId: string;
  phase: RoomState['phase'];
  players: PlayerInfo[];
  matchId: string | null;
  hostId: string;
  createdAt: number;
  loadedPlayers: Set<string>;   // stable player ids that confirmed loading
  loadingTimeout: ReturnType<typeof setTimeout> | null;
  countdownTimer: ReturnType<typeof setTimeout> | null;
  resumeTimer: ReturnType<typeof setTimeout> | null;
  finishers: Map<string, number>;
  raceProgress: Map<string, PlayerRaceProgress>;
  inactivityTimer: ReturnType<typeof setTimeout> | null;
  lastRockAt: Map<string, number>;
}

interface PlayerRaceProgress {
  progress: RaceProgress;
  sequence: number;
  position: Point2 | null;
  lastAcceptedAt: number;
}

const MAX_PLAYERS = 2;
const LOADING_TIMEOUT_MS = 15_000;       // 15 seconds to load assets
const ROOM_TTL_MS = 10 * 60 * 1000;     // 10 minutes idle cleanup
const CLEANUP_INTERVAL_MS = 60_000;      // check every 60 seconds
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';  // no I, O
const RECOVERY_GRACE_MS = 20_000;
const RESUME_DELAY_MS = 3_000;
const RACE_INACTIVITY_MS = 30_000;
// A reset moves to the previous gate in one frame. Never turn such a jump into checkpoint progress.
const MAX_GATE_SEGMENT = 12;

// ─── Room Manager ───────────────────────────────────────────────────

export class RoomManager {
  private rooms = new Map<string, MutableRoom>();
  /** Maps current socket id → room code and stable player id. */
  private socketRooms = new Map<string, string>();
  private socketPlayers = new Map<string, string>();
  private playerSockets = new Map<string, string>();
  private recoveryTokens = new Map<string, string>();
  private disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private disconnectedUntil = new Map<string, number>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private voiceLimiter = createVoiceLimiter();
  private lastEmoteAt = new Map<string, number>();
  private io: TypedServer;

  constructor(io: TypedServer, private readonly recoveryGraceMs = RECOVERY_GRACE_MS, private readonly resumeDelayMs = RESUME_DELAY_MS, private readonly raceInactivityMs = RACE_INACTIVITY_MS) {
    this.io = io;
    this.cleanupTimer = setInterval(() => this.cleanupStaleRooms(), CLEANUP_INTERVAL_MS);
  }

  // ── Public API ──────────────────────────────────────────────────

  createRoom(socket: TypedSocket, playerName: string, character: CharacterId): RoomAck {
    if (!isValidPlayerName(playerName)) return { ok: false, error: 'ชื่อต้องยาว 1–20 ตัวอักษร' };
    if (!isValidCharacterId(character)) return { ok: false, error: 'ตัวละครไม่ถูกต้อง' };
    if (this.socketRooms.has(socket.id)) return { ok: false, error: 'คุณอยู่ในห้องอื่นแล้ว' };

    const roomCode = this.generateRoomCode();
    const player: PlayerInfo = {
      id: socket.id,
      name: playerName.trim(),
      character,
      ready: false,
      connected: true,
    };

    const room: MutableRoom = {
      roomCode,
      phase: 'waiting',
      trackId: TRACKS[0].id,
      players: [player],
      matchId: null,
      hostId: socket.id,
      createdAt: Date.now(),
      loadedPlayers: new Set(),
      loadingTimeout: null,
      countdownTimer: null,
      resumeTimer: null,
      finishers: new Map(),
      raceProgress: new Map(),
      inactivityTimer: null,
      lastRockAt: new Map(),
    };

    this.rooms.set(roomCode, room);
    const recoveryToken = this.bindPlayer(socket, roomCode, player.id);
    socket.join(roomCode);

    return { ok: true, room: this.toRoomState(room), recoveryToken };
  }

  joinRoom(socket: TypedSocket, roomCode: string, playerName: string, character: CharacterId): RoomAck {
    if (!isValidPlayerName(playerName)) return { ok: false, error: 'ชื่อต้องยาว 1–20 ตัวอักษร' };
    if (!isValidCharacterId(character)) return { ok: false, error: 'ตัวละครไม่ถูกต้อง' };
    if (!isValidRoomCode(roomCode)) return { ok: false, error: 'รหัสห้องไม่ถูกต้อง' };
    if (this.socketRooms.has(socket.id)) return { ok: false, error: 'คุณอยู่ในห้องอื่นแล้ว' };

    const code = roomCode.toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'ห้องเดิมสิ้นสุดแล้ว อาจเกิดจากหมดเวลาหรือเซิร์ฟเวอร์เริ่มใหม่ กรุณาสร้างหรือเข้าห้องใหม่' };
    if (room.phase !== 'waiting') return { ok: false, error: 'ห้องเริ่มแข่งแล้ว' };
    if (room.players.length >= MAX_PLAYERS) return { ok: false, error: 'ห้องเต็มแล้ว' };

    // Character must differ from existing player
    if (room.players.some(p => p.character === character)) {
      return { ok: false, error: `ตัวละคร ${character} ถูกเลือกแล้ว กรุณาเลือกตัวอื่น` };
    }

    const player: PlayerInfo = {
      id: socket.id,
      name: playerName.trim(),
      character,
      ready: false,
      connected: true,
    };

    room.players.push(player);
    room.createdAt = Date.now();
    const recoveryToken = this.bindPlayer(socket, code, player.id);
    socket.join(code);

    this.broadcastState(room);
    return { ok: true, room: this.toRoomState(room), recoveryToken };
  }

  recoverRoom(socket: TypedSocket, roomCode: unknown, token: unknown): RoomAck {
    if (this.socketRooms.has(socket.id)) return { ok: false, error: 'คุณอยู่ในห้องอื่นแล้ว' };
    if (!isValidRoomCode(roomCode) || typeof token !== 'string') return { ok: false, error: 'ข้อมูลกู้คืนห้องไม่ถูกต้อง' };
    const code = roomCode.toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'ห้องเดิมสิ้นสุดแล้ว อาจเกิดจากหมดเวลาหรือเซิร์ฟเวอร์เริ่มใหม่ กรุณาสร้างหรือเข้าห้องใหม่' };
    const player = room.players.find(candidate => {
      const expected = this.recoveryTokens.get(candidate.id);
      if (!expected || expected.length !== token.length) return false;
      return timingSafeEqual(Buffer.from(expected), Buffer.from(token));
    });
    if (!player) return { ok: false, error: 'สิทธิ์กลับเข้าห้องไม่ถูกต้อง' };
    if (player.connected || !this.disconnectedUntil.has(player.id) || Date.now() >= this.disconnectedUntil.get(player.id)!) {
      return { ok: false, error: 'ช่วงเวลากลับเข้าห้องสิ้นสุดแล้ว' };
    }
    this.clearDisconnectTimer(player.id);
    player.connected = true;
    room.createdAt = Date.now();
    this.bindPlayer(socket, code, player.id, token);
    socket.join(code);
    this.broadcastState(room);
    return { ok: true, room: this.toRoomState(room), recoveryToken: token };
  }

  /** Called after the recovery acknowledgement so the client can register its room first. */
  resumeIfReady(socket: TypedSocket): void {
    const room = this.getRoomForSocket(socket.id);
    if (!room || room.phase !== 'paused' || room.resumeTimer || !room.players.every(player => player.connected)) return;
    const matchId = room.matchId;
    if (!matchId) return;
    const startTime = Date.now() + this.resumeDelayMs;
    this.io.to(room.roomCode).emit('room:resume', { matchId, startTime });
    room.resumeTimer = setTimeout(() => {
      room.resumeTimer = null;
      if (room.phase !== 'paused' || room.matchId !== matchId || !room.players.every(player => player.connected)) return;
      room.phase = 'racing';
      this.resetInactivityClocks(room);
      this.broadcastState(room);
    }, this.resumeDelayMs);
  }

  setTrack(socket: TypedSocket, trackId: unknown): void {
    const room = this.getRoomForSocket(socket.id);
    if (!room || room.phase !== 'waiting' || room.hostId !== this.socketPlayers.get(socket.id)) return;
    if (!TRACKS.some(track => track.id === trackId) || room.trackId === trackId) return;
    room.trackId = trackId as string;
    room.createdAt = Date.now();
    room.players.forEach(player => { player.ready = false; });
    this.broadcastState(room);
  }

  setReady(socket: TypedSocket, ready: boolean): void {
    const room = this.getRoomForSocket(socket.id);
    if (!room || room.phase !== 'waiting') return;

    const player = room.players.find(p => p.id === this.socketPlayers.get(socket.id));
    if (!player) return;

    player.ready = ready;
    room.createdAt = Date.now();

    if (room.players.length === MAX_PLAYERS && room.players.every(candidate => candidate.ready && candidate.connected)) {
      room.phase = 'loading';
      room.matchId = randomUUID();
      room.loadedPlayers.clear();
      room.finishers.clear();
      room.lastRockAt.clear();
      room.raceProgress = new Map(room.players.map(player => [player.id, {
        progress: createRaceProgress(), sequence: -1, position: null, lastAcceptedAt: 0,
      }]));
      room.loadingTimeout = setTimeout(() => this.cancelLoading(room, 'โหลดไม่สำเร็จภายในเวลาที่กำหนด'), LOADING_TIMEOUT_MS);
    }
    this.broadcastState(room);
  }

  confirmLoaded(socket: TypedSocket): void {
    const room = this.getRoomForSocket(socket.id);
    if (!room || room.phase !== 'loading') return;

    room.loadedPlayers.add(this.socketPlayers.get(socket.id)!);

    // All players loaded → start countdown
    if (room.loadedPlayers.size >= room.players.length) {
      if (room.loadingTimeout) {
        clearTimeout(room.loadingTimeout);
        room.loadingTimeout = null;
      }
      room.phase = 'countdown';
      const startTime = Date.now() + 4000; // 4 seconds from now (3-2-1-GO)
      this.io.to(room.roomCode).emit('room:countdown', {
        matchId: room.matchId!,
        startTime,
      });
      this.broadcastState(room);
      room.countdownTimer = setTimeout(() => {
        if (room.phase !== 'countdown') return;
        room.phase = 'racing';
        room.countdownTimer = null;
        this.resetInactivityClocks(room);
        this.broadcastState(room);
      }, 4000);
    }
  }

  relayRaceState(socket: TypedSocket, data: RaceSnapshot): void {
    const room = this.getRoomForSocket(socket.id);
    if (!room || room.phase !== 'racing' || data?.matchId !== room.matchId) return;
    const playerId = this.socketPlayers.get(socket.id);
    const state = playerId && room.raceProgress.get(playerId);
    if (!state || room.finishers.has(playerId!)) return;
    const values = [data.sequence, data.x, data.z, data.heading, data.speed, data.lap];
    if (!values.every(Number.isFinite) || !Number.isInteger(data.sequence) || data.sequence < 0 ||
        Math.abs(data.x) > 250 || Math.abs(data.z) > 250 || Math.abs(data.speed) > 30 ||
        !Number.isInteger(data.lap) || data.lap < 0 || data.lap > 3) return;
    if (data.sequence <= state.sequence) return;

    const track = getTrack(room.trackId);
    const after = { x: data.x, z: data.z };
    let nextProgress = state.progress;
    if (state.position) {
      const before = state.position;
      const length = Math.hypot(after.x - before.x, after.z - before.z);
      const centerline = trackCenterline(track);
      // Sampling the whole segment prevents a chord across the infield from claiming a gate.
      const sampleCount = Math.max(2, Math.ceil(length / 2) + 1);
      const drivable = Array.from({length: sampleCount}, (_, index) => {
        const t = index / (sampleCount - 1);
        return distanceToRoad(centerline, {x: before.x + (after.x - before.x) * t, z: before.z + (after.z - before.z) * t}) <= track.halfWidth + VERGE_WIDTH + .75;
      }).every(Boolean);
      if (length <= MAX_GATE_SEGMENT && drivable && crossedCheckpoint(track, nextProgress.nextCheckpoint, before, after)) {
        nextProgress = enterCheckpoint(nextProgress, nextProgress.nextCheckpoint, track);
      }
    }
    // A client may report a lower lap after a reset, but never a lap the server has not observed.
    if (data.lap > nextProgress.completedLaps) return;
    state.progress = nextProgress;
    state.sequence = data.sequence;
    state.position = after;
    state.lastAcceptedAt = Date.now();
    this.scheduleInactivity(room);
    socket.to(room.roomCode).emit('race:peer-update', {...data, playerId: playerId!});
  }

  relayRock(socket: TypedSocket, data: RaceRockThrow): void {
    const room = this.getRoomForSocket(socket.id);
    const playerId = this.socketPlayers.get(socket.id);
    if (!room || !playerId || room.phase !== 'racing' || data?.matchId !== room.matchId) return;
    if (typeof data.throwId !== 'string' || data.throwId.length < 4 || data.throwId.length > 64) return;
    if (![data.x, data.z, data.heading].every(Number.isFinite) || Math.abs(data.x) > 250 || Math.abs(data.z) > 250) return;
    const position = room.raceProgress.get(playerId)?.position;
    if (!position || Math.hypot(position.x - data.x, position.z - data.z) > 6) return;
    const now = Date.now();
    if (now - (room.lastRockAt.get(playerId) ?? 0) < 700) return;
    room.lastRockAt.set(playerId, now);
    socket.to(room.roomCode).emit('race:peer-rock', {...data, playerId});
  }

  /** Passes voice introductions to the other player in any phase, so talking works in the lobby too. */
  relayVoice(socket: TypedSocket, data: unknown): void {
    const room = this.getRoomForSocket(socket.id);
    const playerId = this.socketPlayers.get(socket.id);
    if (!room || !playerId || !this.voiceLimiter.allow(playerId)) return;
    const signal = cleanVoiceSignal(data);
    if (signal) socket.to(room.roomCode).emit('voice:signal', signal);
  }

  /** Passes a quick emoji message to the other player in any phase. */
  relayEmote(socket: TypedSocket, data: unknown): void {
    const room = this.getRoomForSocket(socket.id);
    const playerId = this.socketPlayers.get(socket.id);
    const emote = (data as { emote?: unknown } | null | undefined)?.emote;
    if (!room || !playerId || !isValidEmoteId(emote)) return;
    // A little under the client's own pause, so network jitter does not lose a message.
    const now = Date.now();
    if (now - (this.lastEmoteAt.get(playerId) ?? 0) < 700) return;
    this.lastEmoteAt.set(playerId, now);
    socket.to(room.roomCode).emit('room:emote', { playerId, emote });
  }

  voiceServers(socket: TypedSocket): IceServer[] {
    return this.getRoomForSocket(socket.id) ? voiceIceServers() : [];
  }

  finishRace(socket: TypedSocket, data: RaceFinish): void {
    const room = this.getRoomForSocket(socket.id);
    const playerId = this.socketPlayers.get(socket.id);
    if (!room || !playerId || room.phase !== 'racing' || data?.matchId !== room.matchId || room.finishers.has(playerId)) return;
    if (!Number.isFinite(data.time) || data.time <= 0 || data.time > 3600) return;
    if (!room.raceProgress.get(playerId)?.progress.finished) {
      this.cancelLoading(room, 'เซิร์ฟเวอร์ยังไม่พบการผ่านเช็กพอยต์ครบทุกจุด การแข่งถูกยกเลิก');
      this.broadcastState(room);
      return;
    }
    room.finishers.set(playerId, data.time);
    this.scheduleInactivity(room);
    if (room.finishers.size === room.players.length) {
      const ordered = room.players
        .map(player => ({player, time: room.finishers.get(player.id)!}))
        .sort((a, b) => a.time - b.time);
      ordered.forEach(({player, time}, index) => {
        this.io.to(room.roomCode).emit('race:result', {
          matchId: room.matchId!,
          playerId: player.id,
          playerName: player.name,
          character: player.character,
          time,
          place: index + 1,
        });
      });
      room.phase = 'finished';
      this.broadcastState(room);
    }
  }

  requestRematch(socket: TypedSocket): void {
    const room = this.getRoomForSocket(socket.id);
    if (!room || room.phase !== 'finished' || !room.players.every(player => player.connected)) return;

    this.resetToWaiting(room);
    room.createdAt = Date.now();
    this.broadcastState(room);
  }

  leaveRoom(socket: TypedSocket): void {
    const playerId = this.socketPlayers.get(socket.id);
    const room = this.getRoomForSocket(socket.id);
    if (!playerId || !room) return;
    socket.leave(room.roomCode);
    this.removePlayer(room, playerId, 'ผู้เล่นออกจากห้อง');
  }

  handleDisconnect(socket: TypedSocket): void {
    const playerId = this.socketPlayers.get(socket.id);
    const room = this.getRoomForSocket(socket.id);
    this.socketRooms.delete(socket.id);
    this.socketPlayers.delete(socket.id);
    if (!playerId || !room) return;
    this.playerSockets.delete(playerId);
    const player = room.players.find(candidate => candidate.id === playerId);
    if (!player) return;
    player.connected = false;
    player.ready = false;
    room.loadedPlayers.delete(playerId);

    if (room.resumeTimer) {
      clearTimeout(room.resumeTimer);
      room.resumeTimer = null;
    }
    if (room.phase === 'racing') {
      room.phase = 'paused';
      this.clearInactivityTimer(room);
    }
    else if (room.phase === 'loading' || room.phase === 'countdown') this.cancelLoading(room, 'ผู้เล่นหลุดการเชื่อมต่อ');
    this.broadcastState(room);

    this.disconnectedUntil.set(playerId, Date.now() + this.recoveryGraceMs);
    this.disconnectTimers.set(playerId, setTimeout(() => {
      this.disconnectTimers.delete(playerId);
      this.disconnectedUntil.delete(playerId);
      if (!player.connected && this.rooms.get(room.roomCode) === room) {
        this.removePlayer(room, playerId, 'ผู้เล่นหลุดการเชื่อมต่อ');
      }
    }, this.recoveryGraceMs));
  }

  // ── Internal ────────────────────────────────────────────────────

  private bindPlayer(socket: TypedSocket, roomCode: string, playerId: string, existingToken?: string): string {
    const token = existingToken ?? randomBytes(32).toString('hex');
    this.socketRooms.set(socket.id, roomCode);
    this.socketPlayers.set(socket.id, playerId);
    this.playerSockets.set(playerId, socket.id);
    this.recoveryTokens.set(playerId, token);
    return token;
  }

  private clearDisconnectTimer(playerId: string): void {
    const timer = this.disconnectTimers.get(playerId);
    if (timer) clearTimeout(timer);
    this.disconnectTimers.delete(playerId);
    this.disconnectedUntil.delete(playerId);
  }

  private removePlayer(room: MutableRoom, playerId: string, reason: string): void {
    const socketId = this.playerSockets.get(playerId);
    if (socketId) {
      this.socketRooms.delete(socketId);
      this.socketPlayers.delete(socketId);
      this.playerSockets.delete(playerId);
    }
    this.clearDisconnectTimer(playerId);
    this.recoveryTokens.delete(playerId);
    this.voiceLimiter.forget(playerId);
    this.lastEmoteAt.delete(playerId);
    room.loadedPlayers.delete(playerId);
    room.players = room.players.filter(player => player.id !== playerId);

    if (room.players.length === 0) {
      this.destroyRoom(room);
      return;
    }
    this.io.to(room.roomCode).emit('room:player-left', { playerId, reason });
    if (room.phase === 'finished') this.resetToWaiting(room);
    else if (room.phase !== 'waiting') this.cancelLoading(room, reason);
    if (room.hostId === playerId) room.hostId = room.players[0].id;
    for (const player of room.players) player.ready = false;
    this.broadcastState(room);
  }

  private broadcastState(room: MutableRoom): void {
    this.io.to(room.roomCode).emit('room:state', this.toRoomState(room));
  }

  private clearInactivityTimer(room: MutableRoom): void {
    if (room.inactivityTimer) clearTimeout(room.inactivityTimer);
    room.inactivityTimer = null;
  }

  private resetInactivityClocks(room: MutableRoom): void {
    const now = Date.now();
    for (const state of room.raceProgress.values()) state.lastAcceptedAt = now;
    this.scheduleInactivity(room);
  }

  private scheduleInactivity(room: MutableRoom): void {
    this.clearInactivityTimer(room);
    if (room.phase !== 'racing') return;
    const active = room.players.filter(player => player.connected && !room.finishers.has(player.id));
    if (!active.length) return;
    const nextExpiry = Math.min(...active.map(player => room.raceProgress.get(player.id)!.lastAcceptedAt + this.raceInactivityMs));
    room.inactivityTimer = setTimeout(() => {
      room.inactivityTimer = null;
      if (room.phase !== 'racing') return;
      const now = Date.now();
      const stalled = room.players.find(player => player.connected && !room.finishers.has(player.id) &&
        now - room.raceProgress.get(player.id)!.lastAcceptedAt >= this.raceInactivityMs);
      if (stalled) {
        this.cancelLoading(room, `${stalled.name} ไม่มีข้อมูลการขับต่อเนื่อง การแข่งถูกยกเลิก`);
        this.broadcastState(room);
      } else {
        this.scheduleInactivity(room);
      }
    }, Math.max(1, nextExpiry - Date.now()));
  }

  private toRoomState(room: MutableRoom): RoomState {
    return {
      roomCode: room.roomCode,
      trackId: room.trackId,
      phase: room.phase,
      players: room.players.map(p => ({ ...p })),
      matchId: room.matchId,
      hostId: room.hostId,
    };
  }

  private cancelLoading(room: MutableRoom, reason: string): void {
    this.resetToWaiting(room);
    this.io.to(room.roomCode).emit('room:error', { message: reason });
  }

  private resetToWaiting(room: MutableRoom): void {
    this.clearInactivityTimer(room);
    if (room.loadingTimeout) {
      clearTimeout(room.loadingTimeout);
      room.loadingTimeout = null;
    }
    if (room.countdownTimer) {
      clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
    }
    if (room.resumeTimer) {
      clearTimeout(room.resumeTimer);
      room.resumeTimer = null;
    }
    room.phase = 'waiting';
    room.matchId = null;
    room.loadedPlayers.clear();
    room.finishers.clear();
    room.raceProgress.clear();
    room.lastRockAt.clear();
    for (const p of room.players) p.ready = false;
  }

  private destroyRoom(room: MutableRoom): void {
    this.clearInactivityTimer(room);
    if (room.loadingTimeout) {
      clearTimeout(room.loadingTimeout);
      room.loadingTimeout = null;
    }
    if (room.countdownTimer) clearTimeout(room.countdownTimer);
    if (room.resumeTimer) clearTimeout(room.resumeTimer);
    for (const player of room.players) {
      const socketId = this.playerSockets.get(player.id);
      if (socketId) {
        this.socketRooms.delete(socketId);
        this.socketPlayers.delete(socketId);
        this.playerSockets.delete(player.id);
      }
      this.clearDisconnectTimer(player.id);
      this.recoveryTokens.delete(player.id);
    }
    this.rooms.delete(room.roomCode);
  }

  private generateRoomCode(): string {
    let code: string;
    do {
      code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
    } while (this.rooms.has(code));
    return code;
  }

  private cleanupStaleRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.phase === 'waiting' && now - room.createdAt > ROOM_TTL_MS) {
        // Notify remaining players
        this.io.to(code).emit('room:error', { message: 'ห้องหมดเวลาเนื่องจากไม่มีการใช้งาน' });
        this.io.in(code).socketsLeave(code);
        this.destroyRoom(room);
      }
    }
  }

  /** Stop the cleanup interval (for graceful shutdown / tests). */
  dispose(): void {
    for (const room of this.rooms.values()) this.destroyRoom(room);
    this.socketRooms.clear();
    this.socketPlayers.clear();
    this.playerSockets.clear();
    this.recoveryTokens.clear();
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  // ── Test helpers ────────────────────────────────────────────────

  getRoomCount(): number {
    return this.rooms.size;
  }

  getRoom(code: string): RoomState | undefined {
    const room = this.rooms.get(code);
    return room ? this.toRoomState(room) : undefined;
  }

  private getRoomForSocket(socketId: string): MutableRoom | undefined {
    const code = this.socketRooms.get(socketId);
    return code ? this.rooms.get(code) : undefined;
  }
}
