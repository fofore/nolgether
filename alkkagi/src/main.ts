// 시작 화면과 방 화면, 그리고 보통 화면(PC, 전화)에서 판 위에 겹쳐 보이는 글과 단추.
import { Game } from './game.ts';
import { END, Online } from './online.ts';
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
const HOME = '/alkkagi/';

let game: Game | null = null;
let level: Level = me.level;
/** 혼합현실이 되는 기기 */
let xrOk = false;
/** 초대 링크로 들어와 아직 방에 안 들어갔으면 그 방의 코드 */
let invited: string | null = /\/r\/(\d{4})\/?$/.exec(location.pathname)?.[1] ?? null;
/** 같은 브라우저의 다른 창이 방을 이어받았다: 그 창이 새로 고쳐도 돌아갈 수 있게 방을 적어 둔 것은 지우지 않는다 */
let moved = false;
const online = new Online(me.token);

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
  const room = !on && online.active;
  $('start').hidden = on || room || invited !== null;
  $('join').hidden = on || room || invited === null;
  $('room').hidden = !room;
  canvas.hidden = !on;
  hud.hidden = !flat;
  if (!flat) result.hidden = true;
  document.body.classList.toggle('playing', on);
  if (on) return;
  // 두던 판이 있으면 이어서 한다
  const going = game?.solo.going === true;
  xrButton.textContent = going ? '혼합현실로 이어 하기' : '혼합현실로 시작';
  here.textContent = going ? '여기서 이어 하기' : '여기서 하기';
  if (game) choose(game.level); // 놀면서 바꾼 솜씨
  if (room) paintRoom();
}

/** 판에서 나왔다 */
function ended(): void {
  if (!online.active) quit();
  show();
}

/** 방을 떠나 처음 화면으로 */
function quit(): void {
  online.leave();
  game?.part();
  if (!moved) me.room = null;
  moved = false;
  invited = null;
  history.replaceState(null, '', HOME + location.search);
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
      say.textContent = '켜지 못했어요. 다시 눌러 주세요';
    })
    .finally(() => {
      button.disabled = false;
      show();
    });
}

// ── 방 ──────────────────────────────────────

online.onChange = () => {
  if (online.active) play().meet(online);
  moved = online.ended === 'replaced';
  game?.changed();
  // 전화와 PC에서는 친구가 오면 바로 판으로. 혼합현실은 단추를 눌러야만 켤 수 있다
  if (online.playing && !xrOk && game?.state === 'off') screen();
  else show();
};

function paintRoom(): void {
  const { room, ended: end, playing } = online;
  const over = end !== null;
  const started = (room?.match?.shots ?? 0) > 0;
  $('state').textContent = end ? END[end][0] : online.lost ? '다시 연결하는 중' : !playing ? '친구를 기다리는 중' : started ? '두는 중이에요' : '둘이 모였어요!';
  const away = online.awayAt !== null ? ' · 잠시 나갔어요' : '';
  $('with').textContent = end ? END[end][1] : playing ? `나 · ${online.friendName}${away}` : '코드를 알려 주거나 링크를 보내요';
  $('ticket').hidden = over || playing;
  if (room && !playing) {
    $('number').textContent = room.code;
    const src = `/qr/${room.code}.svg`;
    const qr = $<HTMLImageElement>('qr');
    if (qr.getAttribute('src') !== src) qr.src = src;
  }
  const into = $('into');
  into.hidden = over || !xrOk;
  into.textContent = !playing ? '혼합현실로 먼저 들어가기' : started ? '혼합현실로 이어 하기' : '혼합현실로 시작';
  into.classList.toggle('primary', playing);
  const flat = $('flat');
  flat.hidden = over;
  flat.textContent = !playing ? '판 먼저 보기' : started ? '여기서 이어 하기' : '여기서 하기';
  flat.classList.toggle('primary', playing && !xrOk);
  $('exit').textContent = over ? '처음으로' : '나가기';
  if (over) $('trip').textContent = '';
}

const NICKS = all<HTMLInputElement>('.nick');
for (const n of NICKS) {
  n.value = me.name;
  n.addEventListener('input', () => NICKS.forEach((x) => x !== n && (x.value = n.value)));
}

let busy = false;
/** 방을 만들거나 들어간다. 안 되면 까닭을 say에 */
async function enter(how: (name: string) => ReturnType<Online['join']>, say: HTMLElement): Promise<void> {
  if (busy) return;
  busy = true;
  say.textContent = '';
  for (const b of all<HTMLButtonElement>('#make, #enter button, #come')) b.disabled = true;
  const name = NICKS[0]!.value.trim();
  me.name = name;
  play().sound.unlock(); // 단추를 누른 지금이 아니면 소리를 켤 수 없다
  const a = await how(name);
  busy = false;
  for (const b of all<HTMLButtonElement>('#make, #enter button, #come')) b.disabled = false;
  if (online.room) seated(online.room.code);
  else say.textContent = a.error ?? '다시 해 주세요';
}

function seated(code: string): void {
  me.room = code;
  invited = null;
  history.replaceState(null, '', `${HOME}r/${code}${location.search}`);
  online.onChange();
}

