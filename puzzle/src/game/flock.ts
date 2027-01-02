// 판 위의 동물들: 규칙(sim)의 판을 그대로 따라 서고, 바꾸고, 떨어지고, 뛰고, 깜빡이고, 빛이 되어 떠난다.
// 자리는 언제나 규칙에서 읽는다. 여기서 더하는 것은 몸짓뿐이라 결과에 닿지 않는다.
import * as THREE from 'three';
import { AnimalsView, type Critter } from '../dragon/animals.ts';
import { BOARD, CELL, SOUL, clamp, mix, smooth } from '../dragon/numbers.ts';
import type { Hue } from '../dragon/shine.ts';
import { CLIMB, FEEL, PACE, TICKS, UNIT } from '../numbers.js';
import type { Board, Piece } from '../sim/board.js';
import type { GoalKind } from '../stages.js';
import { ANIMALS, SPECIALS, isSpecial, xOf, yOf, type Dir, type Kind, type Special } from '../sim/kinds.js';
import { Crates } from './crate.ts';
import type { Eggs } from './egg.ts';
import { TINT, type Fx } from './fx.ts';
import { spotX, spotZ, type Ground } from './ground.ts';
import type { Leaves } from './leaf.ts';
import type { Rope } from './rope.ts';
import type { Scene } from './scenes/scene.ts';
import type { Zoo } from './zoo.ts';

const V = THREE.Vector3;
/** 몸이 뒤로 기대어 서므로, 보이는 몸이 칸의 가운데에 오게 앞으로 당겨 세운다 */
const FRONT = 0.0085; // 임시값
/** 보통 화면에서 뒤로 기댄 각도 */
const LEAN = -0.95;

/** 동물 하나의 겉모습. 자리(x, y)는 칸 단위 */
interface Look {
  id: number;
  k: Kind;
  d: Dir;
  c: Critter;
  x: number;
  y: number;
  /** 뛰어오른 높이와 빠르기 (미터) */
  h: number;
  vh: number;
  /** 눌림, 밀림 (용수철) */
  sq: number;
  vsq: number;
  ox: number;
  oy: number;
  vox: number;
  voy: number;
  /** 태어난 때 (초), 신난 채로 있는 때까지, 다음 깜빡임과 눈길 */
  born: number;
  glad: number;
  blink: number;
  glance: number;
  eye: number;
  /** 여우불을 받아 떠오른 정도 0~1 */
  float: number;
  floats: boolean;
  hopAt: number;
  /** 상자를 넘느라 뜬 높이 (미터)와, 지금 넘고 있는 상자 */
  over: number;
  box: number;
  /** 덮은 낙엽이 들썩이는 세기 (못 옮긴다고 알릴 때) */
  stir: number;
  seen: number;
}

/** 빛이 되어 떠나는 동물 */
export interface Soul {
  c: Critter;
  hue: Hue;
  born: number;
  x: number;
  z: number;
  /** 몇 번째인가: 저마다 조금 다르게 난다 */
  i: number;
  /** bead = 몸 없이 빛만 목표로 난다 (단계 깨기) */
  how: 'pop' | 'merge' | 'ride' | 'bead';
  /** 단계 깨기: 어느 목표로 가나. ''이면 떠오르다 스러진다 */
  goal: GoalKind | '';
  scene: Scene | null;
  /** merge: 모이는 곳 */
  tx: number;
  tz: number;
  /** 놓여난 때 (데려가던 동물이 다 사라짐) */
  freed: number;
  ribbon: number;
  owed: number;
  popped: boolean;
  lift: number;
  at: THREE.Vector3;
}

const critter = (k: Kind, seed: number): Critter => ({ kind: Math.max(0, ANIMALS.indexOf(k as never)), x: 0, y: BOARD.top, z: 0, joy: 0, ax: 0, az: 1, lean: 0, spin: 0, sway: 0, squash: 0, size: 1, glow: 0, seed, blink: 0, look: 0 });

/** 단계 깨기: 떠난 동물의 빛이 갈 곳 */
export interface Goals {
  /** 목표마다의 그림이 있는 곳 (판 기준) */
  at: Map<GoalKind, THREE.Vector3>;
  /** 아직 이만큼 모아야 한다 (화면의 숫자) */
  need: (k: GoalKind) => number;
  /** 빛 하나가 닿았다 */
  got: (k: GoalKind) => void;
}

export class Flock {
  readonly animals: AnimalsView;
  private readonly fx: Fx;
  private readonly ground: Ground;
  private readonly zoo: Zoo;
  private readonly leaves: Leaves;
  private readonly rope: Rope;
  private readonly looks = new Map<number, Look>();
  readonly souls: Soul[] = [];
  private readonly list: Critter[] = [];
  private frame = 0;
  /** 지금 장면들 */
  scenes: Scene[] = [];
  private ripples: { x: number; z: number; speed: number; reach: number; high: number; born: number }[] = [];
  held: { id: number; dx: number; dy: number } | null = null;
  chosen = 0;
  /** 혼합현실: 두 손이 고르고 있는 동물 */
  readonly points = [0, 0];
  hint: { cells: number[]; at: number } | null = null;
  /** 튜토리얼에서 가리키는 칸들: 들떠 있다 */
  eager: (cell: number) => number = () => 0;
  calm = false;
  /** 센 동물의 빛이 날아가는 곳 (판 기준) */
  readonly home = new V(-0.12, 0.05, -0.26);
  onHome: () => void = () => {};
  /** 단계 깨기에서만 있다 */
  goals: Goals | null = null;
  readonly crates: Crates;
  readonly eggs: Eggs;
  /** 새 판에 자리를 내주고 폴짝 사라지는 동물들 */
  private byes: { c: Critter; k: Kind; born: number }[] = [];

