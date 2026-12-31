export type StoryBeat = Readonly<{
  id: string;
  speaker: string;
  line: string;
  direction: string;
  duration: number;
  cue?: 'hit' | 'start';
}>;

export const STORY_BEATS: readonly StoryBeat[] = [
  {id: 'meet', speaker: 'ผู้บรรยาย', line: 'เช้าวันหนึ่งหน้าร้านขนมหวาน…', direction: 'โมจิถือถุงขนมเดินออกมา ขณะที่มินต์เดินสวนเข้ามา', duration: 3200},
  {id: 'bump', speaker: 'โมจิ', line: 'เดินดูทางหน่อยสิ!', direction: 'ไหล่เฉียดกัน ถุงขนมเอียงนิดเดียว โมจิรีบกอดไว้แน่น', duration: 3000, cue: 'hit'},
  {id: 'tease', speaker: 'มินต์', line: 'หวงขนม…หรือกลัวแพ้กันแน่?', direction: 'มินต์ยิ้มกวน โมจิทำแก้มป่องแล้วหันกลับมา', duration: 3400},
  {id: 'challenge', speaker: 'มินต์', line: 'แน่จริง มาแข่งกันไหม?', direction: 'มินต์ชี้ไปที่รถคาร์ตสองคันข้างร้าน', duration: 3000, cue: 'start'},
  {id: 'accept', speaker: 'โมจิ', line: 'ได้! คนแพ้เลี้ยงขนมนะ', direction: 'โมจิก้าวมาข้างหน้า ยิ้มมั่นใจและพยักหน้า', duration: 3200},
  {id: 'race', speaker: 'ทั้งคู่', line: 'เจอกันที่เส้นสตาร์ต!', direction: 'ทั้งสองแยกไปขึ้นรถ เสียงเครื่องยนต์ดังพร้อมกัน', duration: 3200, cue: 'start'},
];

export function createStoryPlayer(options: {onCue?: (cue: NonNullable<StoryBeat['cue']>) => void} = {}) {
  const scene = document.getElementById('story-scene') as HTMLElement;
  const speaker = document.getElementById('story-speaker') as HTMLElement;
  const line = document.getElementById('story-line') as HTMLElement;
  const direction = document.getElementById('story-direction') as HTMLElement;
  const progress = document.getElementById('story-progress') as HTMLElement;
  const next = document.getElementById('story-next') as HTMLButtonElement;
  const skip = document.getElementById('story-skip') as HTMLButtonElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done: (() => void) | undefined;

  function finish() {
    if (timer) clearTimeout(timer);
    timer = undefined;
    scene.hidden = true;
    const complete = done;
    done = undefined;
    complete?.();
  }

  function show(beatIndex: number) {
    if (timer) clearTimeout(timer);
    index = beatIndex;
    if (index >= STORY_BEATS.length) return finish();
    const beat = STORY_BEATS[index];
    scene.dataset.beat = beat.id;
    speaker.textContent = beat.speaker;
    line.textContent = `“${beat.line}”`;
    direction.textContent = beat.direction;
    progress.replaceChildren(...STORY_BEATS.map((_, dotIndex) => {
      const dot = document.createElement('span');
      dot.className = dotIndex === index ? 'active' : dotIndex < index ? 'done' : '';
      dot.setAttribute('aria-hidden', 'true');
      return dot;
    }));
    next.textContent = index === STORY_BEATS.length - 1 ? 'ไปเลือกนักแข่ง →' : 'ต่อไป →';
    if (beat.cue) options.onCue?.(beat.cue);
    timer = setTimeout(() => show(index + 1), reducedMotion.matches ? Math.min(beat.duration, 1200) : beat.duration);
  }

  next.addEventListener('click', () => show(index + 1));
  skip.addEventListener('click', finish);

  return {
    play(onComplete: () => void) {
      if (done) finish();
      done = onComplete;
      scene.hidden = false;
      show(0);
      skip.focus();
    },
  };
}
