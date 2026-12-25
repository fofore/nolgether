// 연출: 때에 맞춰 용, 불, 판, 동물을 움직인다. step(초)만 부르면 되고, 같은 씨앗이면 언제나 같은 장면이다.
import * as THREE from 'three';
import { AnimalsView, KINDS, type Critter } from './animals.ts';
import { BoardView } from './board.ts';
import { buildBody } from './body.ts';
import { Field } from './field.ts';
import { Chips, Embers, Flames, Glow, Puffs } from './fire.ts';
import { Flight, coil, lineOf } from './flight.ts';
import { MOUTH, type HeadParts } from './head.ts';
import { makeNoise } from './noise.ts';
import { BEAT, BOARD, COLS, DRAGON, ROWS, cellX, cellZ, clamp, mix, seeded, smooth, type Way } from './numbers.ts';
import { dragonSkin, dragonUniforms, type DragonUniforms, type Shared } from './skin.ts';
import { SAMPLES, Spine } from './spine.ts';

const V = THREE.Vector3;
const N = COLS * ROWS;

interface Piece extends Critter {
  cell: number;
  /** 불이 닿은 때 (안 닿았으면 -1) */
  lit: number;
  /** 새로 떨어지는 때, 떨어지기 시작하는 높이 */
  drop: number;
  from: number;
  /** 놀라 뛰어오름 */
  hop: number;
  vy: number;
}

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
  private readonly flames: Flames;
  private readonly embers: Embers;
  private readonly chips: Chips;
  private readonly glow: Glow;
  private readonly lamp = new THREE.PointLight(0xffa552, 0, 0.42, 1.6);
  readonly parts: THREE.Mesh[] = [];
  private flight = new Flight(lineOf('row'));
  private pieces: Piece[] = [];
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
    this.flames = new Flames(this.shared);
    this.embers = new Embers(this.shared);
    this.chips = new Chips(this.shared);
    this.glow = new Glow(this.shared, 3);
    this.skin = dragonUniforms(this.shared, this.spine.map);
    const { shape, ...maps } = head;
    this.parts.push(new THREE.Mesh(shape, dragonSkin(this.skin, maps)), new THREE.Mesh(buildBody(), dragonSkin(this.skin, null)));
    for (const m of this.parts) m.frustumCulled = false;
    this.group.add(this.board.group, this.animals.group, ...this.parts, this.chips.mesh, this.flames.mesh, this.puffs.mesh, this.embers.mesh, this.glow.group, this.lamp);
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
    for (let i = 0; i < N; i++) if (i !== row * COLS + col) this.pieces.push(this.piece(i, kinds[i]!));
    this.board.reset();
    this.puffs.clear();
    this.flames.clear();
    this.embers.clear();
    this.chips.clear();
    this.spine.jump();
    this.t = -99;
    this.pop = 0;
    this.quake = 0;
    this.owed = 0;
  }
  private piece(cell: number, kind: number): Piece {
    return { cell, kind, x: cellX(cell % COLS), y: BOARD.top, z: cellZ(Math.floor(cell / COLS)), duck: 0, ax: 0, az: 1, shake: 0, squash: 0, burn: 0, char: 0, seed: this.rnd(), lit: -1, drop: -1, from: 0, hop: 0, vy: 0 };
  }

  play(): void {
    this.t = 0;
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
      if (was < BEAT.burst && this.t >= BEAT.burst) this.burst();
    }
    this.pop = Math.min(1, this.pop + dt * 4.5);
    this.field.begin();
    this.dragon(dt);
    this.fire(dt);
    this.creatures(dt);
    this.board.update(dt);
    this.puffs.update(dt, this.eye);
    this.flames.update(Math.max(0, this.t), 0, 0);
    this.embers.update(dt, this.clock);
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
    this.board.open = row * COLS + col;
    this.board.thump(x, z, 0.62, 0.075);
    this.chips.burst(x, z, rnd);
    this.quake = 1;
    this.spine.jump();
    for (let i = 0; i < 90; i++) {
      const a = rnd() * 6.283;
      const r = 0.08 + rnd() * 0.45;
      this.embers.throw(x + Math.cos(a) * 0.02, BOARD.top + 0.004, z + Math.sin(a) * 0.02, Math.cos(a) * r, 0.35 + rnd() * 1.1, Math.sin(a) * r, 0.45 + rnd() * 0.7, 0.0006 + rnd() ** 2 * 0.001, rnd());
    }
    for (let i = 0; i < 26; i++) {
      const a = (i / 13) * 6.283 + rnd() * 0.4;
      const up = i < 13 ? 0.16 + rnd() * 0.2 : 0.42 + rnd() * 0.3;
      const out = i < 13 ? 0.24 : 0.16;
      this.puffs.blow(this.aim.set(x + Math.cos(a) * 0.017, BOARD.top + 0.004, z + Math.sin(a) * 0.017), new V(Math.cos(a) * out, up, Math.sin(a) * out), 0.26 + rnd() * 0.2, 0.0075, 0.019 + rnd() * 0.006, rnd());
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 + rnd();
      this.puffs.blow(this.aim.set(x + Math.cos(a) * 0.02, BOARD.top + 0.01, z + Math.sin(a) * 0.02), new V(Math.cos(a) * 0.2, 0.12 + rnd() * 0.1, Math.sin(a) * 0.2), 0.9 + rnd() * 0.3, 0.012, 0.036, rnd(), 1, 0.8);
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
        this.embers.throw(x + Math.cos(a) * 0.022, BOARD.top + 0.003, z + Math.sin(a) * 0.022, Math.cos(a) * 0.05, 0.1 + this.rnd() * 0.22, Math.sin(a) * 0.05, 0.4 + this.rnd() * 0.4, 0.0007 + this.rnd() * 0.0006, this.rnd());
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
    // 고개: 사람을 보고 으르렁 → 줄을 내려다보며 불 → 떠나며 한 번 더 사람 쪽
    const roar = smooth(0.6, 0.73, t) * (1 - smooth(0.89, 1.01, t));
    const blow = smooth(0.9, 1.01, t) * (1 - smooth(1.42, 1.56, t));
    const leave = smooth(1.66, 1.84, t) * 0.8;
    const tremble = roar * 0.05;
    if (roar + leave > 0) {
      aside.copy(this.eye).sub(tmp).normalize();
      aside.x += Math.sin(t * 71) * tremble;
      aside.y += Math.cos(t * 83) * tremble - roar * 0.12;
      this.face.lerp(aside, Math.max(roar * 0.92, leave)).normalize();
      this.up.lerp(UP, Math.max(roar * 0.7, leave));
    }
    if (blow > 0) {
      const u = Math.max(flight.contact(t, flight.along(this.mouth)), flight.along(tmp) + 0.03);
      aside.set(...flight.place(u + 0.03, BOARD.top + 0.012, 0)).sub(tmp).normalize();
      this.face.lerp(aside, blow * 0.62).normalize();
      this.up.lerp(UP, blow * 0.5);
    }
    skin.uHeat.value = 0.5 * (1 - smooth(BEAT.burst, BEAT.burst + 0.22, t));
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
    // 흩어지는 자리에서 불티가 날린다
    if (skin.uGone.value > 0 && solid > 0) {
      const front = (skin.uGone.value * 1.95 - 0.12 - 0.5) / 0.055;
      this.owed += dt * 340;
      while (this.owed > 1) {
        this.owed--;
        const d = clamp(front + (this.rnd() - 0.5) * 7, -0.8, DRAGON.length - 0.3);
        const p = d < 0.6 ? aside.copy(spine.head).addScaledVector(spine.face, this.rnd() * S) : spine.points[Math.min(SAMPLES - 1, Math.round(d / spine.step))]!;
        const v = spine.speed[Math.min(SAMPLES - 1, Math.max(0, Math.round(d / spine.step)))]!;
        const r = 0.34 * S;
        const q = (): number => (this.rnd() - 0.5) * 2;
        this.embers.throw(p.x + q() * r, p.y + q() * r, p.z + q() * r, v.x * 0.25 + q() * 0.09, v.y * 0.25 + 0.06 + this.rnd() * 0.14, v.z * 0.25 + q() * 0.09, 0.5 + this.rnd() * 0.75, 0.0006 + this.rnd() ** 2 * 0.0013, this.rnd());
      }
    }
  }

  private fire(dt: number): void {
    const { t, flight, rnd } = this;
    if (t < BEAT.fire - 0.08) return;
    const at = flight.contact(t, flight.along(this.mouth));
    const on = t < BEAT.fired + 0.04;
    if (on) {
      // 입에서 닿는 자리로 뿜는다
      this.aim.set(...flight.place(Math.min(flight.half + 0.002, Math.max(at, flight.along(this.mouth)) + 0.012), BOARD.top, 0));
      const far = this.aim.distanceTo(this.mouth);
      dir.copy(this.aim).sub(this.mouth).normalize();
      this.owed += dt * 118;
      while (this.owed > 1) {
        this.owed--;
        const w = 0.1;
        const v = dir.clone().multiplyScalar(Math.max(0.55, far * 9) * (0.85 + rnd() * 0.3));
        // 끝 칸에서는 판 밖으로 넘치지 않게
        const over = 1 - 0.7 * smooth(BEAT.fired - 0.16, BEAT.fired, t);
        v.x *= over;
        v.z *= over;
        v.x += (rnd() - 0.5) * w * 2;
        v.y += (rnd() - 0.5) * w;
        v.z += (rnd() - 0.5) * w * 2;
        const p = tmp.copy(this.mouth).addScaledVector(dir, rnd() * 0.022);
        this.puffs.blow(p, v, 0.26 + rnd() * 0.16, 0.0065, 0.0205 + rnd() * 0.009, rnd());
        if (rnd() < 0.42) this.embers.throw(p.x, p.y, p.z, v.x * 0.9 + (rnd() - 0.5) * 0.3, v.y * 0.6 + rnd() * 0.3, v.z * 0.9 + (rnd() - 0.5) * 0.3, 0.35 + rnd() * 0.55, 0.0007 + rnd() * 0.001, rnd());
      }
    }
    for (const p of this.pieces) {
      if (p.lit >= 0 || p.drop >= 0 || !flight.line.cells.includes(p.cell)) continue;
      if (flight.along(tmp.set(p.x, 0, p.z)) < at) this.ignite(p);
    }
    // 용이 앉았던 빈칸에도 불이 붙는다
    const home = flight.line.row * COLS + flight.line.col;
    if (this.board.uniforms.uScorch.value[home] === 0 && flight.along(tmp.set(cellX(flight.line.col), 0, cellZ(flight.line.row))) < at) this.scorch(home);
    const { value: sc } = this.board.uniforms.uScorch;
    for (let i = 0; i < N; i++) if (sc[i]! > 0) sc[i] = Math.max(0.0001, sc[i]! - dt * 0.62);
  }

  private ignite(p: Piece): void {
    const { rnd } = this;
    p.lit = this.t;
    this.scorch(p.cell);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.283;
      this.embers.throw(p.x + Math.cos(a) * 0.012, p.y + 0.01 + rnd() * 0.025, p.z + Math.sin(a) * 0.012, Math.cos(a) * (0.05 + rnd() * 0.18), 0.2 + rnd() * 0.5, Math.sin(a) * (0.05 + rnd() * 0.18), 0.4 + rnd() * 0.6, 0.0008 + rnd() * 0.0011, rnd());
    }
  }
  private scorch(cell: number): void {
    const [x, z] = [cellX(cell % COLS), cellZ(Math.floor(cell / COLS))];
    this.board.uniforms.uScorch.value[cell] = 1;
    this.flames.light(x, z, this.t, this.rnd(), 0.72);
    this.board.thump(x, z, 0.07, 0.05);
    this.puffs.blow(tmp.set(x, BOARD.top + 0.03, z), new V((this.rnd() - 0.5) * 0.06, 0.13, (this.rnd() - 0.5) * 0.06), 1.15, 0.01, 0.03, this.rnd(), 1, 0.75);
  }

  private creatures(dt: number): void {
    const { t, flight, spine } = this;
    const { line } = flight;
    const flying = t >= BEAT.burst && t < BEAT.fade + 0.2;
    // 새 동물: 치워진 칸이 모두 빈 뒤 위에서 떨어진다
    if (t >= BEAT.drop && this.pieces.every((p) => p.drop < 0)) {
      this.pieces = this.pieces.filter((p) => p.lit < 0);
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
      for (let i = 0; i < N; i++) this.board.uniforms.uScorch.value[i]! *= Math.exp(-dt * 5);
    }
    for (const p of this.pieces) {
      if (p.lit >= 0) {
        const k = (t - p.lit) / 0.34;
        p.char = smooth(0, 0.35, k);
        p.burn = clamp((k - 0.1) / 0.9);
        p.squash = 0.12 * smooth(0, 0.3, k);
        p.duck = 1 - k * 0.5;
        continue;
      }
      if (p.drop >= 0) {
        const q = t - p.drop;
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
            if (r - dt <= 0) this.board.thump(p.x, p.z, 0.05, 0.03);
          }
        }
        continue;
      }
      // 놀람: 용의 머리와 몸에서 가까울수록, 반대쪽으로 움츠린다
      let fear = 0;
      if (t > 0 && t < BEAT.burst) {
        const d = Math.hypot(p.x - cellX(line.col), p.z - cellZ(line.row));
        fear = 0.3 * smooth(0.13, 0.04, d) * smooth(0.05, 0.3, t);
        p.ax = p.x - cellX(line.col);
        p.az = p.z - cellZ(line.row);
      } else if (flying) {
        const h = spine.head;
        const d = Math.hypot(p.x - h.x, p.z - h.z) + Math.max(0, h.y - 0.1) * 0.35;
        fear = smooth(0.15, 0.045, d) * (line.cells.includes(p.cell) ? 1 : 0.85);
        const boom = Math.hypot(p.x - cellX(line.col), p.z - cellZ(line.row));
        const wave = (t - BEAT.burst) * 0.9 - boom;
        if (wave > 0 && wave < 0.05 && p.hop === 0 && boom < 0.24) {
          p.hop = 1;
          p.vy = 0.36 * Math.exp(-boom * 6);
        }
        if (fear > p.duck) {
          p.ax = mix(p.ax, p.x - h.x, 0.4);
          p.az = mix(p.az, p.z - h.z, 0.4);
        }
      }
      p.duck += (fear - p.duck) * (1 - Math.exp(-dt * (fear > p.duck ? 24 : 7)));
      p.shake = p.duck > 0.12 ? p.shake + dt : 0;
      if (p.hop) {
        p.vy -= 5.2 * dt;
        p.y += p.vy * dt;
        if (p.y < BOARD.top) {
          p.y = BOARD.top;
          p.squash = Math.min(0.2, -p.vy * 0.5);
          p.vy = 0;
          p.hop = 0.001;
        }
      }
      if (!p.hop || p.hop < 0.01) p.y = BOARD.top + this.board.lift(p.cell);
      p.squash *= Math.exp(-dt * 10);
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
    if (h > 0.01) this.field.light(x, z, 0.03 + 0.02 * h, 1.9 * h, 0.62 * h, 0.08 * h);
    const pillar = t < 0 ? 0 : t < BEAT.burst ? smooth(0.1, BEAT.burst, t) * 0.7 : Math.max(0, 1 - r / 0.55) * 1.25;
    glow.pillar(x, z, 0.026 + 0.02 * smooth(BEAT.burst, BEAT.burst + 0.2, t), 0.07 + 0.12 * smooth(0.2, BEAT.burst + 0.15, t), pillar);
    glow.spot(0, tmp.set(x, BOARD.top + 0.02, z), 0.075 + 0.05 * h, 0.1 * h, 0.036 * h, 0.006 * h);
    // 불길
    const breath = smooth(BEAT.fire - 0.08, BEAT.fire + 0.04, t) * (1 - smooth(BEAT.fired, BEAT.fired + 0.16, t));
    glow.spot(1, this.aim, 0.13, 0.17 * breath * flick, 0.066 * breath * flick, 0.012 * breath);
    if (breath > 0) this.field.light(this.aim.x, this.aim.z, 0.05, 5.2 * breath * flick, 1.9 * breath * flick, 0.28 * breath);
    for (const p of this.pieces) {
      if (p.lit < 0) continue;
      const k = (t - p.lit) / 0.72;
      if (k > 1) continue;
      const f = Math.min(1, k * 8) * (1 - k) ** 0.8 * (0.85 + 0.15 * Math.sin(this.clock * 39 + p.seed * 9));
      this.field.light(p.x, p.z, 0.032, 3.3 * f, 1.15 * f, 0.16 * f);
    }
    // 진짜 광원 하나: 솟을 때는 구멍, 그다음은 입 앞, 끝에는 흩어지는 몸
    const away = clamp((t - BEAT.fade) / 0.2) * (1 - clamp((t - BEAT.gone) / 0.25));
    if (breath > 0.02) lamp.position.lerpVectors(mouth, this.aim, 0.55).setY(Math.max(BOARD.top + 0.03, (mouth.y + this.aim.y) / 2 + 0.012));
    else if (away > 0) lamp.position.copy(this.spine.points[Math.floor(clamp(this.skin.uGone.value) * 80)]!);
    else lamp.position.set(x, BOARD.top + 0.028 + clamp(r / 0.3) * 0.03, z + 0.02);
    const burst = t < 0 ? 0 : t < BEAT.burst ? h * 0.18 : Math.max(0, 1 - r / 0.5);
    lamp.intensity = 0.055 * Math.max(burst * 0.8, breath * flick, away * 0.42);
    glow.spot(2, lamp.position, 0.14, 0.1 * away, 0.042 * away, 0.008 * away);
  }

  counts(): Record<string, number> {
    return { puffs: this.puffs.count, flames: this.flames.count, embers: this.embers.count };
  }
}
const tmp = new V();
const aside = new V();
const dir = new V();
const lean = new V();
const UP = new V(0, 1, 0);
