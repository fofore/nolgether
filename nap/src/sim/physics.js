// 동그라미만 다루는 작은 물리. 화면을 모른다.
// 더하기·빼기·곱하기·나누기·제곱근만 써서 어느 기기에서나 끝자리까지 같다: 나중에 모두가 같은 판을 두고, 서버가 다시 굴려 볼 수 있다.
// 푸는 법: 닿은 곳마다 밀어내는 힘을 여러 번 고쳐 가며 맞추고(지난번 힘에서 시작), 겹친 만큼은 부드럽게 밀어낸 뒤 그 빠르기는 지운다.
import { PHYSICS as P, BASKET } from '../numbers.js';

export const STEP = 1 / P.rate;
/** 이만큼 떨어져 있어도 곧 닿을 것으로 보고 함께 푼다 (빨라도 뚫고 지나가지 않게) */
const NEAR = 0.3;
const SLOP = 0.012;
const STILL = 0.06;
/** 받쳐 주는 쪽이 하나뿐인 것은 훨씬 더 멈춰 있어야 멈춘 것으로 본다 (막 기울기 시작한 것일 수 있다) */
const STILL_ALONE = 0.015;
const STILL_FOR = P.rate;

// 겹침을 밀어내는 부드러움
const W = 2 * 3.14159265 * 60;
const A1 = 2 * 10 + STEP * W;
const A2 = STEP * W * A1;
const SOFT = { rate: W / A1, mass: A2 / (1 + A2), keep: 1 / (1 + A2) };

/**
 * @typedef {{ id: number, kind: number, x: number, y: number, px: number, py: number, vx: number, vy: number, w: number, r: number, full: number, grow: number, im: number, ii: number, touching: number, held: number }} Body  held = 아래에서 받쳐 주는 쪽 (1 왼쪽, 2 오른쪽, 3 양쪽)
 * @typedef {{ a: Body, b: Body | null, side: number, nx: number, ny: number, gap: number, before: number, n: number, t: number, most: number, mn: number, mt: number, seen: number }} Contact
 */

export class World {
  constructor() {
    /** @type {Body[]} */
    this.bodies = [];
    /** @type {Contact[]} 이번에 닿은(닿을) 곳 */
    this.contacts = [];
    /** @type {Map<number, Contact>} */
    this.kept = new Map();
    this.ids = 0;
    this.tick = 0;
    this.quiet = 0;
  }

  /** 모두 멈춰 있어서 계산을 쉬는 중 */
  get asleep() {
    return this.quiet >= STILL_FOR;
  }

  wake() {
    this.quiet = 0;
  }

  /**
   * @param {number} kind @param {number} full 다 자란 반지름 @param {number} x @param {number} y
   * @param {number} [from] 처음 반지름 (작게 시작해서 부푼다)
   * @returns {Body}
   */
  add(kind, full, x, y, from = full) {
    const m = full * full;
    /** @type {Body} */
    const b = { id: ++this.ids, kind, x, y, px: x, py: y, vx: 0, vy: 0, w: 0, r: from, full, grow: (full - from) / (P.grow * P.rate), im: 1 / m, ii: 2 / (m * full * full), touching: 0, held: 0 };
    this.bodies.push(b);
    this.wake();
    return b;
  }

  /** @param {Body} b */
  remove(b) {
    this.bodies.splice(this.bodies.indexOf(b), 1);
    this.wake();
  }

  /** @param {number} key @param {Body} a @param {Body | null} b @param {number} side @param {number} nx @param {number} ny @param {number} gap */
  touch(key, a, b, side, nx, ny, gap) {
    let c = this.kept.get(key);
    if (!c) {
      c = { a, b, side, nx, ny, gap, before: 0, n: 0, t: 0, most: 0, mn: 0, mt: 0, seen: 0 };
      this.kept.set(key, c);
    }
    c.nx = nx;
    c.ny = ny;
    c.gap = gap;
    c.seen = this.tick;
    c.most = 0;
    const im = a.im + (b ? b.im : 0);
    const ir = a.ii * a.r * a.r + (b ? b.ii * b.r * b.r : 0);
    c.mn = 1 / im;
    c.mt = 1 / (im + ir);
    this.contacts.push(c);
  }

  /** 바구니의 벽, 바닥, 둥근 모서리. 벽은 테두리 위로도 이어진다 @param {Body} b */
  walls(b) {
    const { w, h, corner: c } = BASKET;
    const cy = h - c;
    if (b.y > cy && (b.x < c || b.x > w - c)) {
      const cx = b.x < c ? c : w - c;
      const dx = cx - b.x;
      const dy = cy - b.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const gap = c - d - b.r;
      if (d > 1e-6 && gap < NEAR) this.touch(-(b.id * 4), b, null, 0, dx / d, dy / d, gap);
      return;
    }
    if (b.x - b.r < NEAR) this.touch(-(b.id * 4 + 1), b, null, 1, 1, 0, b.x - b.r);
    if (w - b.x - b.r < NEAR) this.touch(-(b.id * 4 + 2), b, null, 2, -1, 0, w - b.x - b.r);
    if (h - b.y - b.r < NEAR) this.touch(-(b.id * 4 + 3), b, null, 3, 0, -1, h - b.y - b.r);
  }

  /** 어느 쪽에서 받치고 있나 @param {number} nx @param {number} ny @param {boolean} wall */
  static prop(nx, ny, wall) {
    if (ny > 0.2) return 0;
    if (nx > 0.03) return 1;
    if (nx < -0.03) return 2;
    return wall ? 3 : 0;
  }

  /** a가 b에서 멀어지는 빠르기 @param {Contact} c */
  static apart(c) {
    const { a, b } = c;
    return (a.vx - (b ? b.vx : 0)) * c.nx + (a.vy - (b ? b.vy : 0)) * c.ny;
  }

