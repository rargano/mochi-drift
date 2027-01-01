import { initLobby, type OnlineController, type OnlineRaceContext } from './lobby';
import * as THREE from 'three';
import { CAR_CONFIG, TRACKS, getTrack, trackCenterline, distanceToRoad, TUNNEL_VERGE, tunnelDistance, vergeAt, crossedCheckpoint, createRaceProgress, enterCheckpoint } from '@mochi-drift/shared';
import type { PeerRaceSnapshot, RaceProgress, RaceResult, TrackDefinition } from '@mochi-drift/shared';
import { CHARACTERS, characterIcon, createMochiKart, type Character } from './kart-model';
import { createCharacterPicker } from './character-picker';
import { createRenderer } from './webgl-notice';
import { createTrackView } from './track-view';
import { createTrackPicker } from './track-picker';
import { createTrackItems } from './track-items';
import { createNpcRacers } from './npc-racers';
import { createCarContacts } from './car-contacts';
import { drawMinimap } from './minimap';
import { createHomeScreen } from './home-screen';
import { saveRecord, readRecords, renderRanking, renderPodium, routeSuffix } from './rankings';
import { createGameAudio } from './game-audio';
import { initStatsReport } from './stats-report';
import { createStoryPlayer } from './story';
import { hideFinishStory, showFinishStory } from './finish-story';
import { createRockProjectiles } from './rock-projectiles';
import { createDriveDust } from './drive-dust';
import { followEdge, offRoadSpeed } from './off-road';
import { PLAYER_ID, addRace, createTournament, isComplete, racesDone, randomLineup, renderStandings, renderTournamentRanking, saveTournament, type Tournament } from './tournament';
import { applyFilmLook } from './film-look';
import { createTrackSky, skyLookFor } from './track-sky';
const gameAudio = createGameAudio();
const storyPlayer = createStoryPlayer({onCue: cue => { gameAudio.start(); gameAudio.effect(cue); }});
const STORY_SEEN_KEY = 'mochi-drift-story-seen-v1';
function playStory(next: () => void, force = false) {
  let seen = false;
  try { seen = sessionStorage.getItem(STORY_SEEN_KEY) === '1'; } catch { /* Storage may be disabled. */ }
  if (seen && !force) return next();
  startScreen.hidden = true;
  storyPlayer.play(() => {
    try { sessionStorage.setItem(STORY_SEEN_KEY, '1'); } catch { /* Storage may be disabled. */ }
    next();
  });
}
// A static host such as Netlify has no game server, so its build leaves out what needs one.
if (import.meta.env.MODE === 'netlify') for (const id of ['online-open', 'stats-open']) document.getElementById(id)!.hidden = true;
const qaMode = import.meta.env.DEV && new URLSearchParams(location.search).get('qa') === '1';
const rankingStorage = qaMode ? 'mochi-ranking-dev-qa' : undefined;
const tournamentStorage = qaMode ? 'mochi-tournament-dev-qa' : undefined;
let qaDriver: ReturnType<typeof import('./dev-qa').createQaDriver> | undefined;
import './style.css';
import './home.css';
import './pick-screen.css';
import './touch-controls.css';
import './voice-bar.css';
import './emote-bar.css';
import { cleanSteerChoice, createTiltSteering, rememberSteerChoice, savedSteerChoice, type SteerMode } from './tilt-steering';
import './webgl-notice.css';
import './fullscreen.css';
import { createFullscreen } from './fullscreen';
import { DEFAULT_HUD, cleanHud, createTouchControls, preferredDevice, rememberDevice, rememberHud, savedHud, wheelResponse, type DeviceMode, type HudLook } from './touch-controls';

