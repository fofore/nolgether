// 용: 제 칸에서 솟아 줄의 시작으로 넘어가, 줄 위를 훑으며 금빛을 쏟고, 고개를 돌려 사람을 보며 하늘로 감아 오른다.
// 빛이 칸에 닿는 때는 규칙의 박과 똑같다.
import * as THREE from 'three';
import { MOUTH } from '../../dragon/head.ts';
import { BOARD, CELL, DRAGON, SOUL, clamp, mix, smooth } from '../../dragon/numbers.ts';
import { GOLD, type Hue } from '../../dragon/shine.ts';
import { Path, SAMPLES, type Knot } from '../../dragon/spine.ts';
import { TICKS } from '../../numbers.js';
import { H, W, xOf, yOf } from '../../sim/kinds.js';
import type { Soul } from '../flock.ts';
import { spotX, spotZ } from '../ground.ts';
import type { DragonBody } from '../zoo.ts';
import { Scene, among, toward, type World } from './scene.ts';

const V = THREE.Vector3;
/** 옥빛 한 줄기를 섞어 불로 보이지 않게 한다 */
const JADE: Hue = [0.16, 1, 0.52];
const WARM: Hue = [1, 0.64, 0.17];
const WHITE: Hue = [1, 0.95, 0.86];
/** 솟는 때 (초) */
const BURST = 0.1; // 임시값

/** 매듭을 부드럽게 지나는 값 */
function ease(p: readonly (readonly [number, number])[], t: number): number {
  const n = p.length;
  const d = (i: number): number => (p[i + 1]![1] - p[i]![1]) / (p[i + 1]![0] - p[i]![0]);
  const m = (i: number): number => (i === 0 ? d(0) : i === n - 1 ? d(n - 2) : d(i - 1) * d(i) <= 0 ? 0 : (2 * d(i - 1) * d(i)) / (d(i - 1) + d(i)));
  if (t <= p[0]![0]) return p[0]![1] + (t - p[0]![0]) * m(0);
  if (t >= p[n - 1]![0]) return p[n - 1]![1] + (t - p[n - 1]![0]) * m(n - 1);
  let i = 0;
  while (p[i + 1]![0] < t) i++;
  const h = p[i + 1]![0] - p[i]![0];
  const k = (t - p[i]![0]) / h;
  const [a, b] = [k * k, k * k * k];
  return p[i]![1] * (2 * b - 3 * a + 1) + m(i) * h * (b - 2 * a + k) + p[i + 1]![1] * (3 * a - 2 * b) + m(i + 1) * h * (b - a);
}

export interface Flight {
  dir: 'h' | 'v';
  line: number;
  wide: number;
  back: boolean;
}

export class DragonScene extends Scene {
  private readonly body: DragonBody | null;
  private readonly f: Flight;
  private readonly path: Path;
  private readonly times: [number, number][];
  private readonly home: number;
  private readonly lead: number;
  private readonly pace: number;
  /** 빛이 끝 칸에 닿는 때, 다 사라지는 때 */
  private readonly last: number;
  private readonly over: number;
  private readonly half: number;
  private readonly s: number;
  private readonly mid: number;
  private readonly size: number;
  private readonly thin: number;
  private readonly head = new V();
  private readonly mouth = new V();
  private readonly face = new V(0, 0, 1);
  private readonly up = new V(0, 1, 0);
  private readonly aim = new V();
  private readonly bands: number[] = [];
  private owed = 0;
  /** 솟는 구멍은 처음 한 마리만 낸다 */
  private readonly first: boolean;

  constructor(w: World, from: number, home: number, f: Flight, lead: number, step: number, first: boolean, kin = 0, flock = false) {
    super(w, from);
    this.f = f;
    this.home = home;
    this.first = first;
    this.lead = lead / TICKS;
    this.pace = step / TICKS;
    const n = f.dir === 'h' ? W : H;
    this.half = ((n - 1) / 2) * CELL;
    this.s = f.back ? -1 : 1;
    this.mid = f.dir === 'h' ? spotZ(f.line) : spotX(f.line);
    this.last = this.lead + (n - 1) * this.pace;
    this.over = this.last + 0.74;
    this.size = f.wide > 1 ? 1.45 : 1;
    // 구미호가 부른 용의 떼: 모두 날씬하게, 그래야 사이로 판이 보인다
    this.thin = flock ? 0.6 - 0.02 * Math.min(5, kin) : among(kin, 0.5); // 임시값
    this.body = kin < (w.zoo.low ? 4 : 6) ? w.zoo.dragon() : null;
    this.path = this.route();
    const { marks } = this.path;
    const far = (i: number): number => {
      const j = Math.min(marks.length - 2, Math.floor(i));
      return marks[j]! + (marks[j + 1]! - marks[j]!) * (i - j);
    };
    const [L, E] = [this.lead, this.last];
    this.times = ([[BURST - 0.03, 0.62], [L * 0.62, 3], [L - 0.05, 5.2], [L + 0.07, 6.35], [E - 0.04, 9], [E + 0.12, 10.4], [E + 0.29, 11.8], [E + 0.52, 13.1], [E + 0.85, 14.2]] as const).map(([t, i]) => [t, far(i)]);
  }

