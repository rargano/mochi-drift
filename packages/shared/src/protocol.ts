import type { EmoteId } from './emotes.js';

// ─── Character & Room Types ─────────────────────────────────────────

export type CharacterId = 'mochi' | 'mint' | 'cookie' | 'cocoa' | 'tangmae';

export type RoomPhase =
  | 'waiting'    // waiting for players / ready toggles
  | 'loading'    // both ready, loading assets
  | 'countdown'  // assets loaded, counting down
  | 'racing'     // match in progress
  | 'paused'     // waiting for a disconnected player to return
  | 'finished';  // match finished

export interface PlayerInfo {
  id: string;            // stable player id, retained when the socket reconnects
  name: string;          // display name (1-20 chars)
  character: CharacterId;
  ready: boolean;
  connected: boolean;
}

export interface RaceSnapshot {
  matchId: string;
  sequence: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  lap: number;
}

export interface PeerRaceSnapshot extends RaceSnapshot {
  playerId: string;
}

export interface RaceFinish {
  matchId: string;
  time: number;
}

export interface RaceRockThrow {
  matchId: string;
  throwId: string;
  x: number;
  z: number;
  heading: number;
}

export interface PeerRaceRock extends RaceRockThrow {
  playerId: string;
}

export interface RaceResult {
  matchId: string;
  playerId: string;
  playerName: string;
  character: CharacterId;
  time: number;
  place: number;
}

export interface RoomState {
  roomCode: string;
  trackId: string;
  phase: RoomPhase;
  players: PlayerInfo[];
  matchId: string | null;
  hostId: string;        // stable player id of the room host
}

// ─── Voice ──────────────────────────────────────────────────────────

/** Messages that let two browsers open a direct voice link. The sound itself never reaches the server. */
export type VoiceSignal =
  | { kind: 'hello'; reply: boolean; mic: boolean }  // I joined voice; answer if you have too
  | { kind: 'mic'; mic: boolean }
  | { kind: 'offer' | 'answer'; call: string; sdp: string }
  | { kind: 'ice'; call: string; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

// ─── Acknowledgement ────────────────────────────────────────────────

export type RoomAck =
  | { ok: true; room: RoomState; recoveryToken: string }
  | { ok: false; error: string };

// ─── Client → Server Events ─────────────────────────────────────────

export interface ClientToServerEvents {
  'room:create': (
    data: { playerName: string; character: CharacterId },
    ack: (res: RoomAck) => void,
  ) => void;

  'room:join': (
    data: { roomCode: string; playerName: string; character: CharacterId },
    ack: (res: RoomAck) => void,
  ) => void;

  'room:recover': (
    data: { roomCode: string; token: string },
    ack: (res: RoomAck) => void,
  ) => void;

  'room:track': (data: { trackId: string }) => void;

  'room:ready': (data: { ready: boolean }) => void;

  'room:loaded': () => void;

  'race:update': (data: RaceSnapshot) => void;

  'race:finish': (data: RaceFinish) => void;

  'race:rock': (data: RaceRockThrow) => void;

  'voice:signal': (data: VoiceSignal) => void;

  'room:emote': (data: { emote: EmoteId }) => void;

  /** Only answered for a player who is in a room. */
  'voice:servers': (ack: (servers: IceServer[]) => void) => void;

  /** Reset a completed match while keeping the same room, players, and track. */
  'room:rematch': () => void;

  'room:leave': () => void;
}

// ─── Server → Client Events ─────────────────────────────────────────

export interface ServerToClientEvents {
  'server:hello': (data: { version: string }) => void;

  /** Full room state broadcast whenever anything changes */
  'room:state': (state: RoomState) => void;

  /** Both players loaded — start countdown from a shared server timestamp */
  'room:countdown': (data: { matchId: string; startTime: number }) => void;

  /** Resume a paused race at the same server timestamp for both players. */
  'room:resume': (data: { matchId: string; startTime: number }) => void;

  'race:peer-update': (data: PeerRaceSnapshot) => void;

  'race:result': (data: RaceResult) => void;

  'race:peer-rock': (data: PeerRaceRock) => void;

  'voice:signal': (data: VoiceSignal) => void;

  /** The other player sent a quick emoji message. */
  'room:emote': (data: { playerId: string; emote: EmoteId }) => void;

  /** A player left explicitly or their reconnect window expired. */
  'room:player-left': (data: { playerId: string; reason: string }) => void;

  /** Validation or lifecycle error */
  'room:error': (data: { message: string }) => void;
}