function mustQuery<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing UI element: ${selector}`);
  return element;
}

const canvas = mustQuery<HTMLCanvasElement>('#game');
const startScreen = mustQuery<HTMLElement>('#start-screen');
const startButton = mustQuery<HTMLButtonElement>('#start-button');
const nameInput = mustQuery<HTMLInputElement>('#player-name');
let playerName = '';
let raceMode = 'solo';
let podiumComplete = false;
let podiumFinisherCount = -1;
const rankingTrack = mustQuery<HTMLSelectElement>('#ranking-track');
const homeScreen = createHomeScreen(rankingTrack);
const chosenMode = () => mustQuery<HTMLInputElement>('input[name="race-mode"]:checked').value;
const tournamentSize = () => Number(mustQuery<HTMLInputElement>('input[name="tournament-size"]:checked').value);
const npcLevel = () => mustQuery<HTMLSelectElement>('#npc-difficulty').value;
/** Tournament races use the same rules and points as a single NPC race, so they share its records. */
function selectedMode() { return chosenMode() !== 'solo' ? `npc-${mustQuery<HTMLSelectElement>('#npc-difficulty').value}-x2` : 'solo'; }
const speedRulesVersion = '-speed90-random3-v1';
function refreshRanking() {
  const list = mustQuery<HTMLElement>('#ranking-list');
  if (chosenMode() === 'tournament') renderTournamentRanking(list, tournamentSize(), npcLevel(), tournamentStorage);
  else renderRanking(mustQuery<HTMLElement>('#ranking-list'), rankingTrack.value, selectedMode() + speedRulesVersion + routeSuffix(getTrack(rankingTrack.value)), rankingStorage);
}
rankingTrack.addEventListener('change', refreshRanking);
document.querySelectorAll('input[name="race-mode"], input[name="tournament-size"], #npc-difficulty').forEach(element => element.addEventListener('change', refreshRanking));
refreshRanking();
initStatsReport();
const characterSelect = mustQuery<HTMLElement>('#character-select');
const characterOptions = mustQuery<HTMLElement>('#character-options');
let selectedCharacter: Character = CHARACTERS[0];
let touchMode = false;
const hud = mustQuery<HTMLElement>('#hud');
const controls = mustQuery<HTMLElement>('#controls');
const audioButton = mustQuery<HTMLButtonElement>('#audio-toggle');
audioButton.addEventListener('click', () => { gameAudio.start(); const enabled = gameAudio.toggle(); audioButton.textContent = enabled ? 'เสียง: เปิด' : 'เสียง: ปิด'; audioButton.setAttribute('aria-pressed', String(enabled)); });
const controlsToggle = mustQuery<HTMLButtonElement>('#controls-toggle');
const controlsContent = mustQuery<HTMLElement>('#controls-content');
function setControlsExpanded(expanded: boolean) {
  controlsContent.hidden = !expanded;
  controlsToggle.setAttribute('aria-expanded', String(expanded));
  controlsToggle.textContent = touchMode ? expanded ? 'ปิด' : 'ตั้งค่า' : expanded ? 'ซ่อน' : 'แสดง';
  controlsToggle.setAttribute('aria-label', touchMode ? expanded ? 'ปิดการตั้งค่า' : 'เปิดการตั้งค่า' : expanded ? 'ซ่อนวิธีเล่น' : 'แสดงวิธีเล่น');
  controls.classList.toggle('is-collapsed', !expanded);
  if (touchMode) mustQuery<HTMLElement>('#controls-title').textContent = onlineContext ? 'ตั้งค่า' : 'พักเกมอยู่ · ตั้งค่า';
}
controlsToggle.addEventListener('click', () => {
  setControlsExpanded(controlsContent.hidden);
});
const npcStatus = mustQuery<HTMLElement>('#npc-status');
const npcPanel = mustQuery<HTMLElement>('#npc-panel');
const npcStatusToggle = mustQuery<HTMLButtonElement>('#npc-status-toggle');
function setNpcExpanded(expanded: boolean) {
  npcStatus.hidden = !expanded;
  npcStatusToggle.setAttribute('aria-expanded', String(expanded));
  npcStatusToggle.setAttribute('aria-label', expanded ? 'ซ่อนสถานะคู่แข่ง' : 'แสดงสถานะคู่แข่ง');
  npcStatusToggle.textContent = touchMode ? 'คู่แข่ง' : expanded ? 'คู่แข่ง · ซ่อน' : 'คู่แข่ง · แสดง';
  npcPanel.classList.toggle('is-collapsed', !expanded);
}
function showNpcPanel(visible: boolean) {
  npcPanel.hidden = !visible;
  if (visible) setNpcExpanded(!touchMode && !matchMedia('(max-width: 600px)').matches);
}
npcStatusToggle.addEventListener('click', () => setNpcExpanded(npcStatus.hidden));
const minimap = mustQuery<HTMLCanvasElement>('#minimap');
const minimapPanel = mustQuery<HTMLElement>('#minimap-panel');
const minimapLegend = mustQuery<HTMLElement>('#minimap-legend');
const carContacts = createCarContacts();
const playerImpulse = new THREE.Vector3();
let opponents: ReturnType<typeof createNpcRacers> | undefined;
let tournament: Tournament | undefined;
let championShown = false;
let lineup: readonly TrackDefinition[] = [];
let npcDifficulty = 1;
let onlineController: OnlineController;
let onlineContext: OnlineRaceContext | undefined;
let onlineStartAt: number | undefined;
let onlinePaused = false;
let onlineResumeAt: number | undefined;
let onlineSequence = 0;
let onlineSendElapsed = 0;
let onlineResults: RaceResult[] = [];
let remoteModel: ReturnType<typeof createMochiKart> | undefined;
let remoteTarget: PeerRaceSnapshot | undefined;
const remoteImpulse = new THREE.Vector3();
document.querySelectorAll<HTMLInputElement>('input[name="race-mode"]').forEach(input => input.addEventListener('change', () => {
  mustQuery<HTMLElement>('#npc-settings').hidden = chosenMode() === 'solo';
  mustQuery<HTMLElement>('#tournament-settings').hidden = chosenMode() !== 'tournament';
}));
const speedText = mustQuery<HTMLElement>('#speed');
const boostFill = mustQuery<HTMLElement>('#boost-fill');
const boostMeter = mustQuery<HTMLElement>('#boost-meter');
const rockCount = mustQuery<HTMLElement>('#rock-count');
const notice = mustQuery<HTMLElement>('#notice');
const lapText = mustQuery<HTMLElement>('#lap');
const timerText = mustQuery<HTMLElement>('#timer');
const countdown = mustQuery<HTMLElement>('#countdown');
const results = mustQuery<HTMLElement>('#results');
const finishStory = mustQuery<HTMLElement>('#finish-story');
const finalTime = mustQuery<HTMLElement>('#final-time');
const retryButton = mustQuery<HTMLButtonElement>('#retry-button');
const trackSelect = mustQuery<HTMLElement>('#track-select');
const trackOptions = mustQuery<HTMLElement>('#track-options');
const raceButton = mustQuery<HTMLButtonElement>('#race-button');
const trackName = mustQuery<HTMLElement>('#track-name');
const selectedName = mustQuery<HTMLElement>('#selected-track-name');
const resultTrack = mustQuery<HTMLElement>('#result-track');
const changeTrack = mustQuery<HTMLButtonElement>('#change-track');
const menuButton = mustQuery<HTMLButtonElement>('#menu-button');
const raceFullscreen = mustQuery<HTMLButtonElement>('#race-fullscreen');
const cameraDistanceInput = mustQuery<HTMLInputElement>('#camera-distance');
const cameraNearButton = mustQuery<HTMLButtonElement>('#camera-near');
const cameraFarButton = mustQuery<HTMLButtonElement>('#camera-far');
let cameraDistance = 14;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const app = mustQuery<HTMLElement>('#app');
const idleWarning = mustQuery<HTMLElement>('#idle-warning');
const idleDialog = mustQuery<HTMLDialogElement>('#idle-dialog');
function revealFinishStory(place: number) {
  const isNewResult = finishStory.hidden || finishStory.dataset.place !== String(place);
  showFinishStory(finishStory, place, selectedCharacter.name, characterIcon(selectedCharacter.id));
  if (isNewResult) requestAnimationFrame(() => finishStory.focus());
}
function resumeFromIdle() {
  idleDialog.close();
  idleSince = performance.now();
  clearInputs();
  idleWarning.hidden = true;
}
mustQuery<HTMLButtonElement>('#idle-stay').addEventListener('click', resumeFromIdle);
idleDialog.addEventListener('cancel', event => { event.preventDefault(); resumeFromIdle(); });
mustQuery<HTMLButtonElement>('#idle-leave').addEventListener('click', () => {
  idleDialog.close();
  if (onlineContext) {
    leaveOnlineToHome();
    return;
  }
  openTrackSelection();
  trackSelect.hidden = true;
  startScreen.hidden = false;
  startButton.focus();
});
let idleSince = performance.now();
let impactTime = 0;

function setCameraDistance(value: number) {
  if (!Number.isFinite(value)) return;
  cameraDistance = THREE.MathUtils.clamp(value, 6, 16);
  cameraDistanceInput.value = String(cameraDistance);
  cameraDistanceInput.setAttribute('aria-valuetext', `ระยะกล้อง ${cameraDistance}`);
  cameraNearButton.disabled = cameraDistance <= 6;
  cameraFarButton.disabled = cameraDistance >= 16;
}
cameraDistanceInput.addEventListener('input', () => setCameraDistance(cameraDistanceInput.valueAsNumber));
cameraNearButton.addEventListener('click', () => setCameraDistance(cameraDistance - .5));
cameraFarButton.addEventListener('click', () => setCameraDistance(cameraDistance + .5));
setCameraDistance(14);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 320);
const renderer = createRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
applyFilmLook(renderer, 1);
let trackSky: ReturnType<typeof createTrackSky> | undefined;
const sunOffset = new THREE.Vector3(-20, 35, 18);

const skyLight = new THREE.HemisphereLight('#e7f5ff', '#9b8396', 1.15);
scene.add(skyLight);
const sun = new THREE.DirectionalLight('#fff1df', 1.8);
sun.position.set(-20, 35, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = .035;
sun.shadow.bias = -.00015;
sun.shadow.camera.left = -45;
sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45;
sun.shadow.camera.bottom = -45;
scene.add(sun);
scene.add(sun.target);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 120;
sun.shadow.camera.left = sun.shadow.camera.bottom = -28;
sun.shadow.camera.right = sun.shadow.camera.top = 28;
sun.shadow.camera.updateProjectionMatrix();

let selectedTrack = TRACKS[0];
let centerline = trackCenterline(selectedTrack);
let trackView = createTrackView(selectedTrack);
scene.add(trackView.group);
applySky(selectedTrack);
let trackItems = createTrackItems(selectedTrack);
scene.add(trackItems.group);
let collectedBoosts = 0;
let rockAmmo = 0;
let rockSlowTime = 0;
let rockThrowSequence = 0;
const rockProjectiles = createRockProjectiles();
scene.add(rockProjectiles.group);

let kartModel = createMochiKart(selectedCharacter);
let kart = kartModel.root;
kart.position.set(0, 0, 25.5);
kart.rotation.y = Math.PI / 2;
scene.add(kart);
const driveDust = createDriveDust();
scene.add(driveDust.points);
let offRoad = false, sliding = false;
const boostFlames = new THREE.Group();
const flameGeometry = new THREE.ConeGeometry(.2, 1.5, 10);
const flameMaterial = new THREE.MeshBasicMaterial({ color: '#82edff' });
for (const side of [-1, 1]) {
  const flame = new THREE.Mesh(flameGeometry, flameMaterial);
  flame.rotation.x = Math.PI / 2;
  flame.position.set(side * .65, .6, 2.25);
  boostFlames.add(flame);
}
scene.add(boostFlames);
boostFlames.visible = false;

const keys = new Set<string>();
let running = false;
let speed = 0;
let boostCharge = 0;
let boostTime = 0;
let steering = 0;
let noticeTimer = 0;
let raceState: 'menu' | 'countdown' | 'racing' | 'finished' = 'menu';
let countdownRemaining = 3;
let raceTime = 0;
let progress: RaceProgress = createRaceProgress();
let countdownHideTimer: ReturnType<typeof setTimeout> | undefined;
const clock = new THREE.Clock();

const touch = createTouchControls(mustQuery<HTMLElement>('#touch-controls'), {
  throwRock: throwHeldRock,
  reset() { if (raceState === 'racing' && !idleDialog.open && !onlinePaused) resetKart(); },
  centerTilt() { tilt.setCenter(); showNotice('ตั้งตรงกลางแล้ว'); },
});
const tilt = createTiltSteering(() => touch.drawTilt(tilt.steer()));
let steerChoice = savedSteerChoice();
const steerInputs = document.querySelectorAll<HTMLInputElement>('input[name="steer-mode"], input[name="steer-mode-race"]');
const tiltSensitivity = mustQuery<HTMLInputElement>('#tilt-sensitivity');
function showSteerChoice() {
  const tilting = touchMode && steerChoice.mode === 'tilt';
  for (const input of steerInputs) input.checked = input.value === steerChoice.mode;
  app.classList.toggle('tilt-mode', tilting);
  touch.setTilting(tilting);
  mustQuery<HTMLElement>('#steer-settings').hidden = !touchMode;
  mustQuery<HTMLElement>('#tilt-settings').hidden = !tilting;
  tiltSensitivity.value = String(steerChoice.sensitivity);
  mustQuery<HTMLOutputElement>('#tilt-sensitivity-value').value = `${steerChoice.sensitivity}%`;
  tilt.setSensitivity(steerChoice.sensitivity);
}
function steerMessage(text: string) {
  for (const place of document.querySelectorAll<HTMLElement>('.steer-message')) { place.textContent = text; place.hidden = !text; }
}
/** Turns the sensor on during a tap, and hands back the joystick when the phone will not give it. */
async function startTilt() {
  const problem = await tilt.start();
  if (!problem || steerChoice.mode !== 'tilt') return;
  // The saved choice stays, so a later visit can ask again.
  steerChoice = { ...steerChoice, mode: 'joystick' };
  showSteerChoice();
  const text = problem === 'denied' ? 'เบราว์เซอร์ไม่อนุญาตให้ใช้เซ็นเซอร์ จึงใช้จอยสติ้กแทน' : 'เครื่องนี้ไม่มีเซ็นเซอร์เอียง จึงใช้จอยสติ้กแทน';
  steerMessage(text);
  if (inRace()) showNotice(text);
}
for (const input of steerInputs) input.addEventListener('change', () => {
  steerChoice = { ...steerChoice, mode: input.value as SteerMode };
  rememberSteerChoice(steerChoice);
  steerMessage('');
  touch.clear();
  showSteerChoice();
  if (steerChoice.mode === 'tilt') void startTilt(); else tilt.stop();
});
tiltSensitivity.addEventListener('input', () => {
  steerChoice = cleanSteerChoice({ ...steerChoice, sensitivity: tiltSensitivity.valueAsNumber });
  showSteerChoice();
  rememberSteerChoice(steerChoice);
});
const hudInputs = { size: mustQuery<HTMLInputElement>('#hud-size'), opacity: mustQuery<HTMLInputElement>('#hud-opacity') };
function setHudLook(look: HudLook) {
  for (const name of ['size', 'opacity'] as const) {
    hudInputs[name].value = String(look[name]);
    mustQuery<HTMLOutputElement>(`#hud-${name}-value`).value = `${look[name]}%`;
    app.style.setProperty(`--hud-${name}`, String(look[name] / 100));
  }
}
setHudLook(savedHud());
for (const input of Object.values(hudInputs)) input.addEventListener('input', () => {
  const look = cleanHud({ size: hudInputs.size.valueAsNumber, opacity: hudInputs.opacity.valueAsNumber });
  setHudLook(look);
  rememberHud(look);
});
mustQuery<HTMLButtonElement>('#hud-reset').addEventListener('click', () => { setHudLook(DEFAULT_HUD); rememberHud(DEFAULT_HUD); });
const rotateHint = mustQuery<HTMLElement>('#rotate-hint');
const portrait = matchMedia('(orientation: portrait)');
const pixelRatio = () => Math.min(devicePixelRatio, touchMode ? 1.5 : 1.75);
function setDevice(mode: DeviceMode) {
  touchMode = mode === 'mobile';
  app.classList.toggle('touch-mode', touchMode);
  mustQuery<HTMLElement>('#controls-title').textContent = touchMode ? 'ตั้งค่า' : 'วิธีเล่น';
  // Leaving the race sits inside the settings panel on a phone, away from racing thumbs.
  if (touchMode) controlsContent.append(menuButton); else minimapPanel.after(menuButton);
  setCameraDistance(touchMode ? 11 : 14);
  showSteerChoice();
  if (!touchMode) tilt.stop();
  // Phones get fewer pixels and a smaller shadow map to keep the race smooth.
  renderer.setPixelRatio(pixelRatio());
  sun.shadow.mapSize.setScalar(touchMode ? 1024 : 2048);
  sun.shadow.map?.dispose();
  sun.shadow.map = null;
}
const onPhone = () => touchMode && matchMedia('(pointer: coarse)').matches;
// Going full screen by hand in the middle of a race turns the page sideways too.
const fullscreen = createFullscreen(document.querySelectorAll<HTMLButtonElement>('.fullscreen-toggle'), () => { if (onPhone() && inRace()) void lockLandscape(); });
raceFullscreen.hidden = true;
/** Browsers that allow it switch to full screen and turn the page sideways; others show the rotate hint. */
async function enterLandscape() {
  // First, while the tap still counts as permission to ask.
  if (touchMode && steerChoice.mode === 'tilt') void startTilt();
  if (!onPhone()) return;
  await fullscreen.enterForRace();
  await lockLandscape();
}
async function lockLandscape() {
  try {
    await (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.('landscape');
  } catch { /* iPhones do not support this. */ }
}
const inRace = () => raceState === 'countdown' || raceState === 'racing';
const needsRotation = () => touchMode && inRace() && portrait.matches;
/** On a phone, a solo race waits while it is held upright or the settings cover the pedals. An online race cannot. */
const QUIT_TOURNAMENT = 'เลิกแข่งทัวร์นาเมนต์', QUIT_CONFIRM = 'กดอีกครั้งเพื่อเลิก คะแนนจะหาย';
const touchPaused = () => touchMode && !onlineContext && inRace() && (portrait.matches || !controlsContent.hidden);
mustQuery<HTMLButtonElement>('#online-ready').addEventListener('click', () => void enterLandscape());
document.querySelectorAll<HTMLInputElement>('input[name="device-mode"]').forEach(input => {
  input.checked = input.value === preferredDevice();
  input.addEventListener('change', () => { setDevice(input.value as DeviceMode); rememberDevice(input.value as DeviceMode); });
});
setDevice(preferredDevice());

function setRockAmmo(count: number) {
  rockAmmo = count;
  rockCount.textContent = `ก้อนหิน: ${count} / 1${count ? ' · กด F' : ''}`;
  touch.setRock(count > 0);
}
function clearInputs() { keys.clear(); touch.clear(); }
function sendOnlineSnapshot() {
  if (!onlineContext) return;
  onlineController.sendState({
    matchId: onlineContext.matchId,
    sequence: onlineSequence++,
    x: kart.position.x,
    z: kart.position.z,
    heading: kart.rotation.y,
    speed,
    lap: progress.completedLaps,
  });
}
addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearInputs(); });
addEventListener('keydown', (event) => {
  if (raceState !== 'racing' || idleDialog.open || onlinePaused) return;
  // Let focused controls keep their native arrow/Space keyboard behavior.
  if (event.target instanceof HTMLElement && event.target.closest('input, button') &&
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'KeyR') resetKart();
  if (event.code === 'KeyF' && !event.repeat) throwHeldRock();
});
addEventListener('keyup', (event) => keys.delete(event.code));