  /** 줄을 따라 u(가는 쪽이 +), 높이 h, 옆 v → 판의 자리 */
  private place(u: number, h: number, v: number, out: THREE.Vector3): THREE.Vector3 {
    return this.f.dir === 'h' ? out.set(this.s * u, h, this.mid + v) : out.set(this.mid + v, h, this.s * u);
  }
  private along(x: number, z: number): number {
    return this.s * (this.f.dir === 'h' ? x : z);
  }
  private route(): Path {
    const { half, size } = this;
    const [hx, hz] = [spotX(xOf(this.home)), spotZ(yOf(this.home))];
    const u0 = this.along(hx, hz);
    // 배와 얼굴이 사람 쪽을 보게 돈다: 판을 돌려 놓았으면 거울처럼 뒤집는다 (혼합현실)
    const { face } = this.w.fx;
    const m = (this.f.dir === 'h' ? Math.cos(face) : Math.sin(face) + 0.4) < 0 ? -1 : 1;
    const v0 = ((this.f.dir === 'h' ? hz : hx) - this.mid) * m;
    const S = Math.min(-half - 0.012, u0 - 0.055);
    const k = half / 0.15;
    // [u, 높이, 옆], 등이 향하는 쪽
    const list: [[number, number, number], [number, number, number]][] = [
      [[u0, -0.2, v0], [0.9, 0, -0.35]],
      [[u0, 0.025, v0], [0.9, 0.05, -0.4]],
      [[u0 - 0.008, 0.11, v0 - 0.024], [0.8, 0.3, -0.5]],
      [[mix(u0, S, 0.5), 0.17, -0.026], [0.35, 1, -0.5]],
      [[S, 0.18, 0.012], [0.1, 1, -0.2]],
      [[S + 0.014, 0.15, 0.05], [0.4, 1, -0.15]],
      [[-half + 0.05, 0.12, 0.044], [0.15, 1, -0.3]],
      [[-0.03 * k, 0.102, 0.018], [0, 1, -0.05]],
      [[0.05 * k, 0.098, -0.002], [0, 1, 0]],
      [[0.125 * k, 0.108, -0.008], [-0.1, 1, 0]],
      [[half + 0.018, 0.146, -0.008], [-0.55, 0.7, -0.45]],
      [[half + 0.01, 0.205, 0.006], [0.05, 0.4, -1]],
      [[half - 0.045, 0.254, 0.044], [0.25, 1, -0.5]],
      [[0.02 * k, 0.3, 0.075], [0.05, 1, -0.25]],
      [[-0.075 * k, 0.355, 0.085], [0, 1, -0.2]],
    ];
    // 위로 가는 줄은 판 위쪽에서 화면을 벗어나고 센 수를 가리기 쉬워, 끝에서 판 안쪽으로 낮게 돌아든다
    const tight = this.f.dir === 'v' && !this.w.fx.open;
    if (tight && this.f.back)
      [[0.11, 0.094], [0.15, 0.09], [0.147, 0.124], [0.118, 0.16], [0.07, 0.186], [0.01, 0.202], [-0.05, 0.216]].forEach(([u, h], i) => {
        list[8 + i]![0][0] = u!;
        list[8 + i]![0][1] = h!;
        if (i > 1) list[8 + i]![0][2] *= 1.6;
      });
    const knots: Knot[] = list.map(([[u, h, v], b], i) => {
      const high = i > 2 && size > 1 ? h * 1.22 : h;
      this.place(u, high > 0.1 ? mix(0.1, high, this.w.fx.tall) : high, v * m, p);
      if (tight && i > 1) {
        // 화면에서 판의 뒤 끝보다 위로 올라간 만큼 앞으로, 아래로 (보통 화면이 내려다보는 각도로 잰다)
        const over = 0.426 * p.y - 0.904 * p.z - 0.21 + 0.068 * size; // 임시값
        if (over > 0) p.add(v3.set(0, -over * 0.94, over * 0.66));
      }
      const [x, y, z] = p.toArray();
      return { at: [x, y, z], back: this.f.dir === 'h' ? [this.s * b[0], b[1], b[2] * m] : [b[2] * m, b[1], this.s * b[0]] };
    });
    return new Path(knots);
  }

