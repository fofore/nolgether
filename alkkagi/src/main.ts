// 시작 화면과 친구와 두기 전의 화면, 그리고 보통 화면(PC, 전화)에서 판 위에 겹쳐 보이는 글과 단추.
import { tr } from '../../shared/lang.js';
import { Game, SIDES } from './game.ts';
import { END, Online } from './online.ts';
import { me, tellLobby } from './saved.ts';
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
/** 놀게더의 방에서 시작한 판이면 그 방의 코드. 대기실이 이 주소를 열어 준다 */
const code = /\/r\/(\d{4})\/?$/.exec(location.pathname)?.[1];
const online = code ? new Online(me.token, code) : null;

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
    game.onEnd = ended;
    game.onText = paint;
    if (import.meta.env.DEV) Object.assign(window, { game, online });
  }
  game.level = level;
  return game;
}

// ── 어느 화면을 보일지 ──────────────────────────────────────

function show(): void {
  const on = game !== null && game.state !== 'off';
  const flat = game?.state === 'screen';
  $('start').hidden = on || online !== null;
  $('room').hidden = on || online === null;
  canvas.hidden = !on;
  hud.hidden = !flat;
  if (!flat) result.hidden = true;
  document.body.classList.toggle('playing', on);
  if (on) return;
  if (online) return paintRoom(online);
  // 두던 판이 있으면 이어서 한다
  const going = game?.flow.going === true;
  xrButton.textContent = going ? tr('혼합현실로 이어 하기', 'Continue in MR') : tr('혼합현실로 시작', 'Play in MR');
  here.textContent = going ? tr('여기서 이어 하기', 'Continue here') : tr('여기서 하기', 'Play here');
  if (game) choose(game.level); // 놀면서 바꾼 솜씨
}

/** 판에서 나왔다 */
function ended(): void {
  if (online?.ended) back(online);
  else show();
}

/** 대기실로 돌아간다. 다른 창이 이어받았으면 그 창을 건드리지 않게 시작 화면으로 */
function back(o: Online): void {
  o.onChange = () => {};
  location.replace((o.ended === 'replaced' ? '/alkkagi/' : `/r/${o.code}`) + location.search);
}

function screen(): void {
  play();
  canvas.hidden = false;
  game!.startScreen();
  show();
}

function xr(button: HTMLButtonElement, say: HTMLElement): void {
  button.disabled = true;
  say.textContent = '';
  play()
    .startXr()
    .catch((e: unknown) => {
      console.warn('혼합현실을 켜지 못함', e);
      say.textContent = tr('켜지 못했어요. 다시 눌러 주세요', 'Could not start. Please try again');
    })
    .finally(() => {
      button.disabled = false;
      show();
    });
}

// ── 친구와 ──────────────────────────────────────

if (online) {
  let playing = false;
  online.onChange = () => {
    if (online.table) play().meet(online);
    game?.changed();
    const off = !game || game.state === 'off';
    if (online.ended && online.ended !== 'replaced' && game?.state !== 'xr') {
      // 두던 판이 갑자기 사라지면 까닭을 대기실에서 알려 준다 (public/app.js)
      if (playing && !online.leaving && online.ended === 'over') tellLobby(tr('게임이 끝나서 대기실로 왔어요', 'The game ended. Back in the lobby'));
      return back(online);
    }
    playing = online.table?.match.winner === null;
    // 전화와 PC에서는 바로 판으로. 혼합현실은 단추를 눌러야만 켤 수 있다
    if (online.table && !online.leaving && !xrOk && off) screen();
    else show();
  };
}

/** 나갈지 남을지, 안경으로 할지 화면으로 할지 고르는 화면 */
function paintRoom(o: Online): void {
  const { table: t } = o;
  const started = (t?.match.shots ?? 0) > 0;
  const seen = o.watching;
  $('state').textContent = o.ended ? END[o.ended] : o.leaving ? tr('대기실로 가는 중', 'Going to the lobby') : o.lost ? tr('다시 연결하는 중', 'Reconnecting') : !t ? tr('연결하는 중', 'Connecting') : started || seen ? tr('두는 중이에요', 'Game in progress') : o.team ? tr('다 모였어요!', "Everyone's here!") : tr('둘이 모였어요!', "You're both here!");
  const away = !o.absent ? '' : o.absent.came ? tr(' · 잠시 나갔어요', ' · Away') : tr(' · 오고 있어요', ' · On the way');
  const me = t?.me?.side ?? 0;
  const lines = !t || o.leaving ? [] : o.team || seen ? [me, 1 - me].map((s, i) => `${seen ? SIDES[s as 0 | 1] : [tr('우리 편', 'Us'), tr('상대 편', 'Them')][i]} · ${o.side(s).join(', ')}`) : [`${tr('나', 'You')} · ${o.side(1 - me)[0]}${away}`];
  $('with').textContent = lines[0] ?? '';
  $('against').textContent = lines[1] ?? '';
  const ready = t !== null && !o.leaving;
  $('into').hidden = !ready || !xrOk;
  $('into').textContent = seen ? tr('혼합현실로 보기', 'Watch in MR') : started ? tr('혼합현실로 이어 하기', 'Continue in MR') : tr('혼합현실로 시작', 'Play in MR');
  $('flat').hidden = !ready;
  $('flat').textContent = seen ? tr('여기서 보기', 'Watch here') : started ? tr('여기서 이어 하기', 'Continue here') : tr('여기서 하기', 'Play here');
  $('flat').classList.toggle('primary', !xrOk);
}

