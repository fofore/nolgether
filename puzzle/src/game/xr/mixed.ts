// 혼합현실: 진짜 책상 위에 판을 놓고, 꼬집어 밀어 바꾼다. 켜기와 나가기는 알까기와 같게 한다.
// 두 손으로 테두리를 잡으면 옮기고 키우고 기울인다 (../../../../shared/table).
import * as THREE from 'three';
import { tr } from '../../../../shared/lang.js';
import { TableGrip, board, type InputKind } from '../../../../shared/table/index.ts';
import { BOARD, HALF_D, HALF_W } from '../../dragon/numbers.ts';
import { PICK, type Buzz } from '../../dragon/xr/feel.ts';
import { HandsView } from '../../dragon/xr/hands-view.ts';
import type { Pincher, PinchSink } from '../../dragon/xr/pincher.ts';
import { XrInput } from '../../dragon/xr/xr-source.ts';
import type { Climb } from '../../climb/climb.ts';
import type { Icons } from '../../climb/icons.ts';
import type { Tour } from '../../climb/tour.ts';
import type { Match } from '../../duel/match.ts';
import type { Mini } from '../../duel/mini.ts';
import type { Hands } from '../../hands.ts';
import type { Goals } from '../flock.ts';
import type { Special } from '../../sim/kinds.js';
import { EYE, type Stage } from '../stage.ts';
import { Drag, pointed, under, type At } from './aim.ts';
import { ROOM } from '../rope.ts';
import { Signs, picks, type Card, type SignId, type Way } from './signs.ts';

/** 처음 놓이는 자리: 눈에서 앞으로, 아래로. 센 동물이 사람 쪽으로 솟으므로 알까기보다 조금 멀리 */
const PLACE = { ahead: 0.6, below: 0.46, lowest: 0.25 } as const; // 임시값
const SHAPE = board(2 * (HALF_W + BOARD.rim), 2 * (HALF_D + BOARD.rim), BOARD.top);
/** 꼬집는 순간 살짝 벗어나도, 이 시간(초) 안에 빛나던 것을 집는다 */
const MEMORY = 0.14; // 임시값
/** 센 동물이 눈에서 떨어져 있을 거리 (미터) */
const CLEAR = 0.34; // 임시값
/** 꼬집은 손가락이 다 오므라들 때까지 (초) */
const SETTLE = 0.08; // 임시값
/** 처음부터, 나가기를 한 번 더 누르기까지 */
const SURE = 2.5; // 임시값
/** 컨트롤러의 떨림 */
const PULSE = { hover: [0.12, 10], grab: [0.3, 20], button: [0.35, 18], born: [0.35, 25], tiger: [0.6, 60], dragon: [0.6, 80], phoenix: [0.8, 90], fox: [0.6, 80], pair: [1, 130] } as const satisfies Record<string, Buzz>;
const HOW: Record<InputKind, string> = { hand: tr('동물을 꼬집어 옆으로 밀어요', 'Pinch an animal and slide'), controller: tr('방아쇠로 집어 옆으로 밀어요', 'Hold trigger and slide'), mouse: '' };
/** 눈앞의 동물은 곱게 그린다: 판의 원래 크기로 쟀을 때 이만큼 안, 많아야 이만큼 */
const NEAR = { reach: 0.62, most: 12 } as const; // 임시값
/** 장면이 늦어지면 이만큼만 */
const NEAR_LOW = 5; // 임시값
const KEY = 'forest-table';

type Pick = { what: '' } | { what: 'rim' } | { what: 'sign'; id: SignId } | { what: 'animal'; id: number; at: At } | { what: 'box'; id: number };
const NONE: Pick = { what: '' };
const same = (a: Pick, b: Pick): boolean => a.what === b.what && (a as { id?: unknown }).id === (b as { id?: unknown }).id;