  constructor(fx: Fx, ground: Ground, zoo: Zoo, leaves: Leaves, rope: Rope, crates: Crates, eggs: Eggs) {
    this.crates = crates;
    this.eggs = eggs;
    this.fx = fx;
    this.ground = ground;
    this.zoo = zoo;
    this.leaves = leaves;
    this.rope = rope;
    this.animals = new AnimalsView(fx.shared, { most: 84, lean: LEAN, size: 1 });
    this.animals.wear = leaves.wear;
    leaves.find = (id) => {
      const l = this.looks.get(id);
      return l ? { x: l.c.x, y: l.c.y, z: l.c.z, kind: l.c.kind } : null;
    };
  }

  /** bye = 있던 동물들은 폴짝 뛰어 사라진다 (단계 깨기: 다음 단계로, 다시) */
  reset(bye = false): void {
    this.byes = bye && !this.calm ? [...this.looks.values()].map((l) => ({ c: l.c, k: l.k, born: this.fx.clock + l.c.seed * 0.08 })) : [];
    this.looks.clear();
    this.souls.length = 0;
    this.scenes = [];
    this.ripples = [];
    this.hint = null;
    this.asked = -9;
  }
  get busy(): boolean {
    if (this.fx.clock - this.asked < 3.6) return true;
    if (this.souls.length || this.byes.length || this.held || this.hint) return true;
    for (const l of this.looks.values()) if (l.h > 0 || l.vh !== 0 || Math.abs(l.sq) > 0.004 || Math.abs(l.ox) + Math.abs(l.oy) > 0.004 || l.c.joy > 0.02 || l.stir > 0.02 || (!l.c.leaf && (l.c.blink ?? 0) > 0.01) || (l.c.leaf ?? 1) < 0.98) return true;
    return false;
  }

  look(p: Piece): Look {
    let l = this.looks.get(p.id);
    if (!l) {
      const { rnd } = this.fx;
      l = { id: p.id, k: p.k, d: p.d, c: critter(p.k, rnd()), x: 0, y: 0, h: 0, vh: 0, sq: 0, vsq: 0, ox: 0, oy: 0, vox: 0, voy: 0, born: -9, glad: -9, blink: 1 + rnd() * 7, glance: 1 + rnd() * 9, eye: 0, float: 0, floats: false, hopAt: 0, over: 0, box: -1, stir: 0, seen: 0 };
      if (p.leaf) l.c.leaf = 1; // 이어 하는 판: 처음부터 덮여 있다
      this.looks.set(p.id, l);
    }
    return l;
  }
  find(id: number): Look | undefined {
    return this.looks.get(id);
  }
  /** 시험: 지금 보이는 것들 */
  shown(): { id: number; k: Kind; x: number; y: number; up: number; leaf: number }[] {
    return [...this.looks.values()].map(({ id, k, x, y, c }) => ({ id, k, x, y, up: c.y - BOARD.top, leaf: c.leaf ?? 0 }));
  }
  /** 이 자리에 보이는 동물 (칸 단위, 칸의 가운데가 정수) */
  /** stay = 바로 앞에 고르고 있던 동물: 조금 벗어나도 붙잡아 둔다 */
  pieceAt(x: number, y: number, stay = 0): number {
    if (!stay && this.crates.under(x, y) >= 0) return 0;
    let best = 0;
    let near = 0.62;
    for (const l of this.looks.values()) {
      if (l.y < -0.6) continue;
      const d = Math.max(Math.abs(l.x - x), Math.abs(l.y - y)) - (l.id === stay ? 0.14 : 0);
      if (d < near) [near, best] = [d, l.id];
    }
    return best;
  }

  // ── 규칙이 알리는 일

