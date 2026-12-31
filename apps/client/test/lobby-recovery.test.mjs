import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLobbyRecovery, readLobbyRecovery, writeLobbyRecovery, LOBBY_RECOVERY_KEY } from '../src/lobby-recovery.ts';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
    values,
  };
}

test('lobby recovery record survives refresh storage and clears explicitly', () => {
  const storage = memoryStorage();
  const record = {roomCode: 'ABCD', token: 'a'.repeat(64), playerId: 'stable-player', phase: 'waiting'};
  assert.equal(writeLobbyRecovery(record, storage), true);
  assert.deepEqual(readLobbyRecovery(storage), record);
  clearLobbyRecovery(storage);
  assert.equal(storage.values.has(LOBBY_RECOVERY_KEY), false);
});

test('invalid or blocked lobby recovery storage fails safely', () => {
  const invalid = memoryStorage();
  invalid.setItem(LOBBY_RECOVERY_KEY, JSON.stringify({roomCode: 'NO', token: 'secret', playerId: '', phase: 'racing'}));
  assert.equal(readLobbyRecovery(invalid), undefined);
  const blocked = {getItem(){throw Error('blocked');},setItem(){throw Error('blocked');},removeItem(){throw Error('blocked');}};
  assert.equal(readLobbyRecovery(blocked), undefined);
  assert.equal(writeLobbyRecovery({roomCode:'ABCD',token:'b'.repeat(64),playerId:'x',phase:'waiting'}, blocked), false);
  assert.doesNotThrow(() => clearLobbyRecovery(blocked));
});
