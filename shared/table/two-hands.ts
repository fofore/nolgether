// 테두리를 잡은 두 손과 컨트롤러 스틱으로 판을 옮기고, 키우고, 기울이고, 돌리기. 화면을 모르는 순수 계산. (방구석 헌터의 input/bar.ts에서 옮겨 옴)
// 두 손이 다 잡아야 움직인다: 옮기며 돌리고, 벌리면 커지고, 한쪽을 들면 기운다. 한 손만으로는 아무리 끌어도 그대로다.
// 테두리를 잡았으면 잡은 곳은 손을 따라온다.
// 컨트롤러의 옆 단추(그립)는 허공에서도 잡는다. 그때는 잡은 곳이 손에 붙은 것이 아니라, 두 손이 달라진 만큼 판이 제 가운데에서 달라진다.
import { Vector3 } from 'three';
import { TABLE, TAP, type InputKind, type Place } from './numbers.ts';
import { clamp, DEG, snap, unsnap, wrap, type Pose, type Table } from './table.ts';

const Y = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);

export interface TwoHandsSink {
  /** 100%나 0도에 딱 걸림 */
  notch(hand: number): void;
  /** 두 손으로 테두리를 함께 톡톡 */
  clapped(): void;
  /** 손을 놓는 등, 지금 값을 남겨 둘 때 */
  settled(): void;
}

const TRAIL = 16;
/** 위에서 보아 두 손 사이가 이보다 좁으면 어느 쪽으로 돌렸는지 모른다 (미터) */
const LINE = 0.03;

class Hold {
  on = false;
  kind: InputKind = 'hand';
  /** 지금 자리 */
  readonly at = new Vector3();
  /** 재어 온 그대로의 자리와, 거기서 at까지 봐준 만큼 (손가락이 오므라들며 흐른 것) */
  readonly raw = new Vector3();
  readonly skip = new Vector3();
  /** 잡은 테두리가 손에서 떨어진 만큼: 광선으로 잡으면 멀다 */
  readonly off = new Vector3();
  /** 잡은 곳 (판 기준) */
  readonly spot = new Vector3();
  /** 테두리를 잡았는지 (허공이 아니라), 그리고 손을 대고 잡았는지 (광선이 아니라) */
  rim = false;
  touch = false;
  /** 톡인지 알아보기: 잡은 시각과 자리, 거기서 가장 멀리 간 길이, 다른 손과 함께 잡은 적이 있는지 */
  t = 0;
  readonly grab = new Vector3();
  far = 0;
  both = false;
  /** 앞의 톡이 끝난 자리 */
  readonly tapAt = new Vector3();
  /** 스틱: 누르고 있는 쪽과, 100%와 0도에서 쉬는 시간 */
  axis: '' | 'turn' | 'up' = '';
  rest = 0;
  /** 방금 지나온 자리들 (시각, x, y, z). 손을 놓으며 손가락이 벌어지는 떨림을 되돌리는 데 쓴다 */
  readonly trail = new Float64Array(TRAIL * 4);
  n = 0;
}
const rulesOf = (kind: InputKind): (typeof TAP)['hand' | 'controller'] => (kind === 'controller' ? TAP.controller : TAP.hand);

