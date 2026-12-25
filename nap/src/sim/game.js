// 규칙: 놓기, 합치기, 점수, 끝. 화면과 시계를 모른다: step()을 부른 만큼만 흐른다.
// 씨앗과 "몇 번째 걸음에 어디에 놓았나"가 같으면 판도 같다.
import { ANIMALS, PHYSICS, RULES, BASKET, WHALE } from '../numbers.js';
import { World } from './physics.js';
import { Rng } from './rng.js';

const TICKS = PHYSICS.rate;
const secs = (/** @type {number} */ s) => Math.round(s * TICKS);

/** 놓을 동물의 차례. 어떻게 두든 씨앗이 같으면 같다 (나중에 모두가 같은 차례를 받는다) */
export class Order {
  /** @param {number} seed */
  constructor(seed) {
    this.rng = new Rng(seed);
    this.sum = RULES.odds.reduce((a, b) => a + b, 0);
  }
  next() {
    let k = this.rng.next() * this.sum;
    for (let i = 0; i < RULES.odds.length; i++) if ((k -= /** @type {number} */ (RULES.odds[i])) < 0) return i;
    return 0;
  }
}

/**
 * @typedef {import('./physics.js').Body} Body
 * @typedef {{ born: number, landed: number, dropped: boolean, over: number }} Life born = 태어난 걸음, landed = 처음 닿은 걸음(-1은 아직), dropped = 놓은 뒤 한 번도 합쳐지지 않음, over = 테두리 위에 있은 걸음
 * @typedef {Body & Life} Piece
 * @typedef {{ type: 'drop', id: number, kind: number }
 *   | { type: 'land', id: number, x: number, y: number, speed: number }
 *   | { type: 'hit', a: number, b: number, x: number, y: number, nx: number, ny: number, speed: number }
 *   | { type: 'merge', from: [number, number], id: number, kind: number, x: number, y: number, chain: number, points: number, at: [number, number, number, number] }
 *   | { type: 'whales', from: [number, number], x: number, y: number, chain: number, points: number, at: [number, number, number, number] }
 *   | { type: 'end', id: number }} Happening
 */

export class Game {
  /** @param {number} seed */
  constructor(seed) {
    this.seed = seed >>> 0;
    this.order = new Order(this.seed);
    this.world = new World();
    /** 놓을 때의 아주 작은 흔들림: 똑같은 자리에 쌓아도 탑이 꼿꼿이 서 있지 않게 */
    this.sway = new Rng(this.seed ^ 0x9e3779b9);
    this.held = this.order.next();
    this.next = this.order.next();
    this.tick = 0;
    /** 다음 동물을 놓을 수 있을 때까지 남은 걸음 */
    this.wait = 0;
    this.score = 0;
    this.drops = 0;
    this.chain = 0;
    this.chainAt = -1e9;
    this.biggest = 0;
    this.over = false;
    /** @type {Happening[]} 있었던 일. 화면이 가져가며 비운다 */
    this.events = [];
  }

  /** @returns {Piece[]} */
  get pieces() {
    return /** @type {Piece[]} */ (this.world.bodies);
  }

  get seconds() {
    return this.tick / TICKS;
  }

  /** 놓을 수 있는 자리로 @param {number} x @param {number} [kind] */
  aim(x, kind = this.held) {
    const { r } = /** @type {typeof ANIMALS[number]} */ (ANIMALS[kind]);
    return Math.max(r, Math.min(BASKET.w - r, x));
  }

  /** 들고 있는 동물을 놓는다. 아직 못 놓으면 null @param {number} x */
  drop(x) {
    if (this.over || this.wait > 0 || !Number.isFinite(x)) return null;
    const piece = this.put(this.held, this.aim(x + (this.sway.next() - 0.5) * 0.05), -RULES.dropFrom);
    piece.dropped = true;
    this.events.push({ type: 'drop', id: piece.id, kind: piece.kind });
    this.drops++;
    this.held = this.next;
    this.next = this.order.next();
    this.wait = secs(RULES.wait);
    return piece;
  }

  /** 아무 데나 하나 놓는다 (놓기, 합치기, 시험) @param {number} kind @param {number} x @param {number} y @param {number} [from] @returns {Piece} */
  put(kind, x, y, from) {
    const { r } = /** @type {typeof ANIMALS[number]} */ (ANIMALS[kind]);
    if (kind > this.biggest) this.biggest = kind;
    return Object.assign(this.world.add(kind, r, x, y, from), { born: this.tick, landed: -1, dropped: false, over: 0 });
  }

  /** 곧게 떨어지면 어느 높이에서 처음 닿는가 @param {number} x @param {number} [kind] */
  landing(x, kind = this.held) {
    const { r } = /** @type {typeof ANIMALS[number]} */ (ANIMALS[kind]);
    const { w, h, corner } = BASKET;
    let y = h - r;
    if (r < corner && (x < corner || x > w - corner)) {
      const dx = x < corner ? corner - x : x - (w - corner);
      const d = corner - r;
      y = Math.min(y, h - corner + Math.sqrt(Math.max(0, d * d - dx * dx)));
    }
    /** @type {Piece | null} */
    let on = null;
    for (const p of this.pieces) {
      const s = p.r + r;
      const dx = p.x - x;
      if (dx >= s || dx <= -s || p.y < -RULES.dropFrom) continue;
      const top = p.y - Math.sqrt(s * s - dx * dx);
      if (top < y) {
        y = top;
        on = p;
      }
    }
    return { y: Math.max(y, -RULES.dropFrom), on };
  }