  protected update(dt: number): void {
    const { t, w } = this;
    const { fx, ground, zoo } = w;
    if (t > this.over) {
      this.done = true;
      return;
    }
    const [hx, hz] = [spotX(xOf(this.home)), spotZ(yOf(this.home))];
    if (this.pass(0) && this.first) w.cue('dragonUp', hx);
    if (this.pass(BURST) && this.first) this.burst(hx, hz);
    if (this.pass(this.last + 0.16)) w.cue('dragonRoar', this.head.x);
    if (this.pass(this.lead - 0.04)) w.cue('dragonSweep', this.aim.x);
    const gone = clamp((t - this.last - 0.12) / (this.over - this.last - 0.14));
    const live = 1 - gone;
    fx.hush(0.5 * smooth(0, 0.12, t) * live);
    if (this.first) {
      if (t < BURST) {
        // 꿈틀, 빛을 머금고 쑥
        const k = t / BURST;
        zoo.minis.push({ k: 'dragon', x: hx, y: BOARD.top - 0.02 * k * k, z: hz, size: 1 + 0.25 * Math.sin(k * Math.PI), roll: 0, pitch: 0, yaw: k * 1.2, squash: -0.2 * k });
        fx.halo(p.set(hx, BOARD.top + 0.02, hz), 0.07, GOLD, k);
      } else if (t < 0.6) ground.open(this.home);
      const hole = clamp(t / BURST) * clamp(1 - (t - BURST) / 0.6);
      if (hole > 0) {
        fx.field.light(hx, hz, 0.034 + 0.02 * hole, 2.2 * hole, 1.2 * hole, 0.24 * hole);
        fx.halo(p.set(hx, BOARD.top + 0.015, hz), 0.08 + 0.03 * hole, GOLD, 0.5 * hole);
        fx.light(p.set(hx, BOARD.top + 0.04, hz + 0.02), GOLD, 0.9 * hole);
      }
    }
    if (this.body) this.body.group.visible = t >= BURST - 0.03;
    if (t >= BURST - 0.03) this.fly(dt, gone, live);
    this.shine(dt);
  }

  private fly(dt: number, gone: number, live: number): void {
    const { t, path, body } = this;
    const { fx } = this.w;
    const s = ease(this.times, t);
    path.ahead(s, this.face);
    path.at(s, this.head, this.up);
    // 고개: 줄을 훑는 동안 반쯤 사람 쪽을 보고, 오르며 사람을 보고 기쁘게 으르렁
    const proud = smooth(this.lead - 0.1, this.lead + 0.08, t) * 0.66;
    const roar = smooth(this.last + 0.02, this.last + 0.18, t) * 0.92;
    q.copy(fx.eye).sub(this.head).normalize();
    q.x += Math.sin(t * 71) * roar * 0.04;
    q.y += (1 - roar) * proud * 0.2 - roar * 0.1;
    this.face.lerp(q, Math.max(proud, roar)).normalize();
    this.up.lerp(UP, Math.max(proud, roar * 0.8));
    const S = DRAGON.scale * this.size * this.thin * mix(0.7, 1, smooth(BURST - 0.02, BURST + 0.14, t));
    if (!body) {
      this.mouth.copy(this.head);
      fx.halo(this.head, 0.05 * this.size, GOLD, live);
      fx.halo(this.head, 0.018 * this.size, WHITE, live);
      this.band(0, this.head, 0.03 * this.size * live, GOLD, dt);
      return;
    }
    // 옆구리와 옆얼굴이 사람에게 보이게 몸을 기울인다
    const roll = smooth(this.lead - 0.14, this.lead + 0.08, t) * (1 - smooth(this.last, this.last + 0.2, t)) * 0.55;
    lean.set(-fx.eye.x, 0, -fx.eye.z).normalize().multiplyScalar(roll);
    this.up.add(lean);
    const wild = smooth(this.last, this.last + 0.4, t);
    const swim = smooth(0.3, 0.6, t);
    body.skin.uGone.value = gone;
    body.skin.uHeat.value = 0.55 * (1 - smooth(BURST, BURST + 0.2, t)) + 0.24 * smooth(this.lead - 0.05, this.lead + 0.1, t) + 1.1 * smooth(this.last + 0.1, this.last + 0.45, t);
    body.spine.set({
      body: (d, o, b) => void (path.at(s - d, o, b), b.addScaledVector(lean, 1 - smooth(0.12, 0.34, d))),
      face: this.face,
      up: this.up,
      scale: S,
      raise: 0.62,
      sway: swim * mix(0.2, 0.4, wild),
      heave: swim * mix(0.24, 0.32, wild),
      beat: t * 13,
      dt,
    });
    const { spine } = body;
    this.mouth.copy(spine.head).addScaledVector(spine.face, MOUTH.ahead * S).addScaledVector(spine.up, MOUTH.up * S);
    for (let i = 0; i < SAMPLES; i += 4) {
      const o = spine.points[i]!;
      if (o.y > BOARD.top) fx.field.shade(o.x, o.z, 0.4 * S * clamp(1.25 - (i * spine.step) / 14), o.y - BOARD.top, 0.72 * live);
    }
    p.copy(spine.head).addScaledVector(spine.face, 0.35 * S);
    fx.field.shade(p.x, p.z, 0.6 * S, p.y - BOARD.top, 0.78 * live);
    // 몸을 감고 도는 금빛 띠
    for (let i = 0; i < 2; i++) {
      this.around(1.8 + i * 4.6, t * 13 + i * 2.6, 0.036 * this.size, p);
      if (p.y > BOARD.top) this.band(i, p, 0.0075 * live, i ? WARM : GOLD, dt);
    }
    // 흩어지는 자리에서 빛 알갱이가 날린다
    if (gone > 0 && live > 0) {
      const front = 11.5 - (gone * 1.95 - 0.62) / 0.055;
      for (let n = dt * 660 * fx.much * fx.rnd(); n > 0; n--) {
        const i = Math.round(clamp((front + (fx.rnd() - 0.5) * 7) / spine.step, 0, SAMPLES - 1));
        fx.drip(spine.points[i]!, 0.34 * S, fx.rnd() < 0.8 ? GOLD : WARM, 0.0014, 0.9, 0.2);
      }
    }
  }
  private band(i: number, at: THREE.Vector3, wide: number, hue: Hue, dt: number): void {
    if ((this.bands[i] ?? -1) < 0) this.bands[i] = this.w.fx.ribbon();
    this.w.fx.lead(this.bands[i]!, at, wide, hue, dt);
  }

