// 구미호: 아홉 꼬리를 부채처럼 펴고, 꼬리 끝의 여우불이 고른 동물 하나하나에게 날아간다. 모두 둥실 떠올라 구미호와 함께 빛이 된다.
// 둘이면 꼬리가 열여덟: 보랏빛 물결이 판 전체로 번진다.
import * as THREE from 'three';
import { BOARD, CELL, clamp, mix, smooth } from '../../dragon/numbers.ts';
import type { Hue } from '../../dragon/shine.ts';
import { TICKS } from '../../numbers.js';
import { N, far2, xOf, yOf } from '../../sim/kinds.js';
import type { Figure } from '../figure.ts';
import type { Soul } from '../flock.ts';
import { TINT } from '../fx.ts';
import { spotX, spotZ } from '../ground.ts';
import * as P from '../poses.ts';
import { Scene, toward, type World } from './scene.ts';

const V = THREE.Vector3;
const VIOLET = TINT.fox;
const PINK: Hue = [1, 0.3, 0.78];
const LILAC: Hue = [0.85, 0.6, 1];
const WHITE: Hue = [1, 0.9, 1];
const SIZE = 0.068; // 임시값

export interface Spirit {
  /** 여우불이 닿는 곳들. 없으면(둘) 판 전체로 번지는 물결 */
  marks: readonly { id: number; at: number; t: number }[];
  start: number;
  flight: number;
  /** 모두 떠오르는 때 */
  end: number;
  turn: boolean;
  spread: number;
}

export class FoxScene extends Scene {
  private readonly figs: (Figure | null)[];
  private readonly cell: number;
  private readonly s: Spirit;
  private readonly all: boolean;
  private readonly lead: number;
  private readonly leave: number;
  private readonly over: number;
  private readonly x: number;
  private readonly z: number;
  private readonly at = new V();
  private readonly tips = Array.from({ length: 9 }, () => new V());
  private readonly lights: { ribbon: number; from: THREE.Vector3; gone: boolean }[];

  constructor(w: World, from: number, cell: number, s: Spirit) {
    super(w, from);
    this.cell = cell;
    this.s = s;
    this.all = s.spread > 0;
    this.lead = s.start / TICKS;
    this.leave = s.end / TICKS;
    this.over = this.leave + (s.turn ? 0.45 : this.all ? 0.95 : 0.82);
    this.x = spotX(xOf(cell));
    this.z = spotZ(yOf(cell));
    this.at.set(this.x, BOARD.top, this.z);
    this.figs = this.all ? [w.zoo.borrow('fox'), w.zoo.borrow('fox')] : [w.zoo.borrow('fox')];
    this.lights = s.marks.map(() => ({ ribbon: -1, from: new V(), gone: false }));
  }

