import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullscreen } from '../src/fullscreen.ts';

function fakeButton() {
  const classes = new Set(), label = { textContent: '' }, clicks = [];
  return {
    hidden: true, title: '', blurred: 0, label, classes,
    classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
    setAttribute() {}, querySelector: () => label, blur() { this.blurred++; },
    addEventListener: (_, f) => clicks.push(f),
    async click(detail = 1) { clicks.forEach(f => f({ detail })); await new Promise(r => setTimeout(r)); },
  };
}
/** A page that behaves like a modern browser, an older Safari ('webkit') or an iPhone ('none'). */
function fakePage(kind = 'modern') {
  const listeners = [], page = { asked: 0, addEventListener: (type, f) => listeners.push([type, f]) };
  const names = { modern: ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen', 'requestFullscreen', 'fullscreenchange'],
    webkit: ['webkitFullscreenEnabled', 'webkitFullscreenElement', 'webkitExitFullscreen', 'webkitRequestFullscreen', 'webkitfullscreenchange'] }[kind];
  page.documentElement = {};
  if (!names) return page;
  const [enabled, element, exit, request, change] = names;
  const set = value => { page[element] = value; listeners.forEach(([type, f]) => type === change && f()); };
  page[enabled] = true;
  page[element] = null;
  page[exit] = () => set(null);
  page.documentElement[request] = () => { page.asked++; set(page.documentElement); };
  page.escape = () => set(null);
  return page;
}

for (const kind of ['modern', 'webkit']) test(`one button goes full screen and back, and every button agrees (${kind})`, async () => {
  const page = fakePage(kind), home = fakeButton(), race = fakeButton();
  createFullscreen([home, race], () => {}, page);
  assert.equal(home.hidden, false);
  assert.equal(home.label.textContent, 'เต็มจอ');
  await home.click();
  for (const button of [home, race]) { assert.equal(button.label.textContent, 'ย่อจอ'); assert.ok(button.classes.has('is-full')); }
  await race.click();
  for (const button of [home, race]) { assert.equal(button.label.textContent, 'เต็มจอ'); assert.ok(!button.classes.has('is-full')); }
});
test('leaving with Escape is shown too', async () => {
  const page = fakePage(), button = fakeButton();
  createFullscreen([button], () => {}, page);
  await button.click();
  page.escape();
  assert.equal(button.label.textContent, 'เต็มจอ');
});
test('the buttons stay hidden on an iPhone, and a race start asks for nothing', async () => {
  const button = fakeButton(), screen = createFullscreen([button], () => {}, fakePage('none'));
  assert.equal(button.hidden, true);
  assert.equal(screen.supported, false);
  await screen.enterForRace();
});
test('a race opens full screen by itself until the player chooses the small view', async () => {
  const page = fakePage(), button = fakeButton(), screen = createFullscreen([button], () => {}, page);
  await screen.enterForRace();
  assert.equal(page.asked, 1);
  page.escape();
  await screen.enterForRace();
  assert.equal(page.asked, 2, 'Escape is not a lasting choice');
  await button.click();
  await screen.enterForRace();
  assert.equal(page.asked, 2, 'the button is');
  await button.click();
  await button.click(); await button.click();
  page.escape();
  await screen.enterForRace();
  assert.equal(page.asked, 5, 'asking for full screen again brings it back');
});
test('a click gives the keyboard back to the kart, but a key press keeps its place', async () => {
  const button = fakeButton();
  createFullscreen([button], () => {}, fakePage());
  await button.click(1);
  assert.equal(button.blurred, 1);
  await button.click(0);
  assert.equal(button.blurred, 1);
});
test('a refused request leaves the button as it was', async () => {
  const page = fakePage(), button = fakeButton();
  page.documentElement.requestFullscreen = async () => { throw new TypeError('denied'); };
  createFullscreen([button], () => {}, page);
  await button.click();
  assert.equal(button.label.textContent, 'เต็มจอ');
});