  /** 줄을 따라 쏟아지는 빛 */
  private shine(dt: number): void {
    const { t, half } = this;
    const { fx } = this.w;
    const { wide } = this.f;
    const breath = smooth(this.lead - 0.09, this.lead + 0.02, t) * (1 - smooth(this.last + 0.02, this.last + 0.16, t));
    if (breath <= 0) return;
    const u = clamp(-half + ((t - this.lead) / this.pace) * CELL, -half - 0.02, half + 0.01);
    this.place(u, BOARD.top, 0, this.aim);
    const flick = 0.9 + 0.1 * Math.sin(t * 47);
    for (let i = 0; i < wide; i++) {
      this.place(u, 0, (i - (wide - 1) / 2) * CELL, p);
      fx.field.light(p.x, p.z, 0.044, 3 * breath * flick, 2 * breath * flick, 0.6 * breath);
      fx.halo(p.setY(BOARD.top + 0.02), 0.075, GOLD, 0.42 * breath);
    }
    fx.light(p.copy(this.aim).setY(BOARD.top + 0.05), GOLD, 1.05 * breath * flick);
    const far = this.aim.distanceTo(this.mouth);
    dir.copy(this.aim).sub(this.mouth).normalize();
    this.owed += dt * 105 * fx.much * Math.sqrt(wide);
    const { rnd } = fx;
    while (this.owed > 1) {
      this.owed--;
      if (rnd() < 0.5) {
        p.copy(this.mouth).addScaledVector(dir, rnd() * 0.02);
        v.copy(dir).multiplyScalar(Math.max(0.5, far * 6) * (0.8 + rnd() * 0.35));
        v.x += (rnd() - 0.5) * 0.3 * wide;
        v.z += (rnd() - 0.5) * 0.3 * wide;
        fx.puff(p, v, 0.26 + rnd() * 0.16, 0.006, 0.019 * this.size, GOLD, 0.8);
      } else {
        this.place(0, 0, 0, q);
        this.place(0.24 + rnd() * 0.2, 0.22 + rnd() * 0.22, 0, v).sub(q);
        this.place(Math.max(-half, u - rnd() * 0.08), BOARD.top + 0.012 + rnd() * 0.02, (rnd() - 0.5) * wide * CELL, p);
        fx.puff(p, v, 0.36 + rnd() * 0.2, 0.008, 0.02 * this.size, rnd() < 0.8 ? GOLD : JADE, 0.6);
      }
      fx.motes.throw(p.x, p.y, p.z, v.x * 0.6 + (rnd() - 0.5) * 0.3, v.y * 0.5 + 0.1 + rnd() * 0.3, v.z * 0.6 + (rnd() - 0.5) * 0.3, 0.4 + rnd() * 0.5, 0.0007 + rnd() * 0.001, rnd(), rnd() < 0.8 ? GOLD : JADE);
    }
    // 줄을 감고 달리는 빛의 소용돌이
    for (let i = 0; i < 4; i++) {
      const a = t * 15 + (i / 4) * 6.283;
      const r = (0.026 + 0.008 * (i % 2)) * (wide > 1 ? 2.2 : 1);
      this.place(u + 0.012 - (i % 3) * 0.008, BOARD.top + 0.04 + Math.sin(a) * r * 0.8, Math.cos(a) * r, p);
      this.band(2 + i, p, (i % 2 ? 0.013 : 0.008) * this.size * breath, i % 3 === 1 ? JADE : i % 2 ? WARM : GOLD, dt);
    }
  }
  /** 머리에서 d만큼 뒤, 용의 몸을 두른 고리 위의 자리 */
  private around(d: number, a: number, r: number, out: THREE.Vector3): THREE.Vector3 {
    if (!this.body) return out.copy(this.head).add(q.set(Math.cos(a) * r, 0, Math.sin(a) * r));
    const { points, backs, step } = this.body.spine;
    const f = clamp(d / step, 1, SAMPLES - 2.01);
    const i = Math.floor(f);
    out.lerpVectors(points[i]!, points[i + 1]!, f - i);
    q.subVectors(points[i - 1]!, points[i + 1]!).normalize();
    up.lerpVectors(backs[i]!, backs[i + 1]!, f - i);
    q.cross(up);
    return out.addScaledVector(q, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
  }
  /** 판을 뚫고 나오는 순간 */
  private burst(x: number, z: number): void {
    const { fx, ground, flock } = this.w;
    this.w.cue('dragonBurst', x);
    ground.thump(x, z, 0.5, 0.07);
    fx.shake(0.55);
    fx.ring(x, z, GOLD, 2.4, 0.62, 0.42, 0.014, 0, 0.025);
    fx.rays.beam(x, z, fx.clock, 0.6, 0.2, 0.026, GOLD);
    fx.spray(p.set(x, BOARD.top + 0.006, z), 60, GOLD, 0.5, 1.1, 0.8, 0.0012, WARM);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283 + fx.rnd() * 0.4;
      fx.puff(p.set(x + Math.cos(a) * 0.017, BOARD.top + 0.004, z + Math.sin(a) * 0.017), v.set(Math.cos(a) * 0.22, 0.2 + fx.rnd() * 0.3, Math.sin(a) * 0.22), 0.26 + fx.rnd() * 0.2, 0.0075, 0.02, GOLD);
    }
    flock.shove(xOf(this.home), yOf(this.home), 4, 1.8, 0.5);
    flock.ripple(x, z, 0.62, 0.16, 0.26);
  }

