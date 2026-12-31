// 시작 화면, 그리고 보통 화면(PC, 전화)에서 코트 위에 겹쳐 보이는 글과 단추.
// 주소가 /balloon/r/<코드>이면 친구와 하는 방: 모이는 화면, 3·2·1, 결과는 ../shared/room이 맡는다.
import { RoomLink, RoomPages, roomCode } from '../../shared/room/index.ts';
import { tr } from '../../shared/lang.js';
import { Game } from './game.ts';
import { Online } from './online/online.ts';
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

const code = roomCode();
const online = code ? new Online(new RoomLink({ key: 'balloon', code })) : null;
let pages: RoomPages | null = null;
/** 방에서: 이 화면으로 하기로 했다 (안경에서는 단추를 누른 다음) */
let joined = false;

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
    game = new Game(canvas, online);
    game.onEnd = online ? left : show;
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

// ── 친구와 하는 방 ──────────────────────────────────────

/** 방의 모습이 바뀌었거나, 이 화면이 들어오거나 나갔다 */
function changed(): void {
  if (!online || !pages) return;
  const { link } = online;
  const inside = game?.state === 'xr';
  if (link.ended) {
    if (inside && link.leaving) return game!.stop(); // 나온 다음에 대기실로
    // 안경 안에서는 쪽지로 알리고, 나온 다음에 대기실로
    if (!inside && link.ended !== 'replaced') return link.toLobby();
    if (!inside) {
      if (game?.state === 'screen') game.stop();
      joined = false;
    }
  }
  game?.sync();
  const t = link.table;
  // 안경을 쓴 채로 대기실에서 새 게임이 시작됐다: 그대로 이어 한다
  if (joined && t && link.mine && !link.mine.ready) link.ready();
  const on = joined && (inside || (!!t && t.phase !== 'gather' && !link.leaving && link.mine?.ready === true));
  pages.show(on ? 'none' : 'gather');
  canvas.hidden = !on;
  hud.hidden = !on || inside;
  document.body.classList.toggle('playing', on);
  if (!on || inside) {
    pages.count(null);
    pages.result(null);
  }
}

/** 혼합현실에서 나왔다: 여기서 이어 하거나 다시 들어간다 */
function left(): void {
  online!.link.session = null;
  joined = false;
  changed();
}

function enterRoom(o: Online): void {
  pages = new RoomPages({
    key: 'balloon',
    title: tr('풍선 배구', 'Balloon Volley'),
    line: tr('7점을 먼저 내면 이겨요', 'First to 7 points wins'),
    how: '',
    many: tr('친구와 1:1', '1 vs 1'),
    // 시작 화면은 index.html의 것을 쓴다
    solo: {},
    onSolo: () => {},
    onRoom: async ({ xr }) => {
      const g = play();
      if (xr) {
        await g.startXr();
        o.link.session = g.session;
      } else g.startScreen();
      joined = true;
      o.link.ready();
      changed();
    },
  });
  pages.link = o.link;
  o.link.onChange = changed;
  // 전화와 PC는 단추를 안 누르고 들어온다: 처음 손댄 때에 소리를 켠다
  for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(e, () => game?.state === 'screen' && game.sound.unlock());
  $('redo').hidden = true;
  $('score').classList.add('named');
  void o.link.enter();
}

/** 결과 쪽지는 방의 것으로 */
function finale(s: SignText): void {
  const p = pages!;
  p.count(s.count);
  const { link, names, colors, again } = online!;
  const t = link.table;
  if (!s.card || !t?.me) return p.result(null);
  const won = s.score[0] > s.score[1];
  const rows = [0, 1].map((i) => ({ id: i ? online!.rival?.id ?? '' : t.me!.id, place: (i === 0) === won ? 1 : 2, name: names[i]!, color: colors[i]!, value: String(s.score[i]), me: i === 0 }));
  p.result({
    title: s.card.title,
    rows: won ? rows : rows.reverse(),
    again: { ...again, on: () => game?.press('again') },
    out: { label: tr('나가기', 'Exit'), on: () => game?.press('quit') },
    side: true,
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
  const names = online?.names ?? s.names;
  for (const [i, id] of ['self', 'rival'].entries()) {
    write($(id), names[i]!);
    if (s.colors) $(id).style.setProperty('--c', s.colors[i]!);
  }
  score($('mine'), s.score[0]);
  score($('yours'), s.score[1]);
  label($('redo'), s.again, tr('처음부터', 'Restart'));
  label($('out'), s.quit, tr('나가기', 'Exit'));
  write($('tip'), s.note || s.tip);
  $('tip').classList.toggle('note', !!s.note);
  const { card } = s;
  hud.classList.toggle('over', !!card);
  if (online) return finale(s);
  result.hidden = !card;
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

// 같이하기는 놀게더의 대기실에서: 이 게임이 골라진 방을 만들러 간다. 주소 끝의 #이름은 홈에서 보던 탭 (shared/room/pages.ts와 같다)
$<HTMLAnchorElement>('make').href = `/${location.search}#make/balloon${location.hash.replace('#', '/')}`;
$('enter').addEventListener('submit', (e) => {
  e.preventDefault();
  const typed = $<HTMLInputElement>('code').value.trim();
  if (/^\d{4}$/.test(typed)) location.assign(`/r/${typed}${location.search}`);
  else $('trouble').textContent = tr('숫자 네 자리를 넣어 주세요', 'Enter the 4-digit code');
});
$('code').addEventListener('input', () => ($('trouble').textContent = ''));

// ── 켜기 ──────────────────────────────────────

/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 */
const phone = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

async function check(): Promise<void> {
  xrOk = !phone && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
  xrButton.hidden = !xrOk;
  here.classList.toggle('primary', !xrOk);
  if (pages) {
    if (xrOk) play(); // 누르면 바로 들어가게 미리 만들어 둔다
    pages.xrOk(xrOk);
  }
  // 헤드셋인데 http 주소로 연 경우에만 알려 준다
  $('why').textContent = !xrOk && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? tr('https 주소로 열어 주세요', 'Please open the https address') : '';
}

async function boot(): Promise<void> {
  if (online) enterRoom(online);
  else show();
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) {
    const { installEmulator } = await import('./dev/emu.ts');
    installEmulator(() => game, xrButton);
  }
  navigator.xr?.addEventListener('devicechange', () => void check());
  await check();
  if (online) return void setTimeout(play, 150); // 모이는 동안 만들어 둔다
  // 시작 화면이 먼저 보인 다음에: 코트가 다 되면 그림 위로 스며들고, 단추를 누르면 바로 시작한다
  setTimeout(() => {
    if (game) return;
    play();
    show();
    requestAnimationFrame(() => $('stage').classList.add('live'));
  }, 150);
}

void boot();
