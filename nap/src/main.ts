import { tr } from '../../shared/lang.js';
import { RoomLink, RoomPages, roomCode, type End } from '../../shared/room/index.ts';
import { ANIMALS, DUEL, FEEL, PHYSICS } from './numbers.js';
import { Game } from './sim/game.js';
import { Sound } from './audio/sound.ts';
import { Best } from './best.ts';
import { askAgain, Board, others } from './duel/board.ts';
import { clockText } from './duel/clock.ts';
import { Duel, type Phase } from './duel/duel.ts';
import { brief, points, verdict } from './duel/rank.ts';
import { Stage } from './view/stage.ts';
import type { Contest, Mixed } from './xr/mixed.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const box = $('stage');
const query = new URLSearchParams(location.search);
/** 놀게더의 방에서 시작한 겨루기면 그 방의 코드. 대기실이 이 주소를 열어 준다 */
const code = roomCode();
/** 시험 단추로는 점수를 마음대로 올릴 수 있으니 친구와 겨룰 때는 안 나온다 */
const testing = query.has('test') && (!code || import.meta.env.DEV);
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
  sorry(tr('이 기기에서는 3D 화면이 안 열려요', '3D does not work on this device'));
  throw e;
}
const less = matchMedia('(prefers-reduced-motion: reduce)');
const soften = () => { stage.calm = stage.fx.less = less.matches; };
less.addEventListener('change', soften);
soften();

let game!: Game;
/** 시작 화면, 혼자 하는 중, 친구와 겨루는 중 */
let mode: 'start' | 'solo' | 'room' = code ? 'room' : 'start';
let duel: Duel | null = null;
const best = new Best();
/** 놓을 자리 (바구니 칸) */
let aim = 5;
let shown = 0;
let nextShown = -1;
let ended = 0;
let left = 0;

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** 혼자 하는 새 판 */
function start(with_ = seed()): void {
  best.begin();
  begin(new Game(with_));
}

/** 이 바구니로 새로 시작한다 */
function begin(g: Game): void {
  game = g;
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
  $('score').textContent = points(n);
}

function buzz(ms: number | number[]): void {
  if (!less.matches) navigator.vibrate?.(ms);
}

// ---------- 손가락과 마우스: 옆으로 움직여 고르고, 떼면 떨어진다. 바구니 밖으로 끌고 나가도 이어진다

let finger = -1;
/** 아직 다음 동물이 준비되지 않았을 때 놓은 것은 잠깐 기억했다가 놓는다 */
let waiting = 0;

function release(): void {
  if (game.over || !open || mode === 'start' || (duel && !duel.open)) return;
  if (!drop()) waiting = 0.3;
}
function drop(): boolean {
  const { tick } = game;
  if (!game.drop(aim)) return false;
  duel?.dropped(tick, aim);
  return true;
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
      mixed?.buzz(e.kind);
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
  if (duel) {
    duel.tick();
    // 모이는 화면이 덮고 있거나 하던 바구니를 가져오는 동안은 그리지 않는다
    if (!mixed?.on && (duel.phase === 'wait' || duel.phase === 'back')) return;
    beat(duel);
  }
  if (keys.size) aim = game.aim(aim + ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * dt * 9);
  // 느린 기기에서 밀린 만큼 한꺼번에 돌다가 더 느려지지 않게
  left = Math.min(left + dt, 0.05);
  const going = !duel || duel.going;
  while (left >= STEP) {
    left -= STEP;
    if (!going) continue;
    if (waiting > 0) {
      waiting -= STEP;
      if (drop()) waiting = 0;
    }
    game.step();
  }
  aim = game.aim(aim);
  happened();
  if (duel) duel.after();
  else if (!testing) best.see(game.score);

  if (shown !== game.score) {
    shown = Math.min(game.score, shown + Math.max(1, Math.ceil((game.score - shown) * Math.min(1, dt * 14))));
    score(shown);
  }
  // 안경을 쓴 동안에는 화면의 작은 그림을 그리지 않는다
  if (nextShown !== game.next && !mixed?.on) {
    nextShown = game.next;
    stage.portrait($<HTMLCanvasElement>('next'), nextShown, 'drowsy');
    $('next').setAttribute('aria-label', tr(`다음은 ${ANIMALS[nextShown]!.name}`, `Next: ${ANIMALS[nextShown]!.name}`));
  }
  if (ended > 0 && (ended -= dt) <= 0) finish();
  stage.draw(game, dt, aim, left / STEP);
}