  claims(_id: number, c: number): number {
    const row = this.f.dir === 'h';
    if (Math.abs((row ? yOf(c) : xOf(c)) - this.f.line) > (this.f.wide - 1) / 2) return -1;
    const i = row ? xOf(c) : yOf(c);
    return this.from + (this.lead + (this.f.back ? (row ? W : H) - 1 - i : i) * this.pace) * TICKS;
  }
  cheer(x: number, z: number, out: THREE.Vector2): number {
    if (this.t < 0.02 || this.t > this.over - 0.15) return 0;
    const at = this.t < BURST ? p.set(spotX(xOf(this.home)), 0, spotZ(yOf(this.home))) : this.head;
    return smooth(0.24, 0.05, toward(x, z, at.x, at.z, out));
  }
  /** 용의 몸을 감고 함께 오른다 */
  guide(o: Soul, a: number, out: THREE.Vector3): boolean {
    const i = o.i % 7;
    const late = smooth(this.last + 0.2, this.over, this.t);
    this.around(0.8 + Math.min(1, a) * (4.6 - i * 0.5), SOUL.spin * Math.max(0, a - 0.2) + 0.25 + (i % 2) * 0.35 + i * 0.4, SOUL.wide * this.size * (1 + late * 0.7), out);
    out.y += late * late * 0.05;
    return !this.done;
  }
  end(): void {
    if (this.body) this.w.zoo.back(this.body);
  }
}
const p = new V();
const q = new V();
const v = new V();
const up = new V();
const dir = new V();
const lean = new V();
const v3 = new V();
const UP = new V(0, 1, 0);
