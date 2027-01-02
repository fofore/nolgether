// 화면의 문: 시작 화면에서 고른 대로 판을 차리고(단계 깨기, 컴퓨터, 끝없이, 친구), 시계에 맞춰 굴리고, 손놀림을 전하고, 그린다.
import { Vector3 } from 'three';
import { tr } from '../../shared/lang.js';
import { RoomLink, RoomPages, TOUR as LESSONS, roomCode, type Row } from '../../shared/room/index.ts';
import { Climb, LAST, NAME, type Goal } from './climb/climb.ts';
import { PackRow, PrizeRow } from './climb/cards.ts';
import { ClimbHud } from './climb/hud.ts';
import { Icons } from './climb/icons.ts';
import { Pack, Prize, shelf } from './climb/pack.ts';
import { caught, done, finish, gift, items, taught, teach, told } from './climb/saved.ts';
import { TourHud } from './climb/tour-hud.ts';
import { Tour } from './climb/tour.ts';
import { Hud } from './duel/hud.ts';
import { VsComputer, VsFriend, type Count, type Match } from './duel/match.ts';
import { Mini, Sheet } from './duel/mini.ts';
import { TINT } from './game/fx.ts';
import { Stage } from './game/stage.ts';
import { Sounds } from './game/sound.ts';
import { View } from './game/view.ts';
import { Hands } from './hands.ts';
import type { Layout } from './layout.ts';
import type { Goals } from './game/flock.ts';
import { Help } from './help/page.ts';
import { BUZZ, CLIMB, FEEL, LEVELS, TICKS, TOUR } from './numbers.js';
import type { Card } from './game/xr/signs.ts';
import type { Mixed } from './game/xr/mixed.ts';
import { createBoard, moves, tick, type Board } from './sim/board.js';
import type { Special } from './sim/kinds.js';
import type { Level } from './sim/rival.js';
import type { GoalKind } from './stages.js';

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
  /** 단계를 깨는 중이면 그 판 */
  readonly climb: Climb | null;
  /** 튜토리얼을 하는 중이면 그 진행 */
  readonly tour: Tour | null;
  /** 시작 화면의 단추처럼 */
  begin(o: Choice): void | Promise<void>;
}
interface Choice {
  mode: string;
  level: string;
  xr: boolean;
  /** 단계 깨기: 몇 단계 (0 = 아직 안 깬 첫 단계, LESSONS = 튜토리얼) */
  stage?: number;
}
/** 안경에서 한 장면이 이보다 길면 늦은 것 (1초에 72장) */
const XR_LATE = 1 / 58; // 임시값
/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 이 게임에는 맞지 않는다: 안경에서만 (알까기와 같다) */
const PHONE = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);

