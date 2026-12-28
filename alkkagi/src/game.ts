// 놀이 전체를 잇는 곳: 손짓 → 규칙 → 화면과 소리. 혼합현실(책상 위 판)과 보통 화면(PC, 전화)을 함께 다룬다.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sound } from './audio/sound.ts';
import { Computer, Flow, type FlowSink } from './flow.ts';
import { END, type Online, type Seat } from './online.ts';
import { NONE, pick, same, type Pick, type Reach } from './input/pick.ts';
import { Needle, bend, stray } from './input/needle.ts';
import type { Pincher } from './input/pincher.ts';
import { EN, tr } from '../../shared/lang.js';
import { TableGrip, board } from '../../shared/table/index.ts';
import { Pull } from './input/pull.ts';
import { ScreenInput, type ScreenSink } from './input/screen-source.ts';
import { XrInput } from './input/xr-source.ts';
import { HAPTIC, NEEDLE, PICK, PLACE, TIME, type InputKind } from './numbers.ts';
import { me } from './saved.ts';
import { BOARD, CLASSIC, LEVELS, STONE, bounds, speedOf, type Level, type Match, type RollEvent, type Shot } from './sim/index.js';
import { AimView } from './view/aim-view.ts';
import { BoardView } from './view/board-view.ts';
import { Confetti } from './view/confetti.ts';
import { HandsView } from './view/hands-view.ts';
import { Room } from './view/room.ts';
import { boxShade } from './view/shade.ts';
import { Signs, type Card, type SignText } from './view/signs.ts';
import { StonesView } from './view/stones-view.ts';

export type GameState = 'off' | 'screen' | 'xr';
/** 편의 이름: 구경하는 사람에게 */
export const SIDES = [tr('검은 돌', 'Black'), tr('흰 돌', 'White')] as const;
/** 글 속의 긴 이름은 줄여서 한 줄에. 영어 화면에서 로마자 이름은 폭이 절반이라 그대로 (서버가 열 글자까지만 받는다) */
const short = (name: string): string => ([...name].length > 7 && !(EN && /^[\u0020-\u024f]*$/.test(name)) ? `${[...name].slice(0, 6).join('')}…` : name);
const UP = new THREE.Vector3(0, 1, 0);
/** 판이 책상에 드리우는 그늘의 짙기 */
const SHADE = 0.8;
const NO_STONES: readonly { id: number; x: number; y: number; z: number }[] = [];
const ORDER: readonly Level[] = ['easy', 'normal', 'hard'];
const HOW: Record<InputKind, string> = {
  hand: tr('돌을 꼬집어 뒤로 당겼다 놓아요', 'Pinch a stone, pull back, let go'),
  controller: tr('방아쇠로 돌을 당겼다 놓아요', 'Hold the trigger, pull back, let go'),
  mouse: tr('내 돌을 뒤로 당겼다 놓아요', 'Pull your stone back, then let go'),
};
/** 처음 당기는 동안의 도움말 */
const WHEN = tr('바늘이 가운데일 때 놓아요', 'Let go when the needle is centered');