  step() {
    if (this.over) return;
    this.tick++;
    if (this.wait > 0) this.wait--;
    this.world.step((c, speed) => {
      const { a, b } = c;
      this.events.push({ type: 'hit', a: a.id, b: b ? b.id : 0, x: a.x - c.nx * a.r, y: a.y - c.ny * a.r, nx: c.nx, ny: c.ny, speed });
    });
    for (const p of this.pieces) {
      if (p.landed < 0 && p.touching) {
        p.landed = this.tick;
        this.events.push({ type: 'land', id: p.id, x: p.x, y: p.y, speed: Math.sqrt(p.vx * p.vx + p.vy * p.vy) });
      }
    }
    this.merge();
    this.rim();
  }

  merge() {
    const rest = secs(PHYSICS.mergeRest);
    const ready = (/** @type {Piece} */ p) => p.dropped || this.tick - p.born >= rest;
    /** @type {{ a: Piece, b: Piece, gap: number }[]} */
    const pairs = [];
    for (const c of this.world.contacts) {
      if (!c.b || c.a.kind !== c.b.kind) continue;
      const a = /** @type {Piece} */ (c.a);
      const b = /** @type {Piece} */ (c.b);
      const gap = World.gap(c);
      if (gap <= 0.02 && ready(a) && ready(b)) pairs.push({ a, b, gap });
    }
    if (!pairs.length) return;
    // 셋이 한꺼번에 닿으면 가장 바짝 붙은 둘만, 같으면 먼저 온 것부터
    pairs.sort((p, q) => p.gap - q.gap || p.a.id - q.a.id || p.b.id - q.b.id);
    /** @type {Set<Piece>} */
    const used = new Set();
    for (const { a, b } of pairs) {
      if (used.has(a) || used.has(b)) continue;
      used.add(a).add(b);
      this.join(a, b);
    }
  }

  /** @param {Piece} a @param {Piece} b */
  join(a, b) {
    // 방금 놓은 동물이 바로 닿아 합쳐지면 새로 시작, 그 뒤로 이어지면 연달아
    const direct = [a, b].some((p) => p.dropped && this.tick - p.landed < secs(0.25));
    this.chain = !direct && this.tick - this.chainAt <= secs(RULES.chainWithin) ? this.chain + 1 : 1;
    this.chainAt = this.tick;
    const times = Math.min(RULES.chainMost, 1 + RULES.chainMore * (this.chain - 1));
    const kind = a.kind + 1;
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    /** @type {[number, number, number, number]} */
    const at = [a.x, a.y, b.x, b.y];
    const vx = (a.vx + b.vx) / 4;
    const vy = (a.vy + b.vy) / 4;
    this.world.remove(a);
    this.world.remove(b);

    if (a.kind === WHALE) {
      const points = RULES.whales * times;
      this.score += points;
      this.events.push({ type: 'whales', from: [a.id, b.id], x, y, chain: this.chain, points, at });
      return;
    }
    const { r, points: base } = /** @type {typeof ANIMALS[number]} */ (ANIMALS[kind]);
    const from = a.full;
    const p = this.put(kind, Math.max(from, Math.min(BASKET.w - from, x)), Math.min(BASKET.h - from, y), from);
    p.vx = vx;
    p.vy = vy - PHYSICS.hop;
    // 이미 바구니 안의 동물이다
    p.landed = this.tick;
    for (const o of this.pieces) {
      if (o === p) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const near = 1 - (d - r - o.r) / 0.5;
      if (near <= 0 || d < 1e-6) continue;
      const v = (PHYSICS.shove * Math.min(1, near)) / d;
      o.vx += dx * v;
      o.vy += dy * v;
    }
    const points = base * times;
    this.score += points;
    this.events.push({ type: 'merge', from: [a.id, b.id], id: p.id, kind, x: p.x, y: p.y, chain: this.chain, points, at });
  }

  /** 테두리 위에 계속 있으면 끝. 떨어지는 중이거나 잠깐 튀어 오른 것은 세지 않는다 */
  rim() {
    const most = secs(RULES.overFor);
    for (const p of this.pieces) {
      if (p.landed >= 0 && p.y - p.r < -RULES.overBy) p.over++;
      else if (p.over > 0) p.over = Math.max(0, p.over - 3);
      if (p.over >= most) {
        this.over = true;
        this.events.push({ type: 'end', id: p.id });
        return;
      }
    }
  }

  /** 가라앉은 동물 가운데 가장 높은 꼭대기에서 테두리까지 남은 길이 (넘으면 0보다 작다) */
  room() {
    let room = BASKET.h;
    for (const p of this.pieces) if (p.landed >= 0 && this.tick - p.landed > secs(0.5) && p.y - p.r < room) room = p.y - p.r;
    return room;
  }
}
