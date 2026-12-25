import { ANIMALS, FEEL, PHYSICS } from './numbers.js';
import { Game } from './sim/game.js';
import { Sound } from './audio/sound.ts';
import { Stage } from './view/stage.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const box = $('stage');
const query = new URLSearchParams(location.search);
const testing = query.has('test');
const STEP = 1 / PHYSICS.rate;

const sound = new Sound();
const canvas = $<HTMLCanvasElement>('view');
const sorry = (text: string) => {
  $('sorry').textContent = text;
  $('sorry').hidden = !text;
};
let stage!: Stage;
try {
  stage = new Stage(box, canvas);
} catch (e) {
  // 3D를 못 그리는 기기: 까만 화면 대신 한마디
  document.querySelector<HTMLElement>('.info')!.hidden = true;
  sorry('이 기기에서는 3D 화면이 안 열려요');
  throw e;
}
const less = matchMedia('(prefers-reduced-motion: reduce)');
const soften = () => { stage.calm = stage.fx.less = less.matches; };
less.addEventListener('change', soften);
soften();

let game!: Game;
/** 놓을 자리 (바구니 칸) */
let aim = 5;
let shown = 0;
let nextShown = -1;
let ended = 0;
let left = 0;

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

function start(with_ = seed()): void {
  game = new Game(with_);
  stage.reset();
  aim = 5;
  shown = 0;
  nextShown = -1;
  ended = 0;
  left = 0;
  waiting = 0;
  score(0);
  $('result').hidden = true;
  document.body.classList.remove('over');
}

function score(n: number): void {
  $('score').textContent = n.toLocaleString('ko-KR');
}

function buzz(ms: number | number[]): void {
  if (!less.matches) navigator.vibrate?.(ms);
}

// ---------- 손가락과 마우스: 옆으로 움직여 고르고, 떼면 떨어진다. 바구니 밖으로 끌고 나가도 이어진다

let finger = -1;
/** 아직 다음 동물이 준비되지 않았을 때 놓은 것은 잠깐 기억했다가 놓는다 */
let waiting = 0;

function release(): void {
  if (game.over || !open) return;
  if (!game.drop(aim)) waiting = 0.3;
}

box.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (finger >= 0 || e.button !== 0) return;
  finger = e.pointerId;
  box.setPointerCapture(e.pointerId);
  aim = game.aim(stage.toBasket(e.clientX));
});
box.addEventListener('pointermove', (e) => {
  if (e.pointerId === finger || (finger < 0 && e.pointerType === 'mouse')) aim = game.aim(stage.toBasket(e.clientX));
});
box.addEventListener('pointerup', (e) => {
  if (e.pointerId !== finger) return;
  finger = -1;
  aim = game.aim(stage.toBasket(e.clientX));
  sound.unlock();
  release();
});
box.addEventListener('pointercancel', (e) => {
  if (e.pointerId === finger) finger = -1;
});
box.addEventListener('contextmenu', (e) => e.preventDefault());

const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') keys.add(e.key);
  else if ((e.key === ' ' || e.key === 'ArrowDown') && !e.repeat) {
    sound.unlock();
    release();
  } else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key));
addEventListener('blur', () => keys.clear());

// ---------- 한 화면씩

stage.landed = () => {
  sound.cushion();
  buzz(18);
};

function happened(): void {
  for (const e of game.events) {
    stage.happen(e, game);
    if (e.type === 'drop') sound.drop();
    else if (e.type === 'hit') {
      const p = game.pieces.find((q) => q.id === e.a);
      sound.settle(Math.min(1, e.speed / 26), p?.r ?? 1);
    } else if (e.type === 'land') sound.yawn(ANIMALS[game.pieces.find((q) => q.id === e.id)?.kind ?? 0]!.r);
    else if (e.type === 'merge') {
      sound.merge(e.kind, e.chain);
      buzz(6 + e.kind * 3 + Math.min(4, e.chain - 1) * 3);
    } else if (e.type === 'whales') {
      sound.whales();
      buzz([40, 40, 80]);
    } else if (e.type === 'end') {
      sound.end();
      ended = FEEL.endFor;
      document.body.classList.add('over');
    }
  }
  game.events.length = 0;
}

