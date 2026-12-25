// 판을 그린다. 자리는 언제나 규칙(sim)이 알려 주는 대로이고, 여기서는 눌림·밀림·표정·터지는 모습만 더한다.
// 규칙이 알린 일(Ev)을 받아 효과로 바꾼다. 특수 동물의 큰 동작은 actors.ts.
import { COLOR, type FaceName, type PictureName } from '../art/pictures.ts';
import { BUZZ, FEEL, PACE, TICKS, UNIT } from '../numbers.js';
import { H, N, W, isSpecial, xOf, yOf, type Animal, type Special } from '../sim/kinds.js';
import type { Board, Ev, Piece } from '../sim/board.js';
import { startActor, type Actor } from './actors.ts';
import { Bits, rnd, round } from './bits.ts';
import { back, clamp, in2, mix, out3, part, smooth } from './ease.ts';
import type { Painter, Tint } from './gl.ts';

/** 동물 하나의 겉모습 */
interface Look {
  /** 눌림 (양수 = 납작) */
  sq: number;
  sqv: number;
  /** 밀려난 만큼 (칸) */
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  /** 태어난 때 (박), 특수 동물이 될 때의 튀어 오름 */
  born: number;
  /** 사라지는 모습과 그 시작 (박) */
  end: { how: 'pop' | 'merge' | Special | 'fired'; at: number; seat: number; ch: number } | null;
  /** 노려진 때 (여우불이 붙은 때, 호랑이가 노린 때). 이때부터 떤다 */
  marked: number;
  by: Special | null;
  /** 그려진 자리 (칸): 다음 장면과 효과가 쓴다 */
  x: number;
  y: number;
  blink: number;
}

export interface Fx {
  readonly bits: Bits;
  readonly calm: boolean;
  /** 화면 흔들기 */
  shake(power: number): void;
  /** 둘레를 밀어낸다 */
  shove(x: number, y: number, reach: number, power: number): void;
  /** 지금 이 동물이 보이는 자리 */
  where(id: number, at: number): { x: number; y: number };
  /** 판을 어둡게 (0~1), 이 박까지 */
  dim(power: number, until: number): void;
  mark(id: number, tick: number, by: Special): void;
  /** 이즈음 함께 터지는 불사조가 몇 마리째인가 */
  crowd(tick: number): number;
  sound: import('../audio/sound.ts').Sound;
  buzz(ms: number): void;
}

export class BoardView implements Fx {
  readonly bits = new Bits();
  private looks = new Map<number, Look>();
  private actors: Actor[] = [];
  private bursts: number[] = [];
  private jolt = 0;
  private dark = 0;
  private darkTo = 0;
  private darkUntil = 0;
  private now = 0;
  private clock = 0;
  calm = false;
  /** 끌고 있는 동물: 손가락을 조금 따라온다 (칸) */
  held: { id: number; dx: number; dy: number } | null = null;
  chosen = -1;
  hint: { cells: number[]; at: number } | null = null;

  readonly sound: Fx['sound'];
  private readonly g: Painter;
  constructor(g: Painter, sound: Fx['sound']) {
    this.g = g;
    this.sound = sound;
  }

  reset(): void {
    this.looks.clear();
    this.actors = [];
    this.bits.clear();
    this.bursts = [];
    this.jolt = this.dark = this.darkTo = 0;
    this.held = null;
    this.chosen = -1;
    this.hint = null;
  }

  private look(p: Piece): Look {
    let l = this.looks.get(p.id);
    if (!l) {
      l = { sq: 0, sqv: 0, ox: 0, oy: 0, vx: 0, vy: 0, turn: 0, spin: 0, born: -99, end: null, marked: Infinity, by: null, x: -1, y: -1, blink: rnd(1, 7) };
      this.looks.set(p.id, l);
    }
    return l;
  }

  // ---------- Fx