function resetKart() {
  playerImpulse.set(0, 0, 0);
  const lastIndex = (progress.nextCheckpoint - 1 + selectedTrack.checkpoints.length) % selectedTrack.checkpoints.length;
  const spawn = selectedTrack.checkpoints[lastIndex];
  const gridIndex = onlineContext && progress.completedLaps === 0 && progress.nextCheckpoint === 0 ? onlineContext.gridIndex : undefined;
  const lane = gridIndex === undefined ? 0 : gridIndex === 0 ? 1.2 : -1.2;
  const row = gridIndex === undefined ? .5 : gridIndex * -3.4;
  kart.position.set(spawn.x + spawn.tx * row + spawn.nx * lane, .19, spawn.z + spawn.tz * row + spawn.nz * lane);
  kart.rotation.y = spawn.heading;
  speed = 0;
  steering = 0;
  boostTime = 0;
  boostCharge = 0;
  speedText.textContent = '0';
  boostFill.style.width = '0%';
  boostMeter.setAttribute('aria-valuenow', '0');
}

function throwHeldRock() {
  if (raceState !== 'racing' || onlinePaused || idleDialog.open || rockAmmo < 1) return;
  setRockAmmo(0);
  rockProjectiles.throw(kart.position.x, kart.position.z, kart.rotation.y, 'local');
  if (onlineContext) {
    sendOnlineSnapshot();
    onlineController.throwRock({
      matchId: onlineContext.matchId,
      throwId: `${onlineContext.local.id}-${Date.now()}-${rockThrowSequence++}`,
      x: kart.position.x,
      z: kart.position.z,
      heading: kart.rotation.y,
    });
  }
  showNotice('ปาก้อนหิน!');
}