  protected update(dt: number): void {
    const { t, lead, leave, w, at, all } = this;
    const { fx } = w;
    if (t > this.over) {
      this.done = true;
      return;
    }
    if (this.pass(0)) w.cue('foxUp', this.x, all ? 1 : 0);
    if (this.pass(lead)) w.cue(all ? 'foxWave' : 'foxLights', this.x);
    if (this.pass(leave) && !all) w.cue('foxAway', this.x);
    const gone = smooth(this.over - 0.42, this.over - 0.03, t);
    const live = 1 - gone;
    const rise = smooth(0, 0.3, t);
    const climb = smooth(leave - 0.05, this.over, t);
    const open = smooth(0.14, Math.min(lead, 0.55), t);
    const flare = Math.exp(-(((t - lead) / 0.12) ** 2));
    const [kx, kz] = all ? [0.03, 0.05] : [0.1, 0.12];
    at.set(mix(this.x, clamp(this.x, -kx, kx), rise), BOARD.top + 0.004 + 0.045 * rise + climb * climb * 0.11 * fx.tall + 0.004 * Math.sin(t * 4), mix(this.z, clamp(this.z, -0.08, kz), rise));
    const size = mix(0.031, SIZE * (all ? 1.12 : 1), smooth(0, 0.24, t)) * (1 + 0.07 * flare);
    this.figs.forEach((f, i) => {
      if (!f) return;
      const m = all ? (i ? -1 : 1) : 0;
      f.relax();
      f.pose(P.FACE.fox);
      f.pose(P.GAZE, 0.9);
      f.turn('neck', 0.25 * fx.rise);
      f.turn('head', 0.4 * fx.rise);
      // 앞발을 모으고 가슴을 편 채 둥실 떠 있다
      f.pose(P.FLOAT, rise);
      f.turn('head', -0.1 * flare, 0.14 * Math.sin(t * 2.6 + i), 0.1 * Math.sin(t * 1.9 + i));
      f.turn('earL', -0.15 * flare);
      f.turn('earR', -0.15 * flare);
      f.pose(P.nine(open, mix(0.5, 1.28, open) + 0.12 * flare, t * 1.7 + i * 2));
      f.at.scale.setScalar(size);
      const twirl = 0.5 * Math.sin(climb * 5) * (i ? -1 : 1);
      f.at.position.set(at.x + m * 0.052 * rise * (1 - climb * 0.6), at.y, at.z);
      f.at.quaternion.setFromAxisAngle(Y, fx.face).multiply(turn.setFromAxisAngle(X, -0.72 - 0.14 * climb + fx.rise)).multiply(turn.setFromAxisAngle(Y, twirl - m * 0.42 * rise + 0.1 * Math.sin(t * 2)));
      f.settle();
      f.u.uGone.value = gone;
      f.u.uHeat.value = 0.4 * (1 - smooth(0.1, 0.4, t)) + 0.28 * open + 0.7 * flare + 0.5 * climb + 0.5 * gone;
      // 꼬리 끝마다 여우불
      for (let j = 0; j < 9; j++) {
        f.where(`t${j}_5`, p.set(0, 0, -0.2));
        if (i === 0) this.tips[j]!.copy(p);
        fx.halo(p, 0.017 * (0.7 + 0.5 * flare) * open, j % 2 ? VIOLET : PINK, 0.6 * open * live);
      }
      if (gone > 0) for (let n = dt * 520 * fx.much * fx.rnd(); n > 0; n--) fx.drip(f.where(BONES[Math.floor(fx.rnd() * BONES.length)]!, p.set(0, 0, 0)), 0.3 * size, fx.rnd() < 0.6 ? VIOLET : PINK, 0.0014, 0.9, 0.22);
    });
    if (!this.figs[0]) {
      for (let j = 0; j < 9; j++) {
        const a = ((j - 4) / 4) * 1.4 * open;
        fx.halo(this.tips[j]!.set(at.x + Math.sin(a) * 0.08, at.y + 0.05, at.z - Math.cos(a) * 0.08), 0.02, j % 2 ? VIOLET : PINK, 0.8 * live);
      }
      fx.halo(p.set(at.x, at.y + 0.03, at.z), 0.05, VIOLET, live);
    }
    fx.hush((all ? 0.66 : 0.52) * smooth(0, 0.2, t) * live);
    const glow = (0.5 * open + 0.9 * flare + 0.5 * climb) * live;
    fx.halo(p.set(at.x, at.y + 0.03, at.z - 0.03), all ? 0.175 : 0.13, VIOLET, 0.2 * glow);
    fx.field.shade(at.x, at.z, 0.04, at.y - BOARD.top, 0.7 * live);
    fx.field.light(at.x, at.z, 0.06, 0.8 * glow, 0.32 * glow, 1.3 * glow);
    fx.light(p.set(at.x, at.y + 0.06, at.z + 0.05), LILAC, 0.6 * glow);
    if (fx.rnd() < dt * 50 * live * open * fx.much) fx.drip(this.tips[Math.floor(fx.rnd() * 9)]!, 0.02, fx.rnd() < 0.5 ? PINK : VIOLET, 0.0013, 0.9, 0.06);
    if (all) this.wave();
    else this.send(dt);
  }