  shake(power: number): void {
    if (!this.calm) this.jolt = Math.min(0.45, Math.max(this.jolt, power) + power * 0.25);
  }
  buzz(ms: number): void {
    if (!this.calm) navigator.vibrate?.(ms);
  }
  shove(x: number, y: number, reach: number, power: number): void {
    if (this.calm) power *= 0.3;
    for (const l of this.looks.values()) {
      const [dx, dy] = [l.x + 0.5 - x, l.y + 0.5 - y];
      const d = Math.hypot(dx, dy);
      if (d > reach || d < 0.01 || l.end) continue;
      const k = (power * FEEL.shove * (1 - d / reach) * 9) / d;
      l.vx += dx * k;
      l.vy += dy * k;
      l.sqv += k * 0.6;
    }
  }
  where(id: number, at: number): { x: number; y: number } {
    const l = this.looks.get(id);
    return l && l.x > -1 ? { x: l.x + 0.5, y: l.y + 0.5 } : { x: xOf(at) + 0.5, y: yOf(at) + 0.5 };
  }
  dim(power: number, until: number): void {
    this.darkTo = Math.max(this.darkTo, power);
    this.darkUntil = Math.max(this.darkUntil, until);
  }
  crowd(tick: number): number {
    this.bursts = this.bursts.filter((t) => t > tick - 24);
    return this.bursts.push(tick);
  }
  mark(id: number, tick: number, by: Special): void {
    const l = this.looks.get(id);
    if (!l) return;
    l.marked = tick;
    l.by = by;
  }

  /** 보이는 자리에서 (x, y)에 있는 동물의 번호. 없으면 0 */
  pieceAt(x: number, y: number): number {
    for (const [id, l] of this.looks) if (!l.end && x >= l.x && x < l.x + 1 && y >= l.y && y < l.y + 1) return id;
    return 0;
  }
  /** 끌던 손을 놓거나 바꾸기 시작함: 끌린 자리에서 이어서 움직인다 */
  letGo(id: number, held: BoardView['held']): void {
    const l = this.looks.get(id);
    if (!l || held?.id !== id) return;
    l.ox += held.dx;
    l.oy += held.dy;
  }

  // ---------- 규칙이 알린 일

  hear(b: Board, evs: readonly Ev[]): void {
    const at = new Map<number, Piece>();
    if (evs.length) for (const p of b.cells) if (p) at.set(p.id, p);
    const lookAt = (id: number) => {
      const p = at.get(id);
      return p ? this.look(p) : this.looks.get(id);
    };
    for (const e of evs) {
      if (e.e === 'swap') {
        if (e.how === 'back') this.sound.nope();
        else this.sound.swap();
      } else if (e.e === 'land') {
        const l = lookAt(e.id);
        const k = clamp(e.v / PACE.fallMost, 0.25, 1);
        if (l) l.sqv += FEEL.squash * k * 34;
        // 바로 아래 것도 무게를 느낀다
        const under = b.cells[e.at + W];
        if (under && under.st === 'rest') this.look(under).sqv += FEEL.squash * k * 13;
        this.sound.land(k, (xOf(e.at) / (W - 1)) * 2 - 1);
      } else if (e.e === 'match') {
        const [r, g, bl] = COLOR[e.animal];
        e.ids.forEach((id, i) => {
          const l = lookAt(id);
          if (!l) return;
          l.end = { how: e.makes ? 'merge' : 'pop', at: b.tick, seat: e.seat, ch: e.ch };
          if (!e.makes) this.popBits(xOf(e.cells[i]!) + 0.5, yOf(e.cells[i]!) + 0.5, [r, g, bl], e.ch, 0.055);
        });
        this.sound.match(e.ch, e.ids.length);
        if (e.ch >= 3) this.shake(Math.min(0.09, FEEL.shakeMatch + e.ch * 0.012));
      } else if (e.e === 'born') {
        this.birth(lookAt(e.id), xOf(e.at) + 0.5, yOf(e.at) + 0.5, e.k, b.tick);
      } else if (e.e === 'turn') {
        const l = lookAt(e.id);
        if (l) {
          l.born = b.tick;
          l.by = null;
          l.marked = Infinity;
        }
        if (!e.quiet) {
          const w = this.where(e.id, e.at);
          this.ringAt(w.x, w.y, COLOR[e.k], 1.6, 0.28);
          this.sparksAt(w.x, w.y, COLOR[e.k], 5, 3);
        }
      } else if (e.e === 'hit') {
        const l = lookAt(e.id);
        const w = this.where(e.id, e.at);
        if (l) l.end = { how: e.by, at: b.tick, seat: e.at, ch: e.ch };
        this.hitBits(w.x, w.y, e.k, e.by);
      } else if (e.e === 'fire') {
        const l = lookAt(e.id);
        if (l) l.end = { how: 'fired', at: b.tick, seat: e.at, ch: e.ch };
        this.actors.push(...startActor(e, b.tick, this));
      } else if (e.e === 'shuffle') this.sound.shuffle();
    }
  }