function applySky(track: TrackDefinition) {
  trackSky?.dispose();
  const look = skyLookFor(track);
  trackSky = createTrackSky(renderer, look);
  scene.add(trackSky.dome);
  scene.environment = trackSky.texture;
  scene.environmentIntensity = look.environmentIntensity;
  scene.fog = new THREE.Fog(look.horizon, look.fogNear, look.fogFar);
  sunOffset.set(...look.sun);
  sun.color.set(look.sunColor);
  sun.intensity = look.sunIntensity;
  skyLight.intensity = look.fillIntensity;
  renderer.toneMappingExposure = look.exposure;
}
function selectTrack(track: TrackDefinition) {
  if (raceState !== 'menu') return;
  selectedTrack = track;
  centerline = trackCenterline(track);
  trackView.dispose();
  trackItems.dispose();
  trackItems = createTrackItems(track);
  scene.add(trackItems.group);
  trackView = createTrackView(track);
  scene.add(trackView.group);
  applySky(track);
  progress = createRaceProgress();
  resetKart();
  if (chosenMode() !== 'tournament') selectedName.textContent = track.name;
  trackPicker.show(track);
  sceneStale = true;
  trackName.textContent = track.name;
  if (chosenMode() !== 'tournament') raceButton.textContent = `เริ่มแข่ง · ${track.laps} รอบ`;
  updateCamera(1);
}

/** Sets the picker up for one track, or for a tournament's whole line-up. */
function preparePicker() {
  const several = chosenMode() === 'tournament', size = tournamentSize();
  mustQuery<HTMLElement>('#track-title').textContent = !several ? 'วันนี้จะซิ่งที่ไหน?' : size === 1 ? 'เลือกสนามชิงแชมป์' : `เลือก ${size} สนาม เรียงตามลำดับที่จะแข่ง`;
  mustQuery<HTMLElement>('#selected-track-label').textContent = several ? 'ทัวร์นาเมนต์' : 'สนามที่เลือก';
  mustQuery<HTMLElement>('#track-select .pick-footer').classList.toggle('is-lineup', several);
  mustQuery<HTMLElement>('#shuffle-tracks').hidden = !several;
  if (several) trackPicker.setLineup(lineup.length === size ? lineup : randomLineup(TRACKS, selectedTrack, size));
  else { trackPicker.setSingle(selectedTrack); raceButton.disabled = false; }
}
function showLineup(tracks: readonly TrackDefinition[]) {
  lineup = tracks;
  const missing = tournamentSize() - tracks.length;
  selectedName.textContent = tracks.map((track, i) => `${i + 1}. ${track.name}`).join('  →  ') || 'ยังไม่ได้เลือกสนาม';
  raceButton.disabled = missing > 0;
  raceButton.textContent = missing > 0 ? `เลือกอีก ${missing} สนาม` : 'เริ่มทัวร์นาเมนต์';
}
function startTournamentRace() {
  if (!tournament) return;
  raceState = 'menu';
  selectTrack(tournament.tracks[racesDone(tournament)]);
  beginRace();
}

function openTrackSelection() {
  tournament = undefined;
  minimapPanel.hidden = true;
  carContacts.reset();
  opponents?.dispose();
  opponents = undefined;
  showNpcPanel(false);
  if (idleDialog.open) idleDialog.close();
  impactTime = 0;
  idleWarning.hidden = true;
  app.classList.remove('boosting', 'impact');
  characterSelect.hidden = true;
  clearTimeout(countdownHideTimer);
  clearInputs();
  raceState = 'menu';
  gameAudio.stopMusic();
  running = false;
  startScreen.hidden = true;
  results.hidden = hud.hidden = controls.hidden = countdown.hidden = notice.hidden = true;
  menuButton.hidden = raceFullscreen.hidden = true;
  noticeTimer = 0;
  trackSelect.hidden = false;
  preparePicker();
  selectTrack(selectedTrack);
  trackOptions.querySelector<HTMLInputElement>('input:checked')?.focus();
}

function openCharacterSelection() {
  openTrackSelection();
  trackSelect.hidden = true;
  characterSelect.hidden = false;
  characterOptions.querySelector<HTMLInputElement>('input:checked')?.focus();
}

