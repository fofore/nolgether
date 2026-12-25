// 연출: 때에 맞춰 용, 빛, 판, 동물을 움직인다. step(초)만 부르면 되고, 같은 씨앗이면 언제나 같은 장면이다.
import * as THREE from 'three';
import { AnimalsView, HUE, KINDS, type Critter } from './animals.ts';
import { BoardView } from './board.ts';
import { buildBody } from './body.ts';
import { Field } from './field.ts';
import { Flight, coil, lineOf } from './flight.ts';
import { MOUTH, type HeadParts } from './head.ts';
import { makeNoise } from './noise.ts';
import { BEAT, BOARD, COLS, DRAGON, ROWS, SOUL, cellX, cellZ, clamp, mix, seeded, smooth, type Way } from './numbers.ts';
import { Chips, GOLD, Glow, Motes, Puffs, Rays, Trails } from './shine.ts';
import { dragonSkin, dragonUniforms, type DragonUniforms, type Shared } from './skin.ts';
import { SAMPLES, Spine } from './spine.ts';

const V = THREE.Vector3;
const N = COLS * ROWS;

/** 소리를 낼 때. n = 몇 번째 */
export type Cue = 'stir' | 'burst' | 'roar' | 'sweep' | 'chime' | 'fade' | 'land';

interface Piece extends Critter {
  cell: number;
  /** 빛이 되기 시작함 */
  lit: boolean;
  /** 새로 떨어지는 때, 떨어지기 시작하는 높이 */
  drop: number;
  from: number;
  /** 솟는 순간의 물결을 탔나, 폴짝 뛰는 빠르기, 다음에 뛸 때 */
  wave: boolean;
  vy: number;
  next: number;
}
/** 빛이 되어 용을 따라 나는 동물 */
interface Soul {
  piece: Piece;
  born: number;
  x: number;
  z: number;
  /** 용의 몸 어디쯤을 도나 */
  d: number;
  owed: number;
  at: THREE.Vector3;
}
/** 동물의 띠 8 + 용이 끄는 금빛 띠 3 + 숨결의 소용돌이 6 */
const [OWN, SWIRL] = [8, 11];
const RIBBONS = 17;

export class Show {
  readonly group = new THREE.Group();
  readonly board: BoardView;
  readonly spine = new Spine();
  readonly shared: Shared;
  readonly skin: DragonUniforms;
  /** 시작한 뒤 흐른 시간. 음수면 용이 똬리를 틀고 기다린다 */
  t = -99;
  way: Way = 'row';
  /** 보는 사람의 눈 (판 기준) */
  readonly eye = new V(0, 0.5, 0.5);
  /** 화면을 흔드는 세기: 보통 화면에서만 쓴다 */
  quake = 0;
  readonly mouth = new V();
  private readonly field = new Field();
  private readonly animals: AnimalsView;
  private readonly puffs: Puffs;
  private readonly rays: Rays;
  private readonly motes: Motes;
  private readonly trails: Trails;
  private readonly chips: Chips;
  private readonly glow: Glow;
  private readonly lamp = new THREE.PointLight(0xffd07e, 0, 0.42, 1.6);
  readonly parts: THREE.Mesh[] = [];
  private flight = new Flight(lineOf('row'));
  private pieces: Piece[] = [];
  private souls: Soul[] = [];
  /** 소리가 듣는다 */
  cue: (name: Cue, n: number, x: number) => void = () => {};
  private rnd = seeded(1);
  private readonly aim = new V();
  private clock = 0;
  private owed = 0;
  private pop = 1;
  private readonly face = new V(0, 0, 1);
  private readonly up = new V(0, 1, 0);
  private hole = 0;

  constructor(head: HeadParts) {
    this.shared = { uField: { value: this.field.map }, uNoise: { value: makeNoise() }, uTime: { value: 0 }, uHush: { value: 1 } };
    this.board = new BoardView(this.shared);
    this.animals = new AnimalsView(this.shared);
    this.puffs = new Puffs(this.shared);
    this.rays = new Rays(this.shared);
    this.motes = new Motes(this.shared);
    this.trails = new Trails(this.shared, RIBBONS);
    this.chips = new Chips(this.shared);
    this.glow = new Glow(this.shared, 3);
    this.skin = dragonUniforms(this.shared, this.spine.map);
    const { shape, ...maps } = head;
    this.parts.push(new THREE.Mesh(shape, dragonSkin(this.skin, maps)), new THREE.Mesh(buildBody(), dragonSkin(this.skin, null)));
    for (const m of this.parts) m.frustumCulled = false;
    this.group.add(this.board.group, this.animals.group, ...this.parts, this.chips.mesh, this.rays.mesh, this.puffs.mesh, this.trails.mesh, this.motes.mesh, this.glow.group, this.lamp);
    this.reset('row');
  }