  private birth(l: Look | undefined, x: number, y: number, k: Special, tick: number): void {
    if (l) l.born = tick;
    const c = COLOR[k];
    this.bits.add({ pic: 'core', x, y, size: 1.5, end: 1.5, life: 0.22, color: [1, 1, 1], fade: c, add: 1, a: 0.9 }, true);
    this.ringAt(x, y, c, 2.3, 0.34);
    this.sparksAt(x, y, c, 9, 5);
    this.shove(x, y, 2, 0.35);
    this.sound.born(k);
    this.buzz(BUZZ.born);
  }

  ringAt(x: number, y: number, c: readonly [number, number, number], size: number, life: number, wait = 0): void {
    this.bits.add({ pic: 'ring', x, y, size: size * 0.25, end: 4, life, color: c, add: 1, a: 0.85, wait }, true);
  }
  sparksAt(x: number, y: number, c: readonly [number, number, number], n: number, speed: number): void {
    for (const a of round(n)) {
      const v = rnd(0.5, 1) * speed;
      this.bits.add({ pic: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 4, size: rnd(0.2, 0.42), end: 0.1, life: rnd(0.3, 0.55), spin: rnd(-5, 5), color: [1, 1, 1], fade: c, add: 1 });
    }
  }

  private popBits(x: number, y: number, c: readonly [number, number, number], ch: number, wait: number): void {
    const n = FEEL.bits + Math.min(6, ch);
    const v = 3.2 + Math.min(3, ch * 0.4);
    this.bits.add({ pic: 'glow', x, y, size: 1.7, end: 1.25, life: 0.26, color: c, add: 1, a: 0.8, wait }, true);
    this.ringAt(x, y, c, 1.55, 0.26, wait);
    for (const a of round(n)) {
      const s = rnd(0.5, 1.15) * v;
      this.bits.add({ pic: 'dot', x: x + Math.cos(a) * 0.2, y: y + Math.sin(a) * 0.2, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1.6, pull: 13, drag: 1.4, size: rnd(0.1, 0.23), end: 0.15, life: rnd(0.36, 0.62), color: c, wait });
    }
    for (const a of round(2)) {
      this.bits.add({ pic: 'spark', x, y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3 - 1, drag: 3, size: rnd(0.24, 0.4), end: 0.1, life: 0.42, spin: 4, color: [1, 1, 0.92], fade: c, add: 1, wait });
    }
  }