  /** @param {Contact} c @param {number} n 수직 힘 @param {number} t 옆으로 미는 힘 */
  static press(c, n, t) {
    const { a, b, nx, ny } = c;
    const x = nx * n - ny * t;
    const y = ny * n + nx * t;
    a.vx += x * a.im;
    a.vy += y * a.im;
    a.w -= t * a.r * a.ii;
    if (b) {
      b.vx -= x * b.im;
      b.vy -= y * b.im;
      b.w -= t * b.r * b.ii;
    }
  }

  /** @param {boolean} push 겹친 것을 밀어내는가 */
  solve(push) {
    for (const c of this.contacts) {
      const { a, b, nx, ny } = c;
      // 옆으로 미끄러지는 빠르기 → 마찰
      const vt = -(a.vx - (b ? b.vx : 0)) * ny + (a.vy - (b ? b.vy : 0)) * nx - a.w * a.r - (b ? b.w * b.r : 0);
      const room = P.friction * c.n;
      const t = Math.max(-room, Math.min(room, c.t - vt * c.mt));
      World.press(c, 0, t - c.t);
      c.t = t;

      let bias = 0;
      let mass = 1;
      let keep = 0;
      if (c.gap > 0) bias = c.gap * P.rate;
      else if (push) {
        bias = Math.max(SOFT.rate * Math.min(0, c.gap + SLOP), -P.push);
        mass = SOFT.mass;
        keep = SOFT.keep;
      }
      const n = Math.max(0, c.n - c.mn * mass * (World.apart(c) + bias) - keep * c.n);
      World.press(c, n - c.n, 0);
      c.n = n;
      if (n > c.most) c.most = n;
    }
  }

  /**
   * 한 걸음.
   * @param {(c: Contact, speed: number) => void} [hit] 새로 부딪힌 곳마다
   */
  step(hit) {
    const list = this.bodies;
    this.tick++;
    for (const b of list) {
      b.px = b.x;
      b.py = b.y;
      b.touching = 0;
    }
    if (this.asleep) return;
    for (const b of list) b.held = 0;

    for (const b of list) {
      if (b.r < b.full) b.r = Math.min(b.full, b.r + b.grow);
      if (b.vy < P.floaty) b.vy = Math.min(P.floaty, b.vy + P.gravity * STEP);
      const air = 1 - P.air * STEP;
      b.vx *= air;
      b.vy *= air;
      b.w *= 1 - P.spin * STEP;
    }

    this.contacts.length = 0;
    for (let i = 0; i < list.length; i++) {
      const a = /** @type {Body} */ (list[i]);
      for (let j = i + 1; j < list.length; j++) {
        const b = /** @type {Body} */ (list[j]);
        const dx = a.x - b.x;
        const reach = a.r + b.r + NEAR;
        if (dx > reach || dx < -reach) continue;
        const dy = a.y - b.y;
        const dd = dx * dx + dy * dy;
        if (dd >= reach * reach) continue;
        const d = Math.sqrt(dd);
        // 한 점에 겹치면 위아래로 가른다
        if (d < 1e-6) this.touch(a.id * 65536 + b.id, a, b, 0, 0, -1, -a.r - b.r);
        else this.touch(a.id * 65536 + b.id, a, b, 0, dx / d, dy / d, d - a.r - b.r);
      }
      this.walls(a);
    }
    for (const [key, c] of this.kept) if (c.seen !== this.tick) this.kept.delete(key);

    for (const c of this.contacts) c.before = World.apart(c);
    for (const c of this.contacts) World.press(c, c.n, c.t);
    for (let i = 0; i < P.rounds; i++) this.solve(true);
    for (const b of list) {
      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
    }
    for (const c of this.contacts) c.gap = World.gap(c);
    this.solve(false);

    // 튕김
    for (const c of this.contacts) {
      if (c.most <= 0) continue;
      c.a.touching++;
      c.a.held |= World.prop(c.nx, c.ny, !c.b);
      if (c.b) {
        c.b.touching++;
        c.b.held |= World.prop(-c.nx, -c.ny, false);
      }
      if (c.before > -P.bounceOver) continue;
      const n = Math.max(0, c.n - c.mn * (World.apart(c) + P.bounce * c.before));
      World.press(c, n - c.n, 0);
      c.n = n;
      hit?.(c, -c.before);
    }

    let still = true;
    for (const b of list) {
      const v = b.vx * b.vx + b.vy * b.vy;
      // 하나 위에 아슬아슬하게 선 것은 붙잡아 주지 않는다: 굴러 떨어져야 한다
      if (b.held === 3 && v < P.calmUnder * P.calmUnder) {
        b.vx *= P.calmKeep;
        b.vy *= P.calmKeep;
        b.w *= P.calmKeep;
      }
      const slow = b.held === 3 ? STILL : STILL_ALONE;
      if (v > slow * slow || b.r < b.full) still = false;
    }
    this.quiet = still ? this.quiet + 1 : 0;
    if (this.asleep) for (const b of list) b.vx = b.vy = b.w = 0;
  }

  /** @param {Contact} c */
  static gap(c) {
    const { a, b } = c;
    if (b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy) - a.r - b.r;
    }
    if (c.side === 1) return a.x - a.r;
    if (c.side === 2) return BASKET.w - a.x - a.r;
    if (c.side === 3) return BASKET.h - a.y - a.r;
    const cx = c.nx > 0 ? BASKET.corner : BASKET.w - BASKET.corner;
    const dx = cx - a.x;
    const dy = BASKET.h - BASKET.corner - a.y;
    return BASKET.corner - Math.sqrt(dx * dx + dy * dy) - a.r;
  }
}