  letGo(id: number, held: { dx: number; dy: number } | null): void {
    const l = this.looks.get(id);
    if (!l || !held) return;
    l.ox += held.dx;
    l.oy += held.dy;
  }
  land(id: number, v: number): void {
    const l = this.looks.get(id);
    if (!l) return;
    l.vsq += (v / PACE.fallMost) * 6.5;
    this.ground.thump(spotX(l.x), spotZ(l.y), 0.02 + 0.03 * (v / PACE.fallMost), 0.026);
  }
  /** (x, y) 칸의 둘레가 밀려난다 */
  shove(x: number, y: number, power: number, reach = 1.7, glad = 0.5): void {
    for (const l of this.looks.values()) {
      const [dx, dy] = [l.x - x, l.y - y];
      const d = Math.hypot(dx, dy);
      if (d < 0.2 || d > reach) continue;
      const k = (power * (1 - d / reach)) / d;
      l.vox += dx * k;
      l.voy += dy * k;
      l.glad = Math.max(l.glad, this.fx.clock + glad);
    }
  }
  /** 단계를 못 깼을 때: 이쪽을 보며 갸웃갸웃, 그리고 손을 흔든다 */
  wonder(): void {
    this.asked = this.fx.clock;
  }
  private asked = -9;
  /** 퍼지는 물결이 지날 때마다 차례로 폴짝. speed = 초마다 몇 미터, high = 뛰는 빠르기 */
  ripple(x: number, z: number, speed: number, reach: number, high: number): void {
    if (!this.calm) this.ripples.push({ x, z, speed, reach, high, born: this.fx.clock });
  }
  /** 모습이 바뀐다 (여우불을 받아 신비한 동물로) */
  turn(id: number): void {
    const l = this.looks.get(id);
    if (!l) return;
    l.born = this.fx.clock;
    l.floats = false;
  }
  /** 여우불이 닿았다: 신나서 떠오른다 */
  lift(id: number): void {
    const l = this.looks.get(id);
    if (l) l.floats = true;
  }
  forget(id: number): Look | undefined {
    const l = this.looks.get(id);
    this.looks.delete(id);
    return l;
  }
  /** 낙엽을 덮어 못 옮긴다: 낙엽만 들썩인다 */
  stuck(id: number): void {
    const l = this.looks.get(id);
    if (!l) return;
    l.stir = 1;
    l.vsq += 2.2;
  }
  /** 지금은 이게 아니에요: 살짝 도리도리 (튜토리얼) */
  shake(id: number): void {
    const l = this.looks.get(id);
    if (!l || this.calm) return;
    l.vox += 2.6;
    l.vsq += 1.2;
  }
  /** 낙엽이 내려앉는다: 살짝 눌린다 */
  tuck(id: number): void {
    const l = this.looks.get(id);
    if (l) l.vsq += 3;
  }
  /** 낙엽을 털었다: 폴짝 */
  shed(id: number): void {
    const l = this.looks.get(id);
    if (!l) return;
    l.glad = this.fx.clock + 0.6;
    if (!this.calm && l.h <= 0) l.vh = 0.2;
  }
  /** 갓 태어난 신비한 동물 */
  birth(p: Piece, at: number): void {
    const l = this.look(p);
    l.x = xOf(at);
    l.y = yOf(at);
    l.born = this.fx.clock;
  }
  leave(id: number, k: Kind, at: number, i: number, how: Soul['how'], scene: Scene | null, seat = at): void {
    const { fx } = this;
    const goal = this.wants(k) ? k : '';
    const c = this.forget(id)?.c ?? Object.assign(critter(k, fx.rnd()), { x: spotX(xOf(at)), z: spotZ(yOf(at)) });
    c.leaf = 0;
    this.souls.push({ c, hue: TINT[k], born: fx.clock, x: c.x, z: c.z, i, how, goal, scene, tx: spotX(xOf(seat)), tz: spotZ(yOf(seat)), freed: -1, ribbon: -1, owed: 0, popped: false, lift: Math.max(0, c.y - BOARD.top), at: new V(c.x, c.y, c.z) });
  }
  /** 단계 깨기: 아직 모아야 하는 것인가 */
  wants(k: GoalKind): boolean {
    return !!this.goals && this.goals.at.has(k) && this.goals.need(k) > 0;
  }
  /** 이 칸에서 빛 하나가 목표로 난다 (몸은 이미 바뀌었거나 열렸다). wait = 떠나기까지 (초) */
  bead(k: GoalKind, at: number, hue: Hue, wait: number): void {
    if (!this.wants(k)) return;
    const { fx } = this;
    const [x, z] = [spotX(xOf(at)), spotZ(yOf(at))];
    this.souls.push({ c: critter('frog', fx.rnd()), hue, born: fx.clock + wait, x, z, i: this.souls.length % 7, how: 'bead', goal: k, scene: null, tx: x, tz: z, freed: -1, ribbon: -1, owed: 0, popped: false, lift: CELL * 0.4, at: new V(x, BOARD.top + CELL * 0.4, z) });
  }
  /** 목표로 날아가는 중인 빛의 수 */
  flying(k: GoalKind): number {
    let n = k === 'leaf' ? this.leaves.homing : 0;
    for (const o of this.souls) if (o.goal === k) n++;
    return n;
  }

  // ── 장면마다

  /** now = 지금이 몇 박째인가 (소수), ahead = 다음 박까지 지난 만큼 */
  update(b: Board, now: number, ahead: number, dt: number): void {
    this.frame++;
    this.list.length = 0;
    this.ripples = this.ripples.filter((r) => (this.fx.clock - r.born) * r.speed < r.reach);
    b.cells.forEach((p, c) => {
      if (!p || p.st === 'gone') return;
      const l = this.look(p);
      if (l.k !== p.k) {
        l.k = p.k;
        l.c.kind = Math.max(0, ANIMALS.indexOf(p.k as never));
      }
      l.d = p.d;
      l.seen = this.frame;
      this.settle(b, p, l, c, ahead);
      if (this.crates.any) this.vault(l, c, dt);
      this.pose(p, l, c, now, dt);
    });
    for (const [id, l] of this.looks) if (l.seen !== this.frame) this.looks.delete(id);
    this.fly(dt);
    this.bye();
    this.rope.step(dt, this.fx.face, this.calm, this.list);
    this.leaves.begin();
    this.eggs.draw(this.fx, this.ground, this.animals.blots);
    this.animals.herd.lean = LEAN * this.fx.lay;
    this.animals.herd.face = this.fx.face;
    this.animals.draw(this.list);
    this.leaves.end(dt);
  }