  get triangles(): number {
    return this.parts.reduce((s, m) => s + m.geometry.index!.count / 3, 0);
  }

  /** 새 판을 깔고 용이 똬리를 튼다 */
  reset(way: Way): void {
    this.way = way;
    this.rnd = seeded(way === 'row' ? 20 : 33);
    this.flight = new Flight(lineOf(way));
    const { col, row } = this.flight.line;
    // 셋이 나란히 놓이지 않게
    const kinds: number[] = [];
    for (let i = 0; i < N; i++) {
      let k = 0;
      do k = Math.floor(this.rnd() * KINDS);
      while ((i % COLS > 1 && kinds[i - 1] === k && kinds[i - 2] === k) || (i >= COLS * 2 && kinds[i - COLS] === k && kinds[i - COLS * 2] === k));
      kinds.push(k);
    }
    this.pieces = [];
    this.souls = [];
    for (let i = 0; i < N; i++) if (i !== row * COLS + col) this.pieces.push(this.piece(i, kinds[i]!));
    this.board.reset();
    this.puffs.clear();
    this.rays.clear();
    this.motes.clear();
    this.trails.clear();
    this.chips.clear();
    this.spine.jump();
    this.t = -99;
    this.pop = 0;
    this.quake = 0;
    this.owed = 0;
  }
  private piece(cell: number, kind: number): Piece {
    return { cell, kind, x: cellX(cell % COLS), y: BOARD.top, z: cellZ(Math.floor(cell / COLS)), joy: 0, ax: 0, az: 1, lean: 0, spin: 0, sway: 0, squash: 0, size: 1, glow: 0, seed: this.rnd(), lit: false, drop: -1, from: 0, wave: false, vy: 0, next: 0 };
  }

  play(): void {
    this.t = 0;
    this.cue('stir', 0, cellX(this.flight.line.col));
  }
  get playing(): boolean {
    return this.t >= 0 && this.t < BEAT.end;
  }

  step(dt: number): void {
    this.clock += dt;
    this.shared.uTime.value = this.clock % 1000;
    if (this.t >= 0) {
      const was = this.t;
      this.t += dt;
      const pass = (at: number): boolean => was < at && this.t >= at;
      if (pass(BEAT.burst)) this.burst();
      if (pass(0.6)) this.cue('roar', 0, this.spine.head.x);
      if (pass(BEAT.shine - 0.05)) this.cue('sweep', 0, 0);
      if (pass(BEAT.fade)) this.cue('fade', 0, this.spine.head.x);
    }
    this.pop = Math.min(1, this.pop + dt * 4.5);
    this.field.begin();
    this.dragon(dt);
    this.shine(dt);
    this.creatures(dt);
    this.fly(dt);
    this.board.update(dt);
    this.puffs.update(dt, this.eye);
    this.rays.update(Math.max(0, this.t));
    this.trails.update(dt);
    this.motes.update(dt, this.clock);
    this.chips.update(dt);
    this.shared.uHush.value = 1 - 0.56 * smooth(0.02, BEAT.burst, this.t) * (1 - smooth(BEAT.fade, BEAT.gone + 0.1, this.t));
    this.lights();
    this.field.end(true);
    this.animals.draw(this.pieces);
    this.quake *= Math.exp(-dt * 7);
  }

  /** 판을 뚫고 나오는 순간 */
  private burst(): void {
    const { rnd } = this;
    const { col, row } = this.flight.line;
    const [x, z] = [cellX(col), cellZ(row)];
    this.cue('burst', 0, x);
    this.board.open = row * COLS + col;
    this.board.thump(x, z, 0.62, 0.075);
    this.chips.burst(x, z, rnd);
    this.quake = 1;
    this.spine.jump();
    for (let i = 0; i < 90; i++) {
      const a = rnd() * 6.283;
      const r = 0.08 + rnd() * 0.45;
      this.motes.throw(x + Math.cos(a) * 0.02, BOARD.top + 0.004, z + Math.sin(a) * 0.02, Math.cos(a) * r, 0.35 + rnd() * 1.1, Math.sin(a) * r, 0.45 + rnd() * 0.7, 0.0006 + rnd() ** 2 * 0.001, rnd());
    }
    for (let i = 0; i < 26; i++) {
      const a = (i / 13) * 6.283 + rnd() * 0.4;
      const up = i < 13 ? 0.16 + rnd() * 0.2 : 0.42 + rnd() * 0.3;
      const out = i < 13 ? 0.24 : 0.16;
      this.puffs.blow(this.aim.set(x + Math.cos(a) * 0.017, BOARD.top + 0.004, z + Math.sin(a) * 0.017), new V(Math.cos(a) * out, up, Math.sin(a) * out), 0.26 + rnd() * 0.2, 0.0075, 0.019 + rnd() * 0.006, rnd());
    }
  }

