// 화면의 문: 시작 화면에서 고른 대로 판을 차리고(혼자 놀기, 컴퓨터, 친구), 시계에 맞춰 굴리고, 손놀림을 전하고, 그린다.
import { RoomLink, RoomPages, roomCode, type Row } from '../../shared/room/index.ts';
import { Hud } from './duel/hud.ts';
import { VsComputer, VsFriend, type Count, type Match } from './duel/match.ts';
import { Mini, Sheet } from './duel/mini.ts';
import { Stage } from './game/stage.ts';
import { Sounds } from './game/sound.ts';
import { View } from './game/view.ts';
import { Hands } from './hands.ts';
import type { Layout } from './layout.ts';
import { BUZZ, FEEL, LEVELS, TICKS } from './numbers.js';
import type { Card } from './game/xr/signs.ts';
import type { Mixed } from './game/xr/mixed.ts';
import { createBoard, moves, tick, type Board } from './sim/board.js';
import type { Level } from './sim/rival.js';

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
  /** 겨루는 중이면 그 판 */
  readonly match: Match | null;
  /** 시작 화면의 단추처럼 */
  begin(o: Choice): void | Promise<void>;
}
interface Choice {
  mode: string;
  level: string;
  xr: boolean;
}
/** 안경에서 한 장면이 이보다 길면 늦은 것 (1초에 72장) */
const XR_LATE = 1 / 58; // 임시값
/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 (알까기와 같다) */
const PHONE = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