// ── 판 위의 글 ──────────────────────────────────────

function paint(s: SignText): void {
  if (game?.state !== 'screen') return;
  const turn = $('turn');
  // 긴 이름만 줄어들게 이름은 따로. 영어는 이름에 바로 붙는다 (Mina's turn)
  turn.replaceChildren(...(s.up ? [part('small', s.up.tag), ...tr([part('b', s.up.name), ' 차례'], [part('span', part('b', s.up.name), "'s turn")])] : [s.turn]));
  turn.classList.toggle('ours', s.up?.ours === true);
  hud.classList.toggle('team', online?.team === true);
  $('self').textContent = s.names[0];
  turn.classList.toggle('mine', s.mine);
  dots($('mine'), s.left[0], s.all, s.white);
  dots($('yours'), s.left[1], s.all, !s.white);
  $('rival').textContent = s.names[1];
  label($('redo'), s.again, tr('처음부터', 'Restart'));
  $('redo').hidden = s.duo;
  label($('out'), s.quit, tr('나가기', 'Exit'));
  $('tip').textContent = s.tip;
  const { card } = s;
  result.hidden = !card;
  hud.classList.toggle('over', !!card);
  if (!card) return;
  $('won').textContent = card.title;
  $('won').classList.toggle('sad', !card.glad);
  $('won').classList.toggle('long', card.title.length > tr(6, 11));
  $('count').textContent = card.line;
  $('skill').hidden = s.duo;
  const more = $<HTMLButtonElement>('more');
  more.hidden = !card.yes;
  more.disabled = !card.yes?.id;
  more.dataset.id = card.yes?.id ?? '';
  more.textContent = card.yes?.label ?? '';
  $('leave').textContent = card.no.label;
  $('leave').dataset.id = card.no.id;
}
function part(tag: 'small' | 'b' | 'span', ...inside: (string | HTMLElement)[]): HTMLElement {
  const e = document.createElement(tag);
  e.append(...inside);
  return e;
}
function label(b: HTMLElement, text: string, plain: string): void {
  b.textContent = text;
  b.classList.toggle('sure', text !== plain);
}
function dots(box: HTMLElement, left: number, all: number, white: boolean): void {
  box.classList.toggle('white', white);
  while (box.children.length < all) box.append(document.createElement('u'));
  [...box.children].forEach((d, i) => d.classList.toggle('off', i >= left));
}

// ── 단추 ──────────────────────────────────────

xrButton.addEventListener('click', () => xr(xrButton, $('why')));
here.addEventListener('click', screen);
$('out').addEventListener('click', () => game?.press('quit'));
$('redo').addEventListener('click', () => game?.press('again'));
$('more').addEventListener('click', () => game?.press($('more').dataset.id!));
$('leave').addEventListener('click', () => game?.press($('leave').dataset.id!));

// 같이하기는 놀게더의 대기실에서: 알까기가 골라진 방을 만들러 간다. 주소 끝의 #이름은 홈에서 보던 탭 (만들 방의 종류)
$<HTMLAnchorElement>('make').href = `/${location.search}#make/alkkagi${location.hash.replace('#', '/')}`;
$('enter').addEventListener('submit', (e) => {
  e.preventDefault();
  const to = $<HTMLInputElement>('code').value.trim();
  if (/^\d{4}$/.test(to)) location.assign(`/r/${to}${location.search}`);
  else $('trouble').textContent = tr('숫자 네 자리를 넣어 주세요', 'Enter the 4-digit code');
});
$('into').addEventListener('click', () => xr($<HTMLButtonElement>('into'), $('trip')));
$('flat').addEventListener('click', screen);
$('exit').addEventListener('click', () => {
  if (!online) return;
  if (online.ended) return back(online);
  online.leave();
  show();
});
// 새로 고친 뒤 바로 판으로 온 때에는, 처음 누르는 순간에 소리가 켜진다
addEventListener('pointerdown', () => game && game.state !== 'off' && game.sound.unlock());

// ── 켜기 ──────────────────────────────────────

/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 */
const phone = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

async function check(): Promise<void> {
  xrOk = !phone && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
  xrButton.hidden = !xrOk;
  here.classList.toggle('primary', !xrOk);
  // 헤드셋인데 http 주소로 연 경우에만 알려 준다
  $('why').textContent = !xrOk && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? tr('https 주소로 열어 주세요', 'Please open the https address') : '';
  show();
}

async function boot(): Promise<void> {
  if (!online) show();
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) {
    const { installEmulator } = await import('./dev/emu.ts');
    installEmulator(() => game, xrButton);
  }
  navigator.xr?.addEventListener('devicechange', () => void check());
  await check();
  await online?.enter();
  // 나무 무늬를 만드는 데 조금 걸리므로 시작 화면을 보는 동안 미리: 단추를 누르면 바로 시작한다
  setTimeout(play, 200);
}

void boot();