export class TwoHands {
  /** 허공을 잡고 키우고 돌릴 때의 가운데 (판 기준) */
  readonly pivot = new Vector3();
  /** 두 손으로 지금 바꾸고 있는 것 (글로 보여 줄 것). 아직 없으면 빈 값 */
  changing: '' | 'size' | 'turn' | 'tilt' = '';
  private readonly table: Table;
  private readonly sink: TwoHandsSink;
  private readonly holds = [new Hold(), new Hold()] as const;
  /** 천천히 돌아가고 있는 방향 */
  private wantYaw = 0;
  /** 미끄러져 가고 있는 값들 (안 가고 있으면 null) */
  private to: Pose | null = null;
  /** 움직이기 시작할 때의 값들. 톡이었으면 이대로 되돌린다 */
  private readonly before = { bar: new Vector3(), size: 1, tilt: 0, spin: 0, yaw: 0 };
  private size0 = 0;
  private tilt0 = 0;
  private spin0 = 0;
  /** 시작할 때의 판 가운데 (방), 그때 앞자리가 플레이어에게서 비껴 보던 각도 */
  private readonly centre0 = new Vector3();
  private lean = 0;
  /** 두 손 사이의 길이와 비율을 셈할 때 쓰는 길이, 잡은 두 곳의 방향 */
  private between = 0;
  private apart = 0;
  private across = 0;
  /** 위에서 본 그 방향, 그 뒤로 두 손이 돈 각도, 앞자리가 손을 따라 함께 돈 각도 */
  private line = 0;
  private round = 0;
  private led = 0;
  /** 두 손 가운데 하나라도 허공을 잡았는지 (둘째 손이 잡을 때 정하고, 놓을 때까지 그대로), 그때의 판 가운데(판 기준과 방)와 두 손의 가운데 (방) */
  private air = false;
  private readonly heart = new Vector3();
  private readonly hub0 = new Vector3();
  private readonly mid0 = new Vector3();
  /** 바로 앞 장면의 기운 각도와 한 손만 든 높이, 지금까지 더 기울인 각도 (떨림을 빼기 전) */
  private slant = 0;
  private lift = 0;
  private pole = 0;
  private more = 0;
  /** 두 손의 높이 차이를 얼마나 잡은 곳의 높이로 믿는지. 나란히 잡고 한 손을 들어 눕히는 중이면 0: 그 높이로는 돌리지 않는다. 판은 언제나 1 */
  private trust = 1;
  /** 잡을 때 두 손을 이은 줄 (편 판의 바닥 기준) */
  private readonly line0 = new Vector3();
  /** 벌리기, 돌리기, 기울이기가 떨림으로 보고 봐주는 몫. 한 번 넘어서면 금방 0이 되어 잡은 곳이 손을 따라잡는다 */
  private readonly loose = [1, 1, 1];
  private readonly past = [false, false, false];
  private readonly was = [new Vector3(), new Vector3()] as const;
  /** 둘째 손이 잡은 뒤 판이 가만히 있을 남은 시간 */
  private still = 0;
  /** 두 손으로 함께 톡: 먼저 놓은 손이 톡이었는지, 앞의 것이 끝난 시각 */
  private half = false;
  private clapT = -9;
  private snapped = [true, true, true];
  private readonly head = new Vector3();
  /** 방바닥에서 이보다 낮아지지 않는다 */
  private lowest = 0;
  private clock = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly v = [new Vector3(), new Vector3()] as const;

  constructor(table: Table, sink: TwoHandsSink) {
    this.table = table;
    this.sink = sink;
  }

  /** 이 손이 잡고 있는지 (테두리나 허공) */
  has(hand: number): boolean {
    return this.holds[hand as 0 | 1].on;
  }
  get held(): number {
    return (this.holds[0].on ? 1 : 0) + (this.holds[1].on ? 1 : 0);
  }
  /** 판이 따라올 만큼 잡았는지 */
  get moving(): boolean {
    return this.held === 2;
  }
  /** 허공이 아니라 테두리를 잡고 있는지 */
  atRim(hand: number): boolean {
    const h = this.holds[hand as 0 | 1];
    return h.on && h.rim;
  }
  /** 허공을 혼자 잡고 다른 손을 기다리는지 */
  waiting(hand: number): boolean {
    const h = this.holds[hand as 0 | 1];
    return h.on && !h.rim && !this.moving;
  }
  /** 이 손이 잡은 곳 (방) */
  spot(hand: number, out: Vector3): Vector3 {
    return this.table.toRoom(out.copy(this.holds[hand as 0 | 1].spot));
  }

  /** 판을 플레이어 앞, 눈보다 아래에. (gx, gz)는 보는 쪽 */
  place(head: Vector3, gx: number, gz: number, at: Place): void {
    const len = Math.hypot(gx, gz);
    const x = len < 0.05 ? 0 : gx / len;
    const z = len < 0.05 ? -1 : gz / len;
    // 크기가 달라도 앞자리는 늘 같은 데에: 큰 판은 저쪽으로 커진다
    const near = at.ahead - this.table.arm;
    this.lowest = at.lowest;
    this.head.copy(head);
    this.table.bar.set(head.x + x * near, Math.max(at.lowest, head.y - at.below), head.z + z * near);
    this.face(Math.atan2(-x, -z));
  }

  /** 곧바로 이쪽을 보게 */
  face(yaw: number): void {
    this.arrive();
    this.table.yaw = this.wantYaw = yaw;
    this.table.update();
  }

