// 화면의 문: 판 하나를 시계에 맞춰 굴리고, 손놀림을 전하고, 그린다.
import { Stage } from './game/stage.ts';
import { Sounds } from './game/sound.ts';
import { View } from './game/view.ts';
import { Hands } from './hands.ts';
import type { Layout } from './layout.ts';
import { BUZZ, FEEL, TICKS } from './numbers.js';
import type { Mixed } from './game/xr/mixed.ts';
import { createBoard, moves, tick, type Board } from './sim/board.js';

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
  readonly view: View;
  readonly stage: Stage;
  readonly sounds: Sounds;
  readonly ready: Promise<void>;
  readonly mixed: Mixed | null;
}
/** 안경에서 한 장면이 이보다 길면 늦은 것 (1초에 72장) */
const XR_LATE = 1 / 58; // 임시값
/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 (알까기와 같다) */
const PHONE = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

/** 소리를 껐는지 기억한다. 저장이 막힌 브라우저에서는 기억만 못 한다 */
const KEY = 'forest-sound';
function remembered(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function remember(v: string): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // 비공개 창
  }
}

async function run(): Promise<void> {
  const view = new View();
  const stage = new Stage(canvas, view);
  const hands = new Hands();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = (): void => void (view.flock.calm = view.fx.calm = still.matches);
  still.addEventListener('change', calm);
  calm();

  let board = createBoard(Math.floor(Math.random() * 2 ** 32), true);
  let shown = -1;
  let hintAt = FEEL.hintAfter;

  // ---------- 소리: 사람이 화면을 처음 만진 뒤에 켜진다
  const sounds = new Sounds();
  const loud = $('sound');
  const tell = (): void => {
    loud.textContent = sounds.on ? '소리 켬' : '소리 끔';
    loud.setAttribute('aria-pressed', String(sounds.on));
  };
  sounds.on = remembered() !== 'off';
  tell();
  loud.addEventListener('click', () => hush());
  for (const name of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(name, () => sounds.wake(), { passive: true });
  view.cue = (name, x, n) => sounds.play(name, x, n);

  hands.onPick = () => view.cue('pick', 0);
  hands.onGo = (id, held) => {
    view.flock.letGo(id, held);
    mixed?.learned();
  };
  view.buzz = (name) => (mixed?.on ? mixed.buzz(name) : navigator.vibrate?.(BUZZ[name]));
  let mixed: Mixed | null = null;

  function place(): void {
    const css = getComputedStyle(document.documentElement);
    const inset = (side: string): number => parseFloat(css.getPropertyValue(`--safe-${side}`)) || 0;
    const { info, wide } = stage.resize(innerWidth, innerHeight, { top: inset('top'), bottom: inset('bottom'), left: inset('left'), right: inset('right') });
    const s = document.documentElement.style;
    s.setProperty('--x', `${info.x}px`);
    s.setProperty('--y', `${info.y}px`);
    s.setProperty('--w', `${info.w}px`);
    document.body.classList.toggle('wide', wide);
    document.body.classList.add('ready');
    dispatchEvent(new CustomEvent('placed', { detail: stage.spot }));
  }
  place();
  addEventListener('resize', place);

  function again(): void {
    sounds.cut();
    view.cue('shuffle', 0);
    start(createBoard(Math.floor(Math.random() * 2 ** 32), true));
  }
  function hush(): void {
    sounds.set(!sounds.on);
    sounds.wake();
    remember(sounds.on ? 'on' : 'off');
    tell();
  }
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
    const { flock } = view;
    if (hands.idle < FEEL.hintAfter) {
      hintAt = FEEL.hintAfter;
      flock.hint = null;
    } else if (hands.idle >= hintAt) {
      hintAt = hands.idle + FEEL.hintAgain;
      const { swaps, taps } = moves(board);
      const cells = swaps.length ? swaps[Math.floor(Math.random() * swaps.length)]! : taps.slice(0, 1);
      flock.hint = { cells, at: board.tick };
    } else if (flock.hint && board.tick - flock.hint.at > TICKS * 0.9) flock.hint = null;
  }

  function draw(dt: number, ahead: number): void {
    view.flock.held = hands.held;
    if (hands.chosen && !board.cells.some((p) => p?.id === hands.chosen)) hands.chosen = 0;
    view.flock.chosen = hands.chosen;
    view.step(board, ahead, dt);
    stage.draw(dt);
    if (shown !== board.cleared) {
      const up = shown >= 0 && board.cleared > shown;
      shown = board.cleared;
      count.textContent = String(shown);
      if (up && !still.matches) count.animate([{ transform: 'scale(1.28)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    }
  }

  // ---------- 시계
  let last = 0;
  let owed = 0;
  let skip = false;
  let idleDt = 0;
  let speed = 1;
  function frame(ms: number, xr?: XRFrame): void {
    const inside = mixed?.on ?? false;
    // 안경 안에서는 안경이 부르는 장면만
    if (inside && !xr) return;
    // 화면이 잠깐 멎었다 와도 한꺼번에 몰아 가지 않는다
    const real = (ms - last) / 1000;
    const dt = Math.min(real, 0.07) * speed;
    last = ms;
    if (stage.lost) return;
    if (inside) {
      mixed!.update(Math.min(real, 0.1), xr!);
      if (speed === 0 || mixed!.paused || !mixed!.placed) return stage.draw(0);
    }
    if (speed === 0) return;
    if (!skip && real < 0.2 && stage.pace(real, inside ? XR_LATE : undefined)) place();
    owed += dt * TICKS;
    while (owed >= 1) {
      owed--;
      beat();
    }
    // 아무 일도 없을 때는 두 장면에 한 번만 그린다 (전화의 배터리)
    skip = !inside && !skip && board.still && !view.busy && !hands.held;
    if (skip) idleDt += dt;
    else {
      draw(dt + idleDt, owed);
      idleDt = 0;
    }
  }
  const ready = view.zoo.load().then(() => stage.warm(view.zoo.stock()));
  await stage.warm();
  stage.renderer.setAnimationLoop((ms) => {
    last = ms;
    stage.renderer.setAnimationLoop(frame);
  });

  // ---------- 손
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const [x, y] = stage.cellAt(e.clientX, e.clientY);
    const id = view.flock.pieceAt(x, y);
    hands.down(e.pointerId, id, x, y);
    if (id) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    // 빠른 손가락: 한 장면 사이에 지나간 자리도 모두 본다
    for (const m of e.getCoalescedEvents?.() ?? []) hands.move(e.pointerId, ...stage.cellAt(m.clientX, m.clientY));
    hands.move(e.pointerId, ...stage.cellAt(e.clientX, e.clientY));
  });
  canvas.addEventListener('pointerup', (e) => hands.up(board, e.pointerId));
  canvas.addEventListener('pointercancel', (e) => hands.cancel(e.pointerId));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => (e.target === canvas ? e.preventDefault() : undefined), { passive: false });
  $('again').addEventListener('click', again);

  const game: Game = {
    get board() {
      return board;
    },
    start,
    get speed() {
      return speed;
    },
    set speed(v) {
      speed = v;
    },
    step(n) {
      for (let i = 0; i < n; i++) {
        beat();
        view.step(board, 0, 1 / TICKS);
      }
      draw(0, 0);
    },
    spot: () => stage.spot,
    view,
    stage,
    sounds,
    ready,
    get mixed() {
      return mixed;
    },
  };
  // 화면이 가려지면 소리와 시계가 함께 쉰다
  document.addEventListener('visibilitychange', () => {
    if (!mixed?.on) sounds.sleep(document.hidden);
  });

  // ---------- 혼합현실: 되는 안경에서만 단추가 보이고, 그때만 받는다
  const into = $<HTMLButtonElement>('mr');
  const why = $('why');
  async function look(): Promise<void> {
    const ok = !PHONE && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
    // 헤드셋인데 http 주소로 연 경우에만 알려 준다
    why.textContent = !ok && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? 'https 주소로 열어 주세요' : '';
    if (ok && !mixed) {
      const { Mixed } = await import('./game/xr/mixed.ts');
      mixed ??= new Mixed({
        stage,
        hands,
        get count() {
          return board.cleared;
        },
        get loud() {
          return sounds.on;
        },
        up: (pointer) => hands.up(board, pointer),
        press: (id) => (id === 'again' ? again() : hush()),
        sound: (name) => view.cue(name, 0),
        sleep: (on) => sounds.sleep(on),
        back: () => {
          sounds.sleep(document.hidden);
          place();
        },
      });
    }
    into.hidden = !ok || !mixed;
  }
  into.addEventListener('click', () => {
    sounds.wake();
    why.textContent = '';
    into.disabled = true;
    hands.reset();
    mixed!
      .enter()
      .catch((e: unknown) => {
        console.warn('혼합현실을 켜지 못함', e);
        why.textContent = '켜지 못했어요. 다시 눌러 주세요';
      })
      .finally(() => (into.disabled = false));
  });
  navigator.xr?.addEventListener('devicechange', () => void look());
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) (await import('./dragon/dev/emu.ts')).installEmulator();
  void look();
  if (new URLSearchParams(location.search).has('test')) (await import('./dev/test-panel.ts')).open(game);
}

run().catch((e) => {
  console.error(e);
  $('sorry').hidden = false;
});
