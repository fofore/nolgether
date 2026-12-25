// 불사조: 떠오르며 날개를 치켜들었다가 활짝 펴고, 따뜻한 금빛과 진홍빛의 물결과 깃털이 둘레로 퍼진다.
// 둘이면 서로를 감고 돌다가 하나의 커다란 불사조가 된다.
import * as THREE from 'three';
import { BOARD, CELL, clamp, mix, smooth } from '../../dragon/numbers.ts';
import { GOLD, type Hue } from '../../dragon/shine.ts';
import { TICKS } from '../../numbers.js';
import { N, far2, xOf, yOf } from '../../sim/kinds.js';
import type { Figure } from '../figure.ts';
import type { Soul } from '../flock.ts';
import { TINT } from '../fx.ts';
import { spotX, spotZ } from '../ground.ts';
import * as P from '../poses.ts';
import { Scene, among, toward, type World } from './scene.ts';

const V = THREE.Vector3;
const RED = TINT.phoenix;
const ROSE: Hue = [1, 0.12, 0.1];
const WARM: Hue = [1, 0.86, 0.6];
const FEATHER: readonly Hue[] = [[0.95, 0.42, 0.05], [0.85, 0.06, 0.05], [1, 0.62, 0.14], [0.72, 0.03, 0.06]];
const SIZE = 0.083; // 임시값
const GRAND = 0.15; // 임시값

export class PhoenixScene extends Scene {
  private readonly figs: (Figure | null)[];
  private readonly cell: number;
  private readonly r2: number;
  private readonly lead: number;
  private readonly spread: number;
  private readonly pair: boolean;
  private readonly size: number;
  private readonly over: number;
  private readonly x: number;
  private readonly z: number;
  private readonly at = new V();
  private readonly bands: number[] = [];

  /** r2가 0보다 작으면 데려가는 동물 없이 곁들이는 불사조 (용과 함께) */
  constructor(w: World, from: number, cell: number, r2: number, lead: number, spread: number, pair: boolean, kin = 0) {
    super(w, from);
    this.cell = cell;
    this.r2 = r2;
    this.lead = lead / TICKS;
    this.spread = spread / TICKS;
    this.pair = pair;
    this.size = SIZE * among(kin, 0.6);
    this.x = spotX(xOf(cell));
    this.z = spotZ(yOf(cell));
    this.over = this.lead + (pair ? 1.25 : 1.0);
    this.at.set(this.x, BOARD.top, this.z);
    this.figs = pair ? [w.zoo.borrow('phoenix'), w.zoo.borrow('phoenix')] : [w.zoo.borrow('phoenix')];
  }

