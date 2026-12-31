import { TRACK_CONFIG } from './tracks.js';
import type { TrackDefinition } from './tracks.js';

export type RaceProgress = Readonly<{
  completedLaps: number;
  nextCheckpoint: number;
  finished: boolean;
}>;

export function createRaceProgress(): RaceProgress {
  return { completedLaps: 0, nextCheckpoint: 1, finished: false };
}

export function enterCheckpoint(progress: RaceProgress, checkpointIndex: number, track: TrackDefinition = TRACK_CONFIG): RaceProgress {
  if (progress.finished || checkpointIndex !== progress.nextCheckpoint) return progress;

  if (checkpointIndex !== 0) {
    return {
      ...progress,
      nextCheckpoint: (checkpointIndex + 1) % track.checkpoints.length,
    };
  }

  const completedLaps = progress.completedLaps + 1;
  return {
    completedLaps,
    nextCheckpoint: 1,
    finished: completedLaps >= track.laps,
  };
}