  /** at = 손을 재는 점, on = 잡은 테두리의 점 (허공이면 null), touch = 광선이 아니라 손을 댔음 */
  grab(hand: number, kind: InputKind, t: number, at: Vector3, on: Vector3 | null, touch: boolean): void {
    const h = this.holds[hand as 0 | 1];
    Object.assign(h, { on: true, kind, t, rim: on !== null, touch, far: 0, both: false });
    h.at.copy(at);
    h.raw.copy(at);
    h.grab.copy(at);
    h.off.subVectors(on ?? at, at);
    this.table.toField(h.spot.addVectors(at, h.off));
    // 혼자 잡은 손은 다른 손을 기다릴 뿐, 아무것도 안 바꾼다
    if (!this.moving) return;
    this.arrive();
    for (const v of this.holds) v.skip.set(0, 0, 0);
    // 컨트롤러는 단추를 눌러도 손잡이가 흐르지 않는다
    this.still = this.holds.some((v) => v.kind === 'hand') ? TABLE.still : 0;
    this.start();
  }

  move(hand: number, x: number, y: number, z: number): void {
    const h = this.holds[hand as 0 | 1];
    if (!h.on) return;
    h.raw.set(x, y, z);
    h.far = Math.max(h.far, h.raw.distanceTo(h.grab));
    if (!this.moving) h.at.copy(h.raw);
    else if (this.still > 0) {
      // 손가락이 마저 오므라드는 동안에는 꼬집은 점이 저절로 흐른다: 두 손 다 그만큼은 움직인 것으로 치지 않는다.
      // 그보다 크게 움직였으면 벌써 끌고 가는 것이니 곧바로 따라간다. 봐준 만큼은 놓을 때까지 그대로라 툭 튀지 않는다
      h.skip.subVectors(h.raw, h.at);
      if (h.skip.length() > TABLE.hurry) this.still = 0;
    } else h.at.subVectors(h.raw, h.skip);
    h.trail.set([this.clock, ...h.at.toArray()], (h.n++ % TRAIL) * 4);
    if (this.moving) this.follow();
  }

  /** done이 거짓이면 손이 사라지는 등 제대로 놓은 것이 아님 */
  drop(hand: number, t: number, done: boolean): void {
    const h = this.holds[hand as 0 | 1];
    if (!h.on) return;
    if (done) this.steady(h, rulesOf(h.kind).lookback);
    const tap = done && this.tapping(h, t);
    h.on = false;
    if (h.both) this.clap(h, this.holds[hand ? 0 : 1], tap, t);
    this.table.update();
    this.sink.settled();
  }

  /** 잡은 지 얼마 안 됐고 거의 안 움직였는지 */
  private tapping(h: Hold, t: number): boolean {
    return h.far <= TABLE.clap && t - h.t <= rulesOf(h.kind).hold;
  }

  /** 함께 잡았던 두 손을 하나씩 놓을 때. 먼저 놓은 손까지 둘 다 톡이었으면 판은 있던 그대로고, 바로 또 하면 톡톡 */
  private clap(h: Hold, other: Hold, tap: boolean, t: number): void {
    if (other.on) {
      this.half = tap && this.tapping(other, t);
      if (this.half) this.undo();
      this.wantYaw = this.table.yaw; // 남은 손으로는 안 움직인다: 그 자리에 바로 멈춘다
      return;
    }
    const pair = this.half && tap && h.touch && other.touch;
    const near = [h, other].every((v) => v.tapAt.distanceTo(v.grab) <= TABLE.same);
    const twice = pair && near && Math.min(h.t, other.t) - this.clapT <= rulesOf(h.kind).gap;
    this.half = false;
    this.clapT = pair && !twice ? t : -9;
    for (const v of [h, other]) v.tapAt.copy(v.grab);
    if (twice) this.sink.clapped();
  }

  /** 톡 하는 동안 떨린 것은 없던 일로 */
  private undo(): void {
    const { bar, size, tilt, spin, yaw } = this.before;
    this.table.bar.copy(bar);
    Object.assign(this.table, { size, tilt, spin, yaw });
  }

  /** 놓기 직전의 자리로. 휙 움직이며 놓았으면 그대로 둔다 */
  private steady(h: Hold, ago: number): void {
    let best = -1;
    for (let i = 0; i < Math.min(h.n, TRAIL); i++) {
      const t = h.trail[i * 4]!;
      if (t <= this.clock - ago && (best < 0 || t > h.trail[best * 4]!)) best = i;
    }
    if (best < 0 || !this.moving) return;
    this.a.fromArray(h.trail, best * 4 + 1);
    if (this.a.distanceTo(h.at) > TABLE.letGo) return;
    h.at.copy(this.a);
    this.follow();
  }