  private dragon(dt: number): void {
    const { t, flight, spine, skin } = this;
    const { col, row } = flight.line;
    const [x, z] = [cellX(col), cellZ(row)];
    skin.uGone.value = clamp((t - BEAT.fade) / (BEAT.gone - BEAT.fade));
    const seen = t < BEAT.gone;
    for (const m of this.parts) m.visible = seen;
    if (!seen) {
      this.hole *= Math.exp(-dt * 6);
      return;
    }
    if (t < BEAT.burst) {
      // 똬리: 꿈틀대다가 빛을 머금고 판 속으로 쑥 들어간다
      const stir = t < 0 ? 0 : smooth(0, 0.3, t);
      const sink = t < 0 ? 0 : smooth(BEAT.burst - 0.1, BEAT.burst, t);
      const grow = (this.pop < 1 ? 1 + Math.sin(this.pop * Math.PI) * 0.18 : 1) * smooth(0, 0.6, this.pop);
      const S = DRAGON.mini * Math.max(0.05, grow) * (1 + stir * 0.16 + Math.sin(stir * 9) * 0.02);
      const shape = coil(x, z, S, stir, this.clock);
      const down = sink * sink * 0.055;
      this.face.set(clamp((this.eye.x - x) * 0.7, -0.5, 0.5) + Math.sin(this.clock * 1.3) * 0.1 * (1 - stir), 0.32 + stir * 0.45 - sink, 1);
      this.up.set(0, 1, -0.3);
      skin.uHeat.value = stir * stir * 0.85;
      skin.uLag.value = 0;
      skin.uUnder.value = 0.4;
      spine.set({
        body: (d, o, b) => {
          shape(d, o, b);
          o.y -= down;
        },
        face: this.face,
        up: this.up,
        scale: S,
        raise: 0.55,
        sway: 0,
        heave: 0,
        beat: 0,
        dt: 0,
      });
      this.hole = stir * stir * 1.5;
      if (t > 0 && this.rnd() < stir * dt * 60) {
        const a = this.rnd() * 6.283;
        this.motes.throw(x + Math.cos(a) * 0.022, BOARD.top + 0.003, z + Math.sin(a) * 0.022, Math.cos(a) * 0.05, 0.1 + this.rnd() * 0.22, Math.sin(a) * 0.05, 0.4 + this.rnd() * 0.4, 0.0007 + this.rnd() * 0.0006, this.rnd());
      }
      if (t > 0.05) this.board.thump(x, z, stir * dt * 1.1, 0.06);
      for (let i = 0; i < SAMPLES; i += 9) this.field.shade(spine.points[i]!.x, spine.points[i]!.z, 0.007, 0.004, 0.7);
      return;
    }
    // ── 큰 용
    const s = flight.head(t);
    const { path } = flight;
    path.ahead(s, this.face);
    path.at(s, tmp, this.up);
    // 고개: 사람을 보고 으르렁 → 고개를 든 채 반쯤 사람 쪽을 보며 줄을 훑고 → 떠나며 한 번 더 사람 쪽
    const roar = smooth(0.6, 0.73, t) * (1 - smooth(0.89, 1.01, t));
    const proud = smooth(0.8, 0.96, t) * 0.74;
    const leave = smooth(1.6, 1.84, t) * 0.8;
    const turn = Math.max(roar * 0.92, proud, leave);
    const tremble = roar * 0.05;
    if (turn > 0) {
      aside.copy(this.eye).sub(tmp).normalize();
      aside.x += Math.sin(t * 71) * tremble;
      aside.y += Math.cos(t * 83) * tremble - roar * 0.12 + (1 - roar) * proud * 0.35;
      this.face.lerp(aside, turn).normalize();
      this.up.lerp(UP, Math.max(roar * 0.7, proud, leave));
    }
    skin.uHeat.value = 0.5 * (1 - smooth(BEAT.burst, BEAT.burst + 0.22, t)) + 0.3 * smooth(0.95, 1.1, t) + 1.1 * smooth(BEAT.fade - 0.2, BEAT.fade + 0.2, t);
    skin.uLag.value = 0.05;
    skin.uUnder.value = 1;
    const calm = smooth(0.55, 0.9, t);
    // 줄을 훑는 동안 옆구리와 옆얼굴이 사람에게 보이게 몸을 기울인다
    const roll = smooth(0.93, 1.14, t) * (1 - smooth(1.5, 1.72, t)) * 0.75;
    lean.set(-this.eye.x, 0, -this.eye.z).normalize().multiplyScalar(roll);
    this.up.add(lean);
    spine.set({
      body: (d, o, b) => void (path.at(s - d, o, b), b.addScaledVector(lean, 1 - smooth(0.12, 0.34, d))),
      face: this.face,
      up: this.up,
      scale: DRAGON.scale * mix(0.72, 1, smooth(BEAT.burst - 0.02, BEAT.burst + 0.16, t)),
      raise: 0.62,
      sway: calm * mix(0.17, 0.4, smooth(1.5, 1.9, t)),
      heave: calm * mix(0.24, 0.32, smooth(1.5, 1.9, t)),
      beat: t * 11,
      dt,
    });
    const S = spine.scale;
    this.mouth.copy(spine.head).addScaledVector(spine.face, MOUTH.ahead * S).addScaledVector(spine.up, MOUTH.up * S);
    this.hole = Math.max(0, 1 - (t - BEAT.burst) / 0.75) * 2;
    // 그림자: 등뼈를 따라 둥근 그늘을 찍는다
    const solid = 1 - skin.uGone.value;
    for (let i = 0; i < SAMPLES; i += 3) {
      const p = spine.points[i]!;
      const d = i * spine.step;
      if (p.y < BOARD.top) continue;
      this.field.shade(p.x, p.z, 0.4 * S * clamp(1.25 - d / 14), p.y - BOARD.top, 0.8 * solid);
    }
    aside.copy(spine.head).addScaledVector(spine.face, 0.35 * S);
    this.field.shade(aside.x, aside.z, 0.6 * S, aside.y - BOARD.top, 0.85 * solid);
    // 흩어지는 자리에서 빛 알갱이가 날린다
    if (skin.uGone.value > 0 && solid > 0) {
      this.owed = Math.min(this.owed, 8);
      const front = (skin.uGone.value * 1.95 - 0.12 - 0.5) / 0.055;
      this.owed += dt * 420;
      while (this.owed > 1) {
        this.owed--;
        const d = clamp(front + (this.rnd() - 0.5) * 7, -0.8, DRAGON.length - 0.3);
        const p = d < 0.6 ? aside.copy(spine.head).addScaledVector(spine.face, this.rnd() * S) : spine.points[Math.min(SAMPLES - 1, Math.round(d / spine.step))]!;
        const v = spine.speed[Math.min(SAMPLES - 1, Math.max(0, Math.round(d / spine.step)))]!;
        const r = 0.34 * S;
        const q = (): number => (this.rnd() - 0.5) * 2;
        this.motes.throw(p.x + q() * r, p.y + q() * r, p.z + q() * r, v.x * 0.25 + q() * 0.09, v.y * 0.25 + 0.06 + this.rnd() * 0.14, v.z * 0.25 + q() * 0.09, 0.5 + this.rnd() * 0.75, 0.0007 + this.rnd() ** 2 * 0.0016, this.rnd());
        if (this.rnd() < 0.2 && front > 0 && front < DRAGON.length - 1.5) this.puffs.blow(p, swirl.set(v.x * 0.3 + q() * 0.05, v.y * 0.3 + 0.1, v.z * 0.3 + q() * 0.05), 0.35 + this.rnd() * 0.25, 0.01, 0.026, this.rnd(), 0.55);
      }
    }
  }

