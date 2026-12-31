// 두 손(과 컨트롤러의 장갑)으로 풍선 치기. 손의 마디마다 공을 하나씩 달고, 지난 장면에서 지금까지 지나온 길로 닿았는지 본다:
// 아무리 빠른 손도 풍선을 뚫고 지나가지 않는다. 자리는 코트의 길이로, 손의 빠르기는 방의 m/s로 잰다.
import { HAND } from '../numbers.ts';
import { BALL, type Touch, type Vec } from '../sim/index.js';
import { JOINTS, WRIST, type HandJoints } from './hand-joints.ts';

/** 손바닥 한가운데가 비지 않게 손목과 손가락 뿌리 사이에 더하는 공: [이 마디, 저 마디] */
const BETWEEN = [[WRIST, 11], [6, 5], [11, 10], [16, 15], [21, 20], [11, 16]] as const; // prettier-ignore
const MOST = JOINTS + BETWEEN.length;
/** 컨트롤러 장갑: 손잡이에서 본 자리와 반지름 (view/glove.ts의 모습과 맞다) */
export const PAD = [[0, 0, 0.012, 0.046], [0, -0.002, -0.036, 0.044], [0, -0.006, -0.078, 0.034]] as const; // 임시값
const PAST = 8;

const { abs, exp, hypot, max, min, sign, sqrt } = Math;

/** 방의 점을 코트의 점으로 (그 자리에서 바꾼다) */
export type ToField = (v: Vec) => Vec;

export class Paddle {
  /** 0 왼손, 1 오른손 */
  readonly hand: 0 | 1;
  /** 공의 수. 0이면 손이 없다 */
  n = 0;
  readonly now = new Float32Array(MOST * 3);
  readonly was = new Float32Array(MOST * 3);
  /** 코트의 길이로 잰 반지름 */
  readonly r = new Float32Array(MOST);
  /** 앞 장면의 자리가 있다 */
  moving = false;
  /** 다시 칠 수 있다 */
  free = true;
  /** 마지막으로 친 공과 그때의 빠르기, 친 때 */
  private last = 0;
  private hard = 0;
  private hitAt = -9;
  /** 지난 몇 장면 */
  private readonly past = Array.from({ length: PAST }, () => ({ t: 0, p: new Float32Array(MOST * 3) }));
  private count = 0;
  private head = 0;
  private readonly v: Vec = { x: 0, y: 0, z: 0 };

  constructor(hand: 0 | 1) {
    this.hand = hand;
  }

  /** 손바닥 한가운데 (코트의 좌표). 손이 없으면 null */
  middle(out: Vec): Vec | null {
    if (!this.n) return null;
    // 손목과 가운뎃손가락 뿌리의 가운데, 컨트롤러는 장갑의 가운데 공
    const [a, b] = this.n === PAD.length ? [3, 3] : [WRIST * 3, 11 * 3];
    out.x = (this.now[a]! + this.now[b]!) / 2;
    out.y = (this.now[a + 1]! + this.now[b + 1]!) / 2;
    out.z = (this.now[a + 2]! + this.now[b + 2]!) / 2;
    return out;
  }

  /** 손이 사라졌거나 코트가 움직였다: 지나온 길을 잊는다 */
  forget(): void {
    this.n = this.count = 0;
    this.moving = false;
  }

  private begin(n: number): void {
    if (this.n !== n) this.forget();
    else {
      this.was.set(this.now);
      this.moving = true;
    }
    this.n = n;
  }
  private put(i: number, x: number, y: number, z: number, r: number, to: ToField, scale: number): void {
    const { v } = this;
    v.x = x;
    v.y = y;
    v.z = z;
    to(v);
    this.now[i * 3] = v.x;
    this.now[i * 3 + 1] = v.y;
    this.now[i * 3 + 2] = v.z;
    this.r[i] = r / scale;
  }
  private keep(t: number, scale: number): void {
    // 사람의 손이 낼 수 없는 빠르기면 손을 잘못 본 것이다: 지나온 길로 치지 않는다
    if (this.moving && this.count) {
      const far = hypot(this.now[0]! - this.was[0]!, this.now[1]! - this.was[1]!, this.now[2]! - this.was[2]!) * scale;
      if (far > HAND.jump * max(1 / 90, t - this.time)) {
        this.moving = false;
        this.count = 0;
      }
    }
    this.head = (this.head + 1) % PAST;
    const h = this.past[this.head]!;
    h.t = t;
    h.p.set(this.now);
    this.count = min(PAST, this.count + 1);
  }