/** 끝난 뒤 결과 쪽지가 나올 때까지, 기뻐하는 물결 사이, 물결의 수 (초) */
const FINALE = { card: 1.5, gap: 0.75, times: 5 } as const; // 임시값
/** 방에서 나가기를 한 번 더 누르기까지 (초) */
const SURE = 2.5; // 임시값
const TITLE = { me: '이겼어요!', even: '비겼어요!', foe: '졌지만 잘했어요!' } as const; // (제안)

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
  // 흉내 기기는 만드는 중에 주소에 ?emu를 붙였을 때만 (완성본에는 안 들어간다)
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('emu')) (await import('./dragon/dev/emu.ts')).installEmulator();
  const view = new View();
  const stage = new Stage(canvas, view);
  const hands = new Hands();
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = (): void => void (view.flock.calm = view.fx.calm = still.matches);
  still.addEventListener('change', calm);
  calm();

  /** 혼자 놀기의 판 */
  let solo = createBoard(Math.floor(Math.random() * 2 ** 32), true);
  /** 겨루는 중이면 그 판 */
  let match: Match | null = null;
  const now = (): Board => match?.board ?? solo;
  /** 시작 화면이나 모이는 화면이 아니라 판이 보인다 */
  let playing = false;
  const into = $<HTMLButtonElement>('mr');
  const why = $('why');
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
  hands.onStuck = (id) => {
    view.flock.stuck(id);
    view.cue('stuck', 0);
  };
  hands.onGo = (id, held) => {
    view.flock.letGo(id, held);
    mixed?.learned();
  };
  view.buzz = (name) => (mixed?.on ? mixed.buzz(name) : navigator.vibrate?.(BUZZ[name]));
  let mixed: Mixed | null = null;

  const sheet = new Sheet();
  const hud = new Hud(sheet);
  /** 안경 안의 표지에 붙는 상대의 판 */
  const mini = new Mini(sheet, 44);
  function place(): void {
    const css = getComputedStyle(document.documentElement);
    const inset = (side: string): number => parseFloat(css.getPropertyValue(`--safe-${side}`)) || 0;
    const { info, wide } = stage.resize(innerWidth, innerHeight, { top: inset('top'), bottom: inset('bottom'), left: inset('left'), right: inset('right') }, !!match);
    hud.place(stage.spot);
    if (match && !mixed?.on) stage.over(...hud.gate, view.leaves.gate);
    const s = document.documentElement.style;
    s.setProperty('--x', `${info.x}px`);
    s.setProperty('--y', `${info.y}px`);
    s.setProperty('--w', `${info.w}px`);
    document.body.classList.toggle('wide', wide);
    document.body.classList.add('ready');
    dispatchEvent(new CustomEvent('placed', { detail: stage.spot }));
  }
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
    if (!match) solo = b;
    hands.reset();
    view.reset();
    hintAt = FEEL.hintAfter;
    shown = -1;
  }

  // ---------- 겨루기
  /** 지금 화면에 놓인 판 */
  let laid = '';
  /** 지난 장면의 두 힘, 큰 숫자, 끝난 때 (화면의 시계), 지금까지의 물결 */
  const was = { me: 0, foe: 0, count: null as Count, ended: 0, waves: 0 };
  let clock = 0;
  const pull = (m: Match): number => Math.max(-1, Math.min(1, (m.me.sum - m.foe.sum) / m.limit));

  function setMatch(m: Match | null): void {
    if (match === m) return;
    match = m;
    laid = '';
    document.body.classList.toggle('dueling', !!m);
    hud.show(!!m);
    view.rope.mesh.visible = !!m;
    pages.count(null);
    pages.result(null);
    if (!m) start(solo);
    place();
  }
  /** 새 판을 놓는다. 이어 하는 판이면 매듭도 있던 자리에서 */
  function lay(m: Match): void {
    laid = m.round;
    start(m.board);
    view.rope.colors(m.me.color, m.foe.color);
    view.rope.reset(pull(m));
    Object.assign(was, { me: m.me.sum, foe: m.foe.sum, count: null, ended: m.winner ? -99 : 0, waves: m.winner ? FINALE.times : 0 });
    pages.result(null);
  }
  /** 장면마다: 밧줄, 큰 숫자, 이름과 시간, 끝 */
  function duel(m: Match, dt: number): void {
    clock += dt;
    if (m.round !== laid) lay(m);
    const { rope } = view;
    const [mine, theirs] = [m.me.sum - was.me, m.foe.sum - was.foe];
    rope.pull(pull(m));
    if (mine > 0) rope.tug(0, Math.min(1, mine / 30));
    if (theirs > 0) rope.tug(1, Math.min(1, theirs / 30));
    if (mine > 0 || theirs > 0) view.cue('tug', mine >= theirs ? -0.12 : 0.12, Math.min(1, Math.max(mine, theirs) / 30));
    [was.me, was.foe] = [m.me.sum, m.foe.sum];
    const n = m.count;
    if (n !== was.count && n !== null) view.cue(n ? 'count' : 'go', 0);
    was.count = n;
    const inside = mixed?.on ?? false;
    pages.count(inside ? null : n);
    hud.show(!inside);
    if (!inside) hud.update(m, link?.lost ? '다시 연결하는 중' : '');
    if (!m.winner) {
      if (was.ended) pages.result(null);
      was.ended = 0;
      return;
    }
    if (!was.ended) {
      was.ended = clock;
      was.waves = 0;
      rope.won = m.winner === 'me' ? 0 : m.winner === 'foe' ? 1 : -1;
      view.cue(m.winner === 'foe' ? 'lose' : 'win', 0);
    }
    if (was.waves < FINALE.times && clock - was.ended > was.waves * FINALE.gap) view.cheer(m.winner !== 'foe', was.waves++ === 0);
    pages.result(!inside && carded() ? { title: TITLE[m.winner], rows: rows(m), again: { ...m.again, on: () => m.rematch() }, out: { label: '나가기', on: quit }, side: true } : null);
  }
  const carded = (): boolean => !!match?.winner && was.ended !== 0 && clock - was.ended > FINALE.card;
  /** 이긴 사람이 위에 */
  function rows(m: Match): Row[] {
    const list = [m.me, m.foe].map((p, i) => ({ id: String(i), place: m.winner === 'even' || m.winner === (i ? 'foe' : 'me') ? 1 : 2, name: p.name, color: p.color, value: String(p.sum), me: !i }));
    return list.sort((a, b) => a.place - b.place);
  }
  /** 안경 안의 쪽지: 결과, 또는 방이 끝났다는 말 */
  function card(): Card | null {
    if (link?.ended === 'replaced') return { title: '다른 창에서 하고 있어요', rows: [], yes: null, no: '나가기' };
    if (link?.ended) return { title: '게임이 끝났어요', rows: [], yes: null, no: '대기실로' };
    return match && carded() ? { title: TITLE[match.winner!], rows: rows(match), yes: match.again, no: '나가기' } : null;
  }

  /** 판을 접고 시작 화면으로 */
  function toStart(): void {
    playing = false;
    setMatch(null);
    sounds.cut();
    into.hidden = true;
    pages.show('start');
  }
  /** 나가기 */
  function quit(): void {
    if (mixed?.on) {
      if (link && !link.ended) link.leave();
      mixed.exit(); // 나온 다음 일은 back이 한다
    } else if (link) link.leave();
    else toStart();
  }
  function begin({ mode, level, xr }: Choice): void | Promise<void> {
    sounds.wake();
    const go = (): void => {
      playing = true;
      if (mode === 'free') {
        setMatch(null);
        start(createBoard(Math.floor(Math.random() * 2 ** 32), true));
      } else setMatch(new VsComputer(level as Level));
      place();
    };
    if (!xr) {
      go();
      into.hidden = !mixed || !!match;
      return pages.show('none');
    }
    // 안경은 단추를 누른 그 자리에서 물어야 켜진다
    const asked = mixed!.enter();
    go();
    return asked.then(
      () => {
        into.hidden = !!match;
        pages.show('none');
      },
      (e: unknown) => {
        toStart();
        throw e;
      },
    );
  }

  const pages = new RoomPages({
    key: 'puzzle',
    title: '동물 퍼즐 깨기',
    line: '셋씩 모아 신비한 동물을 불러요',
    how: '동물을 밀어 자리를 바꿔요',
    many: '친구와 1:1',
    solo: {
      modes: [
        { id: 'cpu', label: '컴퓨터와 대결' },
        { id: 'free', label: '혼자 놀기' },
      ],
      levels: Object.entries(LEVELS).map(([id, { name }]) => ({ id, label: name })),
      levelsFor: 'cpu',
    },
    onSolo: begin,
    onRoom: async ({ xr }) => {
      sounds.wake();
      if (xr) {
        await mixed!.enter();
        link!.session = mixed!.session;
      } else await warmed;
      joined = true;
      link!.ready();
      changed();
    },
  });

  // ---------- 방: 친구와
  const code = roomCode();
  const link = code ? new RoomLink({ key: 'puzzle', code }) : null;
  const friend = link && new VsFriend(link);
  /** 이 화면으로 하기로 했다 (안경에서는 단추를 누른 다음) */
  let joined = false;
  function changed(): void {
    if (!link || !friend) return;
    const inside = mixed?.on ?? false;
    // 안경 안에서는 쪽지로 알리고, 나온 다음에 대기실로
    if (link.ended && !inside) {
      if (link.ended !== 'replaced') return link.toLobby();
      playing = false;
      setMatch(null);
      return pages.show('gather');
    }
    friend.sync();
    const t = link.table;
    // 안경을 쓴 채로 대기실에서 새 게임이 시작됐다: 그대로 이어 한다
    if (joined && t && link.mine && !link.mine.ready) link.ready();
    const on = joined && (inside || (!!t && t.phase !== 'gather' && !link.leaving && link.mine?.ready === true));
    if (on === playing) return;
    playing = on;
    setMatch(on ? friend : null);
    pages.show(on ? 'none' : 'gather');
  }

  /** 1박 */
  let opened = true;
  function beat(): void {
    const board = now();
    const open = !match || match.open;
    if (open) hands.tick(board, 1 / TICKS);
    else if (opened) hands.reset();
    opened = open;
    view.hear(board, match ? match.beat() : tick(board));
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
    if (match) duel(match, dt);
    const board = now();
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
    if (speed === 0 || (!playing && !inside)) return;
    if (!skip && real < 0.2 && stage.pace(real, inside ? XR_LATE : undefined)) place();
    owed += dt * TICKS;
    while (owed >= 1) {
      owed--;
      beat();
    }
    // 아무 일도 없을 때는 두 장면에 한 번만 그린다 (전화의 배터리)
    skip = !inside && !skip && now().still && !view.busy && !hands.held;
    if (skip) idleDt += dt;
    else {
      draw(dt + idleDt, owed);
      idleDt = 0;
    }
  }
  const ready = view.zoo.load().then(async () => {
    await stage.warm(view.zoo.stock());
    sheet.shoot(stage);
    if (playing) draw(0, 0);
  });
  let warm = (): void => {};
  const warmed = new Promise<void>((done) => (warm = done));
  if (link) {
    pages.link = link;
    link.onChange = changed;
    void link.enter();
  }
  place();
  await stage.warm();
  sheet.shoot(stage);
  warm();
  stage.renderer.setAnimationLoop((ms) => {
    last = ms;
    stage.renderer.setAnimationLoop(frame);
  });

  // ---------- 손
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || !playing || (match && !match.open)) return;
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
  canvas.addEventListener('pointerup', (e) => hands.up(now(), e.pointerId));
  canvas.addEventListener('pointercancel', (e) => hands.cancel(e.pointerId));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => (e.target === canvas ? e.preventDefault() : undefined), { passive: false });
  $('again').addEventListener('click', again);
  // 나가기: 친구와 하는 중이면 한 번 더 눌러야 (나가면 둘 다 끝난다)
  const out = $('quit');
  let sure = 0;
  const calmOut = (): void => {
    clearTimeout(sure);
    sure = 0;
    out.textContent = '나가기';
  };
  out.addEventListener('click', () => {
    if (link && match && !match.winner && !sure) {
      out.textContent = '나갈까요?';
      sure = setTimeout(calmOut, SURE * 1000) as unknown as number;
      return;
    }
    calmOut();
    quit();
  });

  const game: Game = {
    get board() {
      return now();
    },
    get match() {
      return match;
    },
    begin,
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
        view.step(now(), 0, 1 / TICKS);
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
  async function look(): Promise<void> {
    const ok = !PHONE && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
    // 헤드셋인데 http 주소로 연 경우에만 알려 준다
    why.textContent = !ok && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? 'https 주소로 열어 주세요' : '';
    if (ok && !mixed) {
      const { Mixed } = await import('./game/xr/mixed.ts');
      mixed ??= new Mixed({
        stage,
        hands,
        get open() {
          return !match || match.open;
        },
        get count() {
          return solo.cleared;
        },
        get match() {
          return match;
        },
        get state() {
          return !link ? '' : link.lost ? '다시 연결하는 중' : link.table?.phase === 'gather' ? '친구를 기다리는 중' : '';
        },
        get card() {
          return card();
        },
        mini,
        get loud() {
          return sounds.on;
        },
        up: (pointer) => hands.up(now(), pointer),
        press: (id) => {
          if (id === 'sound') hush();
          else if (id === 'quit') quit();
          else if (match) match.rematch();
          else again();
        },
        sound: (name) => view.cue(name, 0),
        sleep: (on) => sounds.sleep(on),
        back: () => {
          sounds.sleep(document.hidden);
          if (link) {
            link.session = null;
            joined = false;
            changed();
          } else if (match) toStart();
          place();
        },
      });
    }
    into.hidden = !mixed || !playing || !!match;
    pages.xrOk(ok && !!mixed, why.textContent);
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
  void warmed.then(look);
  if (new URLSearchParams(location.search).has('test')) {
    (await import('./dev/test-panel.ts')).open(game);
    if (!link) void begin({ mode: 'free', level: '', xr: false });
  }
}

run().catch((e) => {
  console.error(e);
  $('sorry').hidden = false;
});