function finish(): void {
  if (duel) return ranking();
  $('result').hidden = false;
  $('total').textContent = points(game.score);
  $('best').textContent = best.word;
  $('best').classList.toggle('new', best.beaten);
  $('biggest').textContent = tr(`가장 큰 동물은 ${ANIMALS[game.biggest]!.name}`, `Biggest: ${ANIMALS[game.biggest]!.name}`);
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
  if (duel && ended <= 0) aside();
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
  if (paused || lost || mixed?.on) return;
  // 놓을 수 있는 네 동물이 다 빚어질 때까지 잠깐
  if (!open) {
    if (!stage.herd.ready([0, 1, 2, 3])) return;
    open = true;
    mixed?.prepare();
    offer();
    canvas.classList.add('open');
    join();
  }
  if (mode === 'start') return;
  if (stage.quality.frame(real)) nextShown = -1;
  frame(dt);
}

// 그림판을 잃으면 멈췄다가, 돌아오면 이어서 그린다
let lost = false;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  lost = true;
  mixed?.leave();
  sorry(tr('화면을 다시 그리고 있어요', 'Restoring the screen'));
});
canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  sorry('');
  resize();
});
document.addEventListener('visibilitychange', () => {
  if (!mixed?.on) sound.sleep(document.hidden);
  duel?.save();
});
addEventListener('pagehide', () => duel?.save());

// ---------- 시작 화면과 모이는 화면 (shared/room). 노는 동안에는 나가기만 남는다

const pages = new RoomPages({
  key: 'nap',
  title: tr('동물 쌓기', 'Animal Stack'),
  line: tr('같은 동물끼리 모아 재워요', 'Tuck in matching animals together'),
  how: tr('옆으로 움직여 고르고 떼면 내려앉아요', 'Slide to aim, let go to drop'),
  many: tr('친구와 열까지', 'Up to 10 players'),
  solo: { note: () => best.note },
  onSolo: ({ xr }) => solo(xr),
  onRoom: ({ xr }) => {
    sound.unlock();
    return xr ? enter() : join(true);
  },
});

/** 어느 화면인지 */
function turn(to: typeof mode): void {
  mode = to;
  document.body.classList.toggle('idle', to !== 'solo');
  if (to === 'start') pages.show('start');
  else if (to === 'solo') pages.show('none');
}

async function solo(xr: boolean): Promise<void> {
  sound.unlock();
  start(testing && query.get('seed') ? Number(query.get('seed')) : undefined);
  if (xr) await enter();
  turn('solo');
  resize();
}

let sure = 0;
const out = $<HTMLButtonElement>('out');
/** 겨루는 중에는 한 번 더 눌러야 나간다 (알까기와 같다) */
function calm(): void {
  clearTimeout(sure);
  sure = 0;
  out.textContent = tr('나가기', 'Exit');
  out.classList.remove('sure');
}
out.addEventListener('click', () => {
  sound.unlock();
  sound.button();
  if (!duel) return turn('start');
  if (!sure && duel.busy) {
    out.textContent = tr('나갈까요?', 'Exit?');
    out.classList.add('sure');
    sure = setTimeout(calm, 2500) as unknown as number;
    return;
  }
  calm();
  duel.link.leave();
});

// ---------- 친구와 겨루기

const board = new Board();
const END: Record<End, string> = {
  over: tr('게임이 끝났어요', 'The game has ended'),
  missing: tr('방이 사라졌어요', 'This room is gone'),
  replaced: tr('다른 창에서 하고 있어요', 'Open in another window'),
};
const BACK = tr('하던 바구니를 가져오는 중', 'Bringing back your basket');
/** 여기서 하기로 했다. 전화와 PC에서는 저절로 */
let chosen = false;
/** 세는 숫자, 마지막 10초의 소리는 바뀔 때 한 번씩 */
let heard = '';

/** 친구들에게 준비됐다고 알린다: 동물이 다 빚어졌고, 안경이면 어떻게 할지 고른 다음에 */
function join(pick = false): void {
  chosen ||= pick;
  if (duel) duel.able = chosen && open;
}