export class Game implements ScreenSink, FlowSink {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.02, 20);
  /** 판과 돌과 표지판. 가운데의 바닥이 책상에 닿는다 */
  readonly root = new THREE.Group();
  /** 책상 높이에 반듯하게: 판과 같은 자리, 방향, 크기지만 기울지 않는다. 떨어진 돌과 색종이 */
  readonly desk = new THREE.Group();
  /** 두 손으로 판을 옮기고 키우고 기울이고 돌리기 (shared/table) */
  readonly grip: TableGrip;
  readonly sound = new Sound();
  readonly computer = new Computer();
  /** 지금 두는 판: 컴퓨터와 또는 친구와 */
  flow: Flow;
  online: Online | null = null;
  readonly stones: StonesView;
  readonly signs: Signs;
  readonly hands = new HandsView();
  readonly xr: XrInput;
  readonly screen: ScreenInput;
  state: GameState = 'off';
  paused = false;
  /** 보통 화면의 글을 새로 쓸 때 */
  onText: (s: SignText) => void = () => {};
  onEnd: () => void = () => {};
  /** 시험할 때 보는 수 */
  readonly counts = { shot: 0, cancel: 0, lost: 0 };
  /** 지금 당기는 돌 */
  held: { hand: number; stone: number; pull: Pull; needle: Needle; notch: number } | null = null;
  /** 방금 놓은 바늘: 놓은 자리에 잠시 멈춰 보인다. t = 놓은 때 */
  frozen: { t: number; x: number; z: number; dx: number; dz: number; at: number } | null = null;

  private readonly map = CLASSIC;
  private readonly aim = new AimView();
  /** 바늘 눈금만 손 위에: 살살 당기면 펴진 손가락이 눈금 자리에 온다 */
  private readonly dial = new AimView(30);
  private readonly confetti = new Confetti();
  private readonly room: Room;
  /** 판의 절반 */
  private readonly half: { w: number; d: number };
  private readonly shade: ReturnType<typeof boxShade>;
  private readonly under = new THREE.Group();
  /** 내 돌. 자리는 고를 때마다 방의 것으로 다시 잰다 */
  private readonly mine: { id: number; x: number; y: number; z: number }[] = [];
  private readonly hover: Pick[] = [NONE, NONE];
  private readonly lastPick: { pick: Pick; t: number }[] = [{ pick: NONE, t: -9 }, { pick: NONE, t: -9 }];
  private readonly reach: Reach = { p: new THREE.Vector3(), o: new THREE.Vector3(), d: new THREE.Vector3(), aims: true, near: 0 };
  private readonly head = new THREE.Vector3(0, 1.2, 0);
  private readonly gaze = new THREE.Vector3(0, 0, -1);
  private readonly v = new THREE.Vector3();
  private readonly hit = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private session: XRSession | null = null;
  private placed = false;
  private headFrames = 0;
  private last = 0;
  private using: InputKind = 'mouse';
  /** 한 번이라도 쳐 봤으면 도움말을 안 보인다 */
  private taught = false;
  private sure: { id: string; until: number } = { id: '', until: 0 };
  /** 친구가 오래 안 오면 이때부터 끝낼지 묻는다 (performance.now) */
  private patience = 0;
  private late = false;
  private text!: SignText;
  /** 끝난 소리를 이미 냈다 */
  private told = false;
  // 보통 화면의 카메라
  private yaw = 0;
  private pitch = 0;
  private near = 1;
  private base = 1.4;

  constructor(canvas: HTMLCanvasElement) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer = r;
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local-floor');
    r.xr.setFoveation(1);

    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    this.scene.environmentIntensity = 0.72;
    const sun = new THREE.DirectionalLight(0xffecd2, 1.55);
    sun.position.set(-0.55, 1.15, -0.5);
    this.scene.add(sun, new THREE.HemisphereLight(0xfff6e8, 0x9a7250, 0.3));

    const b = bounds(this.map);
    this.half = { w: (b.x1 - b.x0) / 2, d: (b.z1 - b.z0) / 2 };
    this.grip = new TableGrip({
      shape: board(b.x1 - b.x0, b.z1 - b.z0, BOARD.thick),
      place: PLACE,
      // 돌을 쥐고 있는 동안에는 판을 잡을 수 없다
      yields: () => this.held !== null,
      sound: (what) => {
        if (what === 'notch') this.sound.notch(0.5);
        else if (what === 'home') this.sound.button();
        else this.sound.move(what === 'hold');
      },
      pulse: (hand, buzz) => this.list.find((p) => p.hand === hand)?.pulse(buzz),
      save: (now) => (me.table = now),
    });
    this.stones = new StonesView(this.map, { land: (k, x, z) => this.sound.thud(k, this.ear(x, z)) });
    this.signs = new Signs();
    const [black, white] = this.stones.looks;
    this.room = new Room(black, white);
    this.shade = boxShade(this.half.w * 2, this.half.d * 2, 0.055, SHADE);
    this.shade.position.y = 0.0008;
    this.under.add(this.shade);
    this.root.add(new BoardView(this.map).group, this.stones.group, this.aim.mesh, this.dial.mesh, this.room.group);
    this.desk.add(this.stones.level, this.confetti.mesh);
    this.scene.add(this.under, this.root, this.desk, this.signs.group, this.hands.group, this.grip.view.group);

    this.flow = new Flow(this.computer, this, this.map);
    this.flow.begin(0);

    this.xr = new XrInput(this, this.now, this.head);
    this.screen = new ScreenInput(canvas, this.camera, this, this.now);
    this.screen.level(BOARD.thick + STONE.half);
    document.addEventListener('visibilitychange', () => {
      if (this.state === 'screen') this.setPaused(document.hidden);
    });
    addEventListener('resize', () => this.resize());
  }

  /** 초. 손짓과 화면이 같은 시계를 쓴다 */
  readonly now = (): number => performance.now() / 1000;

  // ── 시작과 끝 ──────────────────────────────────────

  startScreen(): void {
    this.sound.unlock();
    this.grip.put(0, 0, 0);
    this.yaw = this.pitch = 0;
    this.near = 1;
    this.placed = true;
    this.using = 'mouse';
    this.begin('screen');
    this.screen.attach();
    this.resize();
  }

  async startXr(): Promise<void> {
    this.sound.unlock();
    // 단추를 누른 바로 그 순간에 물어봐야 허락된다
    const session = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    session.addEventListener('end', this.finish);
    session.addEventListener('visibilitychange', this.onVisibility);
    this.session = session;
    try {
      await this.renderer.xr.setSession(session);
    } catch (e) {
      await session.end().catch(() => {});
      throw e;
    }
    const ref = this.renderer.xr.getReferenceSpace();
    if (!ref) {
      await session.end().catch(() => {});
      throw new Error('자리를 잡지 못함');
    }
    // 메타 단추로 정면을 다시 맞추면 판도 다시 앞으로
    ref.addEventListener('reset', this.recentre);
    const rates = session.supportedFrameRates;
    if (rates && Array.from(rates).includes(72)) session.updateTargetFrameRate?.(72)?.catch(() => {});
    this.using = 'hand';
    this.begin('xr');
    this.grip.restore(me.table); // 지난번에 맞춰 둔 크기와 각도로
    this.recentre();
    if (this.online) this.online.session = session;
    this.xr.attach(session, ref);
    this.onVisibility();
  }

  stop(): void {
    if (this.session) void this.session.end().catch(() => {});
    else this.finish();
  }

  private begin(state: GameState): void {
    this.state = state;
    const xr = state === 'xr';
    this.room.group.visible = !xr;
    this.scene.background = xr ? null : Room.back;
    this.scene.fog = xr ? null : Room.fog;
    this.grip.view.group.visible = xr;
    this.hands.group.visible = xr;
    this.hands.hide();
    if (!this.online && this.flow.phase === 'over') this.flow.begin();
    this.paused = false;
    this.last = this.now();
    this.warm();
    this.changed();
    this.renderer.setAnimationLoop(this.loop);
  }

  /** 사라지는 돌의 재질까지 미리 준비해서, 첫 돌이 떨어질 때 끊기지 않게 */
  private warm(): void {
    const extra = this.stones.spare.map((m) => new THREE.Mesh(this.stones.shape, m));
    this.scene.add(...extra);
    this.renderer.compile(this.scene, this.camera);
    this.scene.remove(...extra);
  }

  private readonly finish = (): void => {
    if (this.state === 'off') return;
    this.dropAll();
    this.xr.detach();
    this.screen.detach();
    this.renderer.setAnimationLoop(null);
    this.sound.sleep(true);
    this.state = 'off';
    this.session = null;
    if (this.online) {
      this.online.session = null;
      this.online.tell();
    }
    this.onEnd();
  };

  // ── 친구와 ──────────────────────────────────────

  /** 친구와 두는 판으로 바꾼다 */
  meet(online: Online): void {
    if (this.online) return;
    this.online = online;
    this.flow = new Flow(online, this, this.map);
    online.show(this.flow);
  }

  private readonly recentre = (): void => {
    this.dropAll();
    this.placed = false;
    this.headFrames = 0;
  };

  private readonly onVisibility = (): void => {
    if (!this.session) return;
    this.setPaused(this.session.visibilityState !== 'visible');
    this.online?.tell();
  };

  private setPaused(on: boolean): void {
    if (on) {
      this.screen.stop();
      this.dropAll();
      this.hands.hide(); // 메타 메뉴의 손과 겹치지 않게
    }
    if (on !== this.paused) this.sound.sleep(on);
    this.paused = on;
  }

  // ── 단추 ──────────────────────────────────────

  get level(): Level {
    return this.computer.level;
  }
  set level(l: Level) {
    this.computer.level = l;
    this.changed();
  }

  /** 새 판 (먼저 하는 사람은 번갈아) */
  again(): void {
    this.dropAll();
    if (this.online) {
      this.online.rematch();
      return;
    }
    this.confetti.stop();
    this.flow.begin(this.flow.phase === 'over' ? undefined : this.flow.match.first);
  }

  press(id: string): void {
    this.sound.button();
    const t = this.now();
    const sure = this.sure.id === id && t < this.sure.until;
    this.sure = { id: '', until: 0 };
    if (id === 'level') this.level = ORDER[(ORDER.indexOf(this.level) + 1) % ORDER.length]!;
    else if (id === 'stay') {
      this.patience = performance.now() + TIME.away * 1000;
      this.late = false;
      this.changed();
    } else if (id === 'skip') this.online?.skip();
    else if (!sure && !this.late && this.flow.going && !this.online?.ended && !this.online?.watching) {
      this.sure = { id, until: t + TIME.sure }; // 한창 두는 중이면 한 번 더 눌러야
      this.changed();
    } else if (id === 'again') this.again();
    else if (id === 'quit') {
      this.online?.leave();
      this.stop();
    }
  }

  // ── 규칙이 알려 주는 일 ──────────────────────────────

  fresh(m: Match): void {
    this.frozen = null;
    this.confetti.stop();
    if (this.online) this.room.side(this.flow.me === 1);
    this.stones?.fresh(m);
  }
  shot(s: Shot): void {
    this.sound.shoot(s.power);
  }
  event(e: RollEvent): void {
    this.stones.event(e);
    if (e.type === 'hit') this.sound.clack(Math.min(1, e.speed / speedOf(1)), this.ear(e.x, e.z));
  }
  /** 판 위의 자리가 플레이어에게는 옆으로 얼마나 떨어져 있는지 (미터): 소리가 들리는 쪽 */
  private ear(x: number, z: number): number {
    const { spin, scale } = this.grip.table;
    return (x * Math.cos(spin) + z * Math.sin(spin)) * scale;
  }
  falling(): boolean {
    return this.stones.falling;
  }

  changed(): void {
    const f = this.flow;
    if (!f) return;
    this.mine.length = 0;
    if (f.phase !== 'over') for (const s of f.match.stones) if (s.on && s.owner === f.me) this.mine.push({ id: s.id, x: 0, y: 0, z: 0 });
    const w = f.match.winner;
    const over = f.phase === 'over';
    const o = this.online;
    const watching = o?.watching === true;
    const team = o?.team === true;
    const glad = w === f.me || watching;
    if (over && !this.told) {
      if (w === 'draw') this.sound.draw();
      else if (glad) {
        this.sound.win();
        this.confetti.burst(this.grip.table.lifted);
      } else this.sound.lose();
    }
    this.told = over;
    if (f.mine && !this.text?.mine && this.state !== 'off') this.sound.myTurn();
    const { id } = this.sure;
    const mine = f.up(f.match);
    const near = f.me === 1 ? 1 : 0; // 내 앞에 있는 돌. 구경할 때는 검은 돌
    const left = [f.left[near]!, f.left[1 - near]!] as const;
    const names = !o ? ([tr('나', 'You'), tr('컴퓨터', 'Computer')] as const) : team ? (watching ? SIDES : ([tr('우리', 'Us'), tr('상대', 'Them')] as const)) : ([watching ? o.side(0)[0]! : tr('나', 'You'), o.side(1 - near)[0] ?? tr('친구', 'Friend')] as const);
    // 둘이 둘 때는 "친구", 여럿이면 이름으로 부른다. call은 한국어의 토씨까지
    const byName = team || watching;
    const who = (s: Seat): string => (byName ? short(o!.name(s.id)) : tr('친구', 'Your friend'));
    const call = (s: Seat): string => who(s) + (byName ? tr('님이', '') : tr('가', ''));
    const gone = o?.absent;
    const away = !gone ? '' : gone.came ? tr(`${call(gone)} 잠시 나갔어요`, `${who(gone)} left for a moment`) : tr(`${call(gone)} 오고 있어요`, `${who(gone)} is on the way`);
    // 여럿이거나 구경할 때는 누구 차례인지 이름과 편을 함께
    const up = o && !o.ended && !mine && byName ? { name: o.name(o.who(f.match)), tag: !team ? '' : watching ? SIDES[f.match.turn as 0 | 1] : f.match.turn === f.me ? tr('우리 편', 'Us') : tr('상대 편', 'Them'), ours: f.match.turn === f.me } : null;
    const quit = { id: 'quit', label: tr('나가기', 'Exit') };
    const skip = { id: 'skip', label: tr('빼고 하기', 'Skip them') };
    const spare = o?.spare === true;
    let card: Card | null = null;
    if (o?.ended) card = { title: END[o.ended], named: false, line: '', glad: false, yes: null, no: o.ended === 'replaced' ? quit : { id: 'quit', label: tr('대기실로', 'To lobby') } };
    else if (over) {
      const { me, others } = o ? o.again : { me: false, others: [] };
      const [one] = others;
      const asked = others.length > 1 ? tr(`${others.length}명이 한 판 더 하재요`, `${others.length} players want a rematch`) : one ? tr(`${call(one)} 한 판 더 하재요`, `${who(one)} wants a rematch`) : '';
      const winner = w === 'draw' || w === null ? '' : team ? SIDES[w] : short(names[w]);
      card = {
        title: w === 'draw' ? tr('무승부!', 'Draw!') : watching ? tr(`${winner}${team ? '이' : '님이'} 이겼어요!`, `${winner} wins!`) : w === f.me ? tr('이겼어요!', 'You win!') : tr('졌어요', 'You lose'),
        named: watching && !team && w !== 'draw',
        line: away || asked || `${names[0]} ${left[0]} : ${left[1]} ${names[1]}`,
        glad: glad || w === 'draw',
        yes: watching ? null : !me ? { id: 'again', label: tr('다시 하기', 'Play again') } : this.late && spare ? skip : { id: '', label: tr('친구를 기다리는 중', 'Waiting') },
        no: quit,
      };
    } else if (this.late) card = { title: gone ? tr(`${call(gone)} 안 와요`, `${who(gone)} is away`) : tr('친구가 안 와요', 'Your friend is away'), named: !!gone && byName, line: tr('더 기다릴까요?', 'Keep waiting?'), glad: false, yes: { id: 'stay', label: tr('더 기다리기', 'Wait') }, no: spare ? skip : quit };
    const help = this.taught ? '' : this.held?.pull.aim.ready ? WHEN : HOW[this.using];
    this.text = {
      turn: o?.lost ? tr('연결 중', 'Connecting') : mine ? tr('내 차례', 'Your turn') : o ? tr('친구 차례', "Friend's turn") : f.phase === 'think' ? tr('생각 중', 'Thinking') : tr('컴퓨터 차례', "Computer's turn"),
      up: o?.lost ? null : up,
      mine: f.mine,
      names,
      left,
      white: f.me === 1,
      all: this.map.starts[0]!.length,
      card,
      duo: !!o,
      level: tr(`난이도 ${LEVELS[this.level].name}`, `Level: ${LEVELS[this.level].name}`),
      again: id === 'again' ? tr('정말 다시?', 'Restart?') : tr('처음부터', 'Restart'),
      quit: id === 'quit' ? tr('나갈까요?', 'Exit?') : tr('나가기', 'Exit'),
      tip: o?.lost ? tr('연결이 끊겨 다시 잇는 중이에요', 'Connection lost, reconnecting') : o?.gone ? tr(`${short(o.gone)}님이 나갔어요`, `${short(o.gone)} left`) : away || (watching ? tr('구경하는 중이에요', 'Watching') : help),
      tipNamed: !o?.lost && (!!o?.gone || (away !== '' && byName)),
    };
    this.onText(this.text);
  }

  // ── 꼬집기 ──────────────────────────────────────

  private pickFor(p: Pincher): Pick {
    const s = p.sample;
    if (!p.tracked) return NONE;
    const { reach: r, grip } = this;
    r.p.set(s.px, s.py, s.pz);
    r.o.set(s.ox, s.oy, s.oz);
    r.d.set(s.dx, s.dy, s.dz);
    r.aims = s.aims && s.kind !== 'mouse';
    // 판을 키우면 커진 돌의 둘레만큼 더 멀리에서도 닿는다. 줄여도 손끝이 닿는 거리는 그대로
    const { scale } = grip.table;
    r.near = s.kind !== 'mouse' ? PICK.stoneNear + STONE.r * Math.max(0, scale - 1) : this.screen.touch ? 0.045 : 0.03;
    const xr = this.state === 'xr';
    // 남의 차례에는 집을 돌이 없다: 돌 곁의 테두리도 잡힌다
    const stones = xr && !this.flow.mine ? NO_STONES : this.mine;
    for (const m of stones) this.stoneAt(m.id, m);
    const rim = xr && !this.held ? { touches: (on: boolean) => grip.touches(s, on), reaches: (on: boolean) => grip.reaches(s, on) } : null;
    return pick(r, { stones, r: STONE.r * scale, plates: this.signs.plates, over: xr && this.above(p, 0.05, 0.05), rim }, this.hover[p.hand]!);
  }

  /** 돌의 가운데 (방) */
  private stoneAt<T extends { x: number; y: number; z: number }>(id: number, out: T): T {
    const { x, z } = this.flow.match.stones[id]!;
    const v = this.grip.table.toRoom(this.v.set(x, BOARD.thick + STONE.half, z));
    out.x = v.x;
    out.y = v.y;
    out.z = v.z;
    return out;
  }

  /** 손끝이 판 위에 있는지. 길이는 방의 미터: 옆으로 wide만큼 벗어나도, 바닥에서 아래로 low까지, 윗면에서 위로 PICK.over까지 */
  private above(p: Pincher, wide: number, low: number): boolean {
    const { table } = this.grip;
    const { px, py, pz } = p.sample;
    const v = table.toField(this.v.set(px, py, pz)).multiplyScalar(table.scale);
    const { w, d } = this.half;
    return Math.abs(v.x) < w * table.scale + wide && Math.abs(v.z) < d * table.scale + wide && v.y > -low && v.y < BOARD.thick * table.scale + PICK.over;
  }

  /**
   * 당긴 길이를 재는 손의 자리: 판에서 보아 (가로, 앞뒤), 그러나 길이는 방의 미터 그대로.
   * 세기는 판 위의 길이가 아니라 손이 움직인 길이로 정한다: 판을 줄이거나 키워도 같은 손놀림이 같은 세기이고, 떨림도 똑같이 탄다.
   */
  private pulled(p: Pincher): THREE.Vector3 {
    const { table } = this.grip;
    const v = this.v.set(p.sample.mx, p.sample.my, p.sample.mz).sub(table.centre).applyAxisAngle(UP, -table.yaw);
    // 기울인 판은 비탈을 따라 당겨도, 곧장 몸 쪽으로 당겨도 손이 움직인 길이 그대로
    v.z -= v.y * table.slope;
    return v.setY(0).applyAxisAngle(UP, -table.spin);
  }

  grabs(p: Pincher): boolean {
    return this.flow.mine && !this.paused && this.pickFor(p).what === 'stone';
  }

  start(p: Pincher, t: number): void {
    if (this.paused || !this.placed) return;
    this.use(p.kind);
    if (!this.grip.press(p.hand, t) || this.held) return;
    const i = p.hand;
    let at = this.pickFor(p);
    const was = this.lastPick[i]!;
    // 꼬집느라 돌에서 살짝 벗어난 손이 테두리를 잡지 않게, 방금까지 고르던 돌이 테두리보다 먼저
    const slipped = at.what === 'none' || (at.what === 'rim' && was.pick.what === 'stone');
    if (slipped && t - was.t <= PICK.memory) at = was.pick;
    if (at.what === 'stone') {
      if (!this.flow.mine) return;
      this.grip.hands.freeze(); // 판이 제자리로 돌아가던 중이면 바로 닿게: 당기는 동안에는 안 움직인다
      const m = this.pulled(p);
      this.held = { hand: i, stone: at.id, pull: new Pull(p.kind, t, m.x, m.z), needle: new Needle(t, Math.random()), notch: 0 };
      this.frozen = null;
      this.stones.lifted = at.id;
      this.sound.grab();
      p.pulse(HAPTIC.grab);
    } else if (at.what === 'button') {
      p.pulse(HAPTIC.button);
      this.press(at.id);
    } else if (at.what === 'rim') this.grip.hold(p, t);
  }

  end(p: Pincher, t: number, done: boolean): void {
    this.grip.release(p.hand, t, done && p.tracked);
    const h = this.held;
    if (!h || h.hand !== p.hand) return;
    if (!done || !p.tracked) {
      this.cancel(!done);
      return;
    }
    const m = this.pulled(p);
    h.needle.move(t, h.pull.move(t, m.x, m.z).power);
    const a = h.pull.release(t);
    if (!a) {
      this.cancel(false);
      return;
    }
    this.held = null;
    this.stones.lifted = -1;
    // 바늘도 손을 읽은 바로 그 순간의 것으로
    const at = h.needle.at(h.pull.moment(t));
    const { x, z } = this.flow.match.stones[h.stone]!;
    this.taught = true;
    if (!this.flow.play({ stone: h.stone, ...bend(a, at) })) {
      this.online?.aim(null);
      return;
    }
    this.frozen = { t, x, z, dx: a.dx, dz: a.dz, at };
    this.counts.shot++;
    const exact = stray(at) === 0;
    if (exact) this.sound.exact();
    p.pulse(exact ? HAPTIC.exact : HAPTIC.shoot);
  }

  squeeze(p: Pincher, on: boolean): void {
    if (on && (this.paused || !this.placed || this.held)) return;
    this.grip.squeeze(p, on, this.now());
  }

  drop(p: Pincher): void {
    this.grip.drop(p.hand);
    if (this.held?.hand === p.hand) this.cancel(true);
    this.hover[p.hand] = NONE;
  }

  private cancel(lost: boolean): void {
    if (!this.held) return;
    const p = this.list.find((x) => x.hand === this.held!.hand);
    this.held = null;
    this.stones.lifted = -1;
    if (!this.taught) this.changed(); // 도움말
    this.online?.aim(null);
    this.counts.cancel++;
    if (lost) this.counts.lost++;
    this.sound.cancel();
    p?.pulse(HAPTIC.cancel);
  }

  private dropAll(): void {
    this.cancel(true);
    this.grip.dropAll();
    for (const i of [0, 1]) {
      this.hover[i] = NONE;
      this.lastPick[i]!.t = -9;
    }
  }

  private use(kind: InputKind): void {
    if (kind === this.using) return;
    this.using = kind;
    this.changed();
  }

  get list(): readonly Pincher[] {
    return this.state === 'xr' ? this.xr.pinchers : this.state === 'screen' ? this.one : [];
  }
  private get one(): readonly Pincher[] {
    return (this.oneList ??= [this.screen.pincher]);
  }
  private oneList: Pincher[] | null = null;

  // ── 한 장면 ──────────────────────────────────────

  private readonly loop = (_time: number, frame?: XRFrame): void => {
    // 헤드셋 안에서는 헤드셋이 부르는 장면만
    if (this.state === 'xr' && !frame) return;
    const t = this.now();
    const dt = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    this.frame(t, this.paused ? 0 : dt, frame);
    this.renderer.render(this.scene, this.camera);
  };

  private frame(t: number, dt: number, frame?: XRFrame): void {
    if (this.state === 'xr' && frame) this.readHead(frame);
    const { table } = this.grip;
    this.root.visible = this.desk.visible = this.under.visible = this.placed;
    this.signs.group.visible = this.placed && this.state === 'xr';
    if (!this.placed) return;
    if (!this.paused) {
      if (this.state === 'xr' && frame) this.xr.poll(frame, t);
      for (const p of this.list) this.grip.move(p);
      if (this.state === 'xr') this.grip.tick(dt, this.head, this.stick);
      for (const p of this.list) this.handFrame(p, t);
    }
    this.settle();
    if (this.state === 'xr') this.signs.lay(table, this.head);
    this.flow.update(dt);
    const since = this.awaited;
    const late = since !== null && performance.now() > Math.max(since + TIME.away * 1000, this.patience);
    if (late !== this.late) {
      this.late = late;
      this.changed();
    }
    if (this.sure.id && t > this.sure.until) {
      this.sure = { id: '', until: 0 };
      this.changed();
    }
    this.stones.update(dt, this.flow);
    this.sound.slide(this.paused ? 0 : Math.min(1, this.stones.fastest / speedOf(1)), this.ear(this.stones.where.x, this.stones.where.z));
    this.confetti.update(dt);
    this.drawAim(t);
    if (this.state !== 'xr') return;
    this.signs.update(dt, this.text, this.hover.map((h) => (h.what === 'button' ? h.id : '')).find((x) => x) ?? '');
    if (!this.paused) this.hands.update(dt, this.xr.pinchers);
    this.grip.show(
      dt,
      this.xr.pinchers,
      (hand) => (this.hover[hand]!.what === 'rim' ? 'rim' : this.hover[hand]!.what === 'none' ? '' : 'other'),
      () => this.held !== null,
      !this.paused,
    );
  }

  /** 스틱: 돌을 쥐고 있는 동안과 방아쇠를 누른 손은 안 된다 */
  private readonly stick = (hand: number): { x: number; y: number } | null => {
    const p = this.xr.pinchers[hand as 0 | 1];
    const axes = p.pad?.axes;
    if (!axes || this.held || p.pinching || !p.tracked) return null;
    return { x: axes[2] ?? 0, y: axes[3] ?? 0 };
  };

  /** 화면의 것들을 판의 자리로 */
  private settle(): void {
    const { root, desk, under, shade, grip } = this;
    const { table } = grip;
    grip.apply(root);
    desk.position.set(table.centre.x, table.bar.y, table.centre.z);
    desk.rotation.set(0, table.heading, 0);
    desk.scale.setScalar(table.scale);
    this.confetti.fit(table.size);
    // 기울인 판의 그늘은 앞뒤로 짧아지고, 판이 책상에서 뜬 만큼 옅어진다
    under.position.copy(desk.position);
    under.rotation.set(0, table.yaw, 0);
    under.scale.set(table.scale, table.scale, table.scale * Math.cos(table.tilt));
    shade.rotation.set(0, table.spin, 0);
    shade.material.uniforms['uDark']!.value = SHADE * (1 - 0.55 * Math.sin(table.tilt)); // 임시값
  }

  /** 꼭 기다려야 하는 사람이 자리를 비운 때. 여럿일 때는 그 사람 차례가 와야 묻는다 */
  private get awaited(): number | null {
    const o = this.online;
    if (!o?.absent || o.watching || (o.team && this.flow.phase !== 'over' && o.absent.id !== o.table!.up)) return null;
    return o.awayAt;
  }

  private handFrame(p: Pincher, t: number): void {
    const i = p.hand;
    const h = this.held;
    if (h?.hand === i) {
      if (p.tracked) {
        const m = this.pulled(p);
        const a = h.pull.move(t, m.x, m.z);
        h.needle.move(t, a.power);
        // 10%마다 딸깍
        const n = a.ready ? 1 + Math.floor(a.power * 10) : 0;
        if (n > h.notch) {
          this.sound.notch(a.power);
          p.pulse(HAPTIC.notch);
        }
        const first = n > 0 !== h.notch > 0;
        h.notch = n;
        if (first && !this.taught) this.changed(); // 도움말
        this.online?.aim({ stone: h.stone, dx: a.dx, dz: a.dz, power: a.power, ready: a.ready });
      } else if (h.pull.unseen(t)) this.cancel(true);
      else h.needle.move(t, h.pull.aim.power);
      // 돌이 사라졌거나 판이 새로 시작되면 놓는다
      if (this.held && !this.flow.mine) this.cancel(false);
    }
    const was = this.hover[i]!;
    const now = p.pinching || this.grip.busy(i) ? NONE : this.pickFor(p);
    this.hover[i] = now;
    if (now.what !== 'none') {
      const l = this.lastPick[i]!;
      l.pick = now;
      l.t = t;
      if (!same(was, now) && (now.what !== 'stone' || this.flow.mine)) p.pulse(HAPTIC.hover);
    }
    if (this.state === 'xr') this.mark(p, now);
  }

  /** 조준선과 손끝 점 */
  private mark(p: Pincher, at: Pick): void {
    const s = p.sample;
    const busy = p.pinching || this.grip.busy(p.hand);
    const hot = at.what !== 'none' && (at.what !== 'stone' || this.flow.mine);
    const zone = this.above(p, 0.08, 0.03);
    let to: THREE.Vector3 | null = null;
    if (!busy && hot && s.aims && !this.touching(p, at)) {
      to = this.hit[p.hand as 0 | 1];
      if (at.what === 'stone') this.stoneAt(at.id, to);
      else if (at.what === 'rim') to.copy(this.grip.spot(p).at);
      else if (at.what === 'button') to.copy(this.signs.plates.find((x) => x.id === at.id)?.center ?? to);
      // 고른 것 가까이, 광선 위의 점
      const k = Math.max(0.05, (to.x - s.ox) * s.dx + (to.y - s.oy) * s.dy + (to.z - s.oz) * s.dz);
      to.set(s.ox + s.dx * k, s.oy + s.dy * k, s.oz + s.dz * k);
    }
    this.hands.mark(p, to, !busy && (zone || hot), hot);
  }
  /** 광선이 아니라 손끝으로 고른 것인지. pickFor 바로 다음에만 */
  private touching(p: Pincher, at: Pick): boolean {
    const { reach: r } = this;
    if (at.what === 'rim') return this.grip.spot(p).far === 0;
    if (at.what === 'stone') return r.p.distanceTo(this.stoneAt(at.id, this.v)) < r.near * 1.3;
    const plate = at.what === 'button' ? this.signs.plates.find((x) => x.id === at.id) : null;
    return !!plate && r.p.distanceTo(plate.center) < plate.w + PICK.buttonNear;
  }

  private drawAim(t: number): void {
    const { aim, dial, flow, held } = this;
    const { size } = this.grip.table;
    aim.begin(size);
    dial.begin(size);
    /** 방에서 len 미터 당긴 고무줄의 판 위 길이: 끝이 손끝에 오고, 돌 밖으로 나온 길이는 어느 크기에서나 같다 */
    const band = (len: number): number => (len + STONE.r * (size - 1)) / size;
    if (held) {
      const s = flow.match.stones[held.stone]!;
      const a = held.pull.aim;
      if (a.len > 0.006) aim.pull(s.x, s.z, a.dx, a.dz, band(a.len), a.power, a.ready, t, dial.clear);
      else aim.glow(s.x, s.z, true, 0);
      if (a.ready) dial.gauge(s.x, s.z, a.dx, a.dz, held.needle.at(t));
    } else if (flow.phase === 'show' && flow.plan) {
      const { plan: p, drawn } = flow;
      const s = flow.match.stones[p.stone]!;
      aim.pull(s.x, s.z, p.dx, p.dz, band((0.022 + 0.108 * p.power) * drawn), p.power * drawn, drawn > 0.1, t);
    } else if (flow.phase === 'think' && this.online && this.online.line.stone >= 0) {
      const { line } = this.online;
      const s = flow.match.stones[line.stone]!;
      aim.pull(s.x, s.z, line.dx, line.dz, band(0.022 + 0.108 * line.power), line.power, line.ready, t);
    } else if (flow.mine && !this.paused) {
      const beat = 0.5 + 0.5 * Math.sin(t * 3.2);
      const hot = this.hover.map((h) => (h.what === 'stone' ? h.id : -1));
      for (const { id } of this.mine) {
        const s = flow.match.stones[id]!;
        aim.glow(s.x, s.z, hot.includes(id), beat);
      }
    }
    const f = this.frozen;
    if (f && t - f.t < NEEDLE.stay) dial.gauge(f.x, f.z, f.dx, f.dz, f.at, (t - f.t) / NEEDLE.stay);
    aim.end();
    dial.end();
  }

  private readHead(frame: XRFrame): void {
    const ref = this.renderer.xr.getReferenceSpace();
    const pose = ref && frame.getViewerPose(ref);
    if (!pose) return;
    const m = pose.transform.matrix;
    this.head.set(m[12]!, m[13]!, m[14]!);
    this.gaze.set(-m[8]!, 0, -m[10]!);
    if (this.placed || ++this.headFrames < 12) return; // 처음 몇 장면은 머리 자리가 튄다
    this.grip.place(this.head, this.gaze.x, this.gaze.z);
    this.placed = true;
  }

  // ── 보통 화면의 카메라 ──────────────────────────────

  look(dx: number, dy: number): void {
    this.yaw = Math.max(-0.8, Math.min(0.8, this.yaw - dx * 0.005));
    this.pitch = Math.max(-0.45, Math.min(0.42, this.pitch + dy * 0.004));
    this.seat();
  }
  zoom(k: number): void {
    this.near = Math.max(0.62, Math.min(1.45, this.near / k));
    this.seat();
  }

  private resize(): void {
    if (this.state !== 'screen') return;
    const [w, h] = [innerWidth, innerHeight];
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.room.arrange(w / h < 0.8);
    // 판 전체와, 당길 자리와 옆 끝 돌의 바늘까지 화면에 들어오는 가장 가까운 거리
    const [keepX, keepZ] = [this.half.w + 0.04, this.half.d];
    const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => new THREE.Vector3(x! * keepX, BOARD.thick, z! * keepZ + (z! > 0 ? 0.1 : -0.03)));
    let [lo, hi] = [0.4, 6];
    const [y0, y1] = [this.yaw, this.pitch];
    this.yaw = this.pitch = 0;
    for (let i = 0; i < 18; i++) {
      this.base = (lo + hi) / 2;
      this.seat(1);
      this.camera.updateMatrixWorld();
      const top = 1 - (2 * (h <= 480 ? 58 : 118)) / h; // 위쪽은 글이 놓이는 자리 (낮은 화면에서는 점수가 왼쪽 아래로 간다)
      const ok = pts.every((p) => {
        this.v.copy(p).project(this.camera);
        return Math.abs(this.v.x) < 0.985 && this.v.y > -0.94 && this.v.y < top;
      });
      if (ok) hi = this.base;
      else lo = this.base;
    }
    this.base = hi;
    this.yaw = y0;
    this.pitch = y1;
    this.seat();
  }

  private seat(near = this.near): void {
    const tall = this.camera.aspect < 0.8;
    const pitch = (tall ? 1.1 : 0.92) + this.pitch;
    const d = this.base * near;
    const c = Math.cos(pitch) * d;
    this.camera.position.set(Math.sin(this.yaw) * c, 0.03 + Math.sin(pitch) * d, Math.cos(this.yaw) * c + 0.02);
    this.camera.lookAt(0, 0.03, tall ? 0.01 : -0.005);
  }
}
