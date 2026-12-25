// 놀이 전체를 잇는 곳: 손짓 → 규칙 → 화면과 소리. 혼합현실(책상 위 판)과 보통 화면(PC, 전화)을 함께 다룬다.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sound } from './audio/sound.ts';
import { Computer, Flow, type FlowSink } from './flow.ts';
import { END, type Online, type Seat } from './online.ts';
import { NONE, pick, same, type Pick, type Reach, type Scene as PickScene } from './input/pick.ts';
import { Needle, bend, stray } from './input/needle.ts';
import type { Pincher } from './input/pincher.ts';
import { Pull } from './input/pull.ts';
import { ScreenInput, type ScreenSink } from './input/screen-source.ts';
import { Table } from './input/table.ts';
import { XrInput } from './input/xr-source.ts';
import { GAUGE, HAPTIC, NEEDLE, PICK, TIME, type InputKind } from './numbers.ts';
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
export const SIDES = ['검은 돌', '흰 돌'] as const;
/** 글 속의 긴 이름은 줄여서 한 줄에 */
const short = (name: string): string => ([...name].length > 7 ? `${[...name].slice(0, 6).join('')}…` : name);
const ORDER: readonly Level[] = ['easy', 'normal', 'hard'];
const HOW: Record<InputKind, string> = {
  hand: '돌을 꼬집어 뒤로 당겼다 놓아요',
  controller: '방아쇠로 돌을 당겼다 놓아요',
  mouse: '내 돌을 뒤로 당겼다 놓아요',
};
/** 처음 당기는 동안의 도움말 */
const WHEN = '바늘이 가운데일 때 놓아요';