  private hitBits(x: number, y: number, k: Animal, by: Special): void {
    const c = COLOR[k];
    const e = COLOR[by];
    if (by === 'tiger') {
      this.popBits(x, y, c, 5, 0.03);
      return;
    }
    if (by === 'fox') {
      this.ringAt(x, y, e, 1.9, 0.3);
      this.bits.add({ pic: 'core', x, y, size: 1.1, end: 1.5, life: 0.2, color: [1, 1, 1], fade: e, add: 1, a: 0.55 }, true);
      for (let i = 0; i < 3; i++) this.bits.add({ pic: 'glow', x: x + rnd(-0.3, 0.3), y: y + rnd(-0.2, 0.3), vx: rnd(-0.5, 0.5), vy: rnd(-3.4, -1.4), size: rnd(0.5, 0.9), end: 0.15, tall: 1.3, life: rnd(0.35, 0.6), color: c, fade: e, add: 1 });
      this.sparksAt(x, y, c, 4, 4);
      return;
    }
    // 불에 타며: 불꽃 혀와 재
    this.bits.add({ pic: 'core', x, y, size: 1.25, end: 1.35, life: 0.16, color: [1, 1, 0.92], fade: e, add: 1, a: by === 'phoenix' ? 0.35 : 0.9 }, true);
    const many = by === 'phoenix' ? 3 : 4;
    for (let i = 0; i < many; i++) {
      this.bits.add({ pic: 'flame', x: x + rnd(-0.36, 0.36), y: y + rnd(-0.15, 0.4), vx: rnd(-0.6, 0.6), vy: rnd(-2.6, -0.8), size: rnd(0.55, 1.05), end: 0.25, tall: 1.25, life: rnd(0.28, 0.56), color: by === 'phoenix' ? [1, 0.78, 0.3] : [0.62, 1, 0.9], fade: by === 'phoenix' ? [1, 0.16, 0.04] : [0.05, 0.5, 0.62], add: by === 'phoenix' ? 0.6 : 0.9 });
    }
    for (let i = 0; i < 3; i++) this.bits.add({ pic: 'dot', x: x + rnd(-0.3, 0.3), y: y + rnd(-0.3, 0.3), vx: rnd(-2, 2), vy: rnd(-4, -0.5), pull: 7, size: rnd(0.07, 0.15), end: 0.2, life: rnd(0.4, 0.75), color: c, fade: e });
  }

  // ---------- 시간

  step(dt: number, now: number): void {
    this.now = now;
    this.clock += dt;
    this.bits.step(dt);
    this.jolt *= Math.exp(-FEEL.shakeFade * dt);
    if (this.jolt < 0.002) this.jolt = 0;
    if (now > this.darkUntil) this.darkTo = 0;
    this.dark += (this.darkTo - this.dark) * (1 - Math.exp(-dt * 14));
    for (const l of this.looks.values()) {
      // 용수철 둘: 눌림과 밀림. 한 번에 크게 건너뛰지 않게 나누어 센다
      for (let left = Math.min(dt, 0.05); left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        l.sqv += (-FEEL.squashSpring * l.sq - FEEL.squashDamp * l.sqv) * h;
        l.sq += l.sqv * h;
        l.vx += (-FEEL.shoveSpring * l.ox - FEEL.shoveDamp * l.vx) * h;
        l.vy += (-FEEL.shoveSpring * l.oy - FEEL.shoveDamp * l.vy) * h;
        l.ox += l.vx * h;
        l.oy += l.vy * h;
      }
      l.sq = clamp(l.sq, -0.25, 0.42);
      l.blink -= dt;
      if (l.blink < -0.13) l.blink = rnd(2.5, 9);
    }
    this.actors = this.actors.filter((a) => {
      a.step(now, dt);
      return now < a.end;
    });
  }

  get busy(): boolean {
    return this.actors.length > 0 || this.bits.size > 0 || this.jolt > 0 || this.dark > 0.01;
  }

  // ---------- 그리기. x0, y0 = 판의 왼쪽 위(점), cell = 한 칸(점), ahead = 다음 박까지 얼마나 왔나 0~1

  draw(b: Board, x0: number, y0: number, cell: number, ahead: number): void {
    const g = this.g;
    if (this.jolt) {
      x0 += Math.sin(this.clock * 71) * this.jolt * cell;
      y0 += Math.sin(this.clock * 83 + 1) * this.jolt * cell;
    }
    this.ground(x0, y0, cell);
    for (const a of this.actors) a.under(g, x0, y0, cell, this.now);

    const live = new Set<number>();
    const top: [Piece, number][] = [];
    for (let c = N - 1; c >= 0; c--) {
      const p = b.cells[c];
      if (!p) continue;
      live.add(p.id);
      const l = this.look(p);
      this.settle(b, p, l, c, ahead);
      if (isSpecial(p.k) || p.st === 'swap' || (this.held && this.held.id === p.id)) top.push([p, c]);
      else this.one(p, l, c, x0, y0, cell);
    }
    // 특수 동물과 손에 든 것은 위에
    for (const [p, c] of top) this.one(p, this.look(p), c, x0, y0, cell);
    for (const [id] of this.looks) if (!live.has(id)) this.looks.delete(id);

    this.bits.draw(g, x0, y0, cell);
    for (const a of this.actors) a.over(g, x0, y0, cell, this.now);
  }

