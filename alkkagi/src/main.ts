// 시작 화면과, 보통 화면(PC, 전화)에서 판 위에 겹쳐 보이는 글과 단추.
import { Game } from './game.ts';
import { LEVELS, type Level } from './sim/index.js';
import type { SignText } from './view/signs.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const start = $('start');
const xrButton = $<HTMLButtonElement>('xr');
const here = $<HTMLButtonElement>('here');
const why = $('why');
const canvas = $<HTMLCanvasElement>('view');
const hud = $('hud');
const result = $('result');
const KEY = 'alkkagi.level';

let game: Game | null = null;
let level: Level = read();

/** 지난번에 고른 솜씨 */
function read(): Level {
  try {
    const v = localStorage.getItem(KEY);
    if (v && Object.hasOwn(LEVELS, v)) return v as Level;
  } catch {
    // 저장이 막힌 브라우저
  }
  return 'normal';
}

function choose(l: Level): void {
  level = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    // 저장이 막힌 브라우저
  }
  if (game && game.level !== l) game.level = l;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-levels] button')) b.setAttribute('aria-pressed', String(b.dataset.level === l));
}

for (const box of document.querySelectorAll('[data-levels]')) {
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
    game.onEnd = () => show(true);
    game.onText = paint;
    if (import.meta.env.DEV) Object.assign(window, { game });
  }
  game.level = level;
  return game;
}

function show(page: boolean): void {
  // 두던 판이 있으면 이어서 한다
  const on = page && game?.flow.going === true;
  xrButton.textContent = on ? '혼합현실로 이어 하기' : '혼합현실로 시작';
  here.textContent = on ? '여기서 이어 하기' : '여기서 하기';
  if (game) choose(game.level); // 놀면서 바꾼 솜씨
  const flat = !page && game?.state === 'screen';
  start.hidden = !page;
  canvas.hidden = page;
  hud.hidden = !flat;
  if (!flat) result.hidden = true;
  document.body.classList.toggle('playing', !page);
}

/** 판 위의 글 */
function paint(s: SignText): void {
  if (game?.state !== 'screen') return;
  const turn = $('turn');
  turn.textContent = s.turn;
  turn.classList.toggle('mine', s.mine);
  dots($('mine'), s.left[0]!, s.all);
  dots($('yours'), s.left[1]!, s.all);
  label($('redo'), s.again, '처음부터');
  label($('out'), s.quit, '끝내기');
  $('tip').textContent = s.tip;
  result.hidden = !s.result;
  hud.classList.toggle('over', !!s.result);
  if (!s.result) return;
  $('won').textContent = s.result;
  $('won').classList.toggle('sad', s.result === '졌어요');
  $('count').textContent = `나 ${s.left[0]} : ${s.left[1]} 컴퓨터`;
}
function label(b: HTMLElement, text: string, plain: string): void {
  b.textContent = text;
  b.classList.toggle('sure', text !== plain);
}
function dots(box: HTMLElement, left: number, all: number): void {
  while (box.children.length < all) box.append(document.createElement('u'));
  [...box.children].forEach((d, i) => d.classList.toggle('off', i >= left));
}

/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 */
const phone = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

async function check(): Promise<void> {
  const ok = !phone && (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false));
  xrButton.hidden = !ok;
  here.classList.toggle('primary', !ok);
  // 헤드셋인데 http 주소로 연 경우에만 알려 준다
  why.textContent = !ok && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? 'https 주소로 열어 주세요' : '';
}

xrButton.addEventListener('click', () => {
  xrButton.disabled = true;
  why.textContent = '';
  play()
    .startXr()
    .then(() => show(false))
    .catch((e: unknown) => {
      console.warn('혼합현실을 켜지 못함', e);
      why.textContent = '켜지 못했어요. 다시 눌러 주세요';
    })
    .finally(() => (xrButton.disabled = false));
});

here.addEventListener('click', () => {
  play();
  show(false);
  game!.startScreen();
  show(false);
});
$('out').addEventListener('click', () => game?.press('quit'));
$('redo').addEventListener('click', () => game?.press('again'));
$('more').addEventListener('click', () => game?.press('again'));
$('leave').addEventListener('click', () => game?.press('quit'));

async function boot(): Promise<void> {
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) {
    const { installEmulator } = await import('./dev/emu.ts');
    installEmulator(() => game, xrButton);
  }
  navigator.xr?.addEventListener('devicechange', () => void check());
  await check();
  // 나무 무늬를 만드는 데 조금 걸리므로 시작 화면을 보는 동안 미리: 단추를 누르면 바로 시작한다
  setTimeout(play, 200);
}
void boot();
