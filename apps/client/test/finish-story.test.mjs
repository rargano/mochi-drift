import test from 'node:test';
import assert from 'node:assert/strict';
import { finishStoryFor } from '../src/finish-story.ts';

test('finish story awards the correct trophy and message for the podium', () => {
  assert.equal(finishStoryFor(1).trophy, '🏆');
  assert.match(finishStoryFor(1).headline, /อันดับ 1/);
  assert.equal(finishStoryFor(2).trophy, '🥈');
  assert.match(finishStoryFor(2).headline, /อันดับ 2/);
  assert.equal(finishStoryFor(3).trophy, '🥉');
  assert.match(finishStoryFor(3).headline, /อันดับ 3/);
});

test('finish story gives racers outside the podium a retry message', () => {
  const story = finishStoryFor(4);
  assert.equal(story.place, 4);
  assert.equal(story.trophy, '🎀');
  assert.match(story.line, /รอบหน้า/);
});