  private ground(x0: number, y0: number, cell: number): void {
    const g = this.g;
    const pad = cell * 0.13;
    const w = W * cell + pad * 2;
    const h = H * cell + pad * 2;
    g.panel(x0 - pad - 1.5, y0 - pad - 1.5, w + 3, h + 3, cell * 0.36, { r: 0.165, g: 0.192, b: 0.204 });
    g.panel(x0 - pad, y0 - pad, w, h, cell * 0.34, { r: 0.086, g: 0.102, b: 0.11 });
    for (let c = 0; c < N; c++) {
      const k = (xOf(c) + yOf(c)) % 2 ? 0.013 : 0;
      g.put('slab', x0 + (xOf(c) + 0.5) * cell, y0 + (yOf(c) + 0.5) * cell, cell * 0.955, cell * 0.955, 0, { r: 0.116 + k, g: 0.139 + k, b: 0.149 + k });
    }
    if (this.dark > 0.01) g.panel(x0 - pad, y0 - pad, w, h, cell * 0.34, { r: 0.02, g: 0.015, b: 0.05, a: this.dark * 0.7 });
  }

  /** 이 장면에 보일 자리 (칸) */
  private settle(b: Board, p: Piece, l: Look, c: number, ahead: number): void {
    let x = xOf(c);
    let y = yOf(c);
    if (p.st === 'swap') {
      const s = b.swaps.find((q) => q.a === c || q.b === c);
      if (!s) {
        // 섞는 중: 저마다 둥글게 돌아 새 자리로
        const u = smooth(clamp((PACE.shuffle - p.t + ahead) / PACE.shuffle));
        const [fx, fy] = [xOf(p.from), yOf(p.from)];
        const bow = Math.sin(u * Math.PI);
        x = mix(fx, x, u) + (y - fy) * 0.18 * bow;
        y = mix(fy, y, u) - (x - fx) * 0.18 * bow;
      } else if (s.how === 'swap') {
        const u = smooth(clamp((PACE.swap - p.t + ahead) / PACE.swap));
        x = mix(xOf(p.from), x, u);
        y = mix(yOf(p.from), y, u);
      } else if (s.how === 'join') {
        const u = in2(clamp((PACE.swap - p.t + ahead) / PACE.swap));
        if (c === s.a) {
          x = mix(x, xOf(s.b), u);
          y = mix(y, yOf(s.b), u);
        }
      } else {
        const u = clamp((PACE.back - p.t + ahead) / PACE.back);
        const o = c === s.a ? s.b : s.a;
        const k = Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.5 + (u > 0.87 ? Math.sin((u - 0.87) * 24) * -0.04 : 0);
        x += (xOf(o) - x) * k;
        y += (yOf(o) - y) * k;
      }
    }
    // 떨어지는 중이면 다음 박의 자리로 미리 조금
    if (p.off > 0) y -= Math.max(0, p.off - (p.w > 0 ? 0 : (p.v + PACE.gravity) * ahead)) / UNIT;
    l.x = x;
    l.y = y;
  }