/** 끝난 뒤 결과 쪽지가 나올 때까지, 기뻐하는 물결 사이, 물결의 수 (초) */
const FINALE = { card: 1.5, gap: 0.75, times: 5 } as const; // 임시값
/** 방에서 나가기를 한 번 더 누르기까지 (초) */
const SURE = 2.5; // 임시값
const READY = tr('준비 끝!', 'All set!');
const TITLE = { me: tr('이겼어요!', 'You win!'), even: tr('비겼어요!', 'Draw!'), foe: tr('졌지만 잘했어요!', 'Good try!') } as const; // (제안)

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

  /** 끝없이의 판 */
  let solo = createBoard(Math.floor(Math.random() * 2 ** 32), true);
  /** 겨루는 중이면 그 판 */
  let match: Match | null = null;
  /** 단계를 깨는 중이면 그 판 */
  let climb: Climb | null = null;
  /** 튜토리얼을 하는 중이면 그 진행 */
  let tour: Tour | null = null;
  const now = (): Board => match?.board ?? tour?.board ?? climb?.board ?? solo;
  /** 지금 손댈 수 있나 */
  const open = (): boolean => (match ? match.open : tour ? !tour.over : climb ? climb.open && !trip.note : true);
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
    loud.textContent = sounds.on ? tr('소리 켬', 'Sound on') : tr('소리 끔', 'Sound off');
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
  hands.onBox = (at, id, held) => {
    view.flock.letGo(id, held);
    knock(at);
  };
  hands.onBar = (id, held) => {
    view.flock.letGo(id, held);
    view.flock.shake(id);
    view.cue('back', 0);
  };
  hands.onGo = (id, held) => {
    view.flock.letGo(id, held);
    mixed?.learned();
  };
  view.buzz = (name) => (mixed?.on ? mixed.buzz(name) : navigator.vibrate?.(BUZZ[name]));
  let mixed: Mixed | null = null;

  const sheet = new Sheet();
  const hud = new Hud(sheet);
  const icons = new Icons();
  const climbHud = new ClimbHud(icons);
  const tourHud = new TourHud(icons);
  climbHud.calm = tourHud.calm = () => still.matches;
  /** 안경 안의 표지에 붙는 상대의 판 */
  const mini = new Mini(sheet, 44);
  function place(): void {
    const css = getComputedStyle(document.documentElement);
    const inset = (side: string): number => parseFloat(css.getPropertyValue(`--safe-${side}`)) || 0;
    const { info, wide } = stage.resize(innerWidth, innerHeight, { top: inset('top'), bottom: inset('bottom'), left: inset('left'), right: inset('right') }, match ? 'duel' : tour ? 'tour' : climb ? 'climb' : 'free');
    hud.place(stage.spot);
    climbHud.place(stage.spot);
    tourHud.place(stage.spot);
    if (climb && !mixed?.on) for (const [k, at] of goals.at) stage.over(...(climbHud.spot(k) ?? [innerWidth / 2, 0]), at);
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
  /** bye = 있던 동물들이 폴짝 사라진다 (단계 깨기) */
  function start(b: Board, bye = false): void {
    if (!match && !climb && !tour) solo = b;
    hands.reset();
    view.reset(bye);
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
    if (m.round !== laid) {
      lay(m);
      void help.close(); // 새 판이 시작된다
    }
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
    if (!inside) hud.update(m, link?.lost ? tr('다시 연결하는 중', 'Reconnecting') : '');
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
    pages.result(!inside && carded() ? { title: TITLE[m.winner], rows: rows(m), again: { ...m.again, on: () => m.rematch() }, out: { label: tr('나가기', 'Exit'), on: quit }, side: true } : null);
  }
  const carded = (): boolean => !!match?.winner && was.ended !== 0 && clock - was.ended > FINALE.card;
  /** 이긴 사람이 위에 */
  function rows(m: Match): Row[] {
    const list = [m.me, m.foe].map((p, i) => ({ id: String(i), place: m.winner === 'even' || m.winner === (i ? 'foe' : 'me') ? 1 : 2, name: p.name, color: p.color, value: String(p.sum), me: !i }));
    return list.sort((a, b) => a.place - b.place);
  }
  /** 안경 안의 쪽지: 결과, 또는 방이 끝났다는 말 */
  function card(): Card | null {
    if (link?.ended === 'replaced') return { title: tr('다른 창에서 하고 있어요', 'Open in another window'), rows: [], yes: null, no: tr('나가기', 'Exit') };
    if (link?.ended) return { title: tr('게임이 끝났어요', 'The game has ended'), rows: [], yes: null, no: tr('대기실로', 'To lobby') };
    if (tour?.over) return clock - trip.end > TOUR.card ? { title: READY, rows: [], yes: { label: onward().label, off: false }, no: tr('나가기', 'Exit') } : null;
    const n = climb && note(climb);
    if (n) return { title: n.title, rows: [], goals: n.goals, moves: n.moves, soft: n.soft, pack: n.pack, prize: n.prize ? prize : undefined, yes: { label: n.again.label, off: false }, no: tr('나가기', 'Exit') };
    return match && carded() ? { title: TITLE[match.winner!], rows: rows(match), yes: match.again, no: tr('나가기', 'Exit') } : null;
  }

  // ---------- 단계 깨기
  /** 떠난 동물의 빛이 날아갈 그림들 */
  const goals: Goals = {
    at: new Map(),
    need: (k) => climb?.need(k) ?? 0,
    got: (k) => {
      const how = climb?.got(k);
      if (how === 'less') view.cue('goal', 0);
      if (how === 'full') filled(k);
    },
  };
  function filled(k: GoalKind): void {
    view.cue('full', 0);
    const at = goals.at.get(k);
    if (at && !mixed?.on) view.fx.spray(at, 16, TINT.mint, 0.12, 0.2, 0.5, 0.0011, TINT.chick);
  }
  /** 시작하기 전에 차례로 뜨는 쪽지: 지난번에 못 연 상자, 한꺼번에 받은 아이템, 목표와 횟수. ''이면 놀이 중 */
  type Before = '' | 'gift' | 'late' | 'brief';
  /** 시작한 때, 끝난 때 (화면의 시계. -1 = 아직), 지금까지의 물결, 지난 장면의 남은 횟수, 한 번이라도 옮겼나, 떠 있는 쪽지 */
  const trip = { from: 0, end: -1, waves: 0, left: 0, moved: false, note: '' as Before };
  const pack = new Pack();
  const prize = new Prize();
  const packRow = new PackRow(icons, (k) => choose(k));
  const prizeRow = new PrizeRow(icons, (i) => unbox(i));
  prizeRow.calm = () => still.matches;
  function choose(k: Special): void {
    view.cue(!pack.toggle(k) ? 'back' : pack.chips.some((c) => c.k === k && c.on) ? 'choose' : 'pick', 0);
  }
  function unbox(i: number): void {
    if (prize.pick(i)) view.cue('gift', (i - 1) * 0.1);
  }

  /** 이 단계를 새로 시작한다. null이면 접는다. brief = 목표와 횟수를 먼저 알려 주고 기다린다 */
  function setClimb(c: Climb | null, bye = climb !== null, brief = true): void {
    const had = climb;
    climb = c;
    pack.clear();
    prize.show(null);
    view.flock.goals = c ? goals : null;
    goals.at.clear();
    document.body.classList.toggle('climbing', !!c);
    climbHud.show(!!c && !mixed?.on);
    if (!c) return void (had && start(solo));
    Object.assign(trip, { from: clock, end: -1, waves: 0, left: c.left, moved: false, note: brief ? before() : '' });
    for (const g of c.goals) goals.at.set(g.k, new Vector3());
    pages.result(null);
    start(c.board, bye);
    climbHud.update(c, true);
    place();
  }
  function before(): Before {
    prize.show(gift());
    return prize.gift ? 'gift' : caught() ? 'late' : 'brief';
  }
  /** 다시 할 때는 이미 아는 목표다: 쓸 아이템이 없으면 바로 시작한다 */
  function climbTo(no: number): void {
    prize.leave();
    const brief = no !== climb?.no || pack.any;
    sounds.cut();
    view.cue('shuffle', 0);
    setClimb(new Climb(no), true, brief);
  }
  /** 쪽지를 보았다: 다음 쪽지로, 또는 시작 */
  function off(): void {
    if (trip.note === 'gift') prize.leave();
    if (trip.note === 'late') told();
    if (trip.note !== 'brief') return void (trip.note = before());
    trip.note = '';
    trip.from = clock;
    hands.reset();
    pages.result(null);
    view.cue('shuffle', 0);
    const used = pack.use();
    if (used.length) bring(climb!, used);
  }
  /** 고른 아이템이 판의 제자리에서 뿅 하고 나타난다. 나머지는 보이던 그대로 */
  function bring(was: Climb, used: readonly Special[]): void {
    const c = was.join(used);
    if (c.board.cells.some((p, i) => p?.id !== was.board.cells[i]?.id)) return setClimb(c, true, false); // 그사이 섞였다: 새로 떨어져 들어온다
    climb = c;
    view.hear(c.board, c.guests.map(({ k, id, at }) => ({ e: 'born', id, at, k, d: c.board.cells[at]!.d, ch: 1 })));
  }
  /** 단계 깨기의 쪽지. 전화와 안경이 같은 것을 보여 준다 */
  interface Note {
    title: string;
    /** 목표, 그 이름표, 횟수 */
    goals?: Goal[];
    label?: string;
    moves?: number;
    soft: boolean;
    pack?: Card['pack'];
    prize?: boolean;
    again: { label: string; on: () => void };
  }
  function note(c: Climb): Note | null {
    const { gift: g } = prize;
    if (trip.note === 'gift' && g) return { title: tr(`${g.no}단계 완료!`, `Level ${g.no} cleared!`), soft: false, prize: true, again: { label: tr('다음', 'Next'), on: off } };
    if (trip.note === 'late') return { title: tr('아이템을 받았어요!', 'You got items!'), soft: false, pack: { say: tr('깬 단계만큼 드려요', 'For the levels you cleared'), chips: shelf(caught() ?? items()), use: false }, again: { label: tr('다음', 'Next'), on: off } };
    if (trip.note) return { title: tr(`${c.no}단계`, `Level ${c.no}`), goals: c.goals, label: tr('목표', 'Goals'), moves: c.left, soft: true, pack: pack.any ? { say: tr('아이템을 쓸까요?', 'Use items?'), plus: tr('횟수가 안 줄어요', 'Costs no moves'), chips: pack.chips, use: true } : undefined, again: { label: tr('시작', 'Start'), on: off } };
    if (!ended()) return null;
    const [won, last] = [c.over === 'won', c.no >= LAST];
    return {
      title: !won ? tr('조금만 더!', 'Almost there!') : last ? tr('모두 깼어요!', 'All cleared!') : tr(`${c.no}단계 완료!`, `Level ${c.no} cleared!`),
      ...(won ? {} : { goals: c.goals.filter((o) => o.left), label: tr('남은 목표', 'Goals left') }),
      soft: !won,
      prize: !!g,
      again: won && !last ? { label: tr('다음 단계', 'Next level'), on: () => climbTo(c.no + 1) } : { label: tr('다시 하기', 'Play again'), on: () => climbTo(c.no) },
    };
  }
  /** 전화와 PC에 쪽지를 띄운다 */
  function post(n: Note | null, side: boolean): void {
    if (!n) return pages.result(null);
    const { title, goals: list, label, moves, soft, pack: bag, again } = n;
    if (bag) packRow.update(bag);
    pages.result({
      title,
      rows: [],
      label,
      pics: list?.map((g) => ({ src: icons.url(g.k), text: String(g.left), name: NAME[g.k] })),
      line: moves ? { label: tr('옮길 수 있는 횟수', 'Moves'), value: tr(`${moves}번`, `${moves}`) } : undefined,
      extra: bag ? packRow.root : n.prize ? prizeRow.root : undefined,
      soft,
      again,
      out: { label: tr('나가기', 'Exit'), on: quit },
      side,
    });
    if (n.prize) prizeRow.update(prize); // 놓인 다음에: 크기를 잰다
  }
  /** 장면마다: 목표의 숫자, 남은 횟수, 끝 */
  function climbing(c: Climb, dt: number): void {
    clock += dt;
    snap();
    for (const k of c.even((k) => view.flock.flying(k))) filled(k);
    if (c.left < trip.left) {
      trip.moved = true;
      if (c.left === CLIMB.few) view.cue('few', 0);
    }
    trip.left = c.left;
    const inside = mixed?.on ?? false;
    climbHud.show(!inside);
    if (!inside) climbHud.update(c, tipped(c));
    prize.step(dt);
    if (trip.note) return post(inside ? null : note(c), false);
    if (!c.over) return;
    if (c.over === 'won' && c.no > done()) {
      finish(c.no);
      prize.show(gift());
    }
    // 날아가던 빛이 다 닿은 다음에 기뻐한다
    if (trip.end < 0) {
      if (!c.shown) return;
      trip.end = clock;
      view.cue(c.over === 'won' ? 'clear' : 'almost', 0);
      if (c.over === 'lost') view.flock.wonder();
    }
    if (c.over === 'won' && trip.waves < CLIMB.wave.times && clock - trip.end > trip.waves * CLIMB.wave.gap) view.cheer(true, trip.waves++ === 0);
    post(inside ? null : note(c), true);
  }
  const tipped = (c: Climb): boolean => c.tip !== '' && !c.over && !trip.note && clock - trip.from < (trip.moved ? CLIMB.tip.least : CLIMB.tip.long);
  const ended = (): boolean => !!climb?.over && trip.end >= 0 && clock - trip.end > CLIMB.card[climb.over];
  /** 상자나 바위를 밀거나 눌렀다: 살짝 흔들리기만 */
  function knock(at: number): void {
    view.crates.nudge(at);
    view.cue(view.crates.stones.has(at) ? 'rock' : 'boxShake', 0);
  }

  // ---------- 튜토리얼
  /** 모을 것이 없다: 떠나는 동물은 그 자리에서 떠오르며 사라진다 (할 말을 가리지 않게) */
  const free: Goals = { at: new Map(), need: () => 0, got: () => {} };
  /** 여섯 과를 처음부터. null이면 접는다 */
  function setTour(t: Tour | null): void {
    if (!t && !tour) return;
    tour = t;
    view.guide.point(null);
    view.flock.goals = t ? free : null;
    document.body.classList.toggle('touring', !!t);
    tourHud.show(!!t && !mixed?.on);
    pages.result(null);
    if (!t) return;
    Object.assign(trip, { from: clock, end: -1, waves: 0 });
    t.update(0);
    start(t.board);
    place();
  }
  /** 장면마다: 할 말, 가리킬 곳, 한 과가 끝날 때마다 기뻐하고 다음 과로 */
  function touring(t: Tour, dt: number): void {
    clock += dt;
    snap();
    if (t.update(dt)) {
      trip.waves = 0;
      view.cue('shuffle', 0);
      start(t.board, true);
    }
    const w = t.want;
    if (!view.guide.at(w)) view.guide.point(w && { ...w, shape: t.shape() });
    const inside = mixed?.on ?? false;
    tourHud.show(!inside);
    if (!inside) tourHud.update(t);
    if (t.passed && !t.over && !trip.waves) {
      trip.waves++;
      view.cue('full', 0);
      view.cheer(true, false);
    }
    if (!t.over) return;
    if (trip.end < 0) {
      trip.end = clock;
      trip.waves = 0;
      teach();
      view.cue('clear', 0);
    }
    if (trip.waves < CLIMB.wave.times && clock - trip.end > trip.waves * CLIMB.wave.gap) view.cheer(true, trip.waves++ === 0);
    pages.result(!inside && clock - trip.end > TOUR.card ? { title: READY, rows: [], soft: false, again: onward(), out: { label: tr('나가기', 'Exit'), on: quit }, side: true } : null);
  }
  /** 튜토리얼 다음에 할 단계. 다 깬 사람은 한 번 더 */
  function onward(): { label: string; on: () => void } {
    const no = done() + 1;
    return no > LAST ? { label: tr('한 번 더', 'Play again'), on: () => setTour(new Tour()) } : { label: tr(`${no}단계 하기`, `Play level ${no}`), on: () => afterTour(no) };
  }
  function afterTour(no: number): void {
    sounds.cut();
    view.cue('shuffle', 0);
    setTour(null);
    setClimb(new Climb(no), true);
  }
  /** 건너뛰기: 통째로 */
  function pass(): void {
    teach();
    if (done() < LAST) afterTour(done() + 1);
    else quit();
  }

  // ---------- 도움말: 덮는 동안 친구와의 대결만 계속 간다
  const resting = (): boolean => help.on && playing && !link;
  const help = new Help(icons, () => {
    hands.reset();
    if (!mixed?.on) sounds.sleep(document.hidden || resting());
  });
  $('help').addEventListener('click', () => help.open());

  /** 판을 접고 시작 화면으로 */
  function toStart(): void {
    playing = false;
    setTour(null);
    setClimb(null);
    setMatch(null);
    pages.result(null);
    sounds.cut();
    into.hidden = true;
    pages.show('start');
  }
  /** 나가기 */
  function quit(): void {
    if (climb) prize.leave();
    if (mixed?.on) {
      if (link && !link.ended) link.leave();
      mixed.exit(); // 나온 다음 일은 back이 한다
    } else if (link) link.leave();
    else toStart();
  }
  function begin({ mode, level, xr, stage: no = 0 }: Choice): void | Promise<void> {
    sounds.wake();
    const go = (): void => {
      playing = true;
      setTour(null);
      if (mode !== 'stage') setClimb(null);
      if (mode === 'stage') {
        setMatch(null);
        const to = Math.max(1, Math.min(LAST, no || done() + 1));
        // 처음 하는 사람은 튜토리얼부터
        if (no === LESSONS || (to === 1 && !taught())) {
          setClimb(null);
          setTour(new Tour());
        } else setClimb(new Climb(to));
      } else if (mode === 'free') {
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
    title: tr('동물 퍼즐 깨기', 'Animal Match'),
    line: tr('셋씩 모아 신비한 동물을 불러요', 'Match three and call magic animals'),
    how: tr('동물을 밀어 자리를 바꿔요', 'Slide animals to swap them'),
    help: { label: tr('도움말', 'Help'), on: () => help.open() },
    many: tr('친구와 1:1', '1 vs 1'),
    solo: {
      modes: [
        { id: 'stage', label: tr('단계 깨기', 'Levels') },
        { id: 'cpu', label: tr('컴퓨터와', 'Computer') },
        { id: 'free', label: tr('끝없이', 'Endless') },
      ],
      stages: { mode: 'stage', count: LAST, done, tour: tr('튜토리얼', 'Tutorial') },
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
      if (help.on) return void help.close().then(changed);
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
    if (!on) void help.close();
    setMatch(on ? friend : null);
    pages.show(on ? 'none' : 'gather');
  }

  /** 1박 */
  let opened = true;
  function beat(): void {
    const board = now();
    const on = open();
    if (on) hands.tick(board, 1 / TICKS);
    else if (opened) hands.reset();
    opened = on;
    view.hear(board, match ? match.beat() : tour ? tour.beat() : climb ? climb.beat() : tick(board));
    // 가만히 있으면 바꿀 수 있는 곳을 살짝
    const { flock } = view;
    if (tour || (climb && trip.note) || hands.idle < FEEL.hintAfter) {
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
    else if (tour) touring(tour, dt);
    else if (climb) climbing(climb, dt);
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
    if (speed === 0 || (!playing && !inside) || (!inside && resting())) return;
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
  /** 작은 그림들을 미리 찍어 둔다 */
  function shoot(): void {
    sheet.shoot(stage);
    icons.shoot(stage);
    help.paint();
  }
  /** 다 못 찍은 것이 있으면 마저 */
  function snap(): void {
    if (!icons.wants(view.zoo)) return;
    icons.shoot(stage);
    help.paint();
  }
  const ready = view.zoo.load().then(async () => {
    await stage.warm(view.zoo.stock());
    shoot();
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
  shoot();
  warm();
  stage.renderer.setAnimationLoop((ms) => {
    last = ms;
    stage.renderer.setAnimationLoop(frame);
  });

  // ---------- 손
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || !playing || !open()) return;
    const [x, y] = stage.cellAt(e.clientX, e.clientY);
    const box = view.crates.under(x, y);
    if (box >= 0) knock(box);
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
  $('redo').addEventListener('click', () => climb && !trip.note && climbTo(climb.no));
  $('pass').addEventListener('click', pass);
  // 나가기: 친구와 하는 중이면 한 번 더 눌러야 (나가면 둘 다 끝난다)
  const out = $('quit');
  let sure = 0;
  const calmOut = (): void => {
    clearTimeout(sure);
    sure = 0;
    out.textContent = tr('나가기', 'Exit');
  };
  out.addEventListener('click', () => {
    if (link && match && !match.winner && !sure) {
      out.textContent = tr('나갈까요?', 'Exit?');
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
    get climb() {
      return climb;
    },
    get tour() {
      return tour;
    },
    begin,
    start: (b) => {
      setTour(null);
      setClimb(null);
      start(b);
    },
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
    if (!mixed?.on) sounds.sleep(document.hidden || resting());
  });

  // ---------- 혼합현실: 되는 안경에서만 단추가 보이고, 그때만 받는다
  async function look(): Promise<void> {
    const ok = !PHONE && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
    // 헤드셋인데 http 주소로 연 경우에만 알려 준다
    why.textContent = !ok && !isSecureContext && /Quest|OculusBrowser/.test(navigator.userAgent) ? tr('https 주소로 열어 주세요', 'Please open the https address') : '';
    if (ok && !mixed) {
      const { Mixed } = await import('./game/xr/mixed.ts');
      mixed ??= new Mixed({
        stage,
        hands,
        get open() {
          return open();
        },
        get climb() {
          return climb;
        },
        get tour() {
          return tour;
        },
        get tip() {
          return climb && tipped(climb) ? climb.tip : '';
        },
        goals,
        icons,
        knock,
        get count() {
          return tour ? 0 : (climb?.board ?? solo).cleared;
        },
        get match() {
          return match;
        },
        get state() {
          return !link ? '' : link.lost ? tr('다시 연결하는 중', 'Reconnecting') : link.table?.phase === 'gather' ? tr('친구를 기다리는 중', 'Waiting for friends') : '';
        },
        get card() {
          return card();
        },
        mini,
        get loud() {
          return sounds.on;
        },
        up: (pointer) => hands.up(now(), pointer),
        use: choose,
        unbox,
        press: (id) => {
          if (id === 'sound') hush();
          else if (id === 'quit') quit();
          else if (match) match.rematch();
          else if (tour) tour.over ? onward().on() : pass();
          else if (climb) (note(climb)?.again.on ?? (() => climbTo(climb!.no)))();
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
          } else if (match || tour?.over || climb?.over || (climb && trip.note)) toStart();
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
        why.textContent = tr('켜지 못했어요. 다시 눌러 주세요', 'Could not start. Please try again');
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