function frame(dt: number): void {
  if (keys.size) aim = game.aim(aim + ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * dt * 9);
  // 느린 기기에서 밀린 만큼 한꺼번에 돌다가 더 느려지지 않게
  left = Math.min(left + dt, 0.05);
  while (left >= STEP) {
    left -= STEP;
    if (waiting > 0) {
      waiting -= STEP;
      if (game.drop(aim)) waiting = 0;
    }
    game.step();
  }
  aim = game.aim(aim);
  happened();

  if (shown !== game.score) {
    shown = Math.min(game.score, shown + Math.max(1, Math.ceil((game.score - shown) * Math.min(1, dt * 14))));
    score(shown);
  }
  if (nextShown !== game.next) {
    nextShown = game.next;
    stage.portrait($<HTMLCanvasElement>('next'), nextShown, 'drowsy');
    $('next').setAttribute('aria-label', `다음은 ${ANIMALS[nextShown]!.name}`);
  }
  if (ended > 0 && (ended -= dt) <= 0) finish();
  stage.draw(game, dt, aim, left / STEP);
}

function finish(): void {
  $('result').hidden = false;
  $('total').textContent = game.score.toLocaleString('ko-KR');
  $('biggest').textContent = `가장 큰 동물은 ${ANIMALS[game.biggest]!.name}`;
  stage.portrait($<HTMLCanvasElement>('face'), game.biggest, 'happy');
  // 빠르게 놓던 손가락이 점수를 보기도 전에 누르지 않게
  const again = $<HTMLButtonElement>('again');
  again.disabled = true;
  setTimeout(() => (again.disabled = false), 450);
}

$('again').addEventListener('click', () => {
  sound.unlock();
  sound.button();
  start();
});

function resize(): void {
  const wide = innerWidth > innerHeight * 1.05;
  document.body.classList.toggle('wide', wide);
  stage.resize(wide);
  const half = Math.round(stage.layout.unit * 6.1);
  document.body.style.setProperty('--half', `${half}px`);
  // 옆자리가 넉넉하면 결과는 바구니 옆에: 모두 깨는 모습을 가리지 않는다
  document.body.classList.toggle('side', wide && innerWidth / 2 - half > 250);
  nextShown = -1;
  if (game && open && !$('result').hidden) stage.portrait($<HTMLCanvasElement>('face'), game.biggest, 'happy');
  if (game && open) frame(0);
}
new ResizeObserver(resize).observe(box);
addEventListener('resize', resize);

let last = 0;
/** 시험할 때 화면을 세워 두고 한 장씩 넘겨 본다 */
let paused = false;
let open = false;
function loop(now: number): void {
  requestAnimationFrame(loop);
  const real = (now - last) / 1000;
  const dt = Math.min(0.1, real);
  last = now;
  if (paused || lost) return;
  // 놓을 수 있는 네 동물이 다 빚어질 때까지 잠깐
  if (!open) {
    if (!stage.herd.ready([0, 1, 2, 3])) return;
    open = true;
    canvas.classList.add('open');
  }
  if (stage.quality.frame(real)) nextShown = -1;
  frame(dt);
}

// 그림판을 잃으면 멈췄다가, 돌아오면 이어서 그린다
let lost = false;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  lost = true;
  sorry('화면을 다시 그리고 있어요');
});
canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  sorry('');
  resize();
});
document.addEventListener('visibilitychange', () => sound.sleep(document.hidden));

resize();
start(testing && query.get('seed') ? Number(query.get('seed')) : undefined);
requestAnimationFrame((t) => {
  last = t;
  loop(t);
});

if (testing) {
  void import('./dev/panel.ts').then(({ panel }) => panel({
    get game() { return game; },
    stage, sound, start, frame,
    get aim() { return aim; },
    pause: (on: boolean) => { paused = on; },
  }));
}