  private one(p: Piece, l: Look, c: number, x0: number, y0: number, cell: number): void {
    const g = this.g;
    const special = isSpecial(p.k);
    const color = COLOR[p.k];
    let x = l.x + l.ox + 0.5;
    let y = l.y + l.oy + 0.5;
    let sx = 1 + l.sq * 0.75;
    let sy = 1 - l.sq;
    let size = 1;
    let turn = l.turn;
    let face: '' | 'happy' | 'shock' = '';
    const t: Tint = { a: 1, flash: 0 };

    // 떨어지는 동안 길쭉하게
    if (p.off > 0 && p.w === 0) {
      const k = (p.v / PACE.fallMost) * 0.12;
      sx -= k;
      sy += k * 1.2;
    }
    // 판 위에서 들어오는 것은 스며들 듯
    if (l.y < 0) t.a = clamp(1 + l.y * 1.25);
    if (this.held?.id === p.id) {
      x += this.held.dx;
      y += this.held.dy;
      size = 1.1;
    }

    const pop = part(this.now, l.born, l.born + 0.34 * TICKS);
    if (pop < 1) {
      size *= pop < 0.999 ? mix(0.35, 1, back(pop, 3.4)) : 1;
      t.flash = Math.max(0, 0.9 - pop * 2.4);
    }

    // 노려진 동물: 떨면서 그 빛에 물든다
    if (this.now >= l.marked && l.by) {
      const k = clamp((this.now - l.marked) / 8);
      const by = COLOR[l.by];
      if (!l.end) {
        face = 'shock';
        if (!this.calm) x += Math.sin(this.clock * 70 + c) * 0.035 * k;
        size *= 1 + 0.07 * k + 0.03 * Math.sin(this.clock * 20 + c);
        g.put('glow', x0 + x * cell, y0 + y * cell, cell * 1.9, cell * 1.9, 0, { r: by[0], g: by[1], b: by[2], a: 0.75 * k, add: 1 });
      }
    } else if (this.dark > 0.01 && !l.end) {
      const k = 1 - this.dark * (special ? 0.35 : 0.62);
      t.r = k;
      t.g = k;
      t.b = Math.min(1, k * 1.12);
    }

    if (l.end) {
      const age = (this.now - l.end.at) / TICKS;
      const how = l.end.how;
      if (how === 'fired') return;
      if (how === 'pop') {
        // 신나서 부풀었다가 쏙
        face = 'happy';
        const u = age / (PACE.pop / TICKS);
        if (u >= 0.85) return;
        size *= u < 0.36 ? 1 + 0.2 * out3(u / 0.36) : mix(1.2, 0, in2(part(u, 0.36, 0.85)));
        t.flash = u < 0.36 ? 0.45 * (u / 0.36) : 0.45 + part(u, 0.36, 0.7) * 0.55;
        turn += (c % 2 ? 1 : -1) * 0.12 * Math.min(1, u * 3);
      } else if (how === 'merge') {
        face = 'happy';
        const u = clamp(age / (PACE.merge / TICKS));
        const [tx, ty] = [xOf(l.end.seat) + 0.5, yOf(l.end.seat) + 0.5];
        const k = u < 0.25 ? 0 : in2((u - 0.25) / 0.75);
        x = mix(x, tx, k);
        y = mix(y, ty, k);
        size *= u < 0.25 ? 1 + 0.16 * out3(u * 4) : mix(1.16, 0.55, k);
        t.flash = 0.25 + 0.75 * u;
        if (c === l.end.seat) g.put('glow', x0 + tx * cell, y0 + ty * cell, cell * (1 + 2 * u), cell * (1 + 2 * u), 0, { a: u, add: 1 });
      } else if (how === 'tiger') {
        // 세 갈래로 할퀴어져 흔들리다 흩어진다
        face = 'shock';
        const u = age / 0.17;
        if (u >= 1) return;
        x += Math.sin(u * 22) * 0.07 * (1 - u);
        size *= u < 0.3 ? 1.12 : mix(1.12, 0.1, in2((u - 0.3) / 0.7));
        t.flash = u < 0.25 ? 1 : 0.6 * u;
      } else if (how === 'fox') {
        face = 'shock';
        const u = age / 0.15;
        if (u >= 1) return;
        size *= u < 0.3 ? 1.22 : mix(1.22, 0, (u - 0.3) / 0.7);
        y -= u * 0.25;
        t.flash = 0.7 + 0.3 * u;
      } else {
        // 불: 하얗게 달아올랐다가 까맣게 오그라들며 떠오른다
        face = 'shock';
        const u = age / 0.24;
        if (u >= 1) return;
        t.flash = Math.max(0, 1 - u * 4);
        const k = part(u, 0.2, 0.75);
        t.r = mix(1, 0.1, k);
        t.g = mix(1, 0.07, k);
        t.b = mix(1, 0.08, k);
        size *= mix(1.1, 0.25, in2(u));
        turn += (c % 2 ? 1 : -1) * u * 0.7;
        y -= u * 0.12;
      }
    } else if (!face && l.blink < 0) face = 'happy';

    if (c === this.chosen && !l.end) {
      const k = 0.5 + 0.5 * Math.sin(this.clock * 7);
      g.put('frame', x0 + (l.x + 0.5) * cell, y0 + (l.y + 0.5) * cell, cell * (1.02 + 0.03 * k), cell * (1.02 + 0.03 * k), 0, { r: 0.5, g: 0.866, b: 0.714 });
      size *= 1.06 + 0.03 * k;
    }
    if (this.hint?.cells.includes(c) && !l.end) {
      const u = (this.now - this.hint.at) / TICKS;
      const k = Math.max(0, Math.sin(clamp(u / 0.9) * Math.PI * 3)) * (1 - u * 0.4);
      const o = this.hint.cells.find((q) => q !== c);
      if (o !== undefined && !this.calm) {
        x += (xOf(o) - xOf(c)) * 0.13 * k;
        y += (yOf(o) - yOf(c)) * 0.13 * k;
      }
      size *= 1 + 0.06 * k;
      t.flash = Math.max(t.flash ?? 0, 0.28 * k);
    }

    const px = x0 + x * cell;
    let py = y0 + y * cell;
    const s = cell * (special ? FEEL.special : FEEL.piece) * size * 1.25;
    if (special && !l.end) {
      this.aura(p, px, py, cell, size, color, t.a ?? 1);
      if (!this.calm) py -= Math.sin(this.clock * 2.6 + p.id) * cell * 0.025;
      if (p.k === 'dragon' && p.d === 'v') turn -= Math.PI / 2;
    }
    const pic = (special || !face ? p.k : `${p.k}-${face}`) as PictureName | FaceName;
    // 눌릴 때는 바닥에 붙은 채로
    py += (1 - sy) * s * 0.36;
    g.put(pic, px, py, s * sx, s * sy, turn, t);
  }