  /** 크기, 기울기, 돌리기를 처음으로. 앞자리는 플레이어 쪽으로 돌아선다 */
  home(): void {
    const { table } = this;
    this.glide({ size: 1, tilt: 0, spin: 0 });
    // 손으로 돌린 것을 푼 채로 플레이어를 바라보게
    this.b.set(0, 0, -table.arm).applyAxisAngle(Y, table.yaw).add(table.bar);
    this.wantYaw = this.facing(this.b.x, this.b.z, table.yaw);
  }

  /** 이 값들로 부드럽게. 두 손으로 잡고 있으면 곧바로 바꾸고, 손은 거기에서부터 이어서 바꾼다 */
  glide(to: Pose): void {
    this.to = { ...to };
    if (!this.moving) return;
    this.arrive();
    this.start();
  }

  /** 가던 곳에 바로 닿는다: 가는 도중에 손을 대도 어중간한 값이 남지 않게 */
  arrive(): void {
    if (!this.to) return;
    const { size, tilt, spin } = this.to;
    this.table.setSize(size);
    this.table.setTilt(tilt);
    this.table.setSpin(spin);
    this.to = null;
    this.table.update();
    this.sink.settled();
  }

  /** 가던 곳에 닿고, 플레이어 쪽으로 돌아서던 것도 마친다: 다른 일을 하는 동안 판이 저절로 움직이지 않게 */
  freeze(): void {
    this.arrive();
    if (Math.abs(wrap(this.wantYaw - this.table.yaw)) > 1e-5) this.face(this.wantYaw);
  }

  /** 컨트롤러 스틱. 다른 것을 쥐지 않은 손만 부른다. x = 오른쪽, up = 위 (-1 ~ 1). 바꾼 것을 돌려준다 */
  stick(hand: number, x: number, up: number, dt: number): '' | 'size' | 'turn' | 'tilt' {
    const h = this.holds[hand as 0 | 1];
    const far = Math.max(Math.abs(x), Math.abs(up));
    if (far < TABLE.stickDead) {
      if (h.axis) {
        h.axis = '';
        this.sink.settled();
      }
      return '';
    }
    // 누르기 시작한 쪽으로만: 크기를 바꾸다가 돌아가지 않게
    if (!h.axis) {
      h.axis = Math.abs(x) > Math.abs(up) ? 'turn' : 'up';
      h.rest = 0;
      this.arrive();
    }
    const what = h.axis === 'turn' ? 'turn' : hand === 1 ? 'size' : 'tilt';
    if (h.rest > 0) {
      h.rest -= dt;
      return what;
    }
    const push = h.axis === 'turn' ? x : up;
    const v = Math.sign(push) * Math.max(0, (Math.abs(push) - TABLE.stickDead) / (1 - TABLE.stickDead));
    const { table } = this;
    if (what === 'turn') {
      const was = table.spin;
      table.setSpin(was + v * TABLE.stickTurn * DEG * dt);
      if (this.crossed(h, hand, was, table.spin) && Math.abs(was) < 1) table.spin = 0;
    } else if (what === 'size') {
      const was = Math.log(table.size);
      table.setSize(Math.exp(was + v * TABLE.stickSize * dt));
      if (this.crossed(h, hand, was, Math.log(table.size))) table.size = 1;
    } else {
      const was = table.tilt;
      // 위로 밀면 언제나 더 기운다
      table.setTilt(was + v * table.way * TABLE.stickTilt * DEG * dt);
      if (was && was * table.tilt <= 0) {
        this.sink.notch(hand);
        if (table.tilt) h.rest = TABLE.stickRest; // 양쪽으로 기우는 것이면 0도에서 잠깐 쉰다
        table.tilt = 0;
      }
    }
    table.update();
    return what;
  }

  /** 0을 지나갔는지. 지나가면 잠깐 쉰다 */
  private crossed(h: Hold, hand: number, was: number, now: number): boolean {
    if (was * now >= 0 || Math.abs(was) > 1) return false;
    h.rest = TABLE.stickRest;
    this.sink.notch(hand);
    return true;
  }