export interface Host {
  readonly stage: Stage;
  readonly hands: Hands;
  /** 지금까지 치운 동물 */
  readonly count: number;
  readonly loud: boolean;
  /** 지금 동물을 옮길 수 있다 */
  readonly open: boolean;
  /** 겨루는 중이면 그 판, 결과 쪽지, 표지에 적을 한마디, 상대의 작은 판 */
  readonly match: Match | null;
  readonly card: Card | null;
  readonly state: string;
  readonly mini: Mini;
  /** 단계를 깨는 중이면 그 판, 새것이 나오는 단계의 도움말, 빛이 날아갈 곳, 목표의 그림 */
  readonly climb: Climb | null;
  /** 튜토리얼을 하는 중이면 그 진행 */
  readonly tour: Tour | null;
  readonly tip: string;
  readonly goals: Goals;
  readonly icons: Icons;
  /** 상자를 꼬집었다: 꿈쩍 않는다 */
  knock(cell: number): void;
  /** 꼬집은 손을 폈다: 규칙의 판이 필요하다 */
  up(pointer: number): void;
  press(id: SignId): void;
  /** 쪽지에서 아이템을 고르거나 풀었다, 상자를 골랐다 */
  use(k: Special): void;
  unbox(i: number): void;
  sound(name: string): void;
  /** 안경을 잠깐 벗었거나 메뉴가 떴다 */
  sleep(on: boolean): void;
  /** 안경에서 나왔다 */
  back(): void;
}

export class Mixed implements PinchSink {
  readonly grip: TableGrip;
  readonly signs = new Signs();
  readonly input: XrInput;
  on = false;
  paused = false;
  /** 판이 자리를 잡았다 */
  placed = false;
  private readonly host: Host;
  private readonly fingers = new HandsView();
  private readonly group = new THREE.Group();
  /** 책상 위의 그늘이 붙는 자리: 판을 기울여도 책상에 누워 있다 */
  private readonly desk = new THREE.Group();
  readonly head = new THREE.Vector3(0, 1.2, 0);
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly to = [new THREE.Vector3(), new THREE.Vector3()] as const;
  session: XRSession | null = null;
  private seen = 0;
  private time = 0;
  /** 다시 보이기 시작한 때 */
  private awake = -9;
  private using: InputKind = 'hand';
  /** 한 번이라도 밀어 봤으면 도움말을 안 보인다 */
  private taught = false;
  /** 신비한 동물 도움말을 세워 두었나 */
  private helped = false;
  private sure: { id: SignId | ''; until: number } = { id: '', until: 0 };
  /** 보는 사람 쪽을 천천히 따라간다 */
  private face = 0;
  private lay = 0.6;
  private met = false;
  private readonly hover: Pick[] = [NONE, NONE];
  private readonly last: { pick: Pick; t: number }[] = [{ pick: NONE, t: -9 }, { pick: NONE, t: -9 }];
  private readonly drags: (Drag | null)[] = [null, null];
  /** 집은 때 */
  private readonly held = [0, 0];

  constructor(host: Host) {
    this.host = host;
    this.input = new XrInput(this, () => this.time, this.head);
    this.grip = new TableGrip({
      shape: SHAPE,
      place: PLACE,
      // 동물을 밀고 있는 동안에는 판을 잡을 수 없다
      yields: () => this.busy,
      sound: (what) => host.sound(what === 'drop' ? 'land' : what === 'home' ? 'swap' : 'pick'),
      pulse: (hand, buzz) => this.input.pinchers[hand as 0 | 1].pulse(buzz),
      save: (now) => {
        try {
          localStorage.setItem(KEY, JSON.stringify(now));
        } catch {
          // 비공개 창
        }
      },
    });
    this.group.add(this.signs.group, this.fingers.group, this.grip.view.group, this.desk);
    this.group.visible = false;
    host.stage.scene.add(this.group);
    host.stage.view.flock.animals.refine(NEAR.most);
  }

  private get busy(): boolean {
    return this.drags[0] !== null || this.drags[1] !== null;
  }

  // ── 켜고 끄기