export class Game implements ScreenSink, FlowSink {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.02, 20);
  /** 판과 돌과 표지판. 가운데의 바닥이 책상에 닿는다 */
  readonly root = new THREE.Group();
  readonly table = new Table();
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
  readonly counts = { shot: 0, cancel: 0, lost: 0, moved: 0 };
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
  private readonly box: NonNullable<PickScene['box']>;
  private readonly mine: { id: number; x: number; z: number }[] = [];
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
    this.box = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, w: (b.x1 - b.x0) / 2, d: (b.z1 - b.z0) / 2, h: BOARD.thick };
    this.stones = new StonesView(this.map, { land: (k, x) => this.sound.thud(k, x) });
    this.signs = new Signs(this.map);
    const [black, white] = this.stones.looks;
    this.room = new Room(black, white);
    const shade = boxShade(this.box.w * 2, this.box.d * 2, 0.055, 0.8);
    shade.position.y = 0.0008;
    this.root.add(shade, new BoardView(this.map).group, this.stones.group, this.aim.mesh, this.dial.mesh, this.confetti.mesh, this.signs.group, this.room.group);
    this.scene.add(this.root, this.hands.group);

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
    this.table.x = this.table.y = this.table.z = this.table.yaw = 0;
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
    this.signs.group.visible = xr;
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
    if (e.type === 'hit') this.sound.clack(Math.min(1, e.speed / speedOf(1)), e.x);
  }
  falling(): boolean {
    return this.stones.falling;
  }

  changed(): void {
    const f = this.flow;
    if (!f) return;
    this.mine.length = 0;
    if (f.phase !== 'over') for (const s of f.match.stones) if (s.on && s.owner === f.me) this.mine.push(s);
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
        this.confetti.burst();
      } else this.sound.lose();
    }
    this.told = over;
    if (f.mine && !this.text?.mine && this.state !== 'off') this.sound.myTurn();
    const { id } = this.sure;
    const mine = f.up(f.match);
    const near = f.me === 1 ? 1 : 0; // 내 앞에 있는 돌. 구경할 때는 검은 돌
    const left = [f.left[near]!, f.left[1 - near]!] as const;
    const names = !o ? (['나', '컴퓨터'] as const) : team ? (watching ? SIDES : (['우리', '상대'] as const)) : ([watching ? o.side(0)[0]! : '나', o.side(1 - near)[0] ?? '친구'] as const);
    // 둘이 둘 때는 "친구", 여럿이면 이름으로 부른다
    const call = (s: Seat): string => (team || watching ? `${short(o!.name(s.id))}님이` : '친구가');
    const away = o?.absent ? `${call(o.absent)} ${o.absent.came ? '잠시 나갔어요' : '오고 있어요'}` : '';
    // 여럿이거나 구경할 때는 누구 차례인지 이름과 편을 함께
    const up = o && !o.ended && !mine && (team || watching) ? { name: o.name(o.who(f.match)), tag: !team ? '' : watching ? SIDES[f.match.turn as 0 | 1] : f.match.turn === f.me ? '우리 편' : '상대 편', ours: f.match.turn === f.me } : null;
    const quit = { id: 'quit', label: '나가기' };
    const spare = o?.spare === true;
    let card: Card | null = null;
    if (o?.ended) card = { title: END[o.ended], line: '', glad: false, yes: null, no: o.ended === 'replaced' ? quit : { id: 'quit', label: '대기실로' } };
    else if (over) {
      const { me, others } = o ? o.again : { me: false, others: [] };
      const asked = others.length > 1 ? `${others.length}명이` : others[0] ? call(others[0]) : '';
      card = {
        title: w === 'draw' ? '무승부!' : watching ? `${team ? `${SIDES[w as 0 | 1]}이` : `${short(names[w as 0 | 1])}님이`} 이겼어요!` : w === f.me ? '이겼어요!' : '졌어요',
        line: away || (asked ? `${asked} 한 판 더 하재요` : `${names[0]} ${left[0]} : ${left[1]} ${names[1]}`),
        glad: glad || w === 'draw',
        yes: watching ? null : !me ? { id: 'again', label: '다시 하기' } : this.late && spare ? { id: 'skip', label: '빼고 하기' } : { id: '', label: '친구를 기다리는 중' },
        no: quit,
      };
    } else if (this.late) card = { title: `${o?.absent ? call(o.absent) : '친구가'} 안 와요`, line: '더 기다릴까요?', glad: false, yes: { id: 'stay', label: '더 기다리기' }, no: spare ? { id: 'skip', label: '빼고 하기' } : quit };
    const help = this.taught ? '' : this.held?.pull.aim.ready ? WHEN : HOW[this.using];
    this.text = {
      turn: o?.lost ? '연결 중' : mine ? '내 차례' : o ? '친구 차례' : f.phase === 'think' ? '생각 중' : '컴퓨터 차례',
      up: o?.lost ? null : up,
      mine: f.mine,
      names,
      left,
      white: f.me === 1,
      all: this.map.starts[0]!.length,
      card,
      duo: !!o,
      level: `난이도 ${LEVELS[this.level].name}`,
      again: id === 'again' ? '정말 다시?' : '처음부터',
      quit: id === 'quit' ? '나갈까요?' : '나가기',
      tip: o?.lost ? '연결이 끊겨 다시 잇는 중이에요' : o?.gone ? `${short(o.gone)}님이 나갔어요` : away || (watching ? '구경하는 중이에요' : help),
    };
    this.onText(this.text);
  }

  // ── 꼬집기 ──────────────────────────────────────

  private pickFor(p: Pincher): Pick {
    const s = p.sample;
    if (!p.tracked) return NONE;
    const { reach: r, table } = this;
    table.toLocal(r.p.set(s.px, s.py, s.pz));
    table.toLocal(r.o.set(s.ox, s.oy, s.oz));
    table.turnLocal(r.d.set(s.dx, s.dy, s.dz));
    r.aims = s.aims && s.kind !== 'mouse';
    r.near = s.kind !== 'mouse' ? PICK.stoneNear : this.screen.touch ? 0.045 : 0.03;
    const xr = this.state === 'xr';
    return pick(r, { stones: this.mine, stoneY: BOARD.thick + STONE.half, plates: this.signs.plates, grip: this.signs.handle, box: xr ? this.box : null }, this.hover[p.hand]!, STONE.r);
  }

  grabs(p: Pincher): boolean {
    return this.flow.mine && !this.paused && this.pickFor(p).what === 'stone';
  }

  start(p: Pincher, t: number): void {
    if (this.paused || !this.placed) return;
    this.use(p.kind);
    if (this.held) return;
    const i = p.hand;
    let at = this.pickFor(p);
    const was = this.lastPick[i]!;
    if (at.what === 'none' && t - was.t <= PICK.memory) at = was.pick;
    // 한 손이 판을 잡고 있으면, 다른 손은 어디를 꼬집어도 함께 잡는다 (돌리기)
    if (this.table.held) at = { what: 'grip' };
    if (at.what === 'stone') {
      if (!this.flow.mine) return;
      const m = this.table.toLocal(this.v.set(p.sample.mx, p.sample.my, p.sample.mz));
      this.held = { hand: i, stone: at.id, pull: new Pull(p.kind, t, m.x, m.z), needle: new Needle(t, Math.random()), notch: 0 };
      this.frozen = null;
      this.stones.lifted = at.id;
      this.sound.grab();
      p.pulse(HAPTIC.grab);
    } else if (at.what === 'button') {
      p.pulse(HAPTIC.button);
      this.press(at.id);
    } else if (at.what === 'grip' || at.what === 'rim') this.lift(p);
  }

  end(p: Pincher, t: number, done: boolean): void {
    if (this.table.holding(p.hand)) this.putDown(p.hand);
    const h = this.held;
    if (!h || h.hand !== p.hand) return;
    if (!done || !p.tracked) {
      this.cancel(!done);
      return;
    }
    const m = this.table.toLocal(this.v.set(p.sample.mx, p.sample.my, p.sample.mz));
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
    if (!on) {
      if (this.table.holding(p.hand)) this.putDown(p.hand);
      return;
    }
    if (this.paused || !this.placed || this.held || p.pinching || !p.tracked) return;
    // 판 가까이에서 쥐었을 때만: 저도 모르게 쥐고 있을 때가 많다
    const v = this.table.toLocal(this.v.set(p.sample.px, p.sample.py, p.sample.pz));
    const away = Math.hypot(Math.max(0, Math.abs(v.x) - this.box.w), Math.max(0, Math.abs(v.z) - this.box.d), Math.max(0, Math.abs(v.y) - 0.1));
    if (this.table.held || away < 0.12) this.lift(p);
  }

  drop(p: Pincher): void {
    if (this.table.holding(p.hand)) this.putDown(p.hand);
    if (this.held?.hand === p.hand) this.cancel(true);
    this.hover[p.hand] = NONE;
  }

  private lift(p: Pincher): void {
    this.table.grab(p.hand, p.sample.mx, p.sample.my, p.sample.mz);
    this.sound.move(true);
    p.pulse(HAPTIC.grab);
  }
  private putDown(hand: number): void {
    this.table.letGo(hand);
    this.counts.moved++;
    this.sound.move(false);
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
    for (const i of [0, 1]) {
      if (this.table.holding(i)) this.putDown(i);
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
    this.root.visible = this.placed;
    if (!this.placed) return;
    if (!this.paused) {
      if (this.state === 'xr' && frame) this.xr.poll(frame, t);
      for (const p of this.list) this.handFrame(p, t);
    }
    this.table.apply(this.root);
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
    this.sound.slide(this.paused ? 0 : Math.min(1, this.stones.fastest / speedOf(1)), this.stones.where);
    this.confetti.update(dt);
    this.drawAim(t);
    if (this.state !== 'xr') return;
    const hot = this.hover.map((h) => (h.what === 'button' ? h.id : h.what === 'grip' || h.what === 'rim' ? 'grip' : '')).find((x) => x) ?? '';
    this.signs.update(dt, this.text, this.table.held ? 'grip' : hot);
    if (!this.paused) this.hands.update(dt, this.xr.pinchers);
  }

  /** 꼭 기다려야 하는 사람이 자리를 비운 때. 여럿일 때는 그 사람 차례가 와야 묻는다 */
  private get awaited(): number | null {
    const o = this.online;
    if (!o?.absent || o.watching || (o.team && this.flow.phase !== 'over' && o.absent.id !== o.table!.up)) return null;
    return o.awayAt;
  }

  private handFrame(p: Pincher, t: number): void {
    const i = p.hand;
    const s = p.sample;
    if (p.tracked) this.table.drag(i, s.mx, s.my, s.mz);
    const h = this.held;
    if (h?.hand === i) {
      if (p.tracked) {
        const m = this.table.toLocal(this.v.set(s.mx, s.my, s.mz));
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
    const now = p.pinching || this.table.holding(i) ? NONE : this.pickFor(p);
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
    const busy = p.pinching || this.table.holding(p.hand);
    const hot = at.what !== 'none' && (at.what !== 'stone' || this.flow.mine);
    const { reach: r } = this;
    this.table.toLocal(r.p.set(s.px, s.py, s.pz));
    const zone = Math.abs(r.p.x) < this.box.w + 0.08 && Math.abs(r.p.z) < this.box.d + 0.08 && r.p.y > -0.03 && r.p.y < BOARD.thick + PICK.over;
    let to: THREE.Vector3 | null = null;
    if (!busy && hot && s.aims && !this.touching(at)) {
      to = this.hit[p.hand as 0 | 1];
      const plate = at.what === 'grip' ? this.signs.handle : at.what === 'button' ? this.signs.plates.find((x) => x.id === at.id) : null;
      if (at.what === 'stone') {
        const m = this.flow.match.stones[at.id]!;
        to.set(m.x, BOARD.thick + STONE.half * 2, m.z);
      } else if (plate) to.copy(plate.center);
      this.table.toRoom(to);
      // 고른 것 가까이, 광선 위의 점
      const k = Math.max(0.05, (to.x - s.ox) * s.dx + (to.y - s.oy) * s.dy + (to.z - s.oz) * s.dz);
      to.set(s.ox + s.dx * k, s.oy + s.dy * k, s.oz + s.dz * k);
    }
    this.hands.mark(p, to, !busy && (zone || hot), hot);
  }
  private touching(at: Pick): boolean {
    const { p } = this.reach;
    if (at.what === 'rim') return true;
    if (at.what === 'stone') {
      const m = this.flow.match.stones[at.id]!;
      return Math.hypot(p.x - m.x, p.y - BOARD.thick - STONE.half, p.z - m.z) < PICK.stoneNear * 1.3;
    }
    const plate = at.what === 'grip' ? this.signs.handle : at.what === 'button' ? this.signs.plates.find((x) => x.id === at.id) : null;
    return !!plate && p.distanceTo(plate.center) < plate.w + PICK.buttonNear;
  }

  private drawAim(t: number): void {
    const { aim, dial, flow, held } = this;
    aim.begin();
    dial.begin();
    if (held) {
      const s = flow.match.stones[held.stone]!;
      const a = held.pull.aim;
      if (a.len > 0.006) aim.pull(s.x, s.z, a.dx, a.dz, a.len, a.power, a.ready, t, GAUGE.r + GAUGE.w / 2 + 0.004);
      else aim.glow(s.x, s.z, true, 0);
      if (a.ready) dial.gauge(s.x, s.z, a.dx, a.dz, held.needle.at(t));
    } else if (flow.phase === 'show' && flow.plan) {
      const { plan: p, drawn } = flow;
      const s = flow.match.stones[p.stone]!;
      aim.pull(s.x, s.z, p.dx, p.dz, (0.022 + 0.108 * p.power) * drawn, p.power * drawn, drawn > 0.1, t);
    } else if (flow.phase === 'think' && this.online && this.online.line.stone >= 0) {
      const { line } = this.online;
      const s = flow.match.stones[line.stone]!;
      aim.pull(s.x, s.z, line.dx, line.dz, 0.022 + 0.108 * line.power, line.power, line.ready, t);
    } else if (flow.mine && !this.paused) {
      const beat = 0.5 + 0.5 * Math.sin(t * 3.2);
      const hot = this.hover.map((h) => (h.what === 'stone' ? h.id : -1));
      for (const s of this.mine) aim.glow(s.x, s.z, hot.includes(s.id), beat);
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
    this.table.before(this.head, this.gaze.x, this.gaze.z);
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
    const [keepX, keepZ] = [this.box.w + 0.04, this.box.d];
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