  /** 장면마다 한 번 */
  tick(real: number, head: Vector3): void {
    const { table } = this;
    this.clock += real;
    this.still -= real;
    this.head.copy(head);
    const d = wrap(this.wantYaw - table.yaw);
    let moved = Math.abs(d) > 1e-5;
    if (moved) this.swing(d, Math.min(1, real * 10));
    if (this.to) {
      const { size, tilt, spin } = this.to;
      const k = Math.min(1, real * TABLE.home);
      moved = true;
      const more = Math.log(size / table.size);
      const up = tilt - table.tilt;
      const round = wrap(spin - table.spin);
      table.setSize(table.size * Math.exp(more * k));
      table.setTilt(table.tilt + up * k);
      table.setSpin(table.spin + round * k);
      if ((Math.abs(more) + Math.abs(up) + Math.abs(round)) * (1 - k) < 0.004) this.arrive();
    }
    if (moved) table.update();
    // 플레이어를 바라보며 도는 동안에도, 뒤처진 것을 따라잡는 동안에도 잡은 곳은 손에
    if (!this.moving) return;
    const k = Math.max(0, 1 - real * TABLE.catchUp);
    for (const i of [0, 1, 2]) if (this.past[i]) this.loose[i]! *= k;
    if (moved || this.past.includes(true)) this.follow();
  }

  // ── 두 손으로 잡고 있는 동안 ──

  /** 둘째 손이 잡을 때: 지금을 시작으로 삼는다 */
  private start(): void {
    const { table, holds } = this;
    const { size, tilt, spin, yaw } = table;
    Object.assign(this.before, { size, tilt, spin, yaw }).bar.copy(table.bar);
    this.size0 = unsnap(Math.log(size), 0, TABLE.snapSize);
    this.tilt0 = unsnap(tilt, 0, TABLE.snapTilt * DEG);
    this.spin0 = spin;
    this.snapped.fill(true);
    this.changing = '';
    this.half = false;
    this.wantYaw = yaw;
    for (const h of holds) {
      h.n = 0;
      h.both = true;
      table.toField(h.spot.addVectors(h.at, h.off));
    }
    const [l, r] = holds;
    this.air = !(l.rim && r.rim);
    this.trust = 1;
    for (const i of [0, 1] as const) this.tip(i, this.was[i]);
    // 판 가운데가 플레이어를 보는 방향으로 잰다. 잡은 곳은 몸에 가까워서, 조금만 옮겨도 크게 휘둘린다
    this.centre0.copy(table.centre);
    table.toRoom(this.hub0.copy(this.pivot));
    this.heart.copy(this.pivot);
    this.mid0.addVectors(...this.was).multiplyScalar(0.5);
    this.lean = wrap(yaw - this.facing(table.centre.x, table.centre.z, yaw));
    this.between = this.was[0].distanceTo(this.was[1]);
    this.apart = Math.max(TABLE.twoApart, this.between);
    this.across = this.bearing(this.a.subVectors(this.was[1], this.was[0]));
    this.line0.copy(this.b);
    if (this.upright) this.trust = this.depth(this.a, 0);
    this.slant = this.slope(this.b.copy(this.a).applyAxisAngle(Y, -yaw), 0);
    this.pole = Math.atan2(this.b.z, this.b.y);
    this.line = Math.atan2(this.a.x, this.a.z);
    this.lift = this.more = this.round = this.led = 0;
    this.loose.fill(1);
    this.past.fill(false);
  }

  /** 두 손으로 잡은 곳 (방): 잡은 테두리, 허공이면 손 그대로 */
  private tip(i: 0 | 1, out: Vector3): Vector3 {
    const { at, off } = this.holds[i];
    return this.air ? out.copy(at) : out.addVectors(at, off);
  }

  /** (x, z)에서 플레이어를 바라보는 방향. 바로 아래라 알 수 없으면 now 그대로 */
  private facing(x: number, z: number, now: number): number {
    const dx = this.head.x - x;
    const dz = this.head.z - z;
    return Math.hypot(dx, dz) > 0.15 ? Math.atan2(dx, dz) : now;
  }

  /** 방의 방향이나 길이를, 기울기까지 편 판의 바닥 기준으로 (y = 바닥에서 위로) */
  private flat(v: Vector3): Vector3 {
    return v.applyAxisAngle(Y, -this.table.yaw).applyAxisAngle(X, -this.table.tilt);
  }

  /** 방의 방향 v가 편 판의 바닥에서 어느 쪽인지 (라디안) */
  private bearing(v: Vector3): number {
    const { x, z } = this.level(this.b.copy(v));
    return Math.atan2(x, z);
  }