/** 코드로 들어가기. 놀게더의 다른 방이면 그리로 */
async function join(code: string, say: HTMLElement): Promise<void> {
  await enter(async (name) => {
    const a = await online.join(code, name);
    if (a.site) location.assign(`/r/${code}`);
    return a;
  }, say);
}

/** 초대 링크의 방을 알아본다 */
async function look(code: string): Promise<void> {
  const [host, hint] = [$('host'), $('hint')];
  const ask = $('ask');
  const say = (title: string, line: string, open = false): void => {
    host.textContent = title;
    hint.textContent = line;
    ask.hidden = !open;
  };
  say('방을 찾는 중', '');
  $('refused').textContent = '';
  try {
    const res = await fetch(`/api/room/${code}`, { cache: 'no-store' });
    if (invited !== code) return;
    if (res.status === 404) return say('방을 찾을 수 없어요', '친구에게 새 링크를 받아 주세요');
    const r = (await res.json()) as { alkkagi?: boolean; hostName?: string; full?: boolean };
    if (!r.alkkagi) return location.replace(`/r/${code}`);
    if (r.full) return say('방이 가득 찼어요', '둘이서만 할 수 있어요');
    say(r.hostName ? `${r.hostName}님의 방` : '친구의 방', `방 코드 ${code}`, true);
  } catch {
    say('초대받은 방', `방 코드 ${code}`, true);
  }
}

/** 초대 링크 보내기. 공유 창이 없으면 복사 */
async function share(b: HTMLButtonElement): Promise<void> {
  const url = online.room?.url;
  if (!url) return;
  if (navigator.share) {
    try {
      // 글을 같이 보내면 카카오톡이 미리보기 카드 없이 주소만 보여 준다
      await navigator.share({ url });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  let ok = true;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const t = document.createElement('textarea');
    t.value = url;
    t.style.cssText = 'position:fixed;opacity:0';
    document.body.append(t);
    t.select();
    ok = document.execCommand('copy');
    t.remove();
  }
  const was = (b.dataset.was ??= b.textContent!);
  b.textContent = ok ? '복사했어요!' : '복사하지 못했어요';
  setTimeout(() => (b.textContent = was), 2000);
}

// ── 판 위의 글 ──────────────────────────────────────

function paint(s: SignText): void {
  if (game?.state !== 'screen') return;
  const turn = $('turn');
  turn.textContent = s.turn;
  turn.classList.toggle('mine', s.mine);
  dots($('mine'), s.left[0], s.all, s.white);
  dots($('yours'), s.left[1], s.all, !s.white);
  $('rival').textContent = s.names[1];
  $('score').hidden = s.code !== '';
  $('where').hidden = s.code === '';
  $('where').querySelector('b')!.textContent = s.code;
  label($('redo'), s.again, '처음부터');
  $('redo').hidden = s.duo;
  $('invite').hidden = s.code === '';
  label($('out'), s.quit, '끝내기');
  $('tip').textContent = s.tip;
  const { card } = s;
  result.hidden = !card;
  hud.classList.toggle('over', !!card);
  if (!card) return;
  $('won').textContent = card.title;
  $('won').classList.toggle('sad', !card.glad);
  $('won').classList.toggle('long', card.title.length > 6);
  $('count').textContent = card.line;
  $('skill').hidden = s.duo;
  const more = $<HTMLButtonElement>('more');
  more.hidden = !card.yes;
  more.disabled = !card.yes?.id;
  more.dataset.id = card.yes?.id ?? '';
  more.textContent = card.yes?.label ?? '';
  $('leave').textContent = card.no;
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
$('leave').addEventListener('click', () => game?.press('quit'));

$('make').addEventListener('click', () => void enter((name) => online.create(name), $('trouble')));
$('enter').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $<HTMLInputElement>('code').value.trim();
  if (/^\d{4}$/.test(code)) void join(code, $('trouble'));
  else $('trouble').textContent = '숫자 네 자리를 넣어 주세요';
});
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  if (invited) void join(invited, $('refused'));
});
$('back').addEventListener('click', () => {
  quit();
  show();
});
$('into').addEventListener('click', () => xr($<HTMLButtonElement>('into'), $('trip')));
$('flat').addEventListener('click', screen);
$('exit').addEventListener('click', () => {
  quit();
  show();
});
for (const b of all<HTMLButtonElement>('[data-share]')) b.addEventListener('click', () => void share(b));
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
  $('why').textContent = !xrOk && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? 'https 주소로 열어 주세요' : '';
  if (online.active) show();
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
  await resume();
  // 나무 무늬를 만드는 데 조금 걸리므로 시작 화면을 보는 동안 미리: 단추를 누르면 바로 시작한다
  setTimeout(play, 200);
}

/** 있던 방으로 돌아간다. 다른 방의 초대 링크로 왔으면 그 방이 먼저 */
async function resume(): Promise<void> {
  const code = me.room;
  if (code && (!invited || invited === code)) {
    const a = await online.resume(code);
    if (online.room) return seated(online.room.code);
    if (!a.silent) me.room = null;
    if (a.left) return online.end('left');
  }
  if (invited) await look(invited);
}
void boot();
