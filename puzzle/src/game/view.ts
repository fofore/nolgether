// 규칙이 알리는 일을 듣고 장면을 시작하고 끝내는 연출가. 규칙에는 아무것도 되돌려 주지 않는다.
import * as THREE from 'three';
import { BOARD, clamp } from '../dragon/numbers.ts';
import type { Board, Ev } from '../sim/board.js';
import { TICKS } from '../numbers.js';
import { worth } from '../sim/power.js';
import { AMBER } from '../dragon/shine.ts';
import { N, far2, isSpecial, xOf, yOf } from '../sim/kinds.js';
import { Crates } from './crate.ts';
import { Eggs } from './egg.ts';
import { Flock } from './flock.ts';
import { Fx, TINT } from './fx.ts';
import { Ground, spotX, spotZ } from './ground.ts';
import { Guide } from './guide.ts';
import { Leaves } from './leaf.ts';
import { Rope } from './rope.ts';
import { Snow } from './snow.ts';
import { DragonScene } from './scenes/dragon.ts';
import { FoxScene } from './scenes/fox.ts';
import { PhoenixScene } from './scenes/phoenix.ts';
import type { Cue, Scene, World } from './scenes/scene.ts';
import { TigerScene } from './scenes/tiger.ts';
import { Zoo } from './zoo.ts';

type Fire = Extract<Ev, { e: 'fire' }>;

export class View implements World {
  readonly group = new THREE.Group();
  readonly fx = new Fx();
  readonly ground = new Ground(this.fx.shared);
  readonly zoo = new Zoo(this.fx.shared);
  /** 겨루기와 단계 깨기에서만 보인다 */
  readonly leaves = new Leaves(this.fx.shared);
  /** 단계 깨기에서만 보인다 */
  readonly crates = new Crates(this.fx.shared);
  readonly snow = new Snow(this.fx.shared);
  readonly eggs = new Eggs(this.fx.shared);
  readonly rope = new Rope(this.fx.shared);
  readonly flock = new Flock(this.fx, this.ground, this.zoo, this.leaves, this.rope, this.crates, this.eggs);
  /** 튜토리얼에서만 보인다 */
  readonly guide = new Guide();
  cue: Cue = () => {};
  /** 진동 */
  buzz: (name: 'born' | 'tiger' | 'dragon' | 'phoenix' | 'fox' | 'pair') => void = () => {};
  private scenes: Scene[] = [];
  private lands = 0;

  constructor() {
    this.group.add(this.ground.group, this.flock.animals.group, this.zoo.group, this.leaves.mesh, this.crates.mesh, this.crates.bands, this.crates.locks, this.crates.stones.mesh, this.snow.group, this.eggs.mesh, this.rope.mesh, this.fx.group, this.guide.mesh);
    this.flock.eager = (cell) => this.guide.eager(cell);
    this.leaves.onHome = () => this.flock.goals?.got('leaf');
  }
  /** bye = 있던 것들은 폴짝 사라지고 새 판이 떨어져 들어온다 */
  reset(bye = false): void {
    for (const s of this.scenes) s.end();
    this.scenes = [];
    this.flock.reset(bye);
    this.crates.reset(bye);
    this.snow.reset();
    this.eggs.reset();
    this.fx.reset();
    this.ground.reset();
    this.leaves.reset();
  }
  get busy(): boolean {
    return this.guide.on || this.scenes.length > 0 || this.flock.busy || this.fx.busy || this.leaves.busy || this.crates.busy || this.snow.busy || this.eggs.busy || this.rope.busy;
  }
  /** 지금 나와 있는 장면의 수 */
  get acts(): number {
    return this.scenes.length;
  }