  private settle(b: Board, p: Piece, l: Look, c: number, ahead: number): void {
    let x = xOf(c);
    let y = yOf(c);
    let up = 0;
    l.c.spin = 0;
    if (p.st === 'swap') {
      const s = b.swaps.find((q) => q.a === c || q.b === c);
      if (!s) {
        // 섞는 중: 저마다 폴짝 뛰어 둥글게 돌아 새 자리로
        const u = smooth(0, 1, (PACE.shuffle - p.t + ahead) / PACE.shuffle);
        const [fx, fy] = [xOf(p.from), yOf(p.from)];
        const bow = Math.sin(u * Math.PI);
        x = mix(fx, x, u) + (y - fy) * 0.18 * bow;
        y = mix(fy, y, u) - (x - fx) * 0.18 * bow;
        up = bow * (0.02 + 0.03 * l.c.seed);
        l.glad = this.fx.clock + 0.3;
      } else if (s.how === 'back') {
        const u = clamp((PACE.back - p.t + ahead) / PACE.back);
        const o = c === s.a ? s.b : s.a;
        const k = Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.5 + (u > 0.87 ? Math.sin((u - 0.87) * 24) * -0.04 : 0);
        x += (xOf(o) - x) * k;
        y += (yOf(o) - y) * k;
        up = c === s.a ? Math.max(0, k) * 0.026 : 0;
        // 도리도리
        l.c.spin = Math.sin(u * 25) * 0.42 * smooth(0.45, 0.6, u) * (1 - smooth(0.85, 1, u));
      } else {
        const u = smooth(0, 1, (PACE.swap - p.t + ahead) / PACE.swap);
        // 사람이 옮긴 것이 위로 넘어간다
        const over = s.how === 'join' ? c === s.a : p.from === s.a;
        if (s.how === 'swap') {
          x = mix(xOf(p.from), x, u);
          y = mix(yOf(p.from), y, u);
        } else if (over) {
          x = mix(x, xOf(s.b), u);
          y = mix(y, yOf(s.b), u);
        }
        up = Math.sin(u * Math.PI) * (over ? 0.022 : 0.002);
      }
    }
    if (p.off > 0) y -= Math.max(0, p.off - (p.w > 0 ? 0 : (p.v + PACE.gravity) * ahead)) / UNIT;
    l.x = x;
    l.y = y;
    l.c.y = BOARD.top + up;
  }

  /** 상자 위를 지날 때는 폴짝 뛰어넘는다: 상자에 묻히거나 뚫고 지나가지 않게 */
  private vault(l: Look, cell: number, dt: number): void {
    const { near, far, from } = CLIMB.hop;
    const fall = l.y < yOf(cell) - 0.001;
    let [must, soon, box] = [0, 0, -1];
    for (const s of this.crates.standing()) {
      const d = Math.max(Math.abs(s.x - l.x), Math.abs(s.y - l.y));
      if (d >= from) continue;
      if (d < far) {
        must = Math.max(must, 1 - smooth(near, far, d));
        if (d < 0.5) box = s.at;
      }
      // 떨어지는 앞에 상자가 있으면 미리 뛰어오른다
      if (fall && s.y > l.y && s.y < yOf(cell) && Math.abs(s.x - l.x) < 0.5) soon = Math.max(soon, 1 - smooth(near, from, d));
    }
    this.crates.yield(l.x, l.y);
    l.over += (soon - l.over) * (1 - Math.exp(-dt * (soon > l.over ? 38 : 24)));
    const up = Math.max(must, l.over);
    if (box >= 0 && box !== l.box) this.crates.brush(box);
    l.box = box;
    if (up < 0.004) return;
    l.c.y += up * Crates.high;
    l.glad = Math.max(l.glad, this.fx.clock + 0.25);
  }
  /** 새 판에 자리를 내주는 동물들 */
  private bye(): void {
    this.byes = this.byes.filter(({ c, k, born }) => {
      const u = (this.fx.clock - born) / 0.34;
      if (u >= 1) return false;
      const a = clamp(u);
      c.y = BOARD.top + Math.sin(a * Math.PI * 0.62) * 0.034;
      c.joy = Math.max(c.joy, a);
      c.blink = 0;
      c.size = 1 - smooth(0.25, 1, a);
      c.glow = 0;
      if (k === 'egg') this.eggs.list.push({ x: c.x, y: c.y, z: c.z, size: c.size, squash: 0, roll: 0, glow: 0 });
      else if (!isSpecial(k)) this.list.push(c);
      else if (c.size > 0.02) this.zoo.minis.push({ k, x: c.x, y: c.y, z: c.z, size: c.size, roll: 0, pitch: 0, yaw: 0, squash: 0, way: undefined });
      return true;
    });
  }