function room(link: RoomLink, code: string): void {
  duel = new Duel(link, code, {
    begin,
    now: () => performance.now(),
    store: (() => {
      try {
        return sessionStorage;
      } catch {
        return null; // 저장이 막힌 브라우저
      }
    })(),
    turned,
  });
  link.onChange = () => {
    if (link.ended && link.ended !== 'replaced' && !mixed?.on) return link.toLobby();
    if (duel!.phase === 'result') ranking();
  };
  document.body.classList.add('duel');
  pages.link = link;
  pages.show('gather');
  join();
  void link.enter();
  // 화면이 가려지거나 안경을 벗은 동안에도 시간이 끝나면 내 점수를 보낸다
  setInterval(() => (mixed?.on ? mixed.paused : document.hidden) && duel!.nudge(), 500);
}

function turned(to: Phase, was: Phase): void {
  document.body.classList.toggle('idle', to === 'wait');
  document.body.classList.toggle('ranked', to === 'result');
  pages.show(to === 'wait' ? 'gather' : 'none');
  sorry(to === 'back' ? BACK : '');
  if (to !== 'result') pages.result(null);
  if (to === 'settle') {
    waiting = 0;
    sound.chime();
  }
  if (to === 'result') {
    calm();
    pages.count(null);
    if (duel!.rows.find((r) => r.me)?.place === 1) {
      stage.cheer();
      sound.win();
    }
    // 바구니를 한 번 본 다음에 결과가 뜬다
    ended = Math.max(ended, DUEL.beatFor);
  }
  if (was === 'wait') {
    board.forget();
    nextShown = -1;
    resize();
  }
}

/** 겨루는 동안 한 장면마다: 세는 숫자, 남은 시간, 등수 */
function beat(d: Duel): void {
  const { time, phase } = d;
  const watching = phase === 'out' && ended <= 0;
  stage.rest = !d.open;
  stage.dawn = time.last ? 1 - time.left / 12 : time.over ? 1 : 0;
  const count = phase === 'result' || phase === 'wait' ? null : time.count;
  if (!mixed?.on) {
    pages.count(count);
    board.update(d, document.body.classList.contains('wide') ? 5 : 3, watching);
  }
  if ($('watch').hidden === watching) {
    $('watch').hidden = !watching;
    document.body.classList.toggle('watching', watching);
    if (phase !== 'result') aside();
  }
  const now = count !== null ? `c${count}` : time.last ? `t${time.left}` : '';
  if (now === heard) return;
  heard = now;
  if (count !== null) sound.count(count);
  else if (now && phase !== 'result') sound.tick(time.left);
}

/** 결과. 넘친 바구니가 다 깬 다음에 */
function ranking(): void {
  if (duel?.phase !== 'result' || ended > 0) return;
  const { rows } = duel;
  const { label, asked } = askAgain(duel);
  pages.result({
    title: verdict(rows),
    rows: rows.map((r) => ({ id: r.id, place: r.place, name: r.name, color: r.color, value: points(r.score), me: r.me })),
    again: { label, off: asked, on: again },
    out: { label: tr('나가기', 'Exit'), on: () => duel!.link.leave() },
    side: true,
  });
  aside();
}
/** 떠 있는 결과나 쪽지를 비켜난다 */
function aside(): void {
  const card = document.querySelector<HTMLElement>(duel?.phase === 'result' ? '.rp-result .rp-card' : '#watch .card');
  stage.makeWay(card?.offsetParent ? { left: card.offsetLeft, top: card.offsetTop } : null);
}
function again(): void {
  sound.unlock();
  sound.button();
  duel!.link.again();
}

/** 혼합현실의 표지판에 보일 것 */
const contest: Contest = {
  get open() { return duel!.open; },
  get busy() { return duel!.busy; },
  get ended() { return duel!.link.ended !== null; },
  get tip() {
    const { phase, link } = duel!;
    if (link.ended) return '';
    if (link.lost) return tr('다시 연결하는 중', 'Reconnecting');
    if (phase === 'wait') return tr('친구를 기다리는 중', 'Waiting for friends');
    if (phase === 'back') return BACK;
    return phase === 'out' ? `${tr('모두 깼어요', 'They all woke up')} · ${others(duel!.others)}` : '';
  },
  get text() {
    const { phase, link, time, rows } = duel!;
    const on = phase !== 'wait' && phase !== 'back' && phase !== 'result';
    const { label, asked } = askAgain(duel!);
    return {
      time: clockText(time.left),
      last: time.last,
      rows: !on ? [] : phase === 'out' && ended <= 0 ? rows : brief(rows, 5),
      big: !on ? '' : time.count !== null ? (time.count ? String(time.count) : tr('시작!', 'Go!')) : time.last ? String(time.left) : '',
      next: on && !game.over,
      card: link.ended
        ? { title: END[link.ended], glad: false, rows: [], again: '', asked: false }
        : phase === 'result' && ended <= 0
          ? { title: verdict(rows), glad: rows.find((r) => r.me)?.place === 1, rows, again: label, asked }
          : null,
    };
  },
  again,
  leave: () => duel!.link.leave(),
};

