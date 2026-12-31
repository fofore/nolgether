// 놀이 전체를 잇는 곳: 손짓 → 규칙 → 화면과 소리. 혼합현실(책상 위 코트)과 보통 화면(PC, 전화)을 함께 다룬다.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EN, tr } from '../../shared/lang.js';
import { TableGrip, board } from '../../shared/table/index.ts';
import { Sound, type At } from './audio/sound.ts';
import { Flow, type FlowSink } from './flow.ts';
import { Paddle, swing, type Meet } from './input/paddles.ts';
import { NONE, pick, same, type Pick, type Reach } from './input/pick.ts';
import type { Pincher, PinchSink } from './input/pincher.ts';
import { ScreenInput } from './input/screen-source.ts';
import type { Disc, StrokeSink } from './input/strokes.ts';
import { XrInput } from './input/xr-source.ts';
import { FINGER, HAND, HAPTIC, PICK, PLACE, PUNCH, TIME, type InputKind } from './numbers.ts';
import type { Online } from './online/online.ts';
import type { Hands } from './online/turn.ts';
import { me } from './saved.ts';
import { BALL, COURT, Cpu, LEVELS, REST, SPIN, ballAt, makeRng, ready, seems, speedAt, type Event, type Hit, type Level, type Touch, type Vec } from './sim/index.js';
import { BalloonView } from './view/balloon.ts';
import { Confetti } from './view/confetti.ts';
import { CourtView, FRAME, HIGH, TOP } from './view/court.ts';
import { Fx } from './view/fx.ts';
import { Glove, MINT, VIOLET } from './view/glove.ts';
import { HandsView } from './view/hands-view.ts';
import { Quality } from './view/quality.ts';
import { Room } from './view/room.ts';
import { boxShade } from './view/shade.ts';
import { Signs, type Card, type SignText } from './view/signs.ts';

/** demo = 시작 화면의 그림: 컴퓨터끼리 */
export type GameState = 'off' | 'demo' | 'screen' | 'xr';
/** 방금까지 고르고 있던 것과 그때 */
interface Last {
  pick: Pick;
  t: number;
}
const ORDER: readonly Level[] = ['easy', 'normal', 'hard'];
const SPINS = [tr('오른쪽을 치면 왼쪽으로 휘어요', 'Hit its right side to curve left'), tr('위쪽을 치면 뚝 떨어져요', 'Hit its top to make it drop')] as const;
/** 처음 하는 사람에게 차례로: 띄우기, 넘기기, 내리치기, 옆을 쳐서 휘기, 위를 쳐서 뚝 떨어뜨리기. 해 본 것은 넘어간다 */
export const HOW: Record<InputKind, readonly [string, string, string, string, string]> = {
  mouse: [tr('풍선을 톡 누르면 떠올라요', 'Tap the balloon to pop it up'), tr('앞으로 밀면 넘어가요', 'Push it forward over the net'), tr('빛날 때 세게 밀면 내리쳐요', 'When it glows, push hard to smash'), tr('오른쪽을 밀면 왼쪽으로 휘어요', 'Push its right side to curve left'), tr('위쪽을 밀면 뚝 떨어져요', 'Push its top to make it drop')],
  hand: [tr('손으로 풍선을 쳐 보세요', 'Hit the balloon with your hand'), tr('앞으로 치면 넘어가요', 'Hit it forward over the net'), tr('빛날 때 세게 치면 내리쳐요', 'When it glows, hit hard to smash'), ...SPINS],
  controller: [tr('장갑으로 풍선을 쳐 보세요', 'Hit the balloon with your glove'), tr('앞으로 치면 넘어가요', 'Hit it forward over the net'), tr('빛날 때 세게 치면 내리쳐요', 'When it glows, hit hard to smash'), ...SPINS],
};
export const NAMES = [tr('나', 'You'), tr('컴퓨터', 'Computer')] as const;
const TURNS = [tr('컴퓨터 차례', 'Their turn'), tr('친구 차례', 'Their turn')] as const;
const POINTS = [tr('컴퓨터 1점', 'They score'), tr('친구 1점', 'They score')] as const;
/** 코트 곁의 표지에 들어갈 만큼 짧은 이름 */
const short = (name: string): string => ([...name].length > 6 && !(EN && /^[\u0020-\u024f]*$/.test(name)) ? `${[...name].slice(0, 5).join('')}…` : name);