  /** 손의 마디들 */
  joints(j: HandJoints, t: number, to: ToField, scale: number): void {
    if (!j.valid) return this.forget();
    this.begin(MOST);
    const m = j.mats;
    for (let i = 0; i < JOINTS; i++) this.put(i, m[i * 16 + 12]!, m[i * 16 + 13]!, m[i * 16 + 14]!, max(0.007, min(0.02, j.radii[i]!)), to, scale);
    BETWEEN.forEach(([a, b], k) => {
      const [p, q] = [a * 16 + 12, b * 16 + 12];
      this.put(JOINTS + k, (m[p]! + m[q]!) / 2, (m[p + 1]! + m[q + 1]!) / 2, (m[p + 2]! + m[q + 2]!) / 2, 0.017, to, scale);
    });
    this.keep(t, scale);
  }
  /** 컨트롤러: 손잡이의 자리와 방향 (4x4) */
  pad(g: Float32Array, t: number, to: ToField, scale: number): void {
    this.begin(PAD.length);
    PAD.forEach(([x, y, z, r], i) => this.put(i, g[0]! * x + g[4]! * y + g[8]! * z + g[12]!, g[1]! * x + g[5]! * y + g[9]! * z + g[13]!, g[2]! * x + g[6]! * y + g[10]! * z + g[14]!, r, to, scale));
    this.keep(t, scale);
  }

  /** 공 i의 빠르기: 마지막 HAND.window초의 평균 (방의 m/s, 방향은 코트에서 본 것) */
  speed(i: number, scale: number, out: Vec): number {
    out.x = out.y = out.z = 0;
    if (this.count < 2) return 0;
    const a = this.past[this.head]!;
    let b = a;
    for (let k = 1; k < this.count; k++) {
      b = this.past[(this.head - k + PAST) % PAST]!;
      if (a.t - b.t >= HAND.window) break;
    }
    const k = scale / max(0.004, a.t - b.t);
    out.x = (a.p[i * 3]! - b.p[i * 3]!) * k;
    out.y = (a.p[i * 3 + 1]! - b.p[i * 3 + 1]!) * k;
    out.z = (a.p[i * 3 + 2]! - b.p[i * 3 + 2]!) * k;
    return hypot(out.x, out.y, out.z);
  }

  /** 쳤다: 이 손은 rest가 참이라고 할 때까지 다시 치지 않는다 */
  used(i: number, speed: number): void {
    this.free = false;
    this.last = i;
    this.hard = speed;
    this.hitAt = this.time;
  }
  private get time(): number {
    return this.past[this.head]!.t;
  }
  /** 이 손이 친 뒤 지난 시간 */
  get since(): number {
    return this.time - this.hitAt;
  }
  /** 친 손이 풍선에서 떨어졌고, 휘두르기를 멈췄는지. 한 번 휘두르는 동안 느려진 풍선을 따라잡아도 두 번 친 것이 아니다 */
  rest(b: Vec, scale: number): void {
    if (this.gap(b) <= HAND.apart / scale) return;
    if (this.since > HAND.swing || this.speed(this.last, scale, this.v) < max(HAND.still, this.hard * 0.5)) this.free = true;
  }

  /** 풍선 겉에서 손까지의 거리 (코트의 길이). 닿아 있으면 0보다 작다 */
  gap(b: Vec): number {
    let best = Infinity;
    for (let i = 0; i < this.n; i++) best = min(best, hypot(this.now[i * 3]! - b.x, this.now[i * 3 + 1]! - b.y, this.now[i * 3 + 2]! - b.z) - this.r[i]! - BALL.r);
    return best;
  }