  /** 여우불 하나하나 */
  private send(dt: number): void {
    const { t, s, w } = this;
    const { fx, flock } = w;
    s.marks.forEach((m, i) => {
      const o = this.lights[i]!;
      if (o.gone) return;
      const u = (t * TICKS - m.t + s.flight) / s.flight;
      if (u < 0) return;
      if (o.ribbon < 0 && u < 0.5) {
        o.ribbon = fx.ribbon();
        o.from.copy(this.tips[(i * 4) % 9]!);
      }
      const l = flock.find(m.id);
      const [x, z] = l ? [l.c.x, l.c.z] : [spotX(xOf(m.at)), spotZ(yOf(m.at))];
      const hue = i % 2 ? PINK : VIOLET;
      if (u >= 1) {
        o.gone = true;
        fx.halt(o.ribbon);
        if (!s.turn) flock.lift(m.id);
        fx.ring(x, z, hue, 0.9, 0.3, 0.34, 0.011);
        fx.spray(p.set(x, BOARD.top + 0.03, z), 9, hue, 0.12, 0.3, 0.5, 0.0011);
        w.cue('foxTouch', x, i);
        return;
      }
      const bow = Math.sin(u * Math.PI);
      const side = (i % 2 ? 1 : -1) * 0.035 * bow;
      p.lerpVectors(o.from, q.set(x, BOARD.top + 0.03, z), smooth(0, 1, u));
      p.x += side * (z > o.from.z ? 1 : -1);
      p.y += 0.055 * bow;
      p.z += side * 0.6;
      fx.lead(o.ribbon, p, 0.014, hue, dt);
      fx.halo(p, 0.022, hue, 1);
      fx.halo(p, 0.009, WHITE, 0.9);
      fx.field.light(p.x, p.z, 0.03, hue[0] * 0.9, hue[1] * 0.9, hue[2] * 0.9);
    });
  }

  /** 둘일 때: 판 전체로 번지는 물결 */
  private wave(): void {
    const { t, lead, w, x, z } = this;
    const { fx, ground } = w;
    const since = t - lead;
    if (since <= 0) return;
    const speed = (TICKS / this.s.spread) * CELL;
    if (this.pass(lead)) {
      fx.shake(1);
      ground.thump(x, z, 0.5, 0.16);
      fx.rays.beam(this.at.x, z, fx.clock, 1, 0.4, 0.05, VIOLET);
      fx.spray(p.set(this.at.x, BOARD.top + 0.03, z), 130, VIOLET, 0.9, 0.8, 1.1, 0.0015, PINK);
      w.flock.shove(xOf(this.cell), yOf(this.cell), 5, 9, 1.2);
    }
    const r = since * speed;
    const was = (this.was - lead) * speed;
    const fade = Math.max(0, 1 - since / 0.85) ** 0.7;
    if (fade > 0) {
      fx.wave(x, z, r, 0.026, PINK, 1.5 * fade, 0.035);
      fx.wave(x, z, Math.max(0, r - 0.035), 0.04, VIOLET, 1.1 * fade, 0.02);
      fx.wave(x, z, Math.max(0, r - 0.1), 0.022, VIOLET, 0.7 * fade, 0.05);
    }
    for (let c = 0; c < N; c++) {
      const d = Math.sqrt(far2(c, this.cell)) * CELL;
      if (d < was || d >= r) continue;
      ground.glow(c, c % 2 ? PINK : VIOLET, 1);
      ground.thump(spotX(xOf(c)), spotZ(yOf(c)), 0.12, 0.03);
    }
  }

  claims(id: number, c: number): number {
    if (this.all) return this.from + this.s.start + Math.round(Math.sqrt(far2(c, this.cell)) * this.s.spread);
    return !this.s.turn && this.s.marks.some((m) => m.id === id) ? this.from + this.s.end : -1;
  }
  cheer(x: number, z: number, out: THREE.Vector2): number {
    if (this.t < 0.02 || this.t > this.over - 0.15) return 0;
    return smooth(this.all ? 0.5 : 0.2, 0.05, toward(x, z, this.at.x, this.at.z, out)) * 0.85;
  }
  /** 구미호를 감고 도는 별무리 */
  guide(o: Soul, a: number, out: THREE.Vector3): boolean {
    const late = smooth(this.over - 0.42, this.over, this.t);
    const ring = o.i % 5;
    const r = (this.all ? 0.075 + 0.026 * ring : 0.07 + 0.012 * ring) * (1 - 0.7 * late);
    const s = a * (5 - ring * 0.45) + o.i * 2.399;
    out.set(this.at.x + Math.cos(s) * r, this.at.y + 0.025 + 0.014 * ring + late * 0.06, this.at.z - 0.015 + Math.sin(s) * r * 0.85);
    return !this.done;
  }
  end(): void {
    for (const f of this.figs) if (f) this.w.zoo.back(f, 'fox');
  }
}
const p = new V();
const q = new V();
const turn = new THREE.Quaternion();
const X = new V(1, 0, 0);
const Y = new V(0, 1, 0);
const BONES = ['head', 'chest', 'spine', 'hips', 't0_3', 't2_4', 't4_4', 't6_4', 't8_3', 'armL', 'armR'];