const { abs, cos, exp, hypot, max, min, sin, tan } = Math;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export class Game implements PinchSink, StrokeSink, FlowSink {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.02, 20);
  /** 코트와 그 위의 모든 것 */
  readonly root = new THREE.Group();
  /** 두 손으로 코트를 옮기고 키우고 돌리기 (shared/table) */
  readonly grip: TableGrip;
  readonly sound = new Sound();
  readonly cpu = new Cpu(1, me.level, makeRng((Date.now() ^ (Math.random() * 2 ** 31)) >>> 0));
  /** 친구와 하는 방. 없으면 컴퓨터와 */
  readonly online: Online | null;
  /** 내가 하는 판 */
  readonly own: Flow;
  /** 시작 화면의 판 */
  private readonly show = new Flow([new Cpu(0, 'normal', makeRng(3)), new Cpu(1, 'normal', makeRng(8))], this);
  /** 지금 보이는 판 */
  flow: Flow;
  readonly court = new CourtView();
  readonly balloon = new BalloonView();
  readonly signs: Signs;
  readonly hands = new HandsView();
  readonly xr: XrInput;
  readonly screen: ScreenInput;
  /** 두 손: 왼쪽, 오른쪽 */
  readonly paddles = [new Paddle(0), new Paddle(1)] as const;
  /** 풍선이 얹힌 손 */
  palm: { hand: 0 | 1; i: number; n: Vec } | null = null;
  state: GameState = 'off';
  paused = false;
  /** 보통 화면의 글을 새로 쓸 때 */
  onText: (s: SignText) => void = () => {};
  onEnd: () => void = () => {};
  /** 시험할 때 보는 수 */
  readonly counts = { hits: 0, rests: 0, kicks: 0 };
  /** 지금 보이는 풍선의 자리 (코트) */
  readonly ball = new THREE.Vector3();

  private readonly canvas: HTMLCanvasElement;
  private readonly gloves = [[new Glove(MINT, 0, 1), new Glove(MINT, 1, 1)], [new Glove(VIOLET, 0, -1), new Glove(VIOLET, 1, -1)]] as const;
  /** VR 컨트롤러 자리의 장갑 */
  private readonly pads: readonly THREE.Mesh[];
  private readonly fx = new Fx();
  private readonly confetti = new Confetti();
  private readonly room = new Room();
  private readonly shade = boxShade(COURT.w * 2 + FRAME * 2, COURT.d * 2 + FRAME * 2, 0.05, 0.8);
  private readonly quality = new Quality();
  private readonly hover: Pick[] = [NONE, NONE];
  private readonly lastPick: readonly [Last, Last] = [{ pick: NONE, t: -9 }, { pick: NONE, t: -9 }];
  private readonly reach: Reach = { p: new THREE.Vector3(), o: new THREE.Vector3(), d: new THREE.Vector3(), aims: true };
  private readonly head = new THREE.Vector3(0, 1.2, 0);
  private readonly gaze = new THREE.Vector3(0, 0, -1);
  private readonly look = new THREE.Vector3(0, 0, -1);
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly fly = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly spot = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly ray = new THREE.Raycaster();
  private readonly nd = new THREE.Vector2();
  private readonly ear: At = { x: 0, y: 0, z: 0 };
  private readonly from: Vec = { x: 0, y: 0, z: 0 };
  private readonly next: Vec = { x: 0, y: 0, z: 0 };
  private readonly vel: Vec = { x: 0, y: 0, z: 0 };
  private readonly face: Vec = { x: 0, y: 0, z: -1 };
  private readonly met: Meet = { k: 2, i: 0, n: { x: 0, y: 1, z: 0 } };
  private readonly best: Meet = { k: 2, i: 0, n: { x: 0, y: 1, z: 0 } };
  private readonly circle: Disc = { x: 0, y: 0, r: 0 };
  session: XRSession | null = null;
  private placed = false;
  private headFrames = 0;
  private last = 0;
  private laid = -1;
  /** 멈췄다가 다시 갈 때 0에서 1로 */
  private thaw = 1;
  private using: InputKind = 'mouse';
  /** 해 본 것: HOW의 차례대로 */
  private readonly done = [false, false, false, false, false];
  private sure: { id: string; until: number } = { id: '', until: 0 };
  private text!: SignText;
  private textKey = 0;
  /** 바닥에 떨어진 뒤 지난 시간과, 그때의 빠르기 */
  private down = 0;
  private burst = false;
  private carded = false;
  /** 방금 세게 쳐서 멈춰 보이는 시간, 화면이 흔들린 뒤 지난 시간과 세기 */
  private stall = 0;
  private kickT = 9;
  private kickK = 0;
  /** 화면에서 풍선을 누른 쪽의 장갑 */
  private finger: 0 | 1 = 1;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private host: HTMLElement | null = null;
  private readonly seat = new THREE.Vector3();
  private readonly watch = new ResizeObserver(() => this.resize());

  constructor(canvas: HTMLCanvasElement, online: Online | null = null) {
    this.canvas = canvas;
    this.online = online;
    this.own = this.flow = new Flow([null, online ? null : this.cpu], this, online?.friend ?? null);
    if (online) {
      online.match = () => this.own.match;
      me.known.forEach((x, i) => (this.done[i] = x)); // 해 본 것은 친구 앞에서 다시 안 알려 준다
    }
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
    this.scene.add(sun, new THREE.HemisphereLight(0xfff6e8, 0x9a7250, 0.35));

    this.grip = new TableGrip({
      shape: board(COURT.w * 2 + FRAME * 2, COURT.d * 2 + FRAME * 2, HIGH),
      place: PLACE,
      // 코트가 기울면 풍선이 비스듬히 떨어진다: 기울이기는 뺀다
      tilt: [0, 0],
      // 풍선이 내 쪽에 있는 동안에는 코트를 잡을 수 없다
      yields: () => this.busy,
      sound: (what) => (what === 'notch' ? this.sound.notch() : what === 'home' ? this.sound.button() : this.sound.move(what === 'hold')),
      pulse: (hand, buzz) => this.xr.pinchers[hand as 0 | 1].pulse(buzz),
      save: (now) => (me.table = now),
    });
    // 판 잡기의 도움말에는 "들어서 기울기"가 있다: 여기서는 돌리기로 바꿔 보여 준다
    const { view } = this.grip;
    const tell = view.tell.bind(view);
    view.tell = (i, real, icon, word, held, at, head) => (icon === 'tilt' ? tell(i, real, 'turn', word && tr('함께 돌리기', 'Twist to turn'), held, at, head) : tell(i, real, icon, word, held, at, head));

    this.signs = new Signs(!!online);
    this.shade.position.y = 0.0008;
    this.pads = this.gloves[0].map((g) => {
      const m = new THREE.Mesh(g.mesh.geometry, g.mesh.material);
      m.matrixAutoUpdate = m.frustumCulled = m.visible = false;
      return m;
    });
    const { field, group } = this.court;
    field.add(this.balloon.group, this.fx.group, this.confetti.mesh, ...this.gloves.flat().map((g) => g.mesh));
    this.root.add(group, this.shade, this.room.group);
    this.scene.add(this.root, this.signs.group, this.hands.group, this.grip.view.group, ...this.pads);

    this.xr = new XrInput(this, this.now, this.head);
    this.screen = new ScreenInput(canvas, this, this.now);
    document.addEventListener('visibilitychange', () => {
      if (this.state === 'screen') this.setPaused(document.hidden);
    });
    addEventListener('resize', () => this.resize());
    this.own.begin();
  }

  /** 초. 손짓과 화면이 같은 시계를 쓴다 */
  readonly now = (): number => performance.now() / 1000;

  // ── 시작과 끝 ──────────────────────────────────────

  /** 시작 화면의 상자 안에서 컴퓨터끼리 치는 모습 */
  startDemo(host: HTMLElement): void {
    if (this.state !== 'off' && this.state !== 'demo') return;
    this.host = host;
    host.prepend(this.canvas);
    this.watch.observe(host);
    this.stand();
    this.show.match.phase === 'over' || !this.show.going ? this.switch(this.show, true) : this.switch(this.show, false);
    this.begin('demo');
    this.sound.prepare();
  }

  startScreen(): void {
    this.sound.unlock();
    this.sound.deep = false;
    this.unhost();
    this.stand();
    this.using = 'mouse';
    this.switch(this.own, this.own.over && !this.online);
    this.begin('screen');
    this.screen.attach();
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
      throw new Error('no place');
    }
    // 메타 단추로 정면을 다시 맞추면 코트도 다시 앞으로
    ref.addEventListener('reset', this.recentre);
    const rates = session.supportedFrameRates;
    if (rates && Array.from(rates).includes(72)) session.updateTargetFrameRate?.(72)?.catch(() => {});
    this.sound.deep = true;
    this.unhost();
    this.using = 'hand';
    this.switch(this.own, this.own.over && !this.online);
    this.begin('xr');
    this.grip.restore(me.table); // 지난번에 맞춰 둔 크기와 각도로
    this.recentre();
    this.xr.attach(session, ref);
    this.onVisibility();
  }

  stop(): void {
    if (this.session) void this.session.end().catch(() => {});
    else this.finish();
  }

  /** 보통 화면의 자리: 100%, 반듯하게 */
  private stand(): void {
    this.grip.put(0, 0, 0);
    this.placed = true;
  }
  private unhost(): void {
    this.host = null;
    this.watch.disconnect();
    if (this.canvas.parentNode !== document.body) document.body.prepend(this.canvas);
  }

  /** 보여 줄 판을 바꾼다. anew = 새 판으로 */
  private switch(flow: Flow, anew: boolean): void {
    this.flow = flow;
    if (anew) flow.begin();
    else this.fresh();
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
    for (const g of this.gloves[0]) g.mesh.visible = !xr;
    for (const p of this.pads) p.visible = false;
    this.paused = false;
    // 하던 판을 이어서 할 때는 서서히 움직인다
    this.thaw = this.flow.going ? 0 : 1;
    this.last = this.now();
    if (!xr) this.resize();
    this.renderer.compile(this.scene, this.camera);
    this.changed();
    this.renderer.setAnimationLoop(this.loop);
  }

  private readonly finish = (): void => {
    if (this.state === 'off') return;
    const was = this.state;
    this.dropAll();
    this.xr.detach();
    this.screen.detach();
    this.renderer.setAnimationLoop(null);
    this.sound.sleep(true);
    this.state = 'off';
    this.session = null;
    if (was !== 'demo') this.onEnd();
  };

  private readonly recentre = (): void => {
    this.dropAll();
    this.placed = false;
    this.headFrames = 0;
  };

  private readonly onVisibility = (): void => {
    if (this.session) this.setPaused(this.session.visibilityState !== 'visible');
  };

  private setPaused(on: boolean): void {
    if (on) {
      this.screen.stop();
      this.dropAll();
      this.hands.hide(); // 메타 메뉴의 손과 겹치지 않게
      this.thaw = 0;
    }
    if (on !== this.paused) this.sound.sleep(on);
    this.paused = on;
  }

  /** 쥐고 있던 것을 모두 놓는다. 손에 있던 풍선은 그 자리에서 다시 떨어진다 */
  private dropAll(): void {
    this.balloon.touch(null);
    if (this.flow.held) this.flow.letGo();
    this.palm = null;
    for (const p of this.paddles) p.forget();
    this.grip.dropAll();
    this.hover[0] = this.hover[1] = NONE;
    for (const l of this.lastPick) l.t = -9;
  }

  // ── 단추 ──────────────────────────────────────

  get level(): Level {
    return this.cpu.level;
  }
  set level(l: Level) {
    this.cpu.level = l;
    this.changed();
  }

  /** 방의 모습이 바뀌었다 (친구와) */
  sync(): void {
    const m = this.online?.sync();
    if (m) {
      this.own.match.held = null; // 지난 판의 풍선을 놓친 것이 새 판의 소식이 되지 않게
      this.dropAll();
      this.own.adopt(m);
    }
    this.changed();
  }

  /** 새 판 */
  again(): void {
    if (this.online) return this.online.link.again();
    this.dropAll();
    this.flow.begin();
  }

  press(id: string): void {
    this.sound.button();
    if (id === 'leave') id = 'quit';
    const t = this.now();
    const sure = this.sure.id === id && t < this.sure.until;
    this.sure = { id: '', until: 0 };
    if (id === 'level') this.level = ORDER[(ORDER.indexOf(this.level) + 1) % ORDER.length]!;
    else if (!sure && this.flow.going && !this.online?.link.ended) {
      this.sure = { id, until: t + TIME.sure }; // 한창 하는 중이면 한 번 더 눌러야
      this.changed();
    } else if (id === 'again') this.again();
    else if (this.online && !this.online.link.ended) {
      this.online.link.leave(); // 자리가 빠지면 대기실로 (main.ts)
      this.changed();
    } else if (id === 'quit') this.stop();
  }

  // ── 규칙이 알려 주는 일 ──────────────────────────────

  fresh(): void {
    const m = this.flow.match;
    this.confetti.stop();
    this.burst = this.carded = m.phase === 'over';
    this.down = 9;
    this.stall = 0;
    this.kickT = 9;
    this.balloon.fresh();
    this.balloon.group.visible = m.phase !== 'over';
    for (const side of [0, 1] as const) for (const i of [0, 1] as const) this.gloves[side][i].jump((i ? 1 : -1) * REST.x * (side ? -1 : 1), REST.y, REST.z * (side ? -1 : 1));
    this.changed();
  }

  event(e: Event): void {
    if (e.type === 'hit') this.onHit(e.hit);
    else if (e.type === 'serve') {
      this.balloon.fresh();
      this.down = 0;
    } else if (e.type === 'graze') {
      this.court.brush(e.x, e.y, this.flow.match.flight.leg.vz > 0 ? 1 : -1, 0.28);
      if (this.loud) this.sound.net(this.at(e.x, e.y, 0));
    } else if (e.type === 'land') {
      this.down = 0;
      this.ball.set(e.x, BALL.r, e.z);
      this.balloon.land(min(1, e.speed / 2.4));
      this.court.flash(e.side === 0 ? 1 : 0);
      if (this.loud) {
        this.sound.land(this.at(e.x, 0, e.z), min(1, e.speed / 2.4));
        // 점수를 낸 쪽이 손뼉을 친다
        this.sound.clap(this.at(0, 0.2, e.side === 0 ? -REST.z : REST.z), 2, e.side === 0 ? 0.5 : 0.9);
      }
    } else if (e.type === 'over') this.burst = this.carded = false;
    if (e.type !== 'cross' && e.type !== 'drop') this.changed();
  }

  private onHit(hit: Hit): void {
    const { by, kind, power, dive = 0 } = hit;
    const smash = kind === 'smash';
    const { leg } = this.flow.match.flight;
    const bend = (hit.bend ?? 0) / SPIN.bend;
    const dir = this.w.set(leg.vx, leg.vy, leg.vz).normalize();
    const at = this.v.set(hit.x, hit.y, hit.z);
    const k = smash ? 0.6 + 0.4 * power : kind === 'tap' ? 0.12 : 0.15 + 0.5 * power;
    this.balloon.touch(null);
    this.balloon.hit(dir, k);
    this.balloon.roll(leg.vx, leg.vz, bend, dive);
    this.fx.burst(at, k, smash);
    const mine = by === 0;
    if (!(mine && this.state === 'xr')) this.gloves[by][this.flow.hand].hit(at, dir, k, -bend, dive);
    this.stall = smash ? PUNCH.stall : 0;
    if (smash && this.state !== 'xr' && !this.calm) {
      this.kickT = 0;
      this.kickK = PUNCH.kick * (mine ? 1 : 0.6);
      this.counts.kicks++;
    }
    if (this.loud) this.sound.hit(this.at(hit.x, hit.y, hit.z), smash ? power : kind === 'tap' ? 0.2 : 0.2 + 0.7 * power, smash);
    if (!mine) return;
    this.counts.hits++;
    if (this.state === 'demo') return;
    const knew = this.done.join();
    this.done[kind === 'smash' ? 2 : kind === 'over' ? 1 : 0] = true;
    if (kind === 'over' || kind === 'smash') this.done[0] = this.done[1] = true;
    if (abs(bend) > 0.5) this.done[3] = true;
    if (dive > 0.35) this.done[4] = true;
    if (this.done.join() !== knew) me.known = me.known.map((x, i) => x || this.done[i]!);
  }
  private get loud(): boolean {
    return this.state === 'screen' || this.state === 'xr';
  }
  /** 코트의 자리 → 방의 자리: 소리가 나는 곳 */
  private at(x: number, y: number, z: number): At {
    const { ear } = this;
    const v = this.grip.table.toRoom(this.eye.set(x, y + TOP, z));
    ear.x = v.x;
    ear.y = v.y;
    ear.z = v.z;
    return ear;
  }

  changed(): void {
    const { flow, online } = this;
    const m = flow.match;
    const { id } = this.sure;
    const won = m.winner === 0;
    let card: Card | null = null;
    const names = online ? online.names : NAMES;
    const quit = { id: 'quit', label: tr('나가기', 'Exit') };
    if (online?.link.ended) {
      card = { title: tr('게임이 끝났어요', 'The game has ended'), line: '', glad: false, yes: null, no: { id: 'quit', label: online.link.ended === 'replaced' ? quit.label : tr('대기실로', 'To lobby') } };
    } else if (online && m.phase === 'over' && this.carded) {
      card = {
        title: won ? tr('이겼어요!', 'You win!') : tr('졌어요', 'You lose'),
        line: `${short(names[0])} ${m.score[0]} : ${m.score[1]} ${short(names[1])}`,
        glad: won,
        yes: { id: 'again', ...online.again },
        no: quit,
      };
    } else if (m.phase === 'over' && this.carded && this.down < 90) {
      card = {
        title: won ? tr('이겼어요!', 'You win!') : tr('졌어요', 'You lose'),
        line: `${NAMES[0]} ${m.score[0]} : ${m.score[1]} ${NAMES[1]}`,
        glad: won,
        yes: { id: 'again', label: tr('다시 하기', 'Play again') },
        no: quit,
      };
    }
    const step = this.done.indexOf(false);
    const point = m.phase === 'point';
    const scored = m.turn === 1; // 잃은 쪽이 다음에 친다
    const count = online?.count ?? null;
    const who = online ? 1 : 0;
    this.text = {
      count,
      turn: point ? (scored ? tr('내가 1점!', 'Point!') : POINTS[who]) : flow.mine ? tr('내 차례', 'Your turn') : TURNS[who],
      mine: point ? scored : flow.mine,
      used: m.phase === 'rally' ? m.touches : -1,
      names: [short(names[0]), short(names[1])],
      colors: online?.colors ?? null,
      note: online?.note ?? '',
      score: [m.score[0], m.score[1]],
      card,
      level: tr(`난이도 ${LEVELS[this.level].name}`, `Level: ${LEVELS[this.level].name}`),
      again: id === 'again' ? tr('정말 다시?', 'Restart?') : tr('처음부터', 'Restart'),
      quit: id === 'quit' ? tr('나갈까요?', 'Exit?') : tr('나가기', 'Exit'),
      tip: step < 0 || m.phase === 'over' ? '' : HOW[this.using][step]!,
    };
    this.textKey++;
    this.court.count(m.turn, m.phase === 'rally' ? m.touches : 0);
    this.court.count(m.turn === 0 ? 1 : 0, 0);
    this.onText(this.text);
  }

  // ── 화면의 손가락 (StrokeSink) ──────────────────────────────

  disc(): Disc | null {
    if (this.state !== 'screen' || this.paused || !this.flow.open) return null;
    return this.seen();
  }
  /** 화면에서 풍선이 보이는 자리 */
  private seen(): Disc {
    const c = this.circle;
    const v = this.court.field.localToWorld(this.v.copy(this.ball));
    const far = v.distanceTo(this.camera.position);
    v.project(this.camera);
    c.x = ((v.x + 1) / 2) * innerWidth;
    c.y = ((1 - v.y) / 2) * innerHeight;
    c.r = (BALL.r / far / tan((this.camera.fov * Math.PI) / 360)) * (innerHeight / 2);
    return c;
  }
  private aimRay(x: number, y: number): THREE.Ray {
    this.ray.setFromCamera(this.nd.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    return this.ray.ray;
  }

  grab(x: number, y: number): boolean {
    if (!this.flow.hold()) return false;
    const { ball, balloon, v, w } = this;
    this.finger = x < this.seen().x ? 0 : 1;
    this.online?.press(this.flow.match.held!, this.finger);
    // 손끝이 닿은 풍선의 겉: 거기가 옴폭 들어간다
    const ray = this.aimRay(x, y);
    const centre = this.court.field.localToWorld(w.copy(ball));
    ray.closestPointToPoint(centre, v).sub(centre);
    const off = min(1, v.length() / BALL.r);
    v.setLength(off).addScaledVector(ray.direction, -Math.sqrt(1 - off * off)).normalize();
    balloon.touch(v);
    this.sound.rest(this.at(ball.x, ball.y, ball.z));
    return true;
  }
  tap(side: number): void {
    this.send({ kind: 'tap', dx: -side, dz: 0, power: 0 });
  }
  push(vx: number, vy: number, side = 0, top = 0): void {
    const { ball, v, w } = this;
    const fast = hypot(vx, vy);
    // 손가락이 간 쪽을 풍선 높이의 수평면에서 본 방향으로
    const c = this.seen();
    const y = ball.y + TOP;
    const plane = (x: number, z: number, out: THREE.Vector3): THREE.Vector3 => {
      const { origin, direction } = this.aimRay(x, z);
      return out.copy(origin).addScaledVector(direction, (y - origin.y) / min(-0.05, direction.y));
    };
    const { x: sx, y: sy } = c;
    plane(sx, sy, v);
    plane(sx + (vx / fast) * 6, sy + (vy / fast) * 6, w).sub(v).setY(0).normalize();
    const speed = fast * (this.screen.mouse ? 0.8 : 1);
    this.send({ kind: 'push', dx: w.x, dz: w.z, power: clamp((speed - FINGER.slow) / (FINGER.fast - FINGER.slow), 0, 1), side, top });
  }
  private send(touch: Touch): void {
    this.balloon.touch(null);
    if (!this.flow.held) return; // 오래 누르고 있어서 벌써 톡 떴다
    if (!this.flow.strike(touch, this.finger)) this.flow.letGo();
  }

  // ── VR의 꼬집기 (PinchSink): 단추와 코트 테두리만 ──────────────────────────────

  /** 풍선이 내 쪽에 있다 */
  private get busy(): boolean {
    return this.own.mine && !this.own.waiting;
  }

  private pickFor(p: Pincher): Pick {
    if (!p.tracked) return NONE;
    const { reach: r, grip } = this;
    const s = p.sample;
    r.p.set(s.px, s.py, s.pz);
    r.o.set(s.ox, s.oy, s.oz);
    r.d.set(s.dx, s.dy, s.dz);
    r.aims = s.aims;
    return pick(r, this.signs.plates, { touches: (on) => grip.touches(s, on), reaches: (on) => grip.reaches(s, on) }, this.hover[p.hand]!);
  }

  start(p: Pincher, t: number): void {
    if (this.paused || !this.placed) return;
    this.use(p.kind);
    if (!this.grip.press(p.hand, t)) return;
    let at = this.pickFor(p);
    const was = this.lastPick[p.hand as 0 | 1];
    if (at.what === 'none' && t - was.t <= PICK.memory) at = was.pick;
    if (at.what === 'button') {
      p.pulse(HAPTIC.button);
      this.press(at.id);
    } else if (at.what === 'rim') this.grip.hold(p, t);
  }
  end(p: Pincher, t: number, done: boolean): void {
    this.grip.release(p.hand, t, done && p.tracked);
  }
  squeeze(p: Pincher, on: boolean): void {
    if (on && (this.paused || !this.placed || this.busy)) return;
    this.grip.squeeze(p, on, this.now());
  }
  drop(p: Pincher): void {
    this.grip.drop(p.hand);
    this.hover[p.hand] = NONE;
    this.paddles[p.hand as 0 | 1].forget();
  }
  private use(kind: InputKind): void {
    if (kind === this.using) return;
    this.using = kind;
    this.changed();
  }

  private handFrame(p: Pincher, t: number): void {
    const i = p.hand as 0 | 1;
    const was = this.hover[i]!;
    const now = p.pinching || this.grip.busy(i) ? NONE : this.pickFor(p);
    this.hover[i] = now;
    if (now.what !== 'none') {
      this.lastPick[i].pick = now;
      this.lastPick[i].t = t;
      if (!same(was, now)) p.pulse(HAPTIC.hover);
    }
    // 고른 것 가까이, 광선 위의 점
    const s = p.sample;
    const plate = now.what === 'button' ? this.signs.plates.find((x) => x.id === now.id) : null;
    let to: THREE.Vector3 | null = null;
    if (s.aims && now.what !== 'none') {
      to = this.spot[i];
      if (plate) to.copy(plate.center);
      else to.copy(this.grip.spot(p).at);
      const near = plate ? this.v.set(s.px, s.py, s.pz).distanceTo(plate.center) < plate.w + PICK.buttonNear : this.grip.spot(p).far === 0;
      const k = max(0.05, (to.x - s.ox) * s.dx + (to.y - s.oy) * s.dy + (to.z - s.oz) * s.dz);
      if (near) to = null;
      else to.set(s.ox + s.dx * k, s.oy + s.dy * k, s.oz + s.dz * k);
    }
    this.hands.mark(p, to, now.what !== 'none', now.what !== 'none');
    const pad = this.pads[i]!;
    pad.visible = p.tracked && p.kind === 'controller';
    if (pad.visible) pad.matrix.fromArray(p.grip).multiply(i ? PAD_RIGHT : PAD_LEFT);
  }

  // ── VR의 손으로 치기 ──────────────────────────────

  private readonly toField = (p: Vec): Vec => {
    const v = this.grip.table.toField(this.v.set(p.x, p.y, p.z));
    p.x = v.x;
    p.y = v.y - TOP;
    p.z = v.z;
    return p;
  };

  /** 이 장면(dt)의 놀이를 돌리면서, 그사이에 손과 풍선이 닿은 바로 그 순간에 친다 */
  private swat(t: number, dt: number): void {
    const { flow, paddles, grip, best, met, from, next } = this;
    const m = flow.match;
    const { table } = grip;
    const { scale } = table;
    if (table.version !== this.laid) for (const p of paddles) p.forget();
    this.laid = table.version;
    for (const p of paddles) {
      const s = this.xr.pinchers[p.hand];
      if (!s.tracked || grip.busy(p.hand)) p.forget();
      else if (s.joints) p.joints(s.joints, t, this.toField, scale);
      else p.pad(s.grip, t, this.toField, scale);
    }
    if (this.palm) this.carry(scale);
    if (dt <= 0) return;
    ballAt(m, m.t, from);
    ballAt(m, m.t + dt, next);
    best.k = 2;
    let by: Paddle | null = null;
    for (const p of paddles) {
      if (!p.n) continue;
      if (!p.free) {
        p.rest(next, scale);
        continue;
      }
      if (flow.held || !flow.open || !p.meets(from, next, met) || met.k >= best.k) continue;
      Object.assign(best, { k: met.k, i: met.i });
      Object.assign(best.n, met.n);
      by = p;
    }
    if (!by) return flow.update(dt);
    if (best.k > 0) flow.update(dt * best.k);
    if (flow.open) this.touched(by, scale);
    flow.update(dt * (1 - best.k));
  }

  private touched(p: Paddle, scale: number): void {
    const { flow, best, vel } = this;
    const { n, i } = best;
    const fast = p.speed(i, scale, vel);
    const push = vel.x * n.x + vel.y * n.y + vel.z * n.z;
    const b = speedAt(flow.match, flow.match.t, this.from);
    const closing = push - (b.x * n.x + b.y * n.y + b.z * n.z) * scale;
    if (n.y <= 0.45 && push < HAND.still && p.since < HAND.again) return;
    p.used(i, fast);
    const pincher = this.xr.pinchers[p.hand];
    if (n.y > 0.45 && fast < HAND.flick && push < HAND.still && closing < HAND.soft && flow.hold()) {
      // 가만히 받친 손: 치지 않고 얹힌다
      this.palm = { hand: p.hand, i, n: { ...n } };
      this.online?.press(flow.match.held!, p.hand);
      this.counts.rests++;
      this.balloon.touch(this.v.set(-n.x, -n.y, -n.z), 0.55);
      this.sound.rest(this.at(this.ball.x, this.ball.y, this.ball.z));
      pincher.pulse(HAPTIC.rest);
      this.carry(scale);
      return;
    }
    // 스치듯 지나간 손은 덜 세다. 풍선에서 멀어지던 손에 풍선이 와서 닿으면 가만히 있던 손과 같다
    p.faces(best.k, ballAt(flow.match, flow.match.t, this.from), scale, this.face);
    this.swung(p, swing(vel, n, push <= 0 ? 0 : fast * (0.55 + (0.45 * push) / fast), this.face), pincher);
  }

  /** 얹힌 풍선은 손을 따라다니다가, 손이 빨라지면 그쪽으로 날아간다 */
  private carry(scale: number): void {
    const { flow, vel } = this;
    const { hand, i, n } = this.palm!;
    const p = this.paddles[hand];
    if (!flow.held) {
      // 오래 얹고 있어서 저절로 떴다
      this.palm = null;
      return;
    }
    const lost = !p.n;
    const fast = lost ? 0 : p.speed(i, scale, vel);
    const push = vel.x * n.x + vel.y * n.y + vel.z * n.z;
    if (lost || push < -HAND.flick) {
      this.palm = null;
      this.balloon.touch(null);
      return flow.letGo();
    }
    const far = p.r[i]! + BALL.r;
    flow.carry(p.now[i * 3]! + n.x * far, p.now[i * 3 + 1]! + n.y * far, p.now[i * 3 + 2]! + n.z * far);
    if (fast < HAND.flick) return;
    this.palm = null;
    this.swung(p, swing(vel, n, fast), this.xr.pinchers[hand]);
  }

  private swung(p: Paddle, touch: Touch, pincher: Pincher): void {
    const hit = this.flow.strike(touch, p.hand);
    if (!hit) return this.flow.letGo();
    this.use(pincher.kind);
    const k = hit.kind === 'smash' ? 1 : 0.6 * hit.power;
    pincher.pulse([HAPTIC.soft[0] + (HAPTIC.hard[0] - HAPTIC.soft[0]) * k, HAPTIC.soft[1] + (HAPTIC.hard[1] - HAPTIC.soft[1]) * k]);
  }

  // ── 한 장면 ──────────────────────────────────────

  private readonly loop = (_time: number, frame?: XRFrame): void => {
    // 헤드셋 안에서는 헤드셋이 부르는 장면만
    if (this.state === 'xr' && !frame) return;
    const t = this.now();
    const real = max(0, t - this.last);
    this.last = t;
    this.frame(t, this.paused ? 0 : min(0.1, real), frame);
    this.renderer.render(this.scene, this.camera);
    if (this.state === 'screen' && !this.paused && this.quality.frame(real)) this.resize();
  };

  private frame(t: number, dt: number, frame?: XRFrame): void {
    const { grip, flow } = this;
    const xr = this.state === 'xr';
    if (this.online?.tick()) this.changed();
    if (xr && frame) this.readHead(frame);
    this.root.visible = this.placed;
    this.signs.group.visible = this.placed && xr;
    if (!this.placed) return;
    if (!this.paused && xr && frame) {
      this.xr.poll(frame, t);
      for (const p of this.xr.pinchers) grip.move(p);
      grip.tick(dt, this.head, this.stick);
      for (const p of this.xr.pinchers) this.handFrame(p, t);
    }
    if (xr) {
      grip.apply(this.root);
      this.signs.lay(grip.table, this.head);
    }
    // 두 손으로 코트를 맞추는 동안에는 놀이가 기다려 준다
    if (xr && grip.hands.moving) this.thaw = 0;
    else if (dt > 0) this.thaw = min(1, this.thaw + dt / TIME.thaw);
    const run = this.thaw < 1 ? dt * this.thaw * this.thaw : dt;
    if (xr && !this.paused) {
      this.swat(t, run);
      if (this.online?.due(t)) this.online.wave(this.waving(), t);
    } else {
      if (this.state === 'screen' && !this.paused) this.screen.strokes.tick(t);
      flow.update(run);
    }
    if (flow === this.show && flow.over && this.down > 3.4) flow.begin();
    if (this.sure.id && t > this.sure.until) {
      this.sure = { id: '', until: 0 };
      this.changed();
    }
    this.draw(run, dt);
    if (!xr) return this.sway(dt);
    this.sound.listen(this.head, this.look.x, this.look.y, this.look.z);
    this.signs.update(dt, this.text, String(this.textKey), this.hotButton);
    if (!this.paused) this.hands.update(dt, this.xr.pinchers);
    grip.show(dt, this.xr.pinchers, this.hoverOf, this.never, !this.paused);
  }
  /** 친구에게 보여 줄 내 손 */
  private waving(): Hands {
    const [a, b] = this.paddles;
    return [a.middle(this.from), b.middle(this.next)];
  }
  private get hotButton(): string {
    for (const h of this.hover) if (h.what === 'button') return h.id;
    return '';
  }
  private readonly hoverOf = (hand: number): 'rim' | 'other' | '' => (this.hover[hand]!.what === 'rim' ? 'rim' : this.hover[hand]!.what === 'none' ? '' : 'other');
  private readonly never = (): boolean => false;

  /** 스틱: 오른쪽 위아래는 크기, 옆으로는 돌리기. 왼쪽 위아래(기울이기)는 쓰지 않는다 */
  private readonly stick = (hand: number): { x: number; y: number } | null => {
    const p = this.xr.pinchers[hand as 0 | 1];
    const axes = p.pad?.axes;
    if (!axes || this.busy || p.pinching || !p.tracked) return null;
    const [x, y] = [axes[2] ?? 0, axes[3] ?? 0];
    return { x, y: hand === 0 && abs(y) >= abs(x) ? 0 : y };
  };

  /** 규칙의 모습을 화면으로. run = 놀이의 시간, dt = 진짜 시간 */
  private draw(run: number, dt: number): void {
    const { flow, ball, balloon, court, fly } = this;
    const m = flow.match;
    const f = m.flight;
    const rally = m.phase === 'rally';
    this.down += dt;
    let shown = 1;
    let slow = 1;
    let seen = m.t;
    if (rally) {
      let s = m.t - f.start;
      // 세게 맞은 풍선은 손에 눌린 채 잠깐 멈춰 보이고, 곧 제자리를 따라잡는다
      if (this.stall && s < this.stall * 3) {
        slow = s < this.stall ? 0.25 : 1;
        s = s < this.stall ? s * 0.08 : (s - this.stall) * 1.5;
      }
      seen = f.start + s;
      ballAt(m, seen, ball);
      speedAt(m, m.t, fly);
      // 첫 풍선은 둥실둥실 떠서 기다린다
      if (f.hover && !m.held) ball.y += sin(this.now() * 2.2) * 0.008;
      // 친구의 소식을 기다리는 동안에도 얼어붙어 보이지는 않게
      if (flow.friend) ball.y += sin(this.now() * 5) * 0.004 * min(1, flow.friend.waited * 2);
    } else {
      // 바닥에서 퍼졌다가 통통 튀고, 새 풍선이 나오기 전에 사라진다
      const t = this.down;
      const { leg } = f;
      ballAt(m, m.t, ball);
      const e = exp(-2 * leg.time);
      const roll = (1 - exp(-2.2 * t)) / 2.2;
      ball.x = clamp(ball.x + leg.vx * e * roll * 0.5, -COURT.w + BALL.r, COURT.w - BALL.r);
      const side = ball.z > 0 ? 1 : -1;
      ball.z = side * clamp(side * (ball.z + leg.vz * e * roll * 0.5), BALL.r + 0.01, COURT.d - BALL.r);
      ball.y = BALL.r + 0.075 * abs(sin(max(0, t - 0.07) * 4.6)) * exp(-1.9 * t);
      fly.set(0, 0, 0);
      if (m.phase === 'point') shown = clamp((m.until - m.t - 0.12) / 0.22, 0, 1);
    }
    if (flow.friend) {
      const { off } = flow.friend;
      ball.x += off.x;
      ball.y = max(BALL.r, ball.y + off.y);
      ball.z += off.z;
    }
    if (m.phase === 'over') this.ending(ball);
    // 그물에서 조금 멀어 위를 쳐야만 내리칠 수 있으면 위쪽만 빛난다 (한 번 내리쳐 본 사람에게만)
    const lit = this.state !== 'demo' && flow.mine;
    const half = lit && !ready(m);
    const glow = lit && (!half || (this.done[2] && ready(m, 1))) ? 1 : 0;
    balloon.group.position.copy(ball);
    balloon.update(dt * slow, glow, half, fly);
    if (!rally) {
      balloon.group.position.y -= balloon.sink * exp(-this.down * 3);
      balloon.group.scale.multiplyScalar(shown);
    }
    const there = balloon.group.visible ? balloon.group.scale.x : 0;
    if (this.loud) this.sound.whirl(this.at(ball.x, ball.y, ball.z), rally && !m.held && !this.paused ? balloon.turns : 0);
    const spot = seems(m, seen);
    const ring = rally && !m.held && !f.hover && f.kind !== 'drop' ? m.turn : -1;
    court.update(dt, ball, there, spot, ring, (spot.t - m.t) / 1.5);
    this.drawGloves(dt, run);
    this.court.field.worldToLocal(this.eye.copy(this.state === 'xr' ? this.head : this.camera.position));
    this.fx.update(dt, m, seen, this.eye);
    this.confetti.update(dt);
  }

  /** 한 판이 끝나면: 잠깐 뒤에 풍선이 펑, 그다음에 쪽지 */
  private ending(ball: THREE.Vector3): void {
    if (!this.burst && this.down > 0.55) {
      this.burst = true;
      this.balloon.group.visible = false;
      this.fx.burst(ball, 1, true);
      const happy = this.flow === this.show || this.flow.match.winner === 0;
      this.confetti.burst(ball, happy);
      if (this.loud) {
        const at = this.at(ball.x, ball.y, ball.z);
        this.sound.pop(at);
        if (happy) this.sound.paper(at);
        this.sound.clap(this.at(0, 0.2, happy ? REST.z : -REST.z), 5, happy ? 1 : 0.55);
      }
    }
    if (this.carded || this.down < 0.55 + TIME.card) return;
    this.carded = true;
    this.changed();
  }

  private drawGloves(dt: number, run: number): void {
    const { flow, gloves } = this;
    const m = flow.match;
    for (const side of [0, 1] as const) {
      const s = side ? -1 : 1;
      const lost = m.phase === 'over' ? (m.winner === side ? 1 : -1) : m.phase === 'point' && this.down < 1.3 ? (m.turn === side ? -1 : 1) : 0;
      const rival = flow.sides[side];
      if (rival) {
        const { plan } = rival;
        for (const i of [0, 1] as const) {
          const h = rival.hands[i]!;
          const g = gloves[side][i];
          g.to.set(h.x * s, h.y, h.z * s);
          const mine = plan?.hand === i;
          const wind = mine && plan.hard ? clamp(1 - (plan.t - m.t) / 0.4, 0, 1) : 0;
          if (wind) g.to.z += 0.05 * wind * s;
          g.update(dt, 24, mine && plan.touch.kind === 'tap' ? 1 : 0.18, wind, lost);
        }
        continue;
      }
      if (this.state === 'xr' && side === 0) continue;
      // 사람의 장갑: 떨어질 곳 가까이에서 기다린다. 풍선을 누르면 그 뒤에 가 붙는다. VR로 하는 친구는 진짜 손을 따라간다
      const pal = side ? flow.friend : null;
      const held = pal ? pal.pressing : m.held;
      const real = pal && !held ? pal.real : null;
      const l = seems(m, m.t);
      const near = pal && held ? pal.finger : held ? this.finger : l.x * s < 0 ? 0 : 1;
      const go = m.phase === 'rally' && m.turn === side && !flow.waiting && run >= 0;
      for (const i of [0, 1] as const) {
        const g = gloves[side][i];
        const mine = near === i && (go || !!held);
        const x = (i ? 1 : -1) * 0.2;
        const hand = real?.[i];
        if (hand) g.to.set(hand.x, hand.y, hand.z);
        else if (mine && held) g.to.set(held.x + x * s * 0.12, held.y - 0.055, held.z + 0.085 * s);
        else if (mine) g.to.set(l.x + x * s * 0.2, 0.1, s * min(0.56, l.z * s + 0.09));
        else g.to.set(x * s, 0.11, 0.47 * s);
        g.update(dt, held && mine ? 40 : hand ? 16 : 11, mine && !hand ? 0.8 : 0.25, 0, lost);
      }
    }
  }

  private readHead(frame: XRFrame): void {
    const ref = this.renderer.xr.getReferenceSpace();
    const pose = ref && frame.getViewerPose(ref);
    if (!pose) return;
    const m = pose.transform.matrix;
    this.head.set(m[12]!, m[13]!, m[14]!);
    this.look.set(-m[8]!, -m[9]!, -m[10]!);
    this.gaze.set(-m[8]!, 0, -m[10]!);
    if (this.placed || ++this.headFrames < 12) return; // 처음 몇 장면은 머리 자리가 튄다
    this.grip.place(this.head, this.gaze.x, this.gaze.z);
    this.placed = true;
  }

  // ── 보통 화면의 카메라 ──────────────────────────────

  private resize(): void {
    const { state, camera, renderer } = this;
    if (state !== 'screen' && state !== 'demo') return;
    const [w, h] = this.host ? [max(1, this.host.clientWidth), max(1, this.host.clientHeight)] : [innerWidth, innerHeight];
    renderer.setPixelRatio(this.quality.ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const tall = w / h < 0.8;
    this.room.arrange(tall);
    if (state === 'demo') {
      camera.fov = 26;
      this.fit(0.62, 0.42, 0.98, 0.95, DEMO, 0.16);
    } else {
      camera.fov = 30;
      // 위쪽은 글이 놓이는 자리 (낮은 화면에서는 점수가 왼쪽 아래로 간다)
      this.fit(tall ? 0.98 : 0.52, 0, 0.99, 1 - (2 * (h <= 480 ? 58 : 112)) / h, tall ? TALL : WIDE, tall ? 0.16 : 0.22);
    }
  }

  /** 점들이 모두 화면에 들어오는 가장 가까운 거리에. pitch = 내려다보는 각도, yaw = 옆으로 돈 각도, (sx, top) = 화면에서 쓸 수 있는 폭과 위 끝, high = 바라보는 높이 */
  private fit(pitch: number, yaw: number, sx: number, top: number, points: readonly (readonly [number, number, number])[], high: number): void {
    const { camera, v } = this;
    const c = cos(pitch);
    const dir = this.w.set(sin(yaw) * c, sin(pitch), cos(yaw) * c);
    const put = (d: number, z: number): void => {
      camera.position.copy(dir).multiplyScalar(d).add(v.set(0, high, z));
      camera.lookAt(0, high, z);
      camera.updateMatrixWorld();
    };
    camera.updateProjectionMatrix();
    const ok = (): boolean =>
      points.every(([x, y, z]) => {
        v.set(x, y + TOP, z).project(camera);
        return abs(v.x) < sx && v.y > -0.97 && v.y < top;
      });
    // 바라보는 곳을 앞뒤로 옮겨 보며 가장 가까이 갈 수 있는 것
    let [best, at] = [9, 0];
    for (let z = -0.3; z <= 0.31; z += 0.05) {
      let [lo, hi] = [0.6, 9];
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2;
        put(mid, z);
        if (ok()) hi = mid;
        else lo = mid;
      }
      if (hi < best - 1e-3) [best, at] = [hi, z];
    }
    put(best, at);
    // 코트는 언제나 또렷하고, 그 너머의 책상만 멀어지며 흐려진다
    Room.fog.near = best + 0.7;
    Room.fog.far = best + 3.4;
    this.seat.copy(camera.position);
    camera.getWorldDirection(this.look);
  }

  /** 세게 친 순간의 흔들림 */
  private sway(dt: number): void {
    const { camera, seat, look } = this;
    this.kickT += dt;
    const k = this.kickT < 0.6 ? this.kickK * exp(-this.kickT * 9) * cos(this.kickT * 42) : 0;
    camera.position.copy(seat).addScaledVector(look, k * 2);
    camera.position.y -= k;
    this.sound.listen(seat, look.x, look.y, look.z);
  }
}