  protected update(dt: number): void {
    const { t, lead, w, at, pair } = this;
    const { fx } = w;
    if (t > this.over) {
      this.done = true;
      return;
    }
    if (this.pass(0)) w.cue('phoenixUp', this.x, pair ? 1 : 0);
    if (this.pass(lead)) this.burst();
    const big = pair ? GRAND : this.size;
    const gone = smooth(this.over - 0.42, this.over - 0.03, t);
    const live = 1 - gone;
    // ── 자리: 떠올라 머물다가, 물결을 보내고 한 번 더 날갯짓하며 오른다
    const k = smooth(0, lead * 0.8, t);
    const climb = smooth(lead + 0.3, this.over, t);
    const keep = pair ? 0.055 : 0.105;
    at.set(mix(this.x, clamp(this.x, -keep, keep), k), BOARD.top + 0.012 + k * (pair ? 0.075 : this.r2 < 0 ? 0.17 * fx.tall : 0.05) + climb * climb * 0.12 * fx.tall + 0.004 * Math.sin(t * 7), this.z + 0.012 * k - climb * 0.02);
    // 날개: 치켜들고(모으는 숨), 단번에 펼쳐 내리고, 다시 한 번
    const raise = smooth(0.08, lead - 0.12, t) * (1 - smooth(lead - 0.1, lead + 0.03, t));
    const again = smooth(lead + 0.24, lead + 0.42, t) * (1 - smooth(lead + 0.44, lead + 0.58, t));
    const beat = raise * 1.05 + again * 0.8 - 0.32 * smooth(lead - 0.06, lead + 0.04, t) * (1 - again) + 0.05 * Math.sin(t * 9);
    const open = mix(0.35, 1, smooth(0.05, lead - 0.05, t));
    const swell = 1 + 0.16 * Math.exp(-(((t - lead - 0.05) / 0.09) ** 2));
    // 둘일 때: 서로 감고 돌다가 하나로 합쳐진다
    const one = pair ? smooth(lead - 0.24, lead - 0.08, t) : 1;
    const helix = (1 - one) * smooth(0, 0.12, t);
    this.figs.forEach((f, i) => {
      if (!f) return;
      const a = t * 11 + i * Math.PI;
      const melt = i === 1 ? smooth(lead - 0.26, lead - 0.08, t) : gone;
      const size = mix(0.047, pair ? mix(0.078, i ? 0.02 : big, one) : big, smooth(0, 0.2, t)) * swell;
      f.relax();
      f.pose(P.FACE.phoenix);
      f.pose(P.wings(open, beat + helix * 0.5 * Math.sin(t * 22 + i), beat * 0.9 - 0.25 * raise + 0.3 * again));
      f.turn('neck', -0.18 * smooth(lead - 0.05, lead + 0.1, t) + 0.12 * raise);
      f.turn('head', -0.12 * raise, 0.12 * Math.sin(t * 5));
      f.pose(P.plumes(smooth(0.1, lead, t), t * 6, 0.5 * raise - 0.55 * climb));
      f.at.scale.setScalar(size);
      f.at.position.set(at.x + Math.cos(a) * 0.045 * helix, at.y + Math.sin(a * 0.5) * 0.012 * helix, at.z + Math.sin(a) * 0.04 * helix);
      f.at.rotation.set(-0.95 + 0.2 * raise - 0.12 * climb + fx.rise, helix * Math.sin(a) * 0.8, helix * Math.cos(a) * 0.35);
      if (fx.face) f.at.quaternion.premultiply(q.setFromAxisAngle(UP, fx.face));
      f.settle();
      f.u.uGone.value = melt;
      f.u.uHeat.value = 0.15 + 0.35 * (1 - smooth(0.1, 0.35, t)) + 0.55 * raise + 0.65 * Math.exp(-Math.abs(t - lead) * 7) + 0.6 * gone;
      f.mesh.visible = melt < 1;
      // 날개 끝이 끄는 빛띠
      if (i === 0 || helix > 0)
        (['tipL', 'tipR'] as const).forEach((n, j) => {
          const b = i * 2 + j;
          if ((this.bands[b] ?? -1) < 0) this.bands[b] = fx.ribbon();
          fx.lead(this.bands[b]!, f.where(n, p.set(j ? -0.22 : 0.22, 0.12, 0)), 0.011 * (size / SIZE) * live, j ? GOLD : RED, dt, 0.8);
        });
      if (gone > 0 && i === 0) for (let n = dt * 600 * fx.much * fx.rnd(); n > 0; n--) fx.drip(f.where(BONES[Math.floor(fx.rnd() * BONES.length)]!, p.set(0, 0, 0)), 0.3 * size, fx.rnd() < 0.6 ? GOLD : RED, 0.0014, 0.9, 0.24);
    });
    // ── 빛
    fx.hush((pair ? 0.62 : 0.48) * smooth(0, 0.15, t) * live);
    const scale = big / SIZE;
    const glow = (0.35 * k + 0.9 * raise + 1.1 * Math.exp(-Math.abs(t - lead) * 6)) * live;
    p.copy(at).setY(at.y + 0.01);
    fx.halo(p, 0.1 * scale, RED, 0.22 * glow);
    if (!this.figs[0]) {
      fx.halo(p, 0.045 * scale, GOLD, live);
      fx.halo(p, 0.016 * scale, WARM, live);
    }
    fx.field.shade(at.x, at.z - 0.01, 0.045 * scale, at.y - BOARD.top, 0.7 * live);
    fx.field.light(at.x, at.z, 0.055 * scale, 1.5 * glow, 0.6 * glow, 0.14 * glow);
    fx.light(p.set(at.x, at.y + 0.04, at.z + 0.05), WARM, 0.75 * glow);
    if (fx.rnd() < dt * 40 * live * fx.much) fx.drip(at, 0.05 * scale, fx.rnd() < 0.6 ? GOLD : RED, 0.0013, 0.8, 0.1);
    if (t > lead) this.wave(scale);
  }