  async enter(): Promise<void> {
    if (this.on) return;
    const { stage } = this.host;
    const { xr } = stage.renderer;
    // 단추를 누른 바로 그 순간에 물어봐야 허락된다
    const s = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    s.addEventListener('end', this.finish);
    s.addEventListener('visibilitychange', this.peek);
    this.session = s;
    this.on = true;
    try {
      stage.root.visible = this.group.visible = false;
      this.recentre();
      await xr.setSession(s);
      const ref = xr.getReferenceSpace();
      if (!ref) throw new Error('자리를 잡지 못함');
      // 메타 단추로 정면을 다시 맞추면 판도 다시 앞으로
      ref.addEventListener('reset', this.recentre);
      const rates = s.supportedFrameRates;
      if (rates && Array.from(rates).includes(72)) s.updateTargetFrameRate?.(72)?.catch(() => {});
      let saved: unknown = null;
      try {
        saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      } catch {
        // 비공개 창이거나 망가진 값
      }
      this.grip.restore(saved); // 지난번에 맞춰 둔 크기와 각도로
      stage.mode(true);
      const { fx, flock } = stage.view;
      fx.open = true;
      flock.animals.herd.near = { eye: fx.eye, ...NEAR };
      this.desk.add(stage.shade.mesh);
      this.input.attach(s, ref);
      this.peek();
    } catch (e) {
      await s.end().catch(() => {});
      this.finish();
      throw e;
    }
  }
  exit(): void {
    void this.session?.end().catch(() => {});
  }
  /** 안경을 벗거나 메타 메뉴가 뜨면 멈춘다 */
  private readonly peek = (): void => {
    if (!this.session) return;
    const off = this.session.visibilityState !== 'visible';
    if (off) {
      this.letGo();
      this.fingers.hide(); // 메타 메뉴의 손과 겹치지 않게
    } else this.awake = this.time;
    if (off !== this.paused) this.host.sleep(off);
    this.paused = off;
  };
  private readonly finish = (): void => {
    if (!this.on) return;
    this.letGo();
    this.input.detach();
    this.fingers.hide();
    this.session = null;
    this.on = this.paused = this.placed = this.helped = false;
    this.sure.id = '';
    this.group.visible = false;
    const { stage } = this.host;
    const { fx } = stage.view;
    stage.root.add(stage.shade.mesh);
    stage.shade.mesh.rotation.y = 0;
    stage.shade.dark(1);
    stage.mode(false);
    fx.face = 0;
    fx.lay = fx.tall = 1;
    fx.open = false;
    delete stage.view.flock.animals.herd.near;
    // three도 이 세션이 끝난 것을 안 다음에야 화면 크기를 다시 맞출 수 있다
    setTimeout(() => !this.on && this.host.back());
  };
  private readonly recentre = (): void => {
    this.letGo();
    this.placed = this.met = false;
    this.seen = 0;
  };
  private letGo(): void {
    for (const p of this.input.pinchers) this.drop(p);
    this.grip.dropAll();
  }

  // ── 한 장면