  private pose(p: Piece, l: Look, cell: number, now: number, dt: number): void {
    const { fx, ground } = this;
    const { c } = l;
    const { clock } = fx;
    // ── 용수철들
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      l.vsq += (-FEEL.squashSpring * l.sq - FEEL.squashDamp * l.vsq) * h;
      l.sq = clamp(l.sq + l.vsq * h, -0.3, 0.34);
      l.vox += (-FEEL.shoveSpring * l.ox - FEEL.shoveDamp * l.vox) * h;
      l.voy += (-FEEL.shoveSpring * l.oy - FEEL.shoveDamp * l.voy) * h;
      l.ox += l.vox * h;
      l.oy += l.voy * h;
    }
    if (l.vh !== 0 || l.h > 0) {
      l.vh -= 4.4 * dt;
      l.h += l.vh * dt;
      if (l.h <= 0 && l.vh < 0) {
        l.vsq += Math.min(6, -l.vh * 9);
        l.h = l.vh = 0;
      }
    }
    // ── 기쁨: 곁의 장면을 바라보고 웃고 뛴다
    let near = 0;
    const [wx, wz] = [spotX(l.x + l.ox), spotZ(l.y + l.oy)];
    for (const s of this.scenes) {
      const k = s.cheer(wx, wz, look);
      if (k <= near) continue;
      near = k;
      c.ax = mix(c.ax, look.x, 1 - Math.exp(-dt * 14));
      c.az = mix(c.az, look.y, 1 - Math.exp(-dt * 14));
    }
    let joy = Math.max(clock < l.glad ? 1 : 0, Math.min(1, near * 8));
    if (near > 0.25 && l.h <= 0 && l.vh === 0 && p.off === 0 && clock > l.hopAt && !this.calm) {
      l.vh = 0.14 + 0.18 * near;
      l.hopAt = clock + 0.22 + c.seed * 0.35 + (1 - near) * 0.4;
    }
    for (const r of this.ripples) {
      const d = Math.hypot(wx - r.x, wz - r.z);
      const at = (clock - r.born) * r.speed;
      if (d > at || d <= at - dt * r.speed || d > r.reach || d < 0.02 || p.off > 0) continue;
      l.vh = Math.max(l.vh, r.high * (1 - (0.55 * d) / r.reach));
      l.glad = Math.max(l.glad, clock + 0.5);
    }
    c.lean += (near * 0.8 - c.lean) * (1 - Math.exp(-dt * 12));
    c.sway = this.calm ? 0 : Math.sin(clock * 13 + c.seed * 20) * 0.08 * c.joy * (near > 0 ? 1 : 0.4);
    const ask = clock - this.asked - 0.12 * c.seed - 0.05 * Math.abs(l.x - 3);
    if (ask > 0 && ask < 3.2) {
      const [way, on] = [c.seed < 0.5 ? -1 : 1, smooth(0, 0.18, ask) * (1 - smooth(2.9, 3.2, ask))];
      // 한 번은 이쪽으로, 한 번은 저쪽으로 갸웃. 그다음 두 팔을 흔든다
      const nod = smooth(0, 0.22, ask) - 2 * smooth(0.75, 1, ask) + smooth(1.45, 1.7, ask);
      const wave = smooth(1.5, 1.8, ask);
      c.sway += way * (0.24 * nod + (this.calm ? 0 : 0.09 * wave * Math.sin(ask * 11))) * on;
      joy = Math.max(joy, (0.3 + 0.55 * wave) * on);
      if (ask < 0.5) c.blink = 0;
    }
    // ── 숨쉬기, 깜빡임, 눈길
    const idle = this.calm ? 0 : 1;
    l.blink -= dt;
    if (l.blink < 0) l.blink = fx.rnd() < 0.2 ? 0.24 : 2.5 + fx.rnd() * 6.5;
    c.blink = l.blink < 0.13 ? Math.sin((l.blink / 0.13) * Math.PI) : 0;
    l.glance -= dt;
    if (l.glance < 0) {
      l.eye = l.eye === 0 ? (fx.rnd() < 0.5 ? -1 : 1) * (0.6 + 0.4 * fx.rnd()) : 0;
      l.glance = l.eye ? 0.7 + fx.rnd() * 1.1 : 3 + fx.rnd() * 8;
    }
    c.look = (c.look ?? 0) + (l.eye - (c.look ?? 0)) * (1 - Math.exp(-dt * 16));
    // ── 낙엽을 덮으면 스르르 눈을 감는다. 곧 날아갈 때와 옮기려 할 때는 들썩인다
    l.stir *= Math.exp(-dt * 5);
    if (p.leaf || c.leaf) {
      const on = c.leaf ?? 0;
      c.leaf = p.leaf ? on + (1 - on) * (1 - Math.exp(-dt * 16)) : 0;
      const soon = p.leaf && p.leaf < 70 ? 1 - p.leaf / 70 : 0;
      c.rustle = (Math.sin(clock * 34) * 0.22 * l.stir + Math.sin(clock * 21) * 0.14 * soon) * idle;
      if (p.leaf) c.blink = Math.max(c.blink, 0.92 * (1 - l.stir) * (1 - soon) * smooth(0.3, 1, c.leaf));
      joy = Math.min(joy, 0.25);
    }
    // ── 자리와 크기
    let [x, y] = [l.x + l.ox, l.y + l.oy];
    let up = c.y - BOARD.top + l.h;
    let size = 1;
    let glow = 0;
    if (this.held?.id === l.id) {
      x += this.held.dx;
      y += this.held.dy;
      up += 0.012;
      size = 1.07;
      joy = Math.max(joy, 0.6);
    }
    // 판 뒤에서 넘어 들어온다
    if (l.y < 0) {
      size *= smooth(0, 1, 1 + l.y * 0.8);
      up += 0.016 * Math.min(1, -l.y * 1.4);
    }
    let sq = l.sq + Math.sin(clock * 2.6 + c.seed * 30) * 0.014 * idle;
    if (p.off > 0 && p.w === 0) sq -= (p.v / PACE.fallMost) * 0.1;
    const age = clock - l.born;
    if (age < 0.5) {
      // 태어남: 빛에서 부풀어 나온다
      const u = clamp(age / 0.34);
      size *= Math.max(0.15, 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2);
      glow = 1 - smooth(0.02, 0.3, age);
      joy = 1;
    }
    if (l.floats || l.float > 0.001) {
      l.float += ((l.floats ? 1 : 0) - l.float) * (1 - Math.exp(-dt * 7));
      up += l.float * (0.02 + 0.004 * Math.sin(clock * 5 + c.seed * 9));
      joy = Math.max(joy, l.float);
      glow = Math.max(glow, l.float * (0.3 + 0.08 * Math.sin(clock * 9 + c.seed * 9)));
      ground.edge(cell, TINT.fox, 0.55 * l.float);
      fx.halo(tmp.set(spotX(x), BOARD.top + up + 0.02, spotZ(y)), 0.045, TINT.fox, 0.16 * l.float);
    }
    if (this.chosen === l.id) {
      const k = 0.5 + 0.5 * Math.sin(clock * 7);
      ground.edge(cell, TINT.mint, 0.75 + 0.35 * k);
      size *= 1.05 + 0.02 * k;
      up += 0.006;
      joy = Math.max(joy, 0.7);
    }
    const eager = this.eager(cell);
    if (eager) {
      up += 0.005 * eager;
      joy = Math.max(joy, 0.6 * eager);
    }
    if (this.points.includes(l.id)) {
      ground.edge(cell, TINT.mint, 0.6);
      up += 0.004;
      size *= 1.04;
      joy = Math.max(joy, 0.45);
    }
    if (this.hint?.cells.includes(cell)) {
      const u = (now - this.hint.at) / TICKS;
      const k = Math.max(0, Math.sin(clamp(u / 0.9) * Math.PI * 3)) * (1 - u * 0.4);
      const o = this.hint.cells.find((q) => q !== cell);
      if (o !== undefined && !this.calm) {
        x += (xOf(o) - xOf(cell)) * 0.13 * k;
        y += (yOf(o) - yOf(cell)) * 0.13 * k;
      }
      up += 0.008 * k;
      ground.edge(cell, TINT.mint, 0.7 * k);
      joy = Math.max(joy, k);
    }
    c.joy += (joy - c.joy) * (1 - Math.exp(-dt * (joy > c.joy ? 22 : 6)));
    c.x = spotX(x) + FRONT * Math.sin(fx.face);
    c.z = spotZ(y) + FRONT * Math.cos(fx.face);
    c.y = BOARD.top + up + (p.off === 0 && p.st === 'rest' ? ground.lift(cell) : 0);
    c.squash = sq;
    c.size = size;
    c.glow = glow;
    if (l.k === 'egg') {
      // 둥지가 살랑, 기쁜 일이 곁에 있으면 달그락
      this.eggs.list.push({ x: c.x, y: c.y, z: c.z, size, squash: sq, roll: idle * (Math.sin(clock * 1.7 + c.seed * 30) * 0.025 + Math.sin(clock * 19 + c.seed * 9) * 0.07 * c.joy), glow: 0 });
      return;
    }
    if (!isSpecial(l.k)) {
      this.list.push(c);
      return;
    }
    // ── 신비한 동물: 제 빛깔의 자리에 앉은 작은 모습. 아이템으로 끼운 것은 민트빛 자리에: 부를 때 횟수가 안 준다
    const hue = p.item ? TINT.mint : TINT[l.k];
    const beat = 0.5 + 0.5 * Math.sin(clock * 3 + c.seed * 9);
    const on = size * (1 - glow);
    if (p.off === 0 && p.st === 'rest') {
      ground.edge(cell, hue, ((p.item ? 0.75 : 0.42) + 0.22 * beat) * on); // 임시값
    }
    fx.field.light(c.x, c.z, 0.026, hue[0] * 0.55 * on, hue[1] * 0.55 * on, hue[2] * 0.55 * on);
    fx.field.shade(c.x, c.z + 0.004, 0.02 * size, up, 0.7);
    if (this.zoo.has(l.k)) {
      this.zoo.minis.push({ k: l.k as Special, x: c.x, y: c.y + 0.0015 * Math.sin(clock * 2.6 + c.seed * 9) * idle + 0.0015, z: c.z, size: size * (1 + 0.1 * c.joy), roll: c.sway * 0.6, pitch: 0, yaw: Math.sin(clock * 1.1 + c.seed * 30) * 0.12 * idle, squash: sq, way: p.off === 0 && p.st === 'rest' ? l.d : undefined });
      if (glow > 0.02) fx.halo(tmp.set(c.x, c.y + 0.02, c.z), 0.06, TINT[l.k], glow * 0.9);
    } else {
      // 아직 안 왔다: 제 빛깔의 빛 덩이
      fx.halo(tmp.set(c.x, c.y + 0.02, c.z), 0.03 * size, hue, 0.8 + 0.3 * beat);
      fx.halo(tmp, 0.012 * size, WARM, 0.9);
    }
    if (idle && fx.rnd() < dt * 3.2 * fx.much) fx.drip(tmp.set(c.x, c.y + 0.012, c.z), 0.018, hue, 0.0009, 0.8, 0.07);
  }

  /** 작은 판에 쓸 그림을 찍을 때: 동물 다섯, 낙엽을 덮은 다섯, 신비한 넷을 줄지어 세운다 */
  pose5(spot: (col: number, row: number) => readonly [number, number]): void {
    const { leaves, zoo, animals } = this;
    leaves.begin();
    const list = ANIMALS.flatMap((k, i) =>
      [0, 1].map((leaf) => {
        const [x, z] = spot(i, leaf);
        return Object.assign(critter(k, 0.5), { x, z, leaf, blink: 0.92 * leaf });
      }),
    );
    SPECIALS.forEach((k, i) => {
      const [x, z] = spot(i, 2);
      zoo.minis.push({ k, x, y: BOARD.top + 0.0015, z, size: 1, roll: 0, pitch: 0, yaw: 0, squash: 0, way: undefined });
    });
    animals.herd.lean = LEAN;
    animals.herd.face = 0;
    animals.draw(list);
    leaves.end(0);
    zoo.draw(this.fx.clock);
  }

  /** 목표의 작은 그림을 찍을 때: 동물 다섯과 신비한 넷을 줄지어 세운다 */
  model(spot: (i: number) => readonly [number, number]): void {
    const { zoo, animals } = this;
    ANIMALS.forEach((k, i) => (this.list[i] = Object.assign(critter(k, 0.5), { x: spot(i)[0], z: spot(i)[1] })));
    this.list.length = ANIMALS.length;
    SPECIALS.forEach((k, i) => {
      const [x, z] = spot(ANIMALS.length + i);
      zoo.minis.push({ k, x, y: BOARD.top + 0.0015, z, size: 1, roll: 0, pitch: 0, yaw: 0, squash: 0, way: undefined });
    });
    animals.herd.lean = LEAN;
    animals.herd.face = 0;
    animals.wear = null;
    animals.blots.length = 0;
    animals.draw(this.list, false);
    animals.wear = this.leaves.wear;
    zoo.draw(this.fx.clock);
  }

  private crowd = 1;
  /** 빛이 되어 떠나는 동물들 */
  private fly(dt: number): void {
    const { fx, souls } = this;
    let left = 0;
    // 한꺼번에 많이 떠날수록 하나하나의 빛은 여리게: 겹쳐서 하얗게 타지 않는다
    this.crowd = Math.min(1, Math.sqrt(12 / Math.max(1, souls.length)));
    for (const o of souls) if (this.soul(o, fx.clock - o.born, dt)) souls[left++] = o;
    souls.length = left;
  }
  private soul(o: Soul, a: number, dt: number): boolean {
    const { fx, ground, home } = this;
    const { c, at, hue } = o;
    c.joy = Math.min(1, c.joy + dt * 14);
    c.blink = 0;
    c.look = 0;
    c.lean *= Math.exp(-dt * 12);
    if (o.how === 'merge') {
      const T = PACE.merge / TICKS;
      const u = clamp(a / T);
      if (a > T + 0.03) {
        if (!o.goal) return false;
        // 단계 깨기: 모여 하나가 된 자리에서 빛만 목표로
        Object.assign(o, { how: 'bead', born: fx.clock + 0.1 + o.i * 0.05, x: o.tx, z: o.tz, lift: CELL * 0.4, popped: false, ribbon: -1 });
        return true;
      }
      const k = u < 0.2 ? 0 : ((u - 0.2) / 0.8) ** 2;
      const turn = k * 2.4 * (o.i % 2 ? 1 : -1);
      const [dx, dz] = [(o.x - o.tx) * (1 - k), (o.z - o.tz) * (1 - k)];
      c.x = o.tx + dx * Math.cos(turn) - dz * Math.sin(turn);
      c.z = o.tz + dx * Math.sin(turn) + dz * Math.cos(turn);
      c.y = BOARD.top + Math.sin(u * Math.PI * 0.6) * 0.022;
      c.size = 1 + 0.12 * Math.sin(Math.min(1, u * 3) * Math.PI) - 0.62 * k;
      c.glow = smooth(0.1, 0.8, u);
      c.squash = -0.12 * Math.sin(Math.min(1, u * 4) * Math.PI);
      if (!o.popped) {
        o.popped = true;
        o.ribbon = fx.ribbon();
      }
      at.set(c.x, c.y + 0.02, c.z);
      fx.lead(o.ribbon, at, 0.012 * u, hue, dt);
      fx.field.light(c.x, c.z, 0.03, hue[0] * u, hue[1] * u, hue[2] * u);
      this.list.push(c);
      return true;
    }
    if (o.how === 'bead') return this.beam(o, a, dt);
    // ── 신나서 웅크렸다 폴짝, 속에서부터 빛나고, 제 빛깔의 빛이 되어 난다
    const ride = o.how === 'ride';
    const q = Math.max(0, a - (ride ? 0 : o.i * 0.012));
    const [T1, T2] = ride ? [SOUL.shrink, SOUL.light] : [0.13, 0.27];
    if (!o.popped && q > (ride ? 0 : 0.07)) {
      o.popped = true;
      o.ribbon = fx.ribbon();
      const [cx, cy] = [Math.round(o.x / CELL + 3), Math.round(o.z / CELL + 3.5)];
      if (cx >= 0 && cx < 7 && cy >= 0 && cy < 8) ground.glow(cy * 7 + cx, hue, ride ? 0.9 : 0.75);
      fx.rays.rise(o.x, o.z, fx.clock, fx.rnd(), ride ? 0.7 : 0.45, hue, ride ? 3 : 2);
      fx.spray(tmp.set(o.x, BOARD.top + 0.012, o.z), ride ? 9 : 8, hue, 0.13, 0.42, 0.5, 0.0011);
    }
    const f = Math.min(1, q * 9) * Math.max(0, 1 - q / 0.7) * 1.35;
    if (f > 0) fx.field.light(o.x, o.z, 0.034, f * (0.15 + hue[0]), f * (0.15 + hue[1]), f * (0.12 + hue[2]));
    c.glow = smooth(0.02, ride ? SOUL.bright : 0.15, q);
    c.squash = q < 0.05 ? 0.16 * Math.sin((q / 0.05) * Math.PI) : q < 0.16 ? -0.2 * Math.sin(((q - 0.05) / 0.11) * Math.PI) : 0;
    c.sway = Math.sin(a * 16 + o.i) * 0.2 * smooth(0.04, 0.12, q);
    c.spin = 0;
    c.size = (1 + 0.16 * smooth(0, 0.12, q)) * (1 - smooth(T1, T2, q));
    if (o.freed < 0 && o.scene && !o.scene.guide(o, a, to)) o.freed = a;
    let fade = 1;
    if (ride && o.freed < 0) {
      // 데려가는 동물 곁으로: 위로 먼저, 그다음 감아 돈다
      const join = smooth(0.04, 0.46, a);
      const up = smooth(0, 0.3, a);
      at.set(mix(o.x, to.x, join), mix(BOARD.top + o.lift, Math.max(to.y, 0.06), up) + Math.sin(Math.min(1, a / 0.46) * Math.PI) * 0.018, mix(o.z, to.z, join));
    } else if (ride) {
      if (o.goal) {
        // 단계 깨기: 놓여난 자리에서 목표로
        Object.assign(o, { how: 'bead', born: fx.clock + (o.i % 8) * 0.025, x: at.x, z: at.z, lift: at.y - BOARD.top });
        return true;
      }
      // 다 함께 스러진다
      fade = 1 - (a - o.freed) / 0.35;
      if (fade <= 0) return false;
      at.y += dt * 0.22 * fade * fx.tall;
    } else {
      const jump = Math.sin(Math.min(1, q / 0.24) * Math.PI * 0.62) * 0.032;
      const k = clamp((q - 0.2) / (0.42 + 0.02 * o.i));
      if (this.goals && !o.goal) {
        // 단계 깨기: 목표가 아닌 동물은 그 자리에서 떠오르다 스러진다
        if (k >= 1) return false;
        at.set(o.x + 0.008 * Math.sin(a * 7 + o.i), BOARD.top + o.lift + jump + 0.07 * k * (2 - k) * fx.tall, o.z);
        fade = 1 - smooth(0.35, 1, k);
      } else {
        if (k >= 1) {
          this.reach(o);
          return false;
        }
        const goal = o.goal ? this.goals!.at.get(o.goal)! : home;
        const e = k * k * (3 - 2 * k) * 0.6 + k * k * 0.4;
        const bow = Math.sin(e * Math.PI);
        at.set(mix(o.x, goal.x, e) + bow * 0.03 * (o.i % 2 ? 1 : -1), mix(BOARD.top + o.lift + jump, goal.y, e) + bow * 0.05, mix(o.z, goal.z, e));
      }
    }
    c.x = at.x;
    c.y = at.y;
    c.z = at.z;
    if (c.size > 0.01) this.list.push(c);
    // 몸이 스러진 자리에는 작은 빛 하나가 남아 띠를 끈다
    const small = smooth(T1, T2, q);
    tmp.set(at.x, at.y + 0.02 * (1 - small), at.z);
    this.spark(o, small, fade);
    if (q > 0.08) fx.lead(o.ribbon, tmp, (ride ? 0.017 : 0.0085) * smooth(0.08, 0.34, q) * fade, hue, dt, this.crowd);
    o.owed += dt * (q < 0.1 ? 0 : q < T2 + 0.05 ? 90 : 26) * fx.much * fade;
    while (o.owed > 1) {
      o.owed--;
      fx.drip(tmp, c.size > 0.05 ? 0.016 * c.size : 0.004, hue);
    }
    return true;
  }
  /** 작은 빛 하나 (tmp에) */
  private spark(o: Soul, small: number, fade: number): void {
    if (small <= 0) return;
    this.fx.halo(tmp, 0.016 * small * fade, o.hue, 0.8 * small * this.crowd);
    this.fx.halo(tmp, 0.0065 * small * fade, WARM, 0.9 * small * this.crowd ** 2);
  }
  /** 닿았다 */
  private reach(o: Soul): void {
    if (o.goal) {
      this.fx.halt(o.ribbon); // 그림을 지나치지 않는다
      this.goals?.got(o.goal);
    } else this.onHome();
  }
  /** 단계 깨기: 몸 없이 빛만 목표로 난다 */
  private beam(o: Soul, a: number, dt: number): boolean {
    const { fx } = this;
    if (a < 0) return true;
    const goal = o.goal && this.goals?.at.get(o.goal);
    if (!goal) return false;
    const k = clamp(a / 0.46);
    if (k >= 1) {
      this.reach(o);
      return false;
    }
    if (!o.popped) {
      o.popped = true;
      if (o.ribbon < 0) o.ribbon = fx.ribbon();
    }
    const e = k * k * (3 - 2 * k) * 0.6 + k * k * 0.4;
    const bow = Math.sin(e * Math.PI);
    o.at.set(mix(o.x, goal.x, e) + bow * 0.03 * (o.i % 2 ? 1 : -1), mix(BOARD.top + o.lift, goal.y, e) + bow * 0.05 * fx.tall, mix(o.z, goal.z, e));
    tmp.copy(o.at);
    this.spark(o, smooth(0, 0.12, k), 1);
    fx.lead(o.ribbon, tmp, 0.0085 * smooth(0, 0.2, k), o.hue, dt, this.crowd);
    o.owed += dt * 26 * fx.much;
    while (o.owed > 1) {
      o.owed--;
      fx.drip(tmp, 0.004, o.hue);
    }
    return true;
  }
}
const look = new THREE.Vector2();
const to = new V();
const tmp = new V();
const WARM: Hue = [1, 0.95, 0.86];