  /** flat과 같되, 믿지 않는 높이 차이 때문에 앞뒤로 어긋나 보이는 만큼은 뺀다 */
  private level(v: Vector3): Vector3 {
    this.flat(v);
    if (this.trust < 1) v.z += (1 - this.trust) * v.y * Math.tan(this.table.tilt);
    return v;
  }

  /** 잡을 때의 방향 across도 높이를 똑같이 덜 믿고 재면 얼마나 다른지: 믿는 정도가 바뀌어도 툭 돌지 않게 */
  private skew(): number {
    if (this.trust === 1) return 0;
    const { x, y, z } = this.line0;
    return wrap(Math.atan2(x, z + (1 - this.trust) * y * Math.tan(this.before.tilt)) - Math.atan2(x, z));
  }

  /**
   * 눕는 것은 테두리가 서 있어서, 잡은 두 곳의 높이가 처음부터 다를 수 있다. 그럴 때 잡은 두 곳이 편 바닥에서 앞뒤로 벌어진 길이.
   * 손이 수평으로 돈 각도(turn)로만 센다: 판의 지금 각도로 세면, 그것으로 다시 판의 각도를 정하면서 떨린다
   */
  private apartZ(turn: number): number {
    const { x, z } = this.line0;
    return z * Math.cos(turn) - x * Math.sin(turn);
  }

  /** 서 있는 테두리를 잡았는지: 납작한 판이나 허공은 높이 차이를 따지지 않는다 */
  private get upright(): boolean {
    return this.table.way < 0 && !this.air;
  }

  /** 두 손을 이은 줄 v(앞자리가 보는 쪽 기준)가 앞뒤로 얼마나 벌어졌는지: 0 옆으로 나란하다, 1 넉넉히. 그만큼 각도를 믿는다 */
  private depth(v: Vector3, turn: number): number {
    return clamp((Math.abs(this.upright ? this.apartZ(turn) : v.z) - TABLE.deep) / TABLE.deep, 0, 1);
  }

  /**
   * 위아래로 포개어 잡았는지 (같은 옆의 위와 아래): 1이면 바로 위아래. 가까이 나란히 잡은 것은 아니다.
   * 어느 쪽으로 도는지 알 수 없으니 돌리지 않고, 위의 손이 뒤로 간 만큼 눕는다. 벌리는 것은 키우는 것일 뿐이다
   */
  private get stacked(): number {
    const { x, y, z } = this.line0;
    return this.upright ? clamp(2 - Math.hypot(x, z) / TABLE.stack, 0, 1) * clamp(Math.abs(y) / TABLE.stack - 0.5, 0, 1) : 0;
  }

  /** 두 손을 이은 줄 v로 본 기운 각도: 먼 쪽이 높으면 양수. 서 있는 테두리면 잡은 두 곳의 높이 차이가 그대로가 되는 각도 */
  private slope(v: Vector3, turn: number): number {
    if (!this.upright) return Math.atan2(-v.y * Math.sign(v.z), Math.abs(v.z));
    const rise = (this.line0.y * this.table.size) / this.before.size;
    const open = Math.acos(clamp(rise / Math.max(1e-6, Math.hypot(v.y, v.z)), -1, 1));
    return wrap(Math.atan2(v.z, v.y) - (this.apartZ(turn) < 0 ? -open : open));
  }

  /** 손으로 by만큼 돌린 각도로. 0도 가까이에서 딱 걸리는데, 벌써 그 가까이였으면 툭 붙지 않고 돌리는 동안 서서히 */
  private spinTo(hand: number, by: number): void {
    const zone = TABLE.snapTurn * DEG;
    const { spin0 } = this;
    const to = wrap(spin0 + by);
    const off = (spin0 - snap(spin0, 0, zone)) * Math.max(0, 1 - Math.abs(by) / (zone * 2));
    this.table.setSpin(snap(to, 0, zone) + off);
    if (by) this.click(hand, 0, Math.abs(to) <= zone);
  }