/** 화면에 언제나 들어와야 하는 자리들: 코트의 모서리와, 높이 뜬 풍선의 둘레 */
const edge = COURT.w + FRAME;
const deep = COURT.d + FRAME;
type Points = readonly (readonly [number, number, number])[];
const CORNERS: Points = [[-edge, 0, deep], [edge, 0, deep], [-edge, 0, -deep], [edge, 0, -deep]]; // prettier-ignore
const HIGHEST: Points = [[-0.3, 0.8, -0.2], [0.3, 0.8, -0.2], [-0.32, 0.74, 0.1], [0.32, 0.74, 0.1], [-0.34, 0.6, 0.3], [0.34, 0.6, 0.3], [-0.35, 0.4, 0.45], [0.35, 0.4, 0.45]]; // prettier-ignore
const TALL: Points = [...CORNERS, ...HIGHEST];
const WIDE: Points = TALL;
const DEMO: Points = [[-edge, 0, 0.45], [edge, 0, 0.3], [-edge, 0, -0.4], [edge, 0, -0.5], [0, 0.62, 0]]; // prettier-ignore

/** 장갑의 손바닥과 손가락을 컨트롤러의 손잡이에 맞춘다: 손가락이 -z, 손바닥이 -y */
const PAD_SIZE = 1.22;
const PAD_RIGHT = new THREE.Matrix4().makeRotationX(-Math.PI / 2).multiply(new THREE.Matrix4().makeScale(PAD_SIZE, PAD_SIZE, PAD_SIZE));
const PAD_LEFT = PAD_RIGHT.clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