function selectCharacter(character: Character) {
  if (raceState !== 'menu') return;
  selectedCharacter = character;
  kartModel.dispose();
  kartModel = createMochiKart(character);
  kart = kartModel.root;
  scene.add(kart);
  resetKart();
  updateCamera(1);
  mustQuery<HTMLElement>('#selected-character-name').textContent = character.name;
  mustQuery<HTMLElement>('#driver-name').textContent = `นักแข่ง: ${character.name}`;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(3).padStart(6, '0')}`;
}

function beginRace(isOnline = false) {
  onlinePaused = false;
  onlineResumeAt = undefined;
raceMode = isOnline ? 'online-speed90-v1' : selectedMode() + speedRulesVersion + routeSuffix(selectedTrack);
  gameAudio.start();
  podiumComplete = false;
  podiumFinisherCount = -1;
  carContacts.reset();
  minimapPanel.hidden = false;
  opponents?.dispose();
  opponents = undefined;
  if (isOnline) tournament = undefined;
  mustQuery<HTMLElement>('#podium').hidden = Boolean(tournament);
  championShown = false;
  const withNpcs = !isOnline && chosenMode() !== 'solo';
  if (withNpcs) {
    opponents = createNpcRacers(selectedTrack);
    scene.add(opponents.group);
  }
  npcDifficulty = Number(mustQuery<HTMLSelectElement>('#npc-difficulty').value);
  showNpcPanel(withNpcs || isOnline);
  if (opponents) npcStatus.textContent = opponents.standings();
  idleSince = performance.now();
  idleWarning.hidden = true;
  impactTime = 0;
  trackItems.reset();
  collectedBoosts = 0;
  setRockAmmo(0);
  rockSlowTime = 0;
  rockProjectiles.reset();
  driveDust.reset();
  offRoad = sliding = false;
  mustQuery<HTMLElement>('#pickup-count').textContent = 'บูสต์ที่เก็บ: 0';
  characterSelect.hidden = true;
  mustQuery<HTMLElement>('#results-title').textContent = `${selectedCharacter.name}ทำได้!`;
  mustQuery<HTMLElement>('#podium').replaceChildren();
  hideFinishStory(finishStory);
  clearTimeout(countdownHideTimer);
  clearInputs();
  progress = createRaceProgress();
  resetKart();
  trackSelect.hidden = true;
  notice.hidden = true;
  noticeTimer = 0;
  const raceNumber = tournament && `สนาม ${racesDone(tournament) + 1}/${tournament.tracks.length} · `;
  trackName.textContent = resultTrack.textContent = (raceNumber ?? '') + selectedTrack.name;
  mustQuery<HTMLElement>('#results-eyebrow').textContent = 'เข้าเส้นชัยแล้ว';
  mustQuery<HTMLElement>('#final-time-label').textContent = `เวลา ${selectedTrack.laps} รอบ`;
  menuButton.hidden = false;
  raceFullscreen.hidden = !fullscreen.supported;
  menuButton.textContent = isOnline ? 'ออกจากห้อง' : tournament ? QUIT_TOURNAMENT : 'เลือกสนามใหม่';
  raceTime = 0;
  countdownRemaining = isOnline ? Number.POSITIVE_INFINITY : 3;
  raceState = 'countdown';
  running = true;
  results.hidden = true;
  hud.hidden = false;
  controls.hidden = false;
  setControlsExpanded(!touchMode && !matchMedia('(max-width: 600px)').matches);
  countdown.hidden = false;
  countdown.textContent = isOnline ? 'รอเพื่อน…' : '3';
  lapText.textContent = `รอบ 1 / ${selectedTrack.laps}`;
  timerText.textContent = formatTime(0);
  retryButton.hidden = isOnline;
  retryButton.textContent = 'แข่งอีกครั้ง';
  changeTrack.textContent = isOnline ? 'กลับหน้าแรก' : tournament ? QUIT_TOURNAMENT : 'เลือกสนามใหม่';
  if (!isOnline) minimapLegend.innerHTML = 'ชมพู: คุณ · เขียว: เต่า<br />ส้ม: จิ้งจอก · ม่วง: กระต่าย';
}

function disposeRemote() {
  if (remoteModel) {
    scene.remove(remoteModel.root);
    remoteModel.dispose();
  }
  remoteModel = undefined;
  remoteTarget = undefined;
  remoteImpulse.set(0, 0, 0);
}

function leaveOnlineToHome() {
  onlineController.leave();
  onlinePaused = false;
  onlineResumeAt = undefined;
  disposeRemote();
  onlineContext = undefined;
  onlineStartAt = undefined;
  onlineResults = [];
  openTrackSelection();
  trackSelect.hidden = true;
  startScreen.hidden = false;
  startButton.focus();
}

function renderOnlineResults() {
  if (!onlineContext) return;
  const own = onlineResults.find(result => result.playerId === onlineContext?.local.id);
  if (own) {
    mustQuery<HTMLElement>('#results-title').textContent = `${selectedCharacter.name} อันดับ ${own.place}`;
    revealFinishStory(own.place);
  }
  podiumComplete = onlineResults.length === 2;
  retryButton.hidden = !podiumComplete;
  retryButton.textContent = 'กลับห้องเพื่อแข่งอีกครั้ง';
  renderPodium(mustQuery<HTMLElement>('#podium'), onlineResults.map(result => ({
    name: result.playerName,
    time: result.time,
    icon: characterIcon(result.character),
  })), !podiumComplete);
  mustQuery<HTMLElement>('#save-status').textContent = podiumComplete ? 'จบการแข่งขันออนไลน์แล้ว · คะแนนไม่รวมกับ Ranking ในเครื่อง' : 'เข้าเส้นชัยแล้ว · กำลังรอเพื่อน';
}

function abortOnlineRace(message: string) {
  if (!onlineContext) return;
  onlinePaused = false;
  onlineResumeAt = undefined;
  if (onlineResults.length === 2) {
    mustQuery<HTMLElement>('#save-status').textContent = `ผลการแข่งขันยังคงอยู่ · ${message}`;
    return;
  }
  raceState = 'finished';
  gameAudio.stopMusic();
  running = false;
  speed = 0;
  clearInputs();
  countdown.hidden = true;
  controls.hidden = true;
  mustQuery<HTMLElement>('#results-title').textContent = 'การแข่งขันหยุดลง';
  finalTime.textContent = '—';
  mustQuery<HTMLElement>('#podium').replaceChildren();
  hideFinishStory(finishStory);
  mustQuery<HTMLElement>('#save-status').textContent = message;
  retryButton.hidden = true;
  changeTrack.textContent = 'กลับหน้าแรก';
  showNpcPanel(false);
  results.hidden = false;
}

function showNotice(message: string) {
  if (message.includes('ชน')) gameAudio.effect('hit');
  else if (message.includes('พุ่ง') || message.includes('เก็บบูสต์')) gameAudio.effect('boost');
  else if (message.includes('เข้าเส้นชัย')) gameAudio.effect('finish');
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = 1.25;
}

startButton.addEventListener('click', () => {
  nameInput.value = nameInput.value.trim();
  if (!nameInput.reportValidity()) return;
  playerName = nameInput.value;
  const wanted = homeScreen.chosen();
  const choice = wanted && trackOptions.querySelector<HTMLInputElement>(`input[value="${wanted.id}"]`);
  if (wanted && choice && wanted !== selectedTrack) { choice.checked = true; selectTrack(wanted); }
  lineup = [];
  playStory(openCharacterSelection);
});
mustQuery<HTMLButtonElement>('#story-replay').addEventListener('click', () => playStory(() => { startScreen.hidden = false; mustQuery<HTMLButtonElement>('#story-replay').focus(); }, true));
mustQuery<HTMLButtonElement>('#character-next').addEventListener('click', openTrackSelection);
mustQuery<HTMLButtonElement>('#character-back').addEventListener('click', () => {
  characterSelect.hidden = true;
  startScreen.hidden = false;
  startButton.focus();
});
raceButton.addEventListener('click', () => {
  void enterLandscape();
  if (chosenMode() !== 'tournament') { beginRace(); return; }
  tournament = createTournament(lineup);
  startTournamentRace();
});
/** Quitting throws the points away, so it takes a second press. */
function leaveRace(button: HTMLButtonElement) {
  if (onlineContext) leaveOnlineToHome();
  else if (tournament && !championShown && button.textContent !== QUIT_CONFIRM) button.textContent = QUIT_CONFIRM;
  else openTrackSelection();
}
for (const button of [changeTrack, menuButton]) {
  button.addEventListener('click', () => leaveRace(button));
  button.addEventListener('blur', () => { if (button.textContent === QUIT_CONFIRM) button.textContent = QUIT_TOURNAMENT; });
}
mustQuery<HTMLButtonElement>('#track-back').addEventListener('click', openCharacterSelection);
createCharacterPicker(characterOptions, selectCharacter);
const trackPicker = createTrackPicker(trackOptions, selectTrack, showLineup);
mustQuery<HTMLButtonElement>('#shuffle-tracks').addEventListener('click', () => {
  trackPicker.setLineup(randomLineup(TRACKS, TRACKS[Math.floor(Math.random() * TRACKS.length)], tournamentSize()));
});

retryButton.addEventListener('click', () => {
  if (onlineContext) onlineController.returnToRoom();
  else if (!tournament) beginRace();
  else if (championShown) { tournament = createTournament(tournament.tracks); startTournamentRace(); }
  else if (isComplete(tournament)) showChampion();
  else startTournamentRace();
});

function updateRace(dt: number) {
  if (touchPaused()) {
    clearInputs();
    idleSince = performance.now();
    return;
  }
  if (onlinePaused) {
    if (onlineResumeAt !== undefined) {
      const remaining = (onlineResumeAt - Date.now()) / 1000;
      if (remaining <= 0) {
        onlinePaused = false;
        onlineResumeAt = undefined;
        idleSince = performance.now();
        countdown.textContent = 'ไป!';
        countdownHideTimer = setTimeout(() => { countdown.hidden = true; }, 550);
      } else {
        countdown.textContent = String(Math.ceil(remaining));
        return;
      }
    } else {
      countdown.textContent = 'รอเพื่อนกลับ…';
      return;
    }
  }
  if (raceState === 'finished' && !podiumComplete) {
    if (onlineContext) return;
    opponents?.update(dt, npcDifficulty);
    if (opponents) npcStatus.textContent = opponents.standings();
    updatePodium();
    return;
  }
  if (idleDialog.open) {
    // The pause dialog stops the driving loop, but the server still needs
    // proof that this browser is present rather than stuck or disconnected.
    if (onlineContext && raceState === 'racing') {
      onlineSendElapsed += dt;
      if (onlineSendElapsed >= 1) {
        onlineSendElapsed = 0;
        sendOnlineSnapshot();
      }
    }
    return;
  }
  if (raceState === 'countdown') {
    countdownRemaining = onlineContext
      ? onlineStartAt === undefined ? Number.POSITIVE_INFINITY : (onlineStartAt - Date.now()) / 1000
      : countdownRemaining - dt;
    if (countdownRemaining <= 0) {
      raceState = 'racing';
      gameAudio.effect('start');
      gameAudio.playMusic(selectedTrack.environment);
      idleSince = performance.now();
      countdown.textContent = 'ไป!';
      countdownHideTimer = setTimeout(() => { countdown.hidden = true; }, 550);
    } else {
      countdown.textContent = Number.isFinite(countdownRemaining) ? String(Math.ceil(countdownRemaining)) : 'รอเพื่อน…';
    }
    return;
  }
  if (raceState !== 'racing') return;

  raceTime += dt;
  rockSlowTime = Math.max(0, rockSlowTime - dt);
  timerText.textContent = formatTime(raceTime);
  const before = { x: kart.position.x, z: kart.position.z };
  updateKart(dt);
  // Use wall time so the limit remains 45 seconds even if frame rate drops.
  if (Math.hypot(kart.position.x - before.x, kart.position.z - before.z) > .001) idleSince = performance.now();
  const idleSeconds = (performance.now() - idleSince) / 1000;
  idleWarning.hidden = idleSeconds < 35;
  idleWarning.textContent = `รถหยุดนิ่ง · จะถามว่าเล่นต่อหรือไม่ใน ${Math.max(0, Math.ceil(45 - idleSeconds))} วินาที`;
  if (idleSeconds >= 45) {
    clearInputs();
    idleWarning.hidden = true;
    idleDialog.showModal();
    mustQuery<HTMLButtonElement>('#idle-stay').focus();
    return;
  }
  opponents?.update(dt, npcDifficulty);
  rockProjectiles.update(dt, kart.position, position => {
    const hit = opponents?.hitByRock(position);
    if (hit) { gameAudio.effect('hit'); showNotice(`ก้อนหินโดน ${hit} · ช้าลง 2.25 วินาที`); }
    return hit;
  }, () => {
    rockSlowTime = 2.25;
    speed *= .32;
    boostTime = 0;
    impactTime = .55;
    gameAudio.effect('hit');
    showNotice('โดนก้อนหิน! ความเร็วลดลง 2.25 วินาที');
  });
  if (opponents) npcStatus.textContent = opponents.standings();
  remoteImpulse.set(0, 0, 0);
  const otherBodies = [...(opponents?.bodies ?? []), ...(remoteModel ? [{root: remoteModel.root, impulse: remoteImpulse}] : [])];
  if (otherBodies.length && carContacts.update(dt, [{root: kart, impulse: playerImpulse}, ...otherBodies])) {
    impactTime = .55;
    speed *= .75;
    showNotice('รถชนกัน!');
  }
  if (opponents) npcStatus.textContent = opponents.standings();
  const contacts = trackItems.update(dt, before, kart.position, rockAmmo === 0);
  if (contacts.boosts) {
    collectedBoosts += contacts.boosts;
    boostTime = Math.max(boostTime, 1.2);
    mustQuery<HTMLElement>('#pickup-count').textContent = `บูสต์ที่เก็บ: ${collectedBoosts}`;
    showNotice('เก็บบูสต์! พุ่ง 1.2 วินาที');
  }
  if (contacts.hits) {
    impactTime = .55;
    speed *= .45;
    boostTime = 0;
    speedText.textContent = String(Math.round(Math.abs(speed) * 3.6));
    showNotice('ชนกรวย! ความเร็วลดลง');
  }
  if (contacts.rocks) {
    setRockAmmo(1);
    showNotice(touchMode ? 'เก็บก้อนหินแล้ว · กดปาหินได้เลย' : 'เก็บก้อนหินแล้ว · กด F เพื่อปา');
  }
  if (crossedCheckpoint(selectedTrack, progress.nextCheckpoint, before, kart.position)) {
    const previousLaps = progress.completedLaps;
    progress = enterCheckpoint(progress, progress.nextCheckpoint, selectedTrack);
    if (progress.completedLaps > previousLaps) {
      if (progress.finished) {
        raceState = 'finished';
        gameAudio.stopMusic();
        idleWarning.hidden = true;
        speed = 0;
        speedText.textContent = '0';
        clearInputs();
        finalTime.textContent = formatTime(raceTime);
        if (onlineContext) {
          // Send the finish-line crossing before the finish claim. Both events
          // share one ordered Socket.IO connection.
          sendOnlineSnapshot();
          onlineController.finish(onlineContext.matchId, raceTime);
          mustQuery<HTMLElement>('#save-status').textContent = 'เข้าเส้นชัยแล้ว · กำลังรอผลจากเซิร์ฟเวอร์';
          mustQuery<HTMLElement>('#result-ranking').replaceChildren();
        } else {
          if (opponents) mustQuery<HTMLElement>('#results-title').textContent = `${selectedCharacter.name} อันดับ ${opponents.finishedCount() + 1}`;
          const place = (opponents?.finishedCount() ?? 0) + 1;
          // A tournament saves its trophy scene for the end and shows the points table instead.
          if (!tournament) revealFinishStory(place);
          const score = [0,100,70,50,25][place];
          const saved = saveRecord({name: playerName, track: selectedTrack.id, mode: raceMode, time: raceTime, place, score}, rankingStorage);
          mustQuery<HTMLElement>('#save-status').textContent = `${playerName} ได้ ${score} คะแนน · ${saved ? 'บันทึกแล้วในเครื่องนี้' : 'บันทึกไม่สำเร็จ เบราว์เซอร์ไม่อนุญาต'}`;
          renderRanking(mustQuery<HTMLElement>('#result-ranking'), selectedTrack.id, raceMode, rankingStorage);
          refreshRanking();
          if (tournament) finishTournamentRace(tournament);
          updatePodium();
        }
        showNpcPanel(false);
        results.hidden = false;
        if (finishStory.hidden) retryButton.focus();
        showNotice('เข้าเส้นชัย!');
      } else {
        lapText.textContent = `รอบ ${progress.completedLaps + 1} / ${selectedTrack.laps}`;
        showNotice(`เริ่มรอบ ${progress.completedLaps + 1}`);
      }
    }
  }
  if (onlineContext) {
    onlineSendElapsed += dt;
    if (onlineSendElapsed >= 1 / 15) {
      onlineSendElapsed = 0;
      sendOnlineSnapshot();
    }
  }
}

const playerIcon = () => characterIcon(selectedCharacter.id);
function finishTournamentRace(current: Tournament) {
  // Later karts are timed at once, so nobody waits for the turtle between races.
  opponents?.finishNow(npcDifficulty);
  addRace(current, [...(opponents?.finishers() ?? []), { id: PLAYER_ID, name: playerName, time: raceTime, icon: playerIcon() }]);
  renderStandings(mustQuery<HTMLElement>('#result-ranking'), current);
  retryButton.textContent = isComplete(current) ? 'ดูสรุปแชมป์ 🏆' : `ไปสนามที่ ${racesDone(current) + 1} · ${current.tracks[racesDone(current)].name} →`;
}
function showChampion() {
  if (!tournament) return;
  championShown = true;
  mustQuery<HTMLElement>('#podium').hidden = false;
  menuButton.textContent = 'เลือกสนามใหม่';
  const { standings, tracks } = tournament, champion = standings[0];
  const place = standings.findIndex(racer => racer.id === PLAYER_ID) + 1, own = standings[place - 1];
  const saved = saveTournament({ name: playerName, size: tracks.length, difficulty: npcLevel(), points: own.points, place, time: own.time }, tournamentStorage);
  mustQuery<HTMLElement>('#results-eyebrow').textContent = `จบทัวร์นาเมนต์ ${tracks.length} สนาม`;
  mustQuery<HTMLElement>('#results-title').textContent = `แชมป์: ${champion.name}`;
  resultTrack.textContent = tracks.map(track => track.name).join(' · ');
  mustQuery<HTMLElement>('#final-time-label').textContent = `คะแนนของคุณ · อันดับ ${place}`;
  finalTime.textContent = `${own.points} คะแนน`;
  revealFinishStory(place);
  // The podium sorts by its number, so hand it the final order rather than times.
  renderPodium(mustQuery<HTMLElement>('#podium'), standings.map((racer, i) => ({ name: racer.name, icon: racer.icon, time: i })), false);
  mustQuery<HTMLElement>('#save-status').textContent = saved ? 'บันทึกลง Leaderboard ในเครื่องนี้แล้ว' : 'บันทึกไม่สำเร็จ เบราว์เซอร์ไม่อนุญาต';
  const table = document.createElement('div'), best = document.createElement('div');
  renderStandings(table, tournament);
  renderTournamentRanking(best, tracks.length, npcLevel(), tournamentStorage);
  mustQuery<HTMLElement>('#result-ranking').replaceChildren(table, best);
  refreshRanking();
  retryButton.textContent = 'แข่งทัวร์นาเมนต์นี้อีกครั้ง';
  changeTrack.textContent = 'เลือกสนามใหม่';
  results.scrollTop = 0;
  gameAudio.effect('finish');
}

function updatePodium() {
  const count = opponents?.finishedCount() ?? 0;
  if (count === podiumFinisherCount) return;
  podiumFinisherCount = count;
  podiumComplete = !opponents || opponents.finishedCount() === 3;
  renderPodium(mustQuery<HTMLElement>('#podium'), [
    ...(opponents?.finishers() ?? []),
    {name: playerName, time: raceTime, icon: playerIcon()},
  ], !podiumComplete);
}

function updateKart(dt: number) {
  kart.position.addScaledVector(playerImpulse, dt);
  playerImpulse.multiplyScalar(Math.exp(-4 * dt));
  const throttle = keys.has('KeyW') || keys.has('ArrowUp') || touch.throttle();
  const braking = keys.has('KeyS') || keys.has('ArrowDown') || touch.brake();
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const wheel = touchMode && steerChoice.mode === 'tilt' ? tilt.steer() : touch.steer(), driftHeld = keys.has('Space') || touch.drift();
  const drifting = driftHeld && Math.abs(speed) > CAR_CONFIG.driftMinSpeed;

  if (throttle) speed += CAR_CONFIG.acceleration * dt;
  if (braking) speed -= (speed > 0 ? CAR_CONFIG.braking : CAR_CONFIG.reverseAcceleration) * dt;
  if (!throttle && !braking) speed *= Math.pow(CAR_CONFIG.coastDrag, dt * 60);

  if (drifting && (left || right || Math.abs(wheel) > .15)) {
    boostCharge = Math.min(1, boostCharge + dt / CAR_CONFIG.driftChargeSeconds);
    if (boostCharge >= 1 && noticeTimer <= 0) showNotice(touchMode ? 'บูสต์พร้อม! ปล่อยปุ่มดริฟต์' : 'บูสต์พร้อม! ปล่อย Space');
  } else if (boostCharge > .18 && !driftHeld) {
    boostTime = CAR_CONFIG.boostSeconds * boostCharge;
    boostCharge = 0;
    showNotice('พุ่งเลย!');
  } else if (!driftHeld) {
    boostCharge = Math.max(0, boostCharge - dt * .6);
  }

  if (boostTime > 0) {
    boostTime -= dt;
    speed += CAR_CONFIG.boostAcceleration * dt;
  }

  const maxSpeed = (boostTime > 0 ? CAR_CONFIG.boostTopSpeed : CAR_CONFIG.topSpeed) * (rockSlowTime > 0 ? .45 : 1);
  speed = THREE.MathUtils.clamp(speed, -CAR_CONFIG.reverseTopSpeed, maxSpeed);
  const steerTarget = left || right ? Number(left) - Number(right) : wheel;
  steering = THREE.MathUtils.damp(steering, steerTarget, touchMode && !left && !right ? wheelResponse(steering, wheel) : 8, dt);
  const steerGrip = THREE.MathUtils.clamp(Math.abs(speed) / 4, 0, 1);
  const driftFactor = drifting ? 1.42 : 1;
  kart.rotation.y += steering * CAR_CONFIG.steerRate * steerGrip * driftFactor * dt * Math.sign(speed || 1);

  const forward = new THREE.Vector3(-Math.sin(kart.rotation.y), 0, -Math.cos(kart.rotation.y));
  kart.position.addScaledVector(forward, speed * dt);
  const distance = distanceToRoad(centerline, kart.position);
  offRoad = distance > selectedTrack.halfWidth;
  sliding = drifting && Math.abs(steering) > .15;
  if (offRoad) speed = offRoadSpeed(speed, dt);
  const edge = distance > selectedTrack.halfWidth + TUNNEL_VERGE && followEdge(centerline, kart.position, kart.rotation.y, lap => selectedTrack.halfWidth + vergeAt(selectedTrack, lap), dt);
  if (edge) { kart.position.x = edge.x; kart.position.z = edge.z; kart.rotation.y = edge.heading; }

  speedText.textContent = String(Math.round(Math.abs(speed) * 3.6));
  const boostPercent = Math.round(boostCharge * 100);
  boostFill.style.width = `${boostPercent}%`;
  boostMeter.setAttribute('aria-valuenow', String(boostPercent));
}

/** 0 in the open, 1 inside a tunnel. */
let enclosed = 0;
function kartLap() {
  let best = Infinity, index = 0;
  centerline.forEach((p, i) => { const away = (p.x - kart.position.x) ** 2 + (p.z - kart.position.z) ** 2; if (away < best) { best = away; index = i; } });
  return index / centerline.length;
}
/** Lowers the chase camera under the ceiling, and dims the sky's light, while the kart is in a tunnel. */
function updateTunnel(dt: number) {
  if (!selectedTrack.tunnel) { enclosed = 0; return; }
  const inside = tunnelDistance(selectedTrack, kartLap()) === 0, look = skyLookFor(selectedTrack);
  enclosed = THREE.MathUtils.damp(enclosed, inside ? 1 : 0, 5, dt);
  scene.environmentIntensity = look.environmentIntensity * (1 - enclosed * .68);
  skyLight.intensity = look.fillIntensity * (1 - enclosed * .6);
}
function updateCamera(dt: number) {
  const forward = new THREE.Vector3(-Math.sin(kart.rotation.y), 0, -Math.cos(kart.rotation.y));
  const targetPosition = kart.position.clone().addScaledVector(forward, -cameraDistance).add(new THREE.Vector3(0, 1.8 + cameraDistance * .4, 0));
  // Low enough to pass under the portal both on the way in and, trailing the kart, on the way out.
  const low = tunnelDistance(selectedTrack, kartLap()) < cameraDistance + 10;
  if (low) targetPosition.y = Math.min(targetPosition.y, 5.1);
  camera.position.lerp(targetPosition, 1 - Math.exp(-5.5 * dt));
  const lookAt = kart.position.clone().addScaledVector(forward, 4).add(new THREE.Vector3(0, 1, 0));
  camera.lookAt(lookAt);
  const boosting = raceState === 'racing' && boostTime > 0;
  camera.fov = THREE.MathUtils.damp(camera.fov, boosting && !reducedMotion.matches ? 66 : 58, 7, dt);
  camera.updateProjectionMatrix();
  if (impactTime > 0 && !reducedMotion.matches) {
    camera.position.x += Math.sin(impactTime * 100) * impactTime * .2;
    camera.position.y += Math.cos(impactTime * 90) * impactTime * .12;
  }
}

let sceneStale = false;
function animate() {
  const frameSeconds = clock.getDelta();
  const dt = Math.min(frameSeconds, .05);
  gameAudio.update(speed, raceState === 'racing' && !idleDialog.open && !onlinePaused && !touchPaused(), progress.completedLaps === selectedTrack.laps - 1);
  if (running) {
    if (qaDriver?.active() && qaDriver.realtime()) {
      qaDriver.step(); updateRace(dt);
    } else if (qaDriver?.active()) {
      for (let i = 0; i < 12 && qaDriver.active(); i++) { qaDriver.step(); updateRace(1/60); }
    } else updateRace(dt);
  }
  touch.show(touchMode && inRace() && !needsRotation());
  if (rotateHint.hidden === needsRotation()) {
    rotateHint.hidden = !needsRotation();
    mustQuery<HTMLElement>('#rotate-message').textContent = onlineContext ? 'การแข่งออนไลน์ยังเดินต่ออยู่' : 'เกมพักไว้ให้ หมุนแล้วแข่งต่อได้เลย';
  }
  updateTunnel(dt);
  updateCamera(dt);
  kartModel.update(dt, raceState === 'racing' && !idleDialog.open && !onlinePaused && !touchPaused() ? speed : 0, steering);
  opponents?.animate(dt, inRace() && !idleDialog.open && !touchPaused());
  if (remoteModel) {
    let turning = 0;
    if (remoteTarget) {
      const blend = 1 - Math.exp(-12 * dt);
      remoteModel.root.position.lerp(new THREE.Vector3(remoteTarget.x, .19, remoteTarget.z), blend);
      const angleDelta = Math.atan2(Math.sin(remoteTarget.heading - remoteModel.root.rotation.y), Math.cos(remoteTarget.heading - remoteModel.root.rotation.y));
      remoteModel.root.rotation.y += angleDelta * blend;
      turning = THREE.MathUtils.clamp(angleDelta * 4, -1, 1);
    }
    remoteModel.update(dt, onlinePaused ? 0 : remoteTarget?.speed ?? 0, turning);
  }
  impactTime = Math.max(0, impactTime - dt);
  const boosting = raceState === 'racing' && !onlinePaused && boostTime > 0;
  app.classList.toggle('boosting', boosting);
  app.classList.toggle('impact', impactTime > 0);
  boostFlames.visible = boosting;
  boostFlames.position.copy(kart.position);
  boostFlames.quaternion.copy(kart.quaternion);
  const kicking = raceState === 'racing' && !idleDialog.open && !onlinePaused && !touchPaused() && !reducedMotion.matches && (offRoad || sliding);
  driveDust.update(dt, kart, speed, kicking ? Math.abs(speed) / 12 : 0, selectedTrack, offRoad);
  if (noticeTimer > 0) {
    noticeTimer -= dt;
    if (noticeTimer <= 0) notice.hidden = true;
  }
  sun.target.position.copy(kart.position);
  sun.position.copy(kart.position).add(sunOffset);
  const sceneryTime = reducedMotion.matches ? 0 : dt;
  const kartPlaces = [kart.position, ...(remoteModel ? [remoteModel.root.position] : opponents?.bodies.map(b => b.root.position) ?? [])];
  trackView.update(sceneryTime, camera, kartPlaces);
  trackSky?.update(camera, sceneryTime);
  // These screens cover the whole scene, so leave the graphics chip idle behind them.
  // A new track is still drawn once there, to prepare its materials before the countdown.
  if (sceneStale || startScreen.hidden && characterSelect.hidden && trackSelect.hidden) {
    renderer.render(scene, camera);
    sceneStale = false;
  }
  qaDriver?.frame(frameSeconds, renderer.info.render.calls, renderer.info.render.triangles);
  if (!minimapPanel.hidden) drawMinimap(minimap, selectedTrack, kartPlaces);
  requestAnimationFrame(animate);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight);
});

resetKart();
updateCamera(1);
onlineController = initLobby({
  peerSpeaking(speaking) { gameAudio.duck(speaking); },
  intro(complete) {
    playStory(complete);
  },
  lobby() {
    onlinePaused = false;
    onlineResumeAt = undefined;
    disposeRemote();
    onlineContext = undefined;
    onlineStartAt = undefined;
    onlineResults = [];
    openTrackSelection();
    trackSelect.hidden = true;
    startScreen.hidden = true;
  },
  prepare(context) {
    disposeRemote();
    onlineContext = context;
    onlineStartAt = undefined;
    onlineSequence = 0;
    onlineSendElapsed = 0;
    onlineResults = [];
    raceState = 'menu';
    gameAudio.stopMusic();
    selectTrack(getTrack(context.trackId));
    selectCharacter(CHARACTERS.find(character => character.id === context.local.character) ?? CHARACTERS[0]);
    playerName = context.local.name;
    nameInput.value = playerName;
    beginRace(true);
    const peerCharacter = CHARACTERS.find(character => character.id === context.peer.character) ?? CHARACTERS[1];
    remoteModel = createMochiKart(peerCharacter);
    const spawn = selectedTrack.checkpoints[selectedTrack.checkpoints.length - 1];
    const peerGridIndex = context.gridIndex === 0 ? 1 : 0;
    const lane = peerGridIndex === 0 ? 1.2 : -1.2;
    const row = peerGridIndex * -3.4;
    remoteModel.root.position.set(spawn.x + spawn.tx * row + spawn.nx * lane, .19, spawn.z + spawn.tz * row + spawn.nz * lane);
    remoteModel.root.rotation.y = spawn.heading;
    scene.add(remoteModel.root);
    showNpcPanel(true);
    npcStatus.textContent = `${context.peer.name}: รอออกตัว`;
    minimapLegend.textContent = `ชมพู: คุณ · เขียว: ${context.peer.name}`;
  },
  start(startTime) {
    onlineStartAt = startTime;
  },
  pause(message) {
    if (!onlineContext || raceState === 'menu') return;
    onlinePaused = true;
    onlineResumeAt = undefined;
    clearInputs();
    if (idleDialog.open) idleDialog.close();
    idleWarning.hidden = true;
    countdown.hidden = raceState === 'finished';
    countdown.textContent = message;
    npcStatus.textContent = message;
    if (raceState === 'finished') mustQuery<HTMLElement>('#save-status').textContent = message;
  },
  resume(startTime) {
    if (!onlineContext) return;
    onlinePaused = true;
    onlineResumeAt = startTime;
    if (raceState !== 'finished') countdown.hidden = false;
    npcStatus.textContent = `${onlineContext.peer.name}: กลับมาแล้ว · เตรียมแข่งต่อ`;
  },
  peerUpdate(snapshot) {
    if (!onlineContext || snapshot.matchId !== onlineContext.matchId || snapshot.playerId !== onlineContext.peer.id ||
        (remoteTarget && snapshot.sequence <= remoteTarget.sequence)) return;
    remoteTarget = snapshot;
    npcStatus.textContent = `${onlineContext.peer.name}: รอบ ${Math.min(snapshot.lap + 1, selectedTrack.laps)} / ${selectedTrack.laps}`;
  },
  peerRock(rock) {
    if (!onlineContext || rock.matchId !== onlineContext.matchId || rock.playerId !== onlineContext.peer.id) return;
    rockProjectiles.throw(rock.x, rock.z, rock.heading, 'peer');
    showNotice(`${onlineContext.peer.name} ปาก้อนหินมา!`);
  },
  result(result) {
    if (!onlineContext || result.matchId !== onlineContext.matchId || onlineResults.some(item => item.playerId === result.playerId)) return;
    onlineResults.push(result);
    onlineResults.sort((a, b) => a.place - b.place);
    if (raceState === 'finished') renderOnlineResults();
  },
  abort: abortOnlineRace,
});
animate();
if (qaMode) {
  void import('./dev-qa').then(({createQaDriver}) => {
    qaDriver = createQaDriver({
      configure(track, character, npc) {
        openTrackSelection();
        selectTrack(TRACKS[track]);
        selectCharacter(CHARACTERS[character]);
        playerName = `QA-${track}-${npc?'npc':'solo'}`;
        nameInput.value = playerName;
        mustQuery<HTMLInputElement>(`input[name="race-mode"][value="${npc?'npc':'solo'}"]`).checked = true;
        mustQuery<HTMLSelectElement>('#npc-difficulty').value = '1';
        beginRace();
      },
      snapshot: () => ({state:raceState,track:selectedTrack,x:kart.position.x,z:kart.position.z,heading:kart.rotation.y,speed,time:raceTime,laps:progress.completedLaps,podiumComplete,pickups:collectedBoosts,result:mustQuery<HTMLElement>('#results-title').textContent ?? '',records:readRecords(rankingStorage).length}),
      input(codes) { clearInputs(); codes.forEach(code=>keys.add(code)); },
    });
  });
}