  /** 줄을 따라 쏟아지는 빛 */
  private shine(dt: number): void {
    const { t, flight, rnd } = this;
    if (t < BEAT.shine - 0.08) return;
    const at = flight.contact(t, flight.along(this.mouth));
    if (t < BEAT.shone + 0.04) {
      this.aim.set(...flight.place(Math.min(flight.half + 0.002, Math.max(at, flight.along(this.mouth)) + 0.012), BOARD.top, 0));
      const far = this.aim.distanceTo(this.mouth);
      dir.copy(this.aim).sub(this.mouth).normalize();
      this.owed += dt * 130;
      while (this.owed > 1) {
        this.owed--;
        const v = new V();
        const p = tmp;
        if (rnd() < 0.55) {
          // 숨결: 입에서 앞의 칸으로
          p.copy(this.mouth).addScaledVector(dir, rnd() * 0.02);
          v.copy(dir).multiplyScalar(Math.max(0.5, far * 6) * (0.8 + rnd() * 0.35));
          v.x += (rnd() - 0.5) * 0.24;
          v.z += (rnd() - 0.5) * 0.24;
          // 끝 칸에서는 판 밖으로 넘치지 않게
          const over = 1 - 0.75 * smooth(BEAT.shone - 0.16, BEAT.shone, t);
          v.x *= over;
          v.z *= over;
          this.puffs.blow(p, v, 0.3 + rnd() * 0.18, 0.006, 0.02 + rnd() * 0.009, rnd());
        } else {
          // 지나간 줄에서 빛이 말려 올라와 용을 따라간다
          const u = at - rnd() * 0.09;
          const side = rnd() - 0.5;
          p.set(...flight.place(Math.max(-flight.half, u), BOARD.top + 0.012 + rnd() * 0.02, side * 0.04));
          v.set(...flight.turn((0.24 + rnd() * 0.2) * (1 - smooth(BEAT.shone - 0.14, BEAT.shone, t)), 0.2 + rnd() * 0.22, side * 0.4));
          this.puffs.blow(p, v, 0.4 + rnd() * 0.25, 0.008, 0.021 + rnd() * 0.01, rnd(), 0.75);
        }
        if (rnd() < 0.6) this.motes.throw(p.x, p.y, p.z, v.x * 0.7 + (rnd() - 0.5) * 0.3, v.y * 0.5 + 0.1 + rnd() * 0.3, v.z * 0.7 + (rnd() - 0.5) * 0.3, 0.45 + rnd() * 0.6, 0.0007 + rnd() * 0.001, rnd());
      }
    }
    // 숨결의 소용돌이: 줄을 감고 달리다가, 끝에서 용의 목을 감고 함께 오른다
    if (t < BEAT.gone - 0.2) {
      const rise = smooth(BEAT.shone - 0.06, BEAT.shone + 0.22, t);
      const from = smooth(BEAT.shine - 0.08, BEAT.shine + 0.05, t);
      for (let i = 0; i < 6; i++) {
        const a = t * 14 + (i / 6) * 6.283;
        const wide = (0.03 + 0.008 * (i % 2)) * (0.4 + 0.6 * from);
        swirl.set(...flight.place(at + 0.012 - (i % 3) * 0.008, BOARD.top + 0.036 + Math.sin(a) * wide * 0.9, Math.cos(a) * wide));
        swirl.lerpVectors(this.mouth, swirl, from);
        if (rise > 0) swirl.lerp(this.around(0.9 + (i % 3) * 0.7, a, 0.05, tmp), rise);
        this.trails.lead(SWIRL + i, swirl, i % 2 ? 0.013 : 0.008, STREAM[i % 3]!, dt, 1 - 0.55 * rise);
      }
    }
    for (const p of this.pieces) {
      if (p.lit || p.drop >= 0 || !flight.line.cells.includes(p.cell)) continue;
      if (flight.along(tmp.set(p.x, 0, p.z)) < at) this.free(p);
    }
    // 용이 앉았던 빈칸도 함께 빛난다
    const home = flight.line.row * COLS + flight.line.col;
    const { value: bless } = this.board.uniforms.uBless;
    if (bless[home] === 0 && flight.along(tmp.set(cellX(flight.line.col), 0, cellZ(flight.line.row))) < at) this.bless(home);
    for (let i = 0; i < N; i++) if (bless[i]! > 0) bless[i] = Math.max(0.0001, bless[i]! - dt * 0.75);
    // 용이 끄는 금빛 띠: 몸을 감고 돈다
    if (t < BEAT.gone - 0.1) {
      for (let i = 0; i < 3; i++) {
        this.around(1.8 + i * 3.6, t * 12 + i * 2.1, 0.034 + i * 0.004, tmp);
        if (tmp.y > BOARD.top) this.trails.lead(OWN + i, tmp, 0.0065, GOLD, dt);
      }
    }
  }
  /** 머리에서 d만큼 뒤, 용의 몸을 두른 고리 위의 자리. a = 0이면 보는 사람 쪽 */
  private around(d: number, a: number, r: number, out: THREE.Vector3): THREE.Vector3 {
    const { points, backs } = this.spine;
    const f = clamp(d / this.spine.step, 1, SAMPLES - 2.01);
    const i = Math.floor(f);
    out.lerpVectors(points[i]!, points[i + 1]!, f - i);
    dir.subVectors(points[i - 1]!, points[i + 1]!).normalize();
    lift.lerpVectors(backs[i]!, backs[i + 1]!, f - i);
    aside.crossVectors(dir, lift);
    const [c, s] = this.way === 'row' ? [Math.cos(a), Math.sin(a)] : [Math.sin(a), Math.cos(a)];
    return out.addScaledVector(aside, c * r).addScaledVector(lift, s * r);
  }

