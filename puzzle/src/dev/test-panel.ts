// 시험판: 주소 끝에 ?test 를 붙였을 때만 나온다. 특수 동물 하나 또는 둘을 판 가운데에 놓아 준다.
import type { Game } from '../main.ts';
import type { Layout } from '../layout.ts';
import { LAST } from '../climb/climb.ts';
import { ANIMALS, N, SPECIALS, at, xOf, yOf, type Dir, type Special } from '../sim/kinds.js';
import { createBoard, place } from '../sim/board.js';

const NAME: Record<Special, string> = { tiger: '백호', dragon: '용', phoenix: '불사조', fox: '구미호' };

export function open(game: Game): void {
  if (import.meta.env.DEV) Object.assign(window, { game }); // 개발 중에 자동으로 해 볼 때
  const box = document.createElement('div');
  box.id = 'test';
  const rows = [document.createElement('div'), document.createElement('div')];
  box.append(...rows);
  document.body.append(box);

  const add = (row: number, label: string, act: (b: HTMLButtonElement) => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => {
      act(b);
    });
    rows[row]!.append(b);
    return b;
  };
  const C = at(3, 4);
  const put = (...list: [Special, Dir?][]) => {
    const b = createBoard(Math.floor(Math.random() * 2 ** 32));
    list.forEach(([k, d], i) => place(b, C - (list.length - 1) + i, k, d));
    game.start(b);
  };
  add(0, '용 가로', () => put(['dragon', 'h']));
  add(0, '용 세로', () => put(['dragon', 'v']));
  for (const k of ['tiger', 'phoenix', 'fox'] as const) add(0, NAME[k], () => put([k]));
  // 바꿀 곳이 하나도 없는 판
  add(0, '섞기', () => {
    const b = createBoard(1);
    for (let c = 0; c < N; c++) place(b, c, ANIMALS[(xOf(c) + 2 * yOf(c)) % 5]!);
    b.still = false;
    game.start(b);
  });
  const slow = add(0, '느리게', (b) => {
    game.speed = game.speed === 1 ? 0.25 : 1;
    b.setAttribute('aria-pressed', String(game.speed !== 1));
  });
  slow.setAttribute('aria-pressed', 'false');
  SPECIALS.forEach((a, i) => SPECIALS.slice(i).forEach((b) => add(1, `${NAME[a]}+${NAME[b]}`, () => put([a], [b]))));

  // 단계 깨기: 바로 고르기, 한 번 남기기, 바로 깨기
  const pick = document.createElement('select');
  pick.append(new Option('단계', '', true, true), ...Array.from({ length: LAST }, (_, i) => new Option(`${i + 1}단계`, String(i + 1))));
  pick.addEventListener('change', () => {
    void game.begin({ mode: 'stage', level: '', xr: false, stage: Number(pick.value) });
    pick.selectedIndex = 0;
  });
  rows[0]!.prepend(pick);
  pick.after(
    add(0, '한 번 남기기', () => {
      if (game.climb?.open) game.climb.left = 1;
    }),
    add(0, '바로 깨기', () => game.climb?.win()),
  );

  const fit = (s: Layout) => {
    box.className = s.test.side ? 'side' : s.info.y - s.test.y < 90 ? 'strip one' : 'strip';
    Object.assign(box.style, s.test.side ? { left: `${s.test.x}px`, top: `${s.test.y}px`, maxHeight: `${s.test.h}px`, right: '', width: '' } : { left: '', top: `${s.test.y}px`, maxHeight: '' });
  };
  fit(game.spot());
  addEventListener('placed', (e) => fit((e as CustomEvent<Layout>).detail));
  // 자동 시험이 잡을 손잡이
  (window as unknown as { puzzle: Game }).puzzle = game;
}
