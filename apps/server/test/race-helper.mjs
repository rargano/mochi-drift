import { crossedCheckpoint, createRaceProgress, enterCheckpoint, getTrack, trackFrame } from '@mochi-drift/shared';

/** Positions follow the selected track's centerline so server checkpoint checks see a real circuit. */
export function circuitSnapshots(matchId, trackId, startSequence = 0) {
  const track = getTrack(trackId);
  let progress = createRaceProgress();
  let before = null;
  const snapshots = [];
  for (let i = 0; i <= track.laps * 64 + 1; i++) {
    const after = trackFrame(track, i / 64);
    if (before && crossedCheckpoint(track, progress.nextCheckpoint, before, after)) {
      progress = enterCheckpoint(progress, progress.nextCheckpoint, track);
    }
    snapshots.push({matchId, sequence: startSequence + i, x: after.x + 0, z: after.z + 0,
      heading: after.heading, speed: 12, lap: progress.completedLaps});
    before = after;
  }
  if (!progress.finished) throw Error('test circuit did not finish');
  return snapshots;
}

export function driveCircuit(socket, matchId, trackId, startSequence = 0) {
  const snapshots = circuitSnapshots(matchId, trackId, startSequence);
  for (const snapshot of snapshots) socket.emit('race:update', snapshot);
  return snapshots.at(-1);
}