  /**
   * 앞자리를 플레이어 쪽으로 돌린다. rest = 남은 각도, k = 이번 장면에 그 가운데 얼마나.
   * 두 손이 판과 함께 돈 만큼은 앞자리도 바로 따라 돈다: 판과 글이 한 덩어리로 돈다.
   * 손이 나란한 채면 앞자리가 돈 만큼 판을 거꾸로 돌려서, 잡은 두 곳은 손에 그대로 있다.
   * 기울인 판은 앞자리가 보는 쪽으로 기우니 거꾸로 돌려도 다 맞지는 않는다: 잡은 곳이 손에서 벗어날 만큼은 돌지 않는다.
   */
  private swing(rest: number, k: number): void {
    const { table, holds, a } = this;
    if (!this.moving) {
      table.yaw = wrap(table.yaw + rest * k);
      return;
    }
    if (this.air) {
      // 손에 붙은 곳이 없으니 마음껏. 돈 만큼 판을 거꾸로 돌려서, 방에서 보는 방향은 그대로
      table.yaw = wrap(table.yaw + rest * k);
      this.spin0 = wrap(this.spin0 - rest * k);
      return;
    }
    const [l, r] = holds;
    a.addVectors(r.at, r.off).sub(l.at).sub(l.off);
    if (Math.hypot(a.x, a.z) < LINE) return;
    const rise = (r.spot.y - l.spot.y) * table.scale;
    const lead = wrap(Math.atan2(a.x, a.z) - this.line - this.led);
    const along = lead * rest > 0 ? this.veer(Math.sign(rest) * Math.min(Math.abs(lead), Math.abs(rest)), a, rise) : 0;
    this.led += along;
    const was = this.bearing(a);
    this.veer((rest - along) * k, a, rise);
    // 앞자리에서 보아 손이 달라진 만큼은 손으로 돌린 것이 아니다
    const turn = this.bearing(a) - was;
    this.across = wrap(this.across + turn);
    this.spin0 = wrap(this.spin0 + turn);
    table.yaw = wrap(table.yaw);
  }

  /** 앞자리만 by만큼. 두 손을 이은 줄 a가 잡은 두 곳(높이 차이가 rise)에서 벗어날 만큼은 덜 돈다. 돈 각도를 돌려준다 */
  private veer(by: number, a: Vector3, rise: number): number {
    const { table } = this;
    const { yaw } = table;
    const slip = (): number => (this.flat(this.b.copy(a)).y - rise) / 2;
    const old = slip();
    table.yaw = yaw + by;
    const now = slip();
    const most = clamp(now, Math.min(old, -TABLE.slip), Math.max(old, TABLE.slip));
    const go = now === most ? by : (by * (most - old)) / (now - old);
    table.yaw = yaw + go;
    return go;
  }

  /** 살짝 떨린 만큼은 빼고 센다 */
  private beyond(which: number, d: number, slack: number): number {
    const by = Math.abs(d) - slack * this.loose[which]!;
    if (by <= 0) return 0;
    this.past[which] = true;
    return by * Math.sign(d);
  }

  private sizeTo(hand: number, log: number): void {
    const to = snap(log, 0, TABLE.snapSize);
    this.table.setSize(Math.exp(to));
    this.click(hand, 1, to === 0);
  }