  /** 동물이 빛이 된다: 폴짝 뛰어오르며 속에서부터 빛난다 */
  private free(p: Piece): void {
    const { rnd } = this;
    p.lit = true;
    p.vy = 0;
    this.bless(p.cell);
    this.cue('chime', this.souls.length, p.x);
    this.souls.push({ piece: p, born: this.t, x: p.x, z: p.z, d: 1.2, owed: 0, at: new V(p.x, p.y, p.z) });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + rnd() * 0.5;
      this.motes.throw(p.x + Math.cos(a) * 0.018, BOARD.top + 0.004, p.z + Math.sin(a) * 0.018, Math.cos(a) * 0.09, 0.3 + rnd() * 0.45, Math.sin(a) * 0.09, 0.4 + rnd() * 0.5, 0.0008 + rnd() * 0.001, rnd(), i % 2 ? GOLD : HUE[p.kind]!);
    }
  }
  private bless(cell: number): void {
    const [x, z] = [cellX(cell % COLS), cellZ(Math.floor(cell / COLS))];
    this.board.uniforms.uBless.value[cell] = 1;
    this.rays.rise(x, z, this.t, this.rnd(), 0.8);
    this.board.thump(x, z, 0.06, 0.05);
  }
  /** 빛이 된 동물들: 용 곁으로 뛰어올라, 빛띠가 되어 몸을 감고 함께 오른다 */
  private fly(dt: number): void {
    const { t, rnd } = this;
    this.souls.forEach((o, i) => {
      const { piece: p, at } = o;
      const a = t - o.born;
      const hue = HUE[p.kind]!;
      const end = BEAT.gone - 0.06;
      if (t > end + 0.25) return;
      // 뛰어올라(위로 먼저) 용의 사람 쪽 옆구리에 붙은 뒤 감아 돈다
      const turn = SOUL.spin * Math.max(0, a - 0.2) + 0.25 + (i % 2) * 0.35;
      const late = smooth(BEAT.fade, end, t);
      this.around(o.d + a * (6.6 - i * 0.7), turn, SOUL.wide * (1 + late * 0.7), at);
      const join = smooth(0.04, 0.46, a);
      const up = smooth(0, 0.3, a);
      at.set(mix(o.x, at.x, join), mix(BOARD.top, Math.max(at.y, 0.075), up) + Math.sin(Math.min(1, a / 0.46) * Math.PI) * 0.018 + late * late * 0.05, mix(o.z, at.z, join));
      p.x = at.x;
      p.y = at.y;
      p.z = at.z;
      p.joy = 1;
      p.lean *= Math.exp(-dt * 12);
      p.glow = smooth(0, SOUL.bright, a);
      p.squash = a < 0.12 ? -0.16 * Math.sin((a / 0.12) * Math.PI) : 0;
      p.spin = 0;
      p.sway = Math.sin(a * 16) * 0.22;
      p.size = (1 + 0.14 * smooth(0, 0.14, a)) * (1 - smooth(SOUL.shrink, SOUL.light, a));
      tmp.set(at.x, at.y + 0.02 * (1 - smooth(SOUL.shrink, SOUL.light, a)), at.z);
      if (a > 0.1 && t < end) this.trails.lead(i, tmp, 0.019 * smooth(0.1, 0.4, a), hue, dt);
      // 몸이 스러진 자리에는 작은 빛 하나가 남아 띠를 끈다
      if (a > SOUL.shrink && t < end) this.motes.throw(tmp.x, tmp.y, tmp.z, 0, 0, 0, 0.07, 0.0052 * smooth(SOUL.shrink, SOUL.light, a), 0.5, hue);
      // 제 빛깔의 반짝이를 흘린다
      const much = a < 0.12 ? 0 : a < SOUL.light + 0.05 ? 150 : 46;
      if (t < end) o.owed += dt * much;
      while (o.owed > 1) {
        o.owed--;
        const w = p.size > 0.05 ? 0.018 * p.size : 0.005;
        const q = (): number => (rnd() - 0.5) * 2;
        this.motes.throw(tmp.x + q() * w, tmp.y + q() * w, tmp.z + q() * w, q() * 0.09, 0.05 + rnd() * 0.16, q() * 0.09, 0.45 + rnd() * 0.65, 0.0008 + rnd() ** 2 * 0.0014, rnd(), rnd() < 0.7 ? hue : GOLD);
      }
    });
  }

  private creatures(dt: number): void {
    const { t, flight, spine } = this;
    const { line } = flight;
    // 새 동물: 치워진 칸이 모두 빈 뒤 위에서 떨어진다
    if (t >= BEAT.drop && this.pieces.every((p) => p.drop < 0)) {
      this.pieces = this.pieces.filter((p) => !p.lit);
      line.cells.forEach((cell, i) => {
        const p = this.piece(cell, Math.floor(this.rnd() * KINDS));
        p.drop = t + (line.way === 'row' ? Math.abs(i - 3) * 0.028 : (line.cells.length - 1 - i) * 0.028) + this.rnd() * 0.02;
        p.from = 0.17;
        p.y = 9;
        this.pieces.push(p);
      });
    }
    if (t >= BEAT.drop) {
      this.board.open = -1;
      for (let i = 0; i < N; i++) this.board.uniforms.uBless.value[i]! *= Math.exp(-dt * 5);
    }
    const [hx, hz] = [cellX(line.col), cellZ(line.row)];
    for (const p of this.pieces) {
      if (p.lit) continue;
      if (p.drop >= 0) {
        const q = t - p.drop;
        p.joy = 1 - smooth(0.45, 0.8, q);
        if (q < 0) p.y = 9;
        else {
          const g = 8.5;
          const fall = p.from - (g * q * q) / 2;
          const hit = Math.sqrt((2 * p.from) / g);
          if (q < hit) p.y = BOARD.top + fall;
          else {
            const r = q - hit;
            p.y = BOARD.top + Math.max(0, Math.abs(Math.sin(r * 17)) * 0.011 * Math.exp(-r * 11));
            p.squash = 0.24 * Math.exp(-r * 12) * Math.cos(r * 26);
            if (r - dt <= 0) {
              this.board.thump(p.x, p.z, 0.05, 0.03);
              this.cue('land', 0, p.x);
            }
          }
        }
        continue;
      }
      // 신남: 용이 가까울수록 활짝 웃고, 용 쪽으로 몸을 내밀고, 폴짝폴짝 뛴다
      let joy = 0;
      let near = 0;
      if (t > 0 && t < BEAT.burst) {
        const d = Math.hypot(p.x - hx, p.z - hz);
        near = smooth(0.17, 0.05, d) * smooth(0.03, 0.2, t);
        joy = near * 0.8;
        p.ax = (hx - p.x) / (d || 1);
        p.az = (hz - p.z) / (d || 1);
      } else if (t >= BEAT.burst && t < BEAT.gone + 0.15) {
        const h = spine.head;
        const [x, z] = [h.x - p.x, h.z - p.z];
        const d = Math.hypot(x, z);
        near = smooth(0.26, 0.05, d) * (1 - smooth(BEAT.fade, BEAT.gone, t));
        const away = Math.hypot(p.x - hx, p.z - hz);
        const wave = (t - BEAT.burst) * 1.5 - away;
        joy = smooth(0, 0.08, wave) * (1 - smooth(BEAT.gone - 0.2, BEAT.gone + 0.15, t));
        const k = 1 - Math.exp(-dt * 14);
        p.ax = mix(p.ax, x / (d + 0.02), k);
        p.az = mix(p.az, z / (d + 0.02), k);
        if (wave > 0 && !p.wave) {
          p.wave = true;
          p.vy = 0.24 + 0.2 * Math.exp(-away * 6);
          p.next = t + 0.24 + p.seed * 0.3;
        }
        // 용이 곁을 지날 때마다 또 폴짝
        if (p.vy === 0 && t > p.next && joy > 0.5) {
          p.vy = 0.17 + 0.17 * near;
          p.next = t + 0.2 + p.seed * 0.25 + (1 - near) * 0.3;
        }
      }
      p.joy += (joy - p.joy) * (1 - Math.exp(-dt * (joy > p.joy ? 20 : 7)));
      p.lean += (near - p.lean) * (1 - Math.exp(-dt * 13));
      p.sway = Math.sin(this.clock * 13 + p.seed * 20) * 0.09 * p.joy;
      const floor = BOARD.top + this.board.lift(p.cell);
      if (p.vy !== 0) {
        p.vy -= 4.4 * dt;
        p.y += p.vy * dt;
        if (p.y < floor && p.vy < 0) {
          p.squash = Math.min(0.16, -p.vy * 0.42);
          p.vy = 0;
        }
      }
      if (p.vy === 0) p.y = floor;
      p.squash *= Math.exp(-dt * 11);
    }
  }

  private lights(): void {
    const { t, glow, lamp, mouth, flight } = this;
    const { col, row } = flight.line;
    const [x, z] = [cellX(col), cellZ(row)];
    const flick = 0.88 + 0.12 * Math.sin(this.clock * 47) * Math.sin(this.clock * 31);
    const { uHole, uRing } = this.board.uniforms;
    uHole.value.set(x, z, t < BEAT.burst ? this.hole : 0, 0);
    // 솟는 순간의 고리
    const r = t - BEAT.burst;
    uRing.value.set(x, z, r * 0.62, r > 0 ? Math.max(0, 1 - r / 0.36) ** 1.5 * 1.5 : 0);
    const h = this.hole;
    if (h > 0.01) this.field.light(x, z, 0.03 + 0.02 * h, 1.9 * h, 1.02 * h, 0.2 * h);
    const pillar = t < 0 ? 0 : t < BEAT.burst ? smooth(0.1, BEAT.burst, t) * 0.7 : Math.max(0, 1 - r / 0.55) * 1.25;
    glow.pillar(x, z, 0.026 + 0.02 * smooth(BEAT.burst, BEAT.burst + 0.2, t), 0.07 + 0.12 * smooth(0.2, BEAT.burst + 0.15, t), pillar);
    glow.spot(0, tmp.set(x, BOARD.top + 0.02, z), 0.075 + 0.05 * h, 0.1 * h, 0.056 * h, 0.012 * h);
    // 줄을 훑는 빛
    const breath = smooth(BEAT.shine - 0.08, BEAT.shine + 0.04, t) * (1 - smooth(BEAT.shone, BEAT.shone + 0.16, t));
    glow.spot(1, this.aim, 0.13, 0.16 * breath * flick, 0.09 * breath * flick, 0.022 * breath);
    if (breath > 0) this.field.light(this.aim.x, this.aim.z, 0.05, 3.8 * breath * flick, 2.7 * breath * flick, 0.95 * breath);
    for (const { piece: p, at, born } of this.souls) {
      const k = (t - born) / 0.9;
      if (k > 1) continue;
      // 저마다의 빛깔이 아래의 판과 이웃을 물들인다
      const f = Math.min(1, k * 7) * (1 - k) ** 0.8 * 1.5;
      const c = HUE[p.kind]!;
      this.field.light(at.x, at.z, 0.036, f * (0.5 + c[0]), f * (0.32 + c[1]), f * (0.08 + c[2]));
    }
    // 진짜 광원 하나: 솟을 때는 구멍, 그다음은 입 앞, 끝에는 흩어지는 몸
    const away = clamp((t - BEAT.fade) / 0.2) * (1 - clamp((t - BEAT.gone) / 0.25));
    if (breath > 0.02) lamp.position.lerpVectors(mouth, this.aim, 0.55).setY(Math.max(BOARD.top + 0.03, (mouth.y + this.aim.y) / 2 + 0.012));
    else if (away > 0) lamp.position.copy(this.spine.points[Math.floor(clamp(this.skin.uGone.value) * 80)]!);
    else lamp.position.set(x, BOARD.top + 0.028 + clamp(r / 0.3) * 0.03, z + 0.02);
    const burst = t < 0 ? 0 : t < BEAT.burst ? h * 0.18 : Math.max(0, 1 - r / 0.5);
    lamp.intensity = 0.055 * Math.max(burst * 0.8, breath * flick, away * 0.42);
    glow.spot(2, lamp.position, 0.14, 0.1 * away, 0.056 * away, 0.014 * away);
  }

  counts(): Record<string, number> {
    return { puffs: this.puffs.count, rays: this.rays.count, motes: this.motes.count, souls: this.souls.length };
  }
}
const tmp = new V();
const aside = new V();
const dir = new V();
const lean = new V();
const lift = new V();
const swirl = new V();
/** 숨결의 띠: 금빛 사이에 옥빛 한 줄기. 불로 보이지 않게 한다 */
const STREAM = [GOLD, [0.16, 1, 0.52], [1, 0.64, 0.17]] as const;
const UP = new V(0, 1, 0);