  /**
   * 장면의 k 때에 손 전체가 풍선의 어느 쪽에 있는지: 손에서 풍선 쪽(길이 1)을 마디마다 구해 가까운 것일수록 많이 섞는다.
   * 넓은 손바닥은 어느 마디가 먼저 닿든 손바닥이 보는 쪽이 되고, 손끝으로 옆을 치면 그 손끝의 쪽이 된다
   */
  faces(k: number, b: Vec, scale: number, out: Vec): void {
    const { now, was, r } = this;
    const from = this.moving ? was : now;
    const at = (i: number): number => from[i]! + (now[i]! - from[i]!) * k;
    out.x = out.y = out.z = 0;
    let first = Infinity;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < this.n; i++) {
        const [x, y, z] = [b.x - at(i * 3), b.y - at(i * 3 + 1), b.z - at(i * 3 + 2)];
        const far = hypot(x, y, z) || 1;
        const gap = far - r[i]!;
        if (!pass) first = min(first, gap);
        else {
          const w = exp(((first - gap) * scale) / HAND.patch) / far;
          out.x += x * w;
          out.y += y * w;
          out.z += z * w;
        }
      }
    const len = hypot(out.x, out.y, out.z) || 1;
    out.x /= len;
    out.y /= len;
    out.z /= len;
  }

  /**
   * 풍선이 b0에서 b1로 가는 동안 손이 was에서 now로 움직이며 처음 닿는 곳. 없으면 거짓.
   * k = 장면의 어디쯤인지 0~1, i = 닿은 공, n = 손에서 풍선 쪽
   */
  meets(b0: Vec, b1: Vec, out: Meet): boolean {
    out.k = 2;
    for (let i = 0; i < this.n; i++) {
      const from = this.moving ? this.was : this.now;
      const [x, y, z] = [b0.x - from[i * 3]!, b0.y - from[i * 3 + 1]!, b0.z - from[i * 3 + 2]!];
      const [dx, dy, dz] = [b1.x - this.now[i * 3]! - x, b1.y - this.now[i * 3 + 1]! - y, b1.z - this.now[i * 3 + 2]! - z];
      const R = this.r[i]! + BALL.r;
      const c = x * x + y * y + z * z - R * R;
      let k = 0;
      if (c > 0) {
        const a = dx * dx + dy * dy + dz * dz;
        const b = x * dx + y * dy + z * dz;
        const d = b * b - a * c;
        if (b >= 0 || d < 0) continue;
        k = (-b - sqrt(d)) / a;
        if (k > 1) continue;
      }
      if (k >= out.k) continue;
      out.k = k;
      out.i = i;
      const [nx, ny, nz] = [x + dx * k, y + dy * k, z + dz * k];
      const len = hypot(nx, ny, nz) || 1;
      out.n.x = nx / len;
      out.n.y = ny / len;
      out.n.z = nz / len;
    }
    return out.k <= 1;
  }
}

export interface Meet {
  k: number;
  i: number;
  n: Vec;
}

const strength = (off: number, [from, full]: readonly [number, number]): number => max(0, min(1, (off - from) / (full - from)));

/** 손놀림 → 손짓. v = 손의 빠르기(방의 m/s), n = 손에서 풍선 쪽, speed = v의 크기, face = 손 전체에서 풍선 쪽 (없으면 가운데를 친 것으로) */
export function swing(v: Vec, n: Vec, speed: number, face?: Vec): Touch {
  if (speed < HAND.still) return { kind: 'tap', dx: n.x * 0.8, dz: n.z * 0.8, power: 0 };
  const { side, top } = face ? twist(v, face) : { side: 0, top: 0 };
  // 옆을 친 풍선은 손이 간 쪽으로 곧게 떠났다가 휜다: 닿은 자리의 바깥쪽을 덜 섞는다
  const q = HAND.normal * (1 - max(abs(side), top));
  let [x, y, z] = [(v.x / speed) * (1 - q) + n.x * q, (v.y / speed) * (1 - q) + n.y * q, (v.z / speed) * (1 - q) + n.z * q];
  const len = hypot(x, y, z) || 1;
  x /= len;
  y /= len;
  z /= len;
  // 위에서 내려찍은 손: 풍선이 위로 튀는 대신 앞으로 간다 (내리치기)
  if (y < -0.5 && speed >= HAND.slow) z = min(z, -0.5);
  const flat = hypot(x, z);
  const power = max(0, min(1, (speed - HAND.slow) / (HAND.fast - HAND.slow)));
  if (-z >= HAND.forward || (flat >= HAND.flat && speed >= HAND.slow)) return { kind: 'push', dx: x / flat, dz: z / flat, power, side, top };
  return { kind: 'tap', dx: x, dz: z, power };
}

/** 손이 가는 쪽에서 볼 때 풍선의 어디를 쳤는지: 오른쪽(+)과 왼쪽(-), 위쪽 */
function twist(v: Vec, face: Vec): { side: number; top: number } {
  const speed = hypot(v.x, v.y, v.z) || 1;
  const [x, y, z] = [v.x / speed, v.y / speed, v.z / speed];
  // 풍선 가운데에서 손 쪽으로 본 것에서, 손이 가는 쪽의 몫을 뺀다
  const along = -(face.x * x + face.y * y + face.z * z);
  const [cx, cy, cz] = [-face.x - along * x, -face.y - along * y, -face.z - along * z];
  const flat = hypot(x, z);
  const [fx, fz] = flat > 0.2 ? [x / flat, z / flat] : [0, -1];
  const beside = cx * -fz + cz * fx;
  // 가는 쪽에 직각인 위쪽. 곧장 내려찍은 손에는 위쪽이 없다
  const up = flat > 0.2 ? cy / flat : 0;
  return { side: sign(beside) * strength(abs(beside), HAND.side), top: strength(up, HAND.top) };
}
