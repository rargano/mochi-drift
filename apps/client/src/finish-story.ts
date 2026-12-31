export type FinishStory = Readonly<{
  place: number;
  trophy: string;
  kicker: string;
  headline: string;
  line: string;
}>;

const STORIES: Record<number, Omit<FinishStory, 'place'>> = {
  1: {
    trophy: '🏆',
    kicker: 'แชมป์คู่ซิ่งขนมหวาน',
    headline: 'คว้าถ้วยอันดับ 1!',
    line: 'วันนี้ฉันเลี้ยงเอง…แต่ขอขนมชิ้นใหญ่ที่สุดนะ!',
  },
  2: {
    trophy: '🥈',
    kicker: 'รองแชมป์หัวใจนักซิ่ง',
    headline: 'รับถ้วยอันดับ 2!',
    line: 'เกือบแล้ว! รอบหน้าจะไม่ยอมให้แซงง่าย ๆ หรอก',
  },
  3: {
    trophy: '🥉',
    kicker: 'ดาวเด่นบนโพเดียม',
    headline: 'รับถ้วยอันดับ 3!',
    line: 'ได้ขึ้นโพเดียมแล้ว กลับไปซ้อมดริฟต์ก่อนแข่งรอบหน้า!',
  },
};

export function finishStoryFor(place: number): FinishStory {
  const safePlace = Number.isInteger(place) && place > 0 ? place : 1;
  return {
    place: safePlace,
    ...(STORIES[safePlace] ?? {
      trophy: '🎀',
      kicker: 'นักซิ่งไม่ยอมแพ้',
      headline: `เข้าเส้นชัยอันดับ ${safePlace}`,
      line: 'ถ้วยยังรออยู่ รอบหน้าลองอีกครั้งนะ!',
    }),
  };
}

export function showFinishStory(container: HTMLElement, place: number, racerName: string, icon: string) {
  const story = finishStoryFor(place);
  container.dataset.place = String(story.place);
  container.querySelector<HTMLElement>('[data-finish-icon]')!.textContent = icon;
  container.querySelector<HTMLElement>('[data-finish-trophy]')!.textContent = story.trophy;
  container.querySelector<HTMLElement>('[data-finish-kicker]')!.textContent = story.kicker;
  container.querySelector<HTMLElement>('[data-finish-headline]')!.textContent = `${racerName} ${story.headline}`;
  container.querySelector<HTMLElement>('[data-finish-line]')!.textContent = `“${story.line}”`;
  container.hidden = false;
  container.classList.remove('finish-story-play');
  // Restart the entrance animation when racing again without reloading the page.
  void container.offsetWidth;
  container.classList.add('finish-story-play');
}

export function hideFinishStory(container: HTMLElement) {
  container.hidden = true;
  container.classList.remove('finish-story-play');
  delete container.dataset.place;
}