  /** 특수 동물이 가만히 있을 때의 기운: 둘레의 빛, 용은 날아갈 쪽의 화살 */
  private aura(p: Piece, px: number, py: number, cell: number, size: number, c: readonly [number, number, number], a: number): void {
    const g = this.g;
    const beat = 0.5 + 0.5 * Math.sin(this.clock * 3.2 + p.id);
    const s = cell * (1.75 + 0.18 * beat) * size;
    g.put('slab', px, py, cell * 0.95 * size, cell * 0.95 * size, 0, { r: 0.04 + c[0] * 0.07, g: 0.045 + c[1] * 0.07, b: 0.07 + c[2] * 0.09, a });
    g.put('glow', px, py, s, s, 0, { r: c[0], g: c[1], b: c[2], a: (0.5 + 0.22 * beat) * a, add: 1 });
    g.put('frame', px, py, cell * 0.97 * size, cell * 0.97 * size, 0, { r: c[0], g: c[1], b: c[2], a: (0.5 + 0.3 * beat) * a });
    if (p.k === 'dragon') {
      const flow = this.calm ? 0.4 : (this.clock * 1.1) % 1;
      for (const s2 of [-1, 1]) {
        const d = (0.6 + flow * 0.16) * s2 * cell;
        const turn = (p.d === 'v' ? Math.PI / 2 : 0) + (s2 < 0 ? Math.PI : 0);
        g.put('chevron', px + (p.d === 'h' ? d : 0), py + (p.d === 'v' ? d : 0), cell * 0.3, cell * 0.42, turn, { r: 0.75, g: 1, b: 0.92, a: a * Math.sin(Math.min(1, flow * 1.1 + 0.05) * Math.PI) });
      }
    } else if (!this.calm && Math.random() < 0.05) {
      const [x, y] = [this.look(p).x + rnd(0.15, 0.85), this.look(p).y + rnd(0.3, 0.95)];
      if (p.k === 'phoenix') this.bits.add({ pic: 'flame', x, y, vy: -1, size: rnd(0.16, 0.28), end: 0.2, life: 0.6, color: [1, 0.75, 0.25], fade: [1, 0.2, 0.05], add: 1 });
      else this.bits.add({ pic: 'spark', x, y, vy: -0.4, size: rnd(0.16, 0.3), end: 0.3, life: 0.6, color: [1, 1, 1], fade: c, add: 1, bloom: 0.4 });
    }
  }
}