  /** 장면마다, 규칙의 시계가 가기 전에 */
  update(dt: number, frame: XRFrame): void {
    this.time += dt;
    const { host, grip, signs, desk } = this;
    const { stage } = host;
    this.readHead(frame);
    stage.root.visible = this.group.visible = this.placed;
    if (!this.placed) return;
    const { table } = grip;
    const way: Way = host.match ? 'duel' : host.climb || host.tour ? 'climb' : '';
    if (!this.paused) {
      this.input.poll(frame, this.time);
      for (const p of this.input.pinchers) grip.move(p);
      grip.tick(dt, this.head, this.stick);
      signs.lay(table, this.head, way);
      for (const p of this.input.pinchers) this.point(p);
    }
    grip.apply(stage.root);
    signs.lay(table, this.head, way);
    // 기울인 판의 그늘은 앞뒤로 짧아지고, 판이 책상에서 뜬 만큼 옅어진다
    desk.position.set(table.centre.x, table.bar.y, table.centre.z);
    desk.rotation.set(0, table.yaw, 0);
    desk.scale.set(table.scale, table.scale, table.scale * Math.cos(table.tilt));
    stage.shade.mesh.rotation.y = table.spin;
    stage.shade.dark(1 - 0.55 * Math.sin(table.tilt)); // 임시값
    this.look(dt);
    const { near } = stage.view.flock.animals.herd;
    if (near) near.most = stage.level ? NEAR_LOW : NEAR.most;
    const { flock, rope, leaves } = stage.view;
    if (host.match) {
      // 밧줄은 판이 어떻게 돌아 있든 보는 사람에게서 먼 쪽에, 내 쪽이 왼쪽
      const [sin, cos] = [Math.sin(table.spin), Math.cos(table.spin)];
      const far = Math.abs(sin) * (HALF_W + BOARD.rim) + Math.abs(cos) * (HALF_D + BOARD.rim) + ROOM.gap;
      rope.place(sin * far, -cos * far, -table.spin, ROOM.up);
      flock.home.copy(rope.ends[0]).y += 0.03;
      table.toField(leaves.gate.copy(signs.gate));
    } else table.toField(flock.home.copy(signs.home));
    host.climb?.goals.forEach(({ k }, i, { length }) => {
      const at = host.goals.at.get(k);
      if (at) table.toField(signs.goal(i, length, at));
    });
    if (this.sure.id && this.time > this.sure.until) this.sure.id = '';
    const { id } = this.sure;
    signs.update({
      count: host.count,
      again: host.tour ? tr('건너뛰기', 'Skip') : id === 'again' ? tr('정말 다시?', 'Restart?') : host.climb ? tr('다시', 'Restart') : tr('처음부터', 'Restart'),
      help: this.helped ? tr('도움말 닫기', 'Close help') : tr('도움말', 'Help'),
      sound: host.loud ? tr('소리 켬', 'Sound on') : tr('소리 끔', 'Sound off'),
      quit: id === 'quit' ? tr('나갈까요?', 'Exit?') : tr('나가기', 'Exit'),
      tip: host.state || host.tip || (this.taught ? '' : HOW[this.using]),
      match: host.match,
      mini: host.mini,
      climb: host.climb,
      tour: host.tour,
      helped: this.helped,
      icons: host.icons,
      card: host.card,
    }, this.hot);
    if (!this.paused) this.fingers.update(dt, this.input.pinchers);
    grip.show(dt, this.input.pinchers, (hand) => (this.hover[hand]!.what === 'rim' ? 'rim' : this.hover[hand]!.what ? 'other' : ''), () => this.busy, !this.paused);
  }

  private readHead(frame: XRFrame): void {
    const ref = this.host.stage.renderer.xr.getReferenceSpace();
    const pose = ref && frame.getViewerPose(ref);
    if (!pose) return;
    const m = pose.transform.matrix;
    this.head.set(m[12]!, m[13]!, m[14]!);
    if (this.placed || ++this.seen < 12) return; // 처음 몇 장면은 머리 자리가 튄다
    this.grip.place(this.head, -m[8]!, -m[10]!);
    this.placed = true;
  }

  /** 동물들이 보는 사람을 올려다본다. 고개를 조금 움직일 때마다 들썩이지 않게 천천히 */
  private look(dt: number): void {
    const { fx } = this.host.stage.view;
    const eye = this.grip.table.toField(fx.eye.copy(this.head));
    const flat = Math.hypot(eye.x, eye.z);
    const k = this.met ? 1 - Math.exp(-dt * 3) : 1; // 임시값
    this.met = true;
    if (flat > 0.12) {
      const to = Math.atan2(eye.x, eye.z) - this.face;
      this.face += Math.atan2(Math.sin(to), Math.cos(to)) * k;
    }
    this.lay += (Math.min(1.2, Math.max(0.2, 1 - (EYE.pitch - Math.atan2(eye.y - 0.08, flat)) / 0.95)) - this.lay) * k;
    fx.face = this.face;
    fx.lay = this.lay;
    // 눈에서 이만큼은 비워 둔다: 판의 가장자리까지 옆으로 떨어진 만큼은 더 높이 날아도 된다
    const away = Math.hypot(Math.max(0, Math.abs(eye.x) - HALF_W), Math.max(0, Math.abs(eye.z) - HALF_D));
    const roof = eye.y - Math.sqrt(Math.max(0, (CLEAR / this.grip.table.scale) ** 2 - away * away));
    fx.tall = Math.min(1, Math.max(0.15, roof / 0.4));
  }

