import type { RoomPhase } from '@mochi-drift/shared';

export const LOBBY_RECOVERY_KEY = 'mochi-drift-online-room-v1';

export type SavedLobbyRecovery = Readonly<{
  roomCode: string;
  token: string;
  playerId: string;
  phase: RoomPhase;
}>;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readLobbyRecovery(storage: StorageLike = sessionStorage): SavedLobbyRecovery | undefined {
  try {
    const value: unknown = JSON.parse(storage.getItem(LOBBY_RECOVERY_KEY) ?? 'null');
    if (!value || typeof value !== 'object') return;
    const record = value as Partial<SavedLobbyRecovery>;
    const phases: RoomPhase[] = ['waiting', 'loading', 'countdown', 'racing', 'paused', 'finished'];
    if (!/^[A-Z]{4}$/.test(record.roomCode ?? '') || !/^[a-f0-9]{64}$/.test(record.token ?? '') ||
        typeof record.playerId !== 'string' || !record.playerId || !phases.includes(record.phase as RoomPhase)) return;
    return record as SavedLobbyRecovery;
  } catch { return; }
}

export function writeLobbyRecovery(record: SavedLobbyRecovery, storage: StorageLike = sessionStorage): boolean {
  try { storage.setItem(LOBBY_RECOVERY_KEY, JSON.stringify(record)); return true; }
  catch { return false; }
}

export function clearLobbyRecovery(storage: StorageLike = sessionStorage): void {
  try { storage.removeItem(LOBBY_RECOVERY_KEY); } catch { /* Storage may be disabled. */ }
}
