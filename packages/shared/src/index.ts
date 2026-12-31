export const GAME_VERSION = '0.1.0';

export const CAR_CONFIG = Object.freeze({
  topSpeed: 25, // 90 km/h
  reverseTopSpeed: 5,
  acceleration: 12,
  reverseAcceleration: 7,
  braking: 21,
  coastDrag: 0.982,
  steerRate: 1.72,
  driftMinSpeed: 4.5,
  driftChargeSeconds: 1,
  boostTopSpeed: 25, // Boost reaches the same safe maximum faster.
  boostAcceleration: 22,
  boostSeconds: 0.7,
});

export { TRACK_CONFIG, TRACKS, VERGE_WIDTH, TUNNEL_VERGE, TUNNEL_APPROACH, tunnelDistance, vergeAt, getTrack, trackFrame, trackLength, trackCenterline, distanceToRoad, crossedCheckpoint } from './tracks.js';
export type { TrackDefinition, TrackFrame, Point2 } from './tracks.js';

export { createRaceProgress, enterCheckpoint } from './race.js';
export type { RaceProgress } from './race.js';

export { EMOTES, isValidEmoteId } from './emotes.js';
export type { EmoteId } from './emotes.js';

export type {
  CharacterId,
  RoomPhase,
  PlayerInfo,
  RoomState,
  RoomAck,
  ClientToServerEvents,
  ServerToClientEvents,
  RaceSnapshot,
  PeerRaceSnapshot,
  RaceFinish,
  RaceResult,
  RaceRockThrow,
  PeerRaceRock,
  VoiceSignal,
  IceServer,
} from './protocol.js';

export {
  isValidPlayerName,
  isValidCharacterId,
  isValidRoomCode,
} from './validation.js';