  hear(b: Board, list: readonly Ev[]): void {
    this.lands = 0;
    for (const e of list) this.one(b, e);
  }
  private one(b: Board, e: Ev): void {
    const { fx, flock, ground } = this;
    if (e.e === 'swap') this.cue(e.how === 'back' ? 'back' : 'swap', spotX(xOf(e.b)));
    else if (e.e === 'match') {
      const mid = e.cells.reduce((s, c) => [s[0]! + xOf(c) / e.cells.length, s[1]! + yOf(c) / e.cells.length], [0, 0]);
      e.ids.forEach((id, i) => flock.leave(id, e.animal, e.cells[i]!, i, e.makes ? 'merge' : 'pop', null, e.seat));
      const [x, z] = [spotX(mid[0]!), spotZ(mid[1]!)];
      flock.shove(mid[0]!, mid[1]!, 1.6, 2.4, 0.25);
      if (!e.makes) fx.ring(x, z, TINT[e.animal], 0.5 + 0.12 * Math.min(5, e.ch), 0.42, 0.42, 0.014, 0.07);
      this.cue(e.makes ? 'merge' : 'match', x, e.ch);
    } else if (e.e === 'born') {
      const p = b.cells[e.at];
      if (p) flock.birth(p, e.at);
      const hue = TINT[e.k];
      const [x, z] = [spotX(xOf(e.at)), spotZ(yOf(e.at))];
      fx.ring(x, z, hue, 1.5, 0.5, 0.45, 0.018);
      fx.rays.beam(x, z, fx.clock, 0.55, 0.16, 0.02, hue);
      fx.spray(at.set(x, BOARD.top + 0.015, z), 26, hue, 0.24, 0.6, 0.65, 0.0012);
      ground.glow(e.at, hue, 1);
      ground.thump(x, z, 0.12, 0.05);
      this.cue('born', x, e.ch);
      this.buzz('born');
    } else if (e.e === 'hit') {
      let best: Scene | null = null;
      let near = 40;
      for (const s of this.scenes) {
        const when = s.claims(e.id, e.at);
        if (when >= 0 && Math.abs(when - b.tick) < near) [near, best] = [Math.abs(when - b.tick), s];
      }
      const i = flock.souls.length;
      flock.leave(e.id, e.k, e.at, i, best ? 'ride' : 'pop', best);
      this.cue('chime', spotX(xOf(e.at)), i);
    } else if (e.e === 'turn') {
      if (e.quiet) return;
      const was = flock.find(e.id)?.k;
      flock.turn(e.id);
      if (was && !isSpecial(was)) flock.bead(was, e.at, TINT[was], 0.05);
      const [x, z] = [spotX(xOf(e.at)), spotZ(yOf(e.at))];
      fx.ring(x, z, TINT[e.k], 0.9, 0.4, 0.35, 0.014);
      fx.spray(at.set(x, BOARD.top + 0.02, z), 12, TINT[e.k], 0.18, 0.5, 0.5);
      ground.glow(e.at, TINT[e.k], 1);
      this.cue('turn', x);
    } else if (e.e === 'land') {
      flock.land(e.id, e.v);
      if (this.lands++ < 2) this.cue('land', spotX(xOf(e.at)), clamp(e.v / 84));
    } else if (e.e === 'shuffle') this.cue('shuffle', 0);
    else if (e.e === 'box') {
      this.crates.hit(e.at, e.left);
      this.cue(e.left > 1 ? 'lockOff' : e.left ? 'boxLoose' : 'boxOpen', spotX(xOf(e.at)));
      if (e.left) return;
      flock.shove(xOf(e.at), yOf(e.at), 1.5, 1.7, 0.4);
      flock.bead('box', e.at, AMBER, 0.2);
    } else if (e.e === 'snow') {
      this.snow.melt(e.at, e.left, fx);
      this.cue('snow', spotX(xOf(e.at)), e.left);
      if (!e.left) flock.bead('snow', e.at, TINT.snow, 0.08);
    } else if (e.e === 'hatch') {
      flock.forget(e.id);
      this.eggs.hatch(e.at, fx.clock);
      this.cue('hatch', spotX(xOf(e.at)));
      flock.shove(xOf(e.at), yOf(e.at), 1.4, 1.7, 0.6);
      flock.bead('egg', e.at, TINT.egg, 0.26);
    } else if (e.e === 'fire') {
      this.fire(b, e);
      for (const k of e.pair ?? [e.k]) flock.bead(k, e.at, TINT[k], 0.12);
      if (this.rope.mesh.visible && !b.over) this.leaves.throw(spotX(xOf(e.at)), spotZ(yOf(e.at)), worth(e).leaves);
    } else if (e.e !== 'still') this.leaf(e);
  }
  /** 낙엽 (겨루기) */
  private leaf(e: Extract<Ev, { e: 'waft' | 'leaf' | 'stray' | 'bare' }>): void {
    const { leaves, flock } = this;
    if (e.e === 'waft') {
      leaves.send(e.id, e.t / TICKS);
      this.cue('leafIn', spotX(xOf(e.at)));
    } else if (e.e === 'stray') leaves.stray(e.id);
    else if (e.e === 'leaf') {
      leaves.land(e.id);
      flock.tuck(e.id);
      this.cue('leafLand', spotX(xOf(e.at)));
    } else {
      const l = flock.find(e.id);
      if (l && flock.wants('leaf')) leaves.homeward(l.c.x, l.c.y, l.c.z, l.c.kind, flock.goals!.at.get('leaf')!);
      else if (l) leaves.off(l.c.x, l.c.y, l.c.z, l.c.kind);
      flock.shed(e.id);
      this.cue('leafOff', spotX(xOf(e.at)));
    }
  }
  /** 끝났다: 매듭에서(단계 깨기는 판 가운데에서) 물결이 퍼지고 모두 뛴다. glad = 이겼거나 비겼다 (낙엽 대신 깃털이 날린다) */
  cheer(glad: boolean, first: boolean): void {
    const { fx, flock, rope } = this;
    if (rope.mesh.visible) rope.knot(at);
    else at.set(0, BOARD.top + 0.02, 0);
    flock.ripple(at.x, at.z, 0.75, 0.8, glad ? 0.5 : 0.34);
    const { rnd } = fx;
    if (first) {
      fx.spray(at, 40, TINT.chick, 0.3, 0.7, 0.9, 0.0013, TINT.rabbit);
      fx.ring(at.x, at.z, glad ? TINT.chick : TINT.mint, 1.6, 0.7, 0.8, 0.02, 0, 0.02);
    }
    for (let i = glad ? 14 : 8; i > 0; i--) {
      const hue = glad ? [TINT.chick, TINT.rabbit, TINT.mint, TINT.penguin][i % 4]! : [TINT.chick, TINT.phoenix][i % 2]!;
      from.set((rnd() - 0.5) * 0.36, BOARD.top + 0.12 + rnd() * 0.12, (rnd() - 0.5) * 0.42);
      (glad ? fx.feathers : fx.leaves).throw(from, way.set((rnd() - 0.5) * 0.5, 0.3 * rnd(), (rnd() - 0.5) * 0.4), glad ? 0.016 : 0.022, 1.7 + rnd(), hue, rnd);
    }
  }
  private fire(b: Board, e: Fire): void {
    this.flock.forget(e.id);
    const from = b.tick;
    this.buzz(e.pair ? 'pair' : e.k);
    const { scenes } = this;
    /** 이미 나와 있는 같은 동물의 수 */
    const kin = (of: abstract new (...a: never[]) => Scene): number => scenes.filter((s) => s instanceof of).length;
    if (e.act === 'leap') for (const g of e.to) scenes.push(new TigerScene(this, from, e.at, g, e.carry, kin(TigerScene)));
    else if (e.act === 'fly') {
      // 판에 용이 이만큼 있으면 떼로 난다
      const flock = !e.pair && b.cells.filter((p) => p?.k === 'dragon').length + kin(DragonScene) > 3;
      e.flights.forEach((f, i) => scenes.push(new DragonScene(this, from, e.at, f, e.lead, e.step, i === 0, kin(DragonScene), flock)));
      // 용과 불사조: 세 줄을 훑는 두 용 사이에서 불사조가 함께 날개를 편다
      if (e.pair?.includes('phoenix')) scenes.push(new PhoenixScene(this, from, e.at, -1, e.lead, e.step, false));
    } else if (e.act === 'burst') scenes.push(new PhoenixScene(this, from, e.at, e.r2, e.lead, e.spread, !!e.pair, kin(PhoenixScene)));
    else if (e.act === 'spirit') scenes.push(new FoxScene(this, from, e.at, { marks: e.marks, start: e.start, flight: e.flight, end: e.end, turn: !!e.turn, spread: 0 }));
    else {
      const far = Math.max(...Array.from({ length: N }, (_, c) => Math.round(Math.sqrt(far2(c, e.at)) * e.spread)));
      scenes.push(new FoxScene(this, from, e.at, { marks: [], start: e.lead, flight: 0, end: e.lead + far, turn: false, spread: e.spread }));
    }
  }

