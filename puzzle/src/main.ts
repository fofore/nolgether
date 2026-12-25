// 화면의 문: 판 하나를 시계에 맞춰 굴리고, 손놀림을 전하고, 그린다.
import { Sound } from './audio/sound.ts';
import { Hands } from './hands.ts';
import { layout, type Layout } from './layout.ts';
import { FEEL, TICKS } from './numbers.js';
import { createBoard, moves, tick, type Board } from './sim/board.js';
import { BoardView } from './view/board-view.ts';
import { Painter, buildAtlas } from './view/gl.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const count = $('count');

/** 시험판이 쓰는 손잡이 */
export interface Game {
  readonly board: Board;
  start(b: Board): void;
  /** 시계의 빠르기. 0이면 멈춤 */
  speed: number;
  /** 멈춰 둔 채로 n박 앞으로 가서 그린다 */
  step(n: number): void;
  spot(): Layout;
  readonly view: BoardView;
  readonly sound: Sound;
  readonly painter: Painter;
}

async function run(): Promise<void> {
  const g = new Painter(canvas, await buildAtlas());
  const sound = new Sound();
  const view = new BoardView(g, sound);
  const hands = new Hands();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => {
    view.calm = still.matches;
    view.bits.share = still.matches ? 0.3 : 1;
  };
  still.addEventListener('change', calm);
  calm();

  let board = createBoard(Math.floor(Math.random() * 2 ** 32), true);
  let spot: Layout;
  let shown = -1;
  let hintAt = FEEL.hintAfter;

  hands.onPick = () => sound.pick();
  hands.onGo = (id, held) => view.letGo(id, held);

  function place(): void {
    const css = getComputedStyle(document.documentElement);
    const inset = (side: string) => parseFloat(css.getPropertyValue(`--safe-${side}`)) || 0;
    const [w, h] = [innerWidth, innerHeight];
    spot = layout(w, h, { top: inset('top'), bottom: inset('bottom'), left: inset('left'), right: inset('right') });
    const dense = Math.min(devicePixelRatio || 1, FEEL.dense);
    g.resize(Math.round(w * dense), Math.round(h * dense));
    const s = document.documentElement.style;
    s.setProperty('--x', `${spot.info.x}px`);
    s.setProperty('--y', `${spot.info.y}px`);
    s.setProperty('--w', `${spot.info.w}px`);
    document.body.classList.toggle('wide', spot.wide);
    document.body.classList.add('ready');
    dispatchEvent(new CustomEvent('placed', { detail: spot }));
  }
  place();
  addEventListener('resize', place);

  function start(b: Board): void {
    board = b;
    hands.reset();
    view.reset();
    hintAt = FEEL.hintAfter;
    shown = -1;
  }

  /** 1박 */
  function beat(): void {
    hands.tick(board, 1 / TICKS);
    view.hear(board, tick(board));
    // 가만히 있으면 바꿀 수 있는 곳을 살짝
    if (hands.idle < FEEL.hintAfter) {
      hintAt = FEEL.hintAfter;
      view.hint = null;
    } else if (hands.idle >= hintAt) {
      hintAt = hands.idle + FEEL.hintAgain;
      const { swaps, taps } = moves(board);
      const cells = swaps.length ? swaps[Math.floor(Math.random() * swaps.length)]! : [taps[0]!];
      view.hint = { cells, at: board.tick };
    } else if (view.hint && board.tick - view.hint.at > TICKS * 0.9) view.hint = null;
  }

  function draw(dt: number, ahead: number): void {
    view.held = hands.held;
    view.chosen = hands.chosen ? board.cells.findIndex((p) => p?.id === hands.chosen) : -1;
    if (view.chosen < 0) hands.chosen = 0;
    view.step(dt, board.tick + ahead);
    view.draw(board, spot.x, spot.y, spot.cell, ahead);
    g.flush(canvas.width / innerWidth);
    if (shown !== board.cleared) {
      const up = shown >= 0 && board.cleared > shown;
      shown = board.cleared;
      count.textContent = String(shown);
      if (up && !view.calm) count.animate([{ transform: 'scale(1.28)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    }
  }

  // ---------- 시계
  let last = 0;
  let owed = 0;
  let skip = false;
  const game: Game = {
    get board() {
      return board;
    },
    start,
    speed: 1,
    step(n) {
      for (let i = 0; i < n; i++) {
        beat();
        view.step(1 / TICKS, board.tick);
      }
      draw(0, 0);
    },
    spot: () => spot,
    view,
    sound,
    painter: g,
  };
  function frame(ms: number): void {
    requestAnimationFrame(frame);
    // 화면이 잠깐 멎었다 와도 한꺼번에 몰아 가지 않는다
    const dt = Math.min((ms - last) / 1000, 0.07) * game.speed;
    last = ms;
    if (game.speed === 0) return;
    owed += dt * TICKS;
    while (owed >= 1) {
      owed--;
      beat();
    }
    // 아무 일도 없을 때는 두 장면에 한 번만 그린다 (전화의 배터리)
    skip = !skip && board.still && !view.busy && !hands.held;
    if (skip) idleDt += dt;
    else {
      draw(dt + idleDt, owed);
      idleDt = 0;
    }
  }
  let idleDt = 0;
  requestAnimationFrame((ms) => {
    last = ms;
    frame(ms);
  });
  document.addEventListener('visibilitychange', () => sound.sleep(document.hidden));

  // ---------- 손
  const cellAt = (e: PointerEvent) => [(e.clientX - spot.x) / spot.cell, (e.clientY - spot.y) / spot.cell] as const;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    sound.unlock();
    const [x, y] = cellAt(e);
    const id = view.pieceAt(x, y);
    hands.down(e.pointerId, id, x, y);
    if (id) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    // 빠른 손가락: 한 장면 사이에 지나간 자리도 모두 본다
    for (const m of e.getCoalescedEvents?.() ?? []) hands.move(e.pointerId, ...cellAt(m));
    hands.move(e.pointerId, ...cellAt(e));
  });
  canvas.addEventListener('pointerup', (e) => {
    sound.unlock();
    hands.up(board, e.pointerId);
  });
  canvas.addEventListener('pointercancel', (e) => hands.cancel(e.pointerId));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => (e.target === canvas ? e.preventDefault() : undefined), { passive: false });
  $('again').addEventListener('click', () => {
    sound.unlock();
    sound.shuffle();
    start(createBoard(Math.floor(Math.random() * 2 ** 32), true));
  });

  if (new URLSearchParams(location.search).has('test')) (await import('./dev/test-panel.ts')).open(game);
}

run().catch((e) => {
  console.error(e);
  $('sorry').hidden = false;
});
