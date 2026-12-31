import * as THREE from 'three';
import { CHARACTERS, createMochiKart, type Character } from './kart-model';
import { createStudioEnvironment } from './studio-environment';
import { createRenderer } from './webgl-notice';

const WIDTH = 500, HEIGHT = 500, FRAME = 1 / 30;
/** Cards showing the race models themselves, turning their heads and winking while this screen is open. */
export function createCharacterPicker(container: HTMLElement, onSelect: (character: Character) => void) {
  const renderer = createRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(WIDTH, HEIGHT);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const environment = createStudioEnvironment(renderer);
  scene.environment = environment.texture;
  scene.environmentIntensity = .6;
  scene.add(new THREE.HemisphereLight('#fff5ef', '#b5a5cb', .7));
  const light = new THREE.DirectionalLight('#fff1df', 1.8);
  light.position.set(-3, 7, -5);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(30.5, 1, .1, 30);
  camera.position.set(3.1, 2.5, -5.9);
  camera.lookAt(0, 1.02, -.1);
  // Leaves room for the contact shadow, which falls to the right and below.
  camera.setViewOffset(WIDTH, HEIGHT, WIDTH * .03, HEIGHT * .05, WIDTH, HEIGHT);

  const cards = CHARACTERS.map(character => {
    const model = createMochiKart(character);
    model.root.visible = false;
    scene.add(model.root);
    const portrait = document.createElement('canvas');
    portrait.width = WIDTH;
    portrait.height = HEIGHT;
    portrait.setAttribute('role', 'img');
    portrait.setAttribute('aria-label', `รถและตัวละคร${character.name} ${character.detail}`);
    const label = document.createElement('label');
    label.className = 'pick-card character-option';
    label.style.setProperty('--character-color', character.color);
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'character';
    input.value = character.id;
    input.checked = character.id === CHARACTERS[0].id;
    input.addEventListener('change', () => { if (input.checked) onSelect(character); });
    const content = document.createElement('span');
    content.className = 'pick-card-content';
    const name = document.createElement('strong');
    name.textContent = character.name;
    const detail = document.createElement('span');
    detail.textContent = character.detail;
    const caption = document.createElement('span');
    caption.className = 'pick-card-caption';
    caption.append(name, detail);
    content.append(portrait, caption);
    label.append(input, content);
    container.append(label);
    return { model, input, ink: portrait.getContext('2d')!, waiting: 0 };
  });
  function draw(card: typeof cards[number]) {
    card.model.update(card.waiting, 0, 0);
    card.waiting = 0;
    card.model.root.visible = true;
    renderer.render(scene, camera);
    card.model.root.visible = false;
    card.ink.clearRect(0, 0, WIDTH, HEIGHT);
    card.ink.drawImage(renderer.domElement, 0, 0, WIDTH, HEIGHT);
  }
  cards.forEach(draw);

  // The chosen driver moves smoothly; the others take turns, so only two small pictures are drawn at a time.
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let last = 0, turn = 0;
  function tick(now: number) {
    const passed = (now - last) / 1000;
    if (passed >= FRAME * .9) {
      last = now;
      if (container.offsetParent && !still.matches && !renderer.getContext().isContextLost()) {
        for (const card of cards) card.waiting = Math.min(.25, card.waiting + passed);
        const chosen = cards.find(card => card.input.checked);
        if (chosen) draw(chosen);
        do turn = (turn + 1) % cards.length; while (cards[turn] === chosen);
        draw(cards[turn]);
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