  /** now = 지금이 몇 박째인가, ahead = 다음 박까지 지난 만큼 */
  step(b: Board, ahead: number, dt: number): void {
    const { fx, ground, flock, zoo } = this;
    const now = b.tick + ahead;
    fx.begin(dt);
    ground.begin();
    let left = 0;
    for (const s of this.scenes) {
      s.step(now, dt);
      if (s.done) s.end();
      else this.scenes[left++] = s;
    }
    this.scenes.length = left;
    flock.scenes = this.scenes;
    this.guide.step(fx, ground, flock.held !== null);
    this.crates.update(b, fx, ground, flock.animals.blots, dt);
    this.snow.update(b, fx, ground);
    flock.update(b, now, ahead, dt);
    zoo.draw(fx.clock, fx.face, fx.rise);
    ground.update(dt);
    fx.end(dt);
  }

  /** 규칙의 판과 보이는 판이 같은가. 다르면 다른 칸을 적어 돌려준다 (시험) */
  differs(b: Board): string[] {
    const bad: string[] = [];
    const shown = this.flock.shown();
    const crates = this.crates.shown();
    const snow = this.snow.shown();
    for (let c = 0; c < N; c++) {
      const p = b.cells[c];
      const box = crates.find((q) => q.at === c)?.left ?? 0;
      if (box !== b.box[c]) bad.push(`${c} 상자 ${box} != ${b.box[c]}`);
      const deep = snow.find((q) => q.at === c)?.left ?? 0;
      if (deep !== b.snow[c]) bad.push(`${c} 눈 ${deep} != ${b.snow[c]}`);
      if (b.box[c]) continue;
      const l = p && shown.find((q) => q.id === p.id);
      if (!p || !l) bad.push(`${c} 없음`);
      else if (!!l.leaf !== !!p.leaf) bad.push(`${c} 낙엽 ${l.leaf} != ${p.leaf}`);
      else if (l.k !== p.k || Math.abs(l.x - xOf(c)) + Math.abs(l.y - yOf(c)) > 0.01) bad.push(`${c} ${l.k} ${l.x},${l.y} != ${p.k}`);
    }
    if (shown.length !== N - b.box.filter(Boolean).length) bad.push(`모두 ${shown.length}`);
    return bad;
  }
}
const at = new THREE.Vector3();
const from = new THREE.Vector3();
const way = new THREE.Vector3();
