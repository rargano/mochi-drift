import test from 'node:test';
import assert from 'node:assert/strict';
import { graphicsHelp } from '../src/webgl-notice.ts';

const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
test('a browser without 3D is pointed at its own settings page', () => {
  assert.match(graphicsHelp(chrome), /chrome:\/\/settings\/system/);
  assert.match(graphicsHelp(`${chrome} Edg/140.0.0.0`), /edge:\/\/settings\/system/);
  assert.doesNotMatch(graphicsHelp(`${chrome} OPR/120.0.0.0`), /chrome:\/\//);
  assert.match(graphicsHelp('Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0'), /about:preferences/);
});
test('phones and Safari are not sent to a desktop settings page', () => {
  for (const agent of [
    'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  ]) assert.doesNotMatch(graphicsHelp(agent), /:\/\/|about:/);
});