  /** 물결: 칸마다 규칙의 박에 맞춰 지나간다 */
  private wave(scale: number): void {
    const { fx, ground } = this.w;
    const { x, z } = this;
    const r = ((this.t - this.lead) / this.spread) * CELL;
    const was = ((this.was - this.lead) / this.spread) * CELL;
    const end = (Math.sqrt(Math.max(this.r2, 3)) + 0.9) * CELL;
    const fade = r < end ? 1 : 1 - (r - end) / 0.09;
    if (fade > 0) {
      const slow = r < end ? r : end + (r - end) * 0.4;
      fx.wave(x, z, slow, 0.017 * scale, GOLD, 1.5 * fade, 0.03);
      fx.wave(x, z, Math.max(0, slow - 0.022), 0.03 * scale, ROSE, 0.9 * fade, 0.016);
      if (this.pair) fx.wave(x, z, Math.max(0, slow - 0.06), 0.02, GOLD, 0.7 * fade, 0.04);
    }
    for (let c = 0; c < N; c++) {
      const d2 = far2(c, this.cell);
      const d = Math.sqrt(d2) * CELL;
      if (d2 > this.r2 || d < was || d >= r) continue;
      ground.glow(c, d2 % 2 ? GOLD : RED, 1);
      ground.thump(spotX(xOf(c)), spotZ(yOf(c)), 0.07, 0.03);
    }
  }
  private burst(): void {
    const { fx, ground, flock } = this.w;
    const { x, z, pair, at } = this;
    const k = pair ? 1.7 : 1;
    this.w.cue('phoenixBurst', x, pair ? 1 : 0);
    fx.shake(pair ? 1 : 0.5);
    ground.thump(x, z, 0.32 * k, 0.09 * k);
    fx.rays.beam(at.x, z, fx.clock, 0.7, 0.24 * k, 0.03 * k, RED);
    fx.spray(p.set(x, BOARD.top + 0.02, z), 60 * k, GOLD, 0.55 * k, 0.6, 0.9, 0.0014, RED);
    for (let i = 0; i < 20 * k * fx.much; i++) {
      const a = fx.rnd() * 6.283;
      const out = (0.3 + fx.rnd() * 0.75) * k;
      fx.feathers.throw(p.set(at.x + Math.cos(a) * 0.04, at.y + 0.01, at.z + Math.sin(a) * 0.04), v.set(Math.cos(a) * out, 0.2 + fx.rnd() * 0.45, Math.sin(a) * out), 0.017 + 0.012 * fx.rnd(), 1.1 + fx.rnd() * 0.7, FEATHER[i % 4]!, fx.rnd);
    }
    for (let i = 0; i < 16 * k; i++) {
      const a = (i / (16 * k)) * 6.283;
      const out = 0.42 * k;
      fx.puff(p.set(x + Math.cos(a) * 0.03, BOARD.top + 0.01, z + Math.sin(a) * 0.03), v.set(Math.cos(a) * out, 0.07, Math.sin(a) * out), 0.34 + fx.rnd() * 0.16, 0.008, 0.024, i % 2 ? GOLD : ROSE, 0.4);
    }
    flock.shove(xOf(this.cell), yOf(this.cell), 3 * k, 4 * k, 0.8);
    flock.ripple(x, z, CELL / this.spread, 0.2, 0.2 * k);
  }

  claims(_id: number, c: number): number {
    const d2 = far2(c, this.cell);
    return d2 > this.r2 ? -1 : this.from + this.lead * TICKS + Math.round(Math.sqrt(d2) * this.spread * TICKS);
  }
  cheer(x: number, z: number, out: THREE.Vector2): number {
    if (this.t < 0.02 || this.t > this.over - 0.15) return 0;
    const k = this.pair ? 1.6 : 1;
    return smooth(0.22 * k, 0.05 * k, toward(x, z, this.at.x, this.at.z, out)) * 0.9;
  }
  /** 불사조를 둥글게 감고 함께 오른다 */
  guide(o: Soul, a: number, out: THREE.Vector3): boolean {
    const late = smooth(this.over - 0.4, this.over, this.t);
    const r = (0.075 + 0.014 * (o.i % 3)) * (this.pair ? 1.7 : 1) * (1 - 0.65 * late);
    const s = a * (5.4 - (o.i % 3) * 0.5) + o.i * 2.399;
    out.set(this.at.x + Math.cos(s) * r * 1.25, this.at.y + 0.02 + 0.016 * (o.i % 4) + late * 0.05, this.at.z - 0.01 + Math.sin(s) * r * 0.9);
    return !this.done;
  }
  end(): void {
    for (const f of this.figs) {
      if (!f) continue;
      f.mesh.visible = true;
      this.w.zoo.back(f, 'phoenix');
    }
  }
}
const p = new V();
const v = new V();
const q = new THREE.Quaternion();
const UP = new V(0, 1, 0);
const BONES = ['head', 'chest', 'body', 'rump', 'wingL', 'wingR', 'fanL', 'fanR', 'tipL', 'tipR', 'p1_3', 'p3_4', 'p5_3'];
