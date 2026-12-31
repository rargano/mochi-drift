import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY_BEATS } from '../src/story.ts';

test('opening story follows the challenge arc and lasts about twenty seconds', () => {
  assert.deepEqual(STORY_BEATS.map(beat => beat.id), ['meet','bump','tease','challenge','accept','race']);
  assert.ok(STORY_BEATS.some(beat => beat.line.includes('มาแข่งกันไหม')));
  assert.ok(STORY_BEATS.some(beat => beat.line.includes('คนแพ้เลี้ยงขนม')));
  const duration = STORY_BEATS.reduce((sum, beat) => sum + beat.duration, 0);
  assert.ok(duration >= 18_000 && duration <= 25_000);
});