// ---------- 혼합현실: 되는 안경에서만 단추가 보이고, 그때만 받는다

let mixed: Mixed | null = null;
const into = $<HTMLButtonElement>('mr');
const why = $('why');
/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 (알까기와 같다) */
const phone = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

let able = false;
/** 동물이 다 빚어지기 전에 들어가면 놓을 수가 없다: 준비된 다음에만 단추를 보인다 */
function offer(): void {
  into.hidden = !able || !mixed || !open;
  pages.xrOk(!into.hidden, why.textContent!);
}
/** 혼합현실로. 단추를 누른 그 자리에서 불러야 켜진다 */
async function enter(): Promise<void> {
  await mixed!.enter();
  if (!duel) return;
  (duel.link as RoomLink).session = mixed!.live;
  join(true);
}

async function look(): Promise<void> {
  const ok = !phone && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
  // 헤드셋인데 http 주소로 연 경우에만 알려 준다
  why.textContent = !ok && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? tr('https 주소로 열어 주세요', 'Please open the https address') : '';
  if (ok && !mixed) {
    const { Mixed } = await import('./xr/mixed.ts');
    mixed ??= new Mixed({
      stage, sound, start, frame, release,
      get game() { return game; },
      get shown() { return duel && duel.score > game.score ? duel.score : shown; },
      get done() { return game.over && ended <= 0; },
      get best() { return best.word; },
      get duel() { return duel && contest; },
      get aim() { return aim; },
      set aim(x) { aim = x; },
      back: () => {
        sound.sleep(document.hidden);
        if (duel) {
          const link = duel.link as RoomLink;
          link.session = null;
          if (link.ended && link.ended !== 'replaced') return link.toLobby();
          ranking();
          board.forget();
        }
        resize();
      },
    });
    if (open) mixed.prepare();
  }
  able = ok;
  offer();
}
into.addEventListener('click', () => {
  sound.unlock();
  why.textContent = '';
  into.disabled = true;
  (mode === 'start' ? solo(true) : enter())
    .catch((e: unknown) => {
      console.warn('혼합현실을 켜지 못함', e);
      why.textContent = tr('켜지 못했어요. 다시 눌러 주세요', 'Could not start. Please try again');
    })
    .finally(() => (into.disabled = false));
});

resize();
start(testing && query.get('seed') ? Number(query.get('seed')) : undefined);
turn(mode === 'start' && testing ? 'solo' : mode);
requestAnimationFrame((t) => {
  last = t;
  loop(t);
});

async function boot(): Promise<void> {
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && query.has('emu')) {
    const { installEmulator } = await import('./dev/emu.ts');
    installEmulator({ get game() { return game; }, get mixed() { return mixed; }, get duel() { return duel; }, get aim() { return aim; }, stage, start }, into);
  }
  if (import.meta.env.DEV && query.has('fake')) {
    const { FakeRoom } = await import('./dev/fake-room.ts');
    mode = 'room';
    room(new FakeRoom(Number(query.get('fake')) || 3, Number(query.get('sec')) || 180, Number(query.get('skill') ?? 1)) as unknown as RoomLink, '0000');
  } else if (code) room(new RoomLink({ key: 'nap', code }), code);
  navigator.xr?.addEventListener('devicechange', () => void look());
  await look();
}
void boot().catch((e: unknown) => console.warn('혼합현실을 준비하지 못함', e));

if (testing) {
  void import('./dev/panel.ts').then(({ panel }) => panel({
    get game() { return game; },
    stage, sound, start, frame,
    get aim() { return aim; },
    pause: (on: boolean) => { paused = on; },
  }));
}
