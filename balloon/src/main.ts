// 시작 화면, 그리고 보통 화면(PC, 전화)에서 코트 위에 겹쳐 보이는 글과 단추.
import { tr } from '../../shared/lang.js';
import { Game } from './game.ts';
import { me } from './saved.ts';
import { LEVELS, type Level } from './sim/index.js';
import type { SignText } from './view/signs.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const all = <T extends HTMLElement>(what: string): T[] => [...document.querySelectorAll<T>(what)];
const xrButton = $<HTMLButtonElement>('xr');
const here = $<HTMLButtonElement>('here');
const canvas = $<HTMLCanvasElement>('view');
const hud = $('hud');
const result = $('result');

let game: Game | null = null;
let level: Level = me.level;
/** 혼합현실이 되는 기기 */
let xrOk = false;

// ── 컴퓨터 솜씨 ──────────────────────────────────────

function choose(l: Level): void {
  level = me.level = l;
  if (game && game.level !== l) game.level = l;
  for (const b of all('[data-levels] button')) b.setAttribute('aria-pressed', String(b.dataset.level === l));
}

for (const box of all('[data-levels]')) {
  for (const [id, { name }] of Object.entries(LEVELS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.dataset.level = id;
    b.addEventListener('click', () => choose(id as Level));
    box.append(b);
  }
}
choose(level);

function play(): Game {
  if (!game) {
    game = new Game(canvas);
    game.onEnd = show;
    game.onText = paint;
    if (import.meta.env.DEV) Object.assign(window, { game });
  }
  game.level = level;
  return game;
}

// ── 어느 화면을 보일지 ──────────────────────────────────────

function show(): void {
  const on = game !== null && (game.state === 'screen' || game.state === 'xr');
  const flat = game?.state === 'screen';
  $('start').hidden = on;
  canvas.hidden = !game;
  hud.hidden = !flat;
  if (!flat) result.hidden = true;
  document.body.classList.toggle('playing', on);
  if (on) return;
  // 하던 판이 있으면 이어서 한다
  const going = game?.own.going === true;
  xrButton.textContent = going ? tr('혼합현실로 이어 하기', 'Continue in MR') : tr('혼합현실로 시작', 'Play in MR');
  here.textContent = going ? tr('여기서 이어 하기', 'Continue here') : tr('여기서 하기', 'Play here');
  if (!game) return;
  choose(game.level); // 놀면서 바꾼 솜씨
  scrollTo(0, 0);
  game.startDemo($('stage'));
}

function screen(): void {
  play().startScreen();
  show();
}

function xr(): void {
  const say = $('why');
  xrButton.disabled = true;
  say.textContent = '';
  play()
    .startXr()
    .catch((e: unknown) => {
      console.warn('XR', e);
      say.textContent = tr('켜지 못했어요. 다시 눌러 주세요', 'Could not start. Please try again');
    })
    .finally(() => {
      xrButton.disabled = false;
      show();
    });
}

// ── 코트 위의 글 ──────────────────────────────────────

const write = (e: HTMLElement, s: string): void => {
  if (e.textContent !== s) e.textContent = s;
};

function paint(s: SignText): void {
  if (game?.state !== 'screen') return;
  write($('who'), s.turn);
  $('turn').classList.toggle('mine', s.mine);
  const used = $('used');
  used.hidden = s.used < 0;
  [...used.children].forEach((d, i) => d.classList.toggle('on', i < s.used));
  write($('self'), s.names[0]);
  write($('rival'), s.names[1]);
  score($('mine'), s.score[0]);
  score($('yours'), s.score[1]);
  label($('redo'), s.again, tr('처음부터', 'Restart'));
  label($('out'), s.quit, tr('나가기', 'Exit'));
  write($('tip'), s.tip);
  const { card } = s;
  result.hidden = !card;
  hud.classList.toggle('over', !!card);
  if (!card) return;
  write($('won'), card.title);
  $('won').classList.toggle('sad', !card.glad);
  write($('count'), card.line);
}
/** 점수가 오르면 숫자가 톡 튄다 */
function score(b: HTMLElement, n: number): void {
  const was = b.textContent;
  if (was === String(n)) return;
  b.textContent = String(n);
  b.classList.remove('up');
  if (!was || Number(was) >= n) return;
  void b.offsetWidth;
  b.classList.add('up');
}
function label(b: HTMLElement, text: string, plain: string): void {
  write(b, text);
  b.classList.toggle('sure', text !== plain);
}

// ── 단추 ──────────────────────────────────────

xrButton.addEventListener('click', xr);
here.addEventListener('click', screen);
$('out').addEventListener('click', () => game?.press('quit'));
$('redo').addEventListener('click', () => game?.press('again'));
$('more').addEventListener('click', () => game?.press('again'));
$('leave').addEventListener('click', () => game?.press('quit'));

// ── 켜기 ──────────────────────────────────────

/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 */
const phone = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

async function check(): Promise<void> {
  xrOk = !phone && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
  xrButton.hidden = !xrOk;
  here.classList.toggle('primary', !xrOk);
  // 헤드셋인데 http 주소로 연 경우에만 알려 준다
  $('why').textContent = !xrOk && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? tr('https 주소로 열어 주세요', 'Please open the https address') : '';
}

async function boot(): Promise<void> {
  show();
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) {
    const { installEmulator } = await import('./dev/emu.ts');
    installEmulator(() => game, xrButton);
  }
  navigator.xr?.addEventListener('devicechange', () => void check());
  await check();
  // 시작 화면이 먼저 보인 다음에: 코트가 다 되면 그림 위로 스며들고, 단추를 누르면 바로 시작한다
  setTimeout(() => {
    if (game) return;
    play();
    show();
    requestAnimationFrame(() => $('stage').classList.add('live'));
  }, 150);
}

void boot();
