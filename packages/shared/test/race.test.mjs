import assert from 'node:assert/strict';
import test from 'node:test';
import { createRaceProgress, enterCheckpoint, TRACK_CONFIG } from '../dist/index.js';

function completeLap(progress) {
  for (let i = 1; i <= TRACK_CONFIG.checkpoints.length; i++) progress = enterCheckpoint(progress, i % TRACK_CONFIG.checkpoints.length);
  return progress;
}

test('requires checkpoints in order before counting a lap', () => {
  let progress = createRaceProgress();
  progress = enterCheckpoint(progress, 0);
  progress = enterCheckpoint(progress, 2);
  assert.deepEqual(progress, createRaceProgress());

  progress = completeLap(progress);
  assert.equal(progress.completedLaps, 1);
  assert.equal(progress.nextCheckpoint, 1);
});

test('finishes exactly after three complete laps', () => {
  let progress = createRaceProgress();
  progress = completeLap(completeLap(progress));
  assert.equal(progress.finished, false);
  progress = completeLap(progress);
  assert.equal(progress.completedLaps, 3);
  assert.equal(progress.finished, true);

  const unchanged = enterCheckpoint(progress, 1);
  assert.deepEqual(unchanged, progress);
});