  /** 스틱: 동물을 밀고 있는 동안과 방아쇠를 누른 손은 안 된다 */
  private readonly stick = (hand: number): { x: number; y: number } | null => {
    const p = this.input.pinchers[hand as 0 | 1];
    if (!p.pad || this.busy || p.pinching || !p.tracked) return null;
    return { x: p.pad.axes[2] ?? 0, y: p.pad.axes[3] ?? 0 };
  };
  private get hot(): SignId | '' {
    for (const h of this.hover) if (h.what === 'sign') return h.id;
    return '';
  }

  // ── 고르기: 손끝이 닿은 단추, 손끝 밑의 동물, 손끝이 붙은 테두리, 광선이 가리키는 단추와 동물, 남는 자리면 테두리

  private find(p: Pincher): Pick {
    const s = p.sample;
    if (!p.tracked) return NONE;
    const { grip, signs, v, w } = this;
    const { table } = grip;
    const was = this.hover[p.hand]!;
    const near = signs.touch(v.set(s.px, s.py, s.pz), PICK.buttonNear);
    if (near) return { what: 'sign', id: near };
    const below = under(table, s, was.what === 'animal' && was.at.near);
    if (below) return this.animal(below, was);
    const rim = was.what === 'rim';
    if (grip.touches(s, rim)) return { what: 'rim' };
    if (s.aims) {
      const far = signs.ray(v.set(s.ox, s.oy, s.oz), w.set(s.dx, s.dy, s.dz), PICK.buttonRay);
      if (far) return { what: 'sign', id: far };
      const at = pointed(table, s);
      if (at) return this.animal(at, was);
    }
    return grip.reaches(s, rim) ? { what: 'rim' } : NONE;
  }
  private animal(at: At, was: Pick): Pick {
    if (!this.host.open) return NONE;
    const { crates } = this.host.stage.view;
    const box = crates.under(at.x, at.y);
    if (box >= 0) return { what: 'box', id: box };
    const id = this.host.stage.view.flock.pieceAt(at.x, at.y, was.what === 'animal' ? was.id : 0);
    return id ? { what: 'animal', id, at } : NONE;
  }

  private point(p: Pincher): void {
    const i = p.hand;
    const s = p.sample;
    const { hands, stage } = this.host;
    const { flock } = stage.view;
    const drag = this.drags[i];
    if (drag && p.tracked) {
      if (p.kind === 'hand' && this.time - this.held[i]! < SETTLE) drag.settle(s);
      else hands.move(100 + i, ...drag.at(s));
    }
    const was = this.hover[i]!;
    const now = p.pinching || this.grip.busy(i) ? NONE : this.find(p);
    this.hover[i] = now;
    flock.points[i] = now.what === 'animal' ? now.id : 0;
    if (now.what) {
      const l = this.last[i]!;
      l.pick = now;
      l.t = this.time;
      if (!same(was, now) && now.what !== 'box') p.pulse(PULSE.hover);
    }
    // 광선은 멀리서 고를 때만 보인다
    let to: THREE.Vector3 | null = null;
    if (s.aims && now.what && now.what !== 'box') {
      const at = this.to[i as 0 | 1];
      if (now.what === 'animal') {
        if (!now.at.near) to = this.grip.table.toRoom(stage.pointAt(now.at.x, now.at.y, at));
      } else if (now.what === 'sign') {
        if (!this.signs.touch(this.v.set(s.px, s.py, s.pz), PICK.buttonNear)) to = this.signs.centre(now.id, at);
      } else {
        const spot = this.grip.spot(p);
        if (spot.far) to = at.copy(spot.at);
      }
      if (to) {
        // 고른 것 가까이, 광선 위의 점
        const k = Math.max(0.05, (to.x - s.ox) * s.dx + (to.y - s.oy) * s.dy + (to.z - s.oz) * s.dz);
        to.set(s.ox + s.dx * k, s.oy + s.dy * k, s.oz + s.dz * k);
      }
    }
    const hot = now.what !== '' && now.what !== 'box';
    this.fingers.mark(p, to, hot, hot);
  }

