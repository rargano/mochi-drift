import type { CharacterId } from './protocol.js';

const VALID_CHARACTERS: ReadonlySet<string> = new Set<string>(['mochi', 'mint', 'cookie', 'cocoa', 'tangmae']);
const ROOM_CODE_PATTERN = /^[A-Z]{4}$/;

/** Player name must be 1–20 non-whitespace-only characters. */
export function isValidPlayerName(name: unknown): name is string {
  return typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= 20;
}

/** Character id must be one of the known characters. */
export function isValidCharacterId(id: unknown): id is CharacterId {
  return typeof id === 'string' && VALID_CHARACTERS.has(id);
}

/** Room code must be exactly 4 uppercase letters (no I/O). */
export function isValidRoomCode(code: unknown): code is string {
  return typeof code === 'string' && ROOM_CODE_PATTERN.test(code);
}