  /**
   * 테두리를 잡았으면 잡은 두 곳이 두 손에 붙어 있게 하는 크기, 기울기, 돌린 각도는 하나뿐이라 그대로 셈한다.
   * 허공을 잡았으면 두 손이 벌어지고 돈 만큼 판도 커지고 돌고, 판의 가운데는 두 손의 가운데가 간 만큼만 간다.
   * 두 손이 옆으로 나란해서 어느 쪽이 먼지 알 수 없으면, 한 손만 들면 기울고 한 손만 내리면 되돌아온다.
   * 어느 쪽으로 기우는지는 table.way: 판은 먼 쪽이 올라오고, 앞이 트인 바구니는 뒤로 눕는다. 앞뒤로 벌어졌으면 언제나 잡은 곳이 손을 따라온다.
   * 그 사이에서는 두 셈을 섞고, 장면마다 달라진 만큼만 더해서 값이 툭 튀지 않는다.
   */
  private follow(): void {
    const { table, holds, was, a, b } = this;
    const [l, r] = holds;
    for (const i of [0, 1] as const) this.tip(i, this.v[i]);
    a.subVectors(this.v[1], this.v[0]);
    let long = a.length();
    // 두 손이 위아래로 포개져 방향을 모르면 앞서 재어 둔 대로
    if (Math.hypot(a.x, a.z) > LINE) this.round = wrap(Math.atan2(a.x, a.z) - this.line);
    // 기울기는 앞자리가 손을 따라 함께 돈 만큼만 돌려놓고 잰다: 플레이어를 바라보느라 돈 것을 손을 든 것으로 치지 않는다
    a.applyAxisAngle(Y, -this.before.yaw - (this.air ? this.round : this.led));
    // 앞뒤로 벌어진 만큼 믿는다
    const turn = wrap(this.round - this.led);
    const deep = this.depth(a, turn);
    const [up, down] = [this.v[0].y - was[0].y, this.v[1].y - was[1].y];
    const lift = clamp(up + down, -Math.abs(up - down), Math.abs(up - down));
    const { stacked } = this;
    // 눕는 것은, 한 손을 들어 눕히는 만큼은 두 손이 벌어진 것으로 치지 않는다: 크기는 그대로. 판은 방구석 헌터와 같게 둔다
    if (table.way < 0) long = Math.hypot(a.x, a.y - (1 - deep) * (1 - stacked) * Math.sign(down - up) * Math.abs(lift), a.z);
    const wide = Math.max(0.02, this.apart + long - this.between);
    const grow = this.beyond(0, Math.log(wide / this.apart), TABLE.twoSize);
    this.sizeTo(1, this.size0 + grow);
    const slant = this.slope(a, turn);
    let more = deep * wrap(slant - this.slant) + (1 - deep) * (lift - this.lift) * table.way * TABLE.liftTilt * DEG;
    const pole = Math.atan2(a.z, a.y);
    // 두 손의 높이가 비슷해지면 이은 줄의 각도는 떨림일 뿐이다
    if (stacked) more += stacked * (clamp(Math.hypot(a.y, a.z) / TABLE.stack - 0.5, 0, 1) * wrap(pole - this.pole) - more);
    this.more += more;
    [this.slant, this.lift, this.pole] = [slant, lift, pole];
    const lean = this.beyond(2, this.more, TABLE.twoTilt * DEG);
    table.setTilt(snap(this.tilt0 + lean, 0, TABLE.snapTilt * DEG));
    this.click(0, 2, table.tilt === 0);
    this.trust = this.upright ? deep : 1;
    this.level(a.subVectors(this.v[1], this.v[0]));
    const spun = this.air ? this.round : Math.hypot(a.x, a.z) < LINE ? 0 : wrap(Math.atan2(a.x, a.z) - this.across - this.skew()) * (1 - stacked);
    const by = this.beyond(1, spun, TABLE.twoTurn * DEG);
    this.spinTo(1, by);
    this.name(grow, by);
    table.update();
    a.addVectors(this.v[0], this.v[1]).multiplyScalar(0.5);
    if (this.air) {
      // 한 손만 든 것은 기울이려는 것: 두 손이 함께 오르내린 만큼만 위아래로
      a.sub(this.mid0).add(this.hub0).y -= this.lift / 2;
      table.toRoom(b.copy(this.heart));
    } else table.toRoom(b.addVectors(l.spot, r.spot).multiplyScalar(0.5));
    table.bar.add(a).sub(b);
    table.bar.y = clamp(table.bar.y, this.lowest, this.head.y + 0.2);
    table.update();
    // 처음에는 보던 쪽 그대로, 판이 옮겨 갈수록 플레이어를 바라본다
    const { x, z } = table.centre;
    const aside = this.lean * Math.max(0, 1 - Math.hypot(x - this.centre0.x, z - this.centre0.z) / TABLE.settle);
    this.wantYaw = this.facing(x, z, wrap(this.wantYaw - aside)) + aside;
  }

  /**
   * 가장 많이 바꾼 것을 글로: 45도 기울기, 90도 돌리기, 두 배 크기가 비슷하다.
   * 옮기기만 해도 손과 앞자리는 조금씩 도니까, 손으로 뚜렷이 돌려서 판이 정말 돌았을 때만 돌린 것
   */
  private name(grow: number, by: number): void {
    const { table } = this;
    const { spin, yaw, tilt } = this.before;
    const turned = Math.min(Math.abs(by), Math.abs(wrap(table.spin - spin))) - Math.abs(wrap(table.yaw - yaw)) / 2;
    const [size, turn] = [Math.abs(grow) * 1.2, turned * 0.6];
    const most = Math.max(size, turn, Math.abs(table.tilt - tilt) * 1.2);
    if (most > 0.04) this.changing = most === turn ? 'turn' : most === size ? 'size' : 'tilt';
  }

  /** which = 돌리기, 크기, 기울기 */
  private click(hand: number, which: number, on: boolean): void {
    if (on && !this.snapped[which]) this.sink.notch(hand);
    this.snapped[which] = on;
  }
}