  // ── 꼬집기

  start(p: Pincher, t: number): void {
    if (!this.placed || this.paused) return;
    if (t - this.awake < 0.25) return; // 메뉴를 닫던 손: 한 번 폈다가 꼬집어야 집는다
    const i = p.hand;
    this.using = p.kind;
    if (!this.grip.press(i, t)) return;
    // 빛나던 것을 집는다: 꼬집느라 손이 살짝 움직여도 옆의 것이 잡히지 않는다
    const was = this.last[i]!;
    let at = this.find(p);
    if (t - was.t <= MEMORY && (was.pick.what === 'animal' || !at.what)) at = was.pick;
    if (at.what === 'rim') this.grip.hold(p, t);
    else if (at.what === 'sign') {
      p.pulse(PULSE.button);
      if (!picks(at.id)) this.host.sound('pick');
      this.press(at.id);
    } else if (at.what === 'animal') {
      this.grip.hands.freeze(); // 판이 제자리로 돌아가던 중이면 바로 닿게
      this.drags[i] = new Drag(this.grip.table, p.sample, at.at);
      this.held[i] = this.time;
      this.host.hands.down(100 + i, at.id, at.at.x, at.at.y);
      p.pulse(PULSE.grab);
    } else {
      if (at.what === 'box') {
        this.host.knock(at.id);
        p.pulse(PULSE.grab);
      }
      this.host.hands.down(100 + i, 0, 0, 0);
    }
  }
  end(p: Pincher, t: number, done: boolean): void {
    const i = p.hand;
    this.grip.release(i, t, done && p.tracked);
    if (!this.drags[i]) return;
    this.drags[i] = null;
    if (done && p.tracked) this.host.up(100 + i);
    else this.host.hands.cancel(100 + i);
  }
  squeeze(p: Pincher, on: boolean): void {
    if (on && (!this.placed || this.paused || this.busy)) return;
    this.grip.squeeze(p, on, this.time);
  }
  drop(p: Pincher): void {
    const i = p.hand;
    this.grip.drop(i);
    if (this.drags[i]) this.host.hands.cancel(100 + i);
    this.drags[i] = null;
    this.hover[i] = NONE;
    this.last[i]!.t = -9;
    this.host.stage.view.flock.points[i] = 0;
  }

  press(id: SignId): void {
    const { host } = this;
    if (id === 'help') return void (this.helped = !this.helped);
    if (id === 'sound') return host.press(id);
    if (picks(id)) return id.startsWith('use-') ? host.use(id.slice(4) as Special) : host.unbox(Number(id.slice(4)));
    const sure = this.sure.id === id && this.time < this.sure.until;
    this.sure = { id: '', until: 0 };
    // 한창 하는 중이면 한 번 더 눌러야 (알까기와 같다)
    if (!sure && !host.card && (host.match || host.count > 0)) this.sure = { id, until: this.time + SURE };
    else host.press(id);
  }
  /** 바꿔 봤다: 도움말은 이제 됐다 */
  learned(): void {
    if (this.on) this.taught = true;
  }
  /** 신비한 동물이 나올 때 컨트롤러가 울린다 */
  buzz(name: Exclude<keyof typeof PULSE, 'hover' | 'grab' | 'button'>): void {
    if (this.on) for (const p of this.input.pinchers) p.pulse(PULSE[name]);
  }
}
