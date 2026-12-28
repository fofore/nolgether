// 낮잠 바구니 화면: 판(Game)을 보고 그린다. 있었던 일(events)로 하품, 솜, 뒤척임, 기지개를 만든다.
// 모든 것은 root 아래에 바구니 칸 단위로 있다. 혼합현실(xr/)은 root의 크기와 자리를 바꾸고, 바구니와 동물을 가벼운 것으로 갈아 끼운다.
import * as THREE from 'three';
import { LOCALE, tr } from '../../../shared/lang.js';
import { ANIMALS, BASKET, FEEL, PHYSICS, RULES } from '../numbers.js';
import type { Game, Happening } from '../sim/game.js';
import { COLORS } from './animals.ts';
import { makeBasket, PILLOW } from './basket.ts';
import { Effects } from './fx.ts';
import { Herd, type Pose } from './herd.ts';
import { CAMERA, fit, type Layout } from './layout.ts';
import { makeShared } from './light.ts';
import { Quality } from './quality.ts';
import { Sleeper, type Around } from './sleeper.ts';

const { w: W, h: H } = BASKET;
const WHALE = ANIMALS.length - 1;
const HELD_Z = 0.5;
/** 규칙의 동그라미보다 조금 통통하게: 맞닿은 살이 눌려 서로 안긴다 */
const PLUMP = 1.09;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (t: number): number => t * t * (3 - 2 * t);

/** 껴안으며 하나가 되는 두 마리, 꿈처럼 떠나는 고래 둘 */
interface Leaving { s: Sleeper; x: number; y: number; z: number; tx: number; ty: number; age: number; life: number; dream: boolean; side: number }

/** 혼합현실에서 갈아 끼우는 것 */
export interface Room {
  herd: Herd;
  basket: THREE.Object3D;
  camera: THREE.Camera;
  /** 표지판 곁의 동물처럼 바구니 밖에 더 그릴 것 */
  extra(herd: Herd, dt: number): void;
}

/** 껴안는 시간, 새 동물이 솜 사이로 나타나는 때 */
const HUG = 0.12;
const SHOW = 0.075;

export class Stage {
  layout!: Layout;
  readonly fx: Effects;
  herd: Herd;
  readonly quality: Quality;
  readonly renderer: THREE.WebGLRenderer;
  readonly root = new THREE.Group();
  readonly scene = new THREE.Scene();
  readonly shared = makeShared();
  private room: Room | null = null;
  /** 화면용 동물들 */
  private readonly home: Herd;
  /** 손에 들려 있는가 (혼합현실): 손을 따라 제자리에서 벗어난 만큼. 가로 자리는 언제나 aim */
  readonly carry = { on: false, hot: false, y: 0, z: 0 };
  private readonly desk = new THREE.Vector3();
  private readonly up = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly hand = { y: 0, z: 0, hot: 0 };
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 8, 120);
  private readonly basket: THREE.Mesh;
  private readonly box: HTMLElement;
  private near!: Layout;
  private farther!: Layout;
  /** 끝날 때 카메라가 물러난 정도 */
  private back = 0;

  private sleepers = new Map<number, Sleeper>();
  private leaving: Leaving[] = [];
  private held = new Sleeper(0, 0.5);
  private heldKind = -1;
  /** 들고 있는 동물의 자리 (손가락을 부드럽게 따라간다) */
  private hx = W / 2;
  private hv = 0;
  private time = 0;
  private snoreIn = 1;
  /** 테두리에 얼마나 가까운가 0~1 */
  private brink = 0;
  private guideOn = 0;
  private fallen: { s: Sleeper; x: number; y: number; r: number; age: number; yaw: number; landed: boolean } | null = null;
  calm = false;
  /** 지금은 놓을 수 없다 (겨루기에서 세는 동안과 시간이 끝난 뒤): 내려앉을 자리를 보여 주지 않는다 */
  rest = false;
  /** 아침이 다가오는 정도 0~1 (겨루기의 마지막 10초) */
  dawn = 0;
  private lit = 0;
  /** 결과를 비켜난 만큼 (px): 갈 곳과 지금 */
  private readonly slide = { x: 0, y: 0 };
  private readonly moved = { x: 0, y: 0 };
  /** 1등을 기뻐하는 시간 */
  private joy = 0;
  private joyIn = 0;

  constructor(box: HTMLElement, canvas: HTMLCanvasElement) {
    this.box = box;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0d1011);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.home = this.herd = new Herd(this.shared);
    this.fx = new Effects(this.shared);
    this.herd.hire();
    this.basket = makeBasket(this.shared);
    this.root.add(this.basket, this.herd.group, this.fx.group);
    this.scene.add(this.root);
    this.quality = new Quality((ratio, layers) => {
      this.herd.layers = layers;
      this.renderer.setPixelRatio(Math.min(ratio, window.devicePixelRatio || 1));
    });
  }

  /** 진짜 책상 위로. null이면 다시 화면으로 (그 뒤에 resize를 부를 것) */
  move(room: Room | null): void {
    if (this.room) this.root.remove(this.room.herd.group, this.room.basket);
    this.room = room;
    this.herd = room?.herd ?? this.home;
    this.basket.visible = this.home.group.visible = !room;
    this.shared.uPane.value = room ? 0.45 : 1;
    this.fx.solid(!!room);
    this.carry.on = this.carry.hot = false;
    if (room) this.root.add(room.herd.group, room.basket);
    else {
      this.root.position.set(0, 0, 0);
      this.root.rotation.set(0, 0, 0);
      this.root.scale.setScalar(1);
      this.root.visible = true;
      this.shared.uDesk.value.identity();
    }
  }

  resize(wide: boolean): void {
    const [w, h] = [innerWidth, innerHeight];
    const r = this.box.getBoundingClientRect();
    this.near = fit(w, h, r, wide);
    this.farther = fit(w, h, r, wide, true);
    this.layout = { ...this.near };
    if (!this.room) this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }

  private aimCamera(): void {
    const k = ease(this.back);
    const { near, farther } = this;
    this.layout.unit = near.unit + (farther.unit - near.unit) * k;
    this.layout.look = near.look + (farther.look - near.look) * k;
    const { unit, look, h } = this.layout;
    const { far, tilt } = CAMERA;
    this.camera.fov = (Math.atan(h / 2 / unit / far) * 360) / Math.PI;
    this.camera.position.set(W / 2, look + Math.sin(tilt) * far, Math.cos(tilt) * far);
    this.camera.lookAt(W / 2, look, 0);
    this.camera.updateProjectionMatrix();
    const { moved, camera } = this;
    if (Math.abs(moved.x) + Math.abs(moved.y) > 0.5) camera.setViewOffset(near.w, h, moved.x, moved.y, near.w, h);
    else if (camera.view?.enabled) camera.clearViewOffset();
  }

  /**
   * 결과가 바구니를 덮지 않게 비켜난다: 옆에 뜨면 옆으로, 아래에 뜨면 위로.
   * @param card 결과의 왼쪽 끝과 위쪽 끝 (px). null이면 제자리로
   */
  makeWay(card: { left: number; top: number } | null): void {
    const { slide } = this;
    slide.x = slide.y = 0;
    if (!card) return;
    const { w, h, unit, look } = this.near;
    const half = unit * 6.1;
    if (card.left > w * 0.3) slide.x = clamp(w / 2 + half - (card.left - 12), 0, Math.max(0, w / 2 - half - 8));
    // 남는 자리가 너무 좁으면(열 명의 결과를 작은 전화에서) 그대로
    else if (card.top > h * 0.2) slide.y = Math.max(0, h / 2 + (look + 0.9) * unit - (card.top - 8));
  }

  /** 화면의 가로 자리(px) → 바구니 칸 (들고 있는 높이에서) */
  toBasket(clientX: number): number {
    const { far, tilt } = CAMERA;
    const { unit, look, w } = this.near;
    const deep = far - (H + RULES.dropFrom - look) * Math.sin(tilt) - HELD_Z * Math.cos(tilt);
    return W / 2 + ((clientX - w / 2) / unit) * (deep / far);
  }

  /** 새 판 */
  reset(): void {
    this.sleepers.clear();
    this.leaving = [];
    this.fx.clear();
    this.heldKind = -1;
    this.brink = 0;
    this.fallen = null;
    this.back = 0;
    this.joy = 0;
    this.makeWay(null);
    this.rest = false;
    this.dawn = 0;
  }

  /** 1등: 바구니의 동물이 번갈아 웃으며 폴짝, 깃털과 별이 내린다 */
  cheer(): void {
    this.joy = 9;
    this.joyIn = 0;
  }
  private rejoice(g: Game, dt: number): void {
    if (this.joy <= 0) return;
    this.joy -= dt;
    this.joyIn -= dt;
    if (this.joyIn > 0) return;
    this.joyIn = 0.34;
    const { fx } = this;
    const p = g.pieces[Math.floor(Math.random() * g.pieces.length)];
    const s = p && this.sleepers.get(p.id);
    if (p && s) {
      s.smile(2.2);
      if (!this.calm) s.hop();
      // 넘쳐서 방석에 앉은 동물은 제자리에서
      fx.stars(s.pose.x, s.pose.y, s.pose.z + s.pose.r * 0.6, s.pose.r, 3);
    }
    fx.feathers(1 + Math.random() * (W - 2), H + 1.6, 1.4, 1, 1);
  }

  private sleeper(id: number, kind: number, r: number): Sleeper {
    let s = this.sleepers.get(id);
    if (!s) this.sleepers.set(id, (s = new Sleeper(kind, r)));
    return s;
  }

  /** 저마다 조금 앞뒤로. 큰 동물은 뒤로 물러나 앉는다 */
  private deep(id: number, r: number): number {
    return (((id * 0.618) % 1) - 0.5) * 0.3 - (r - 1) * 0.3;
  }

  /** 있었던 일을 화면의 움직임으로 */
  happen(e: Happening, g: Game): void {
    const { fx } = this;
    const find = (id: number) => g.pieces.find((p) => p.id === id);
    if (e.type === 'drop') {
      // 들고 있던 모습 그대로 이어지고, 받쳐 주던 솜구름은 흩어진다
      this.sleepers.set(e.id, this.held);
      this.held.offY = this.hand.y;
      this.held.offZ = this.hand.z;
      this.hand.y = this.hand.z = 0;
      const p = find(e.id);
      if (p) {
        fx.fluff(this.hx, H - p.y - p.r * 0.7, HELD_Z, p.r * 0.75, 7, 0xffffff, 0.55);
        fx.feathers(this.hx, H - p.y - p.r * 0.7, HELD_Z, p.r * 0.6, 1);
      }
      this.held = new Sleeper(0, 0.5);
      this.heldKind = -1;
      this.hv = 0;
    } else if (e.type === 'land') {
      const p = find(e.id);
      if (p) this.sleeper(p.id, p.kind, p.full).yawn(0.3 + Math.random() * 0.2);
    } else if (e.type === 'hit') {
      const a = find(e.a);
      const b = find(e.b);
      const amount = e.speed * FEEL.squash;
      // 가벼운 쪽이 더 눌린다
      const ma = a ? a.full * a.full : 1;
      const mb = b ? b.full * b.full : 1;
      if (a) this.sleeper(a.id, a.kind, a.full).squash(e.nx, -e.ny, amount * (b ? Math.min(1.25, (2 * mb) / (ma + mb)) : 1));
      if (b) {
        const s = this.sleeper(b.id, b.kind, b.full);
        s.squash(e.nx, -e.ny, amount * Math.min(1.25, (2 * ma) / (ma + mb)));
        if (e.speed > 7) s.stir();
      }
    } else if (e.type === 'merge') {
      const { r } = ANIMALS[e.kind]!;
      const s = new Sleeper(e.kind, r);
      const old = this.sleepers.get(e.from[0]);
      if (old) s.side = old.side;
      this.sleepers.set(e.id, s);
      s.grow();
      s.smile(FEEL.happyFor);
      s.yawn(FEEL.happyFor + 0.1, 1.1);
      const [x, y] = [e.x, H - e.y];
      this.hug(e.from, e.at, x, y, false);
      const color = COLORS[e.kind]!;
      fx.fluff(x, y, 0, r, 9 + e.kind, color, 0.8 + e.kind * 0.07);
      fx.feathers(x, y, 0, r, 1 + (e.kind >> 1));
      fx.stars(x, y, 0, r, 2 + Math.min(8, e.chain * 2 + (e.kind >> 2)), e.chain > 1 ? new THREE.Color(0xa6f0d2) : undefined);
      fx.glow(x, y, -r * 0.5, r * 2.1, 0.8);
      fx.say(clamp(x, 1.6, W - 1.6), Math.min(H + 0.9, y + r * 1.15 + 0.35), `+${e.points}`, e.chain > 1 ? tr(`${e.chain}번 연달아!`, `${e.chain} in a row!`) : '', 0.42 + e.kind * 0.035 + Math.min(4, e.chain - 1) * 0.06, e.chain > 1 ? '#8ff0c8' : '#ffe6a8');
      for (const o of g.pieces) if (o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) < r + o.r + 0.25) this.sleeper(o.id, o.kind, o.full).stir();
    } else if (e.type === 'whales') {
      const [x, y] = [e.x, H - e.y];
      this.hug(e.from, e.at, x, y, true);
      const { r } = ANIMALS[WHALE]!;
      fx.fluff(x, y, 1, r * 1.3, 26, 0xbfe0ff, 1.5);
      fx.feathers(x, y, 1, r, 9);
      fx.stars(x, y, 1, r * 1.3, 20);
      fx.glow(x, y, r, r * 3, 1.8, new THREE.Color(0x3f6f98));
      fx.say(W / 2, Math.min(H - 1, y + 1), `+${e.points.toLocaleString(LOCALE)}`, tr('고래 둘이 꿈나라로', 'Off to dreamland'), 1, '#a9dcff');
      for (const o of g.pieces) this.sleeper(o.id, o.kind, o.full).smile(1.6);
    } else if (e.type === 'end') {
      const p = find(e.id);
      if (p) this.fallen = { s: this.sleeper(p.id, p.kind, p.full), x: p.x, y: H - p.y, r: p.full, age: 0, yaw: 0, landed: false };
      for (const o of g.pieces) this.sleeper(o.id, o.kind, o.full).wake(o.id === e.id ? 2 : 1.5 + clamp(o.y / H, 0, 1) * 0.6 + Math.random() * 0.25);
    }
  }

  private hug(ids: [number, number], at: [number, number, number, number], x: number, y: number, dream: boolean): void {
    for (const i of [0, 1] as const) {
      const s = this.sleepers.get(ids[i]);
      this.sleepers.delete(ids[i]);
      if (!s) continue;
      const [px, py] = [at[i * 2]!, H - at[i * 2 + 1]!];
      const side = px < x || (px === x && !i) ? -1 : 1;
      if (dream) s.smile(9);
      this.leaving.push({ s, x: px, y: py, z: this.deep(ids[i], s.pose.r), tx: dream ? W / 2 + side * 2.35 : x, ty: dream ? H + 16 : y, age: 0, life: dream ? 4.6 : HUG, dream, side });
    }
  }

  /** @param aim 놓을 자리 @param k 걸음 사이의 어디쯤 (0~1) */
  draw(g: Game, dt: number, aim: number, k: number): void {
    const { fx, herd } = this;
    this.time += dt;
    this.shared.uTime.value = this.time;
    const pieces = g.pieces;
    const room = g.over ? 0 : g.room();
    this.brink += (clamp((FEEL.rimAt - room) / (FEEL.rimAt - 0.3), 0, 1) - this.brink) * Math.min(1, dt * 3);
    this.back = clamp(this.back + (g.over ? dt / 1.6 : -dt), 0, 1);
    this.lit += (this.dawn - this.lit) * Math.min(1, dt * 0.8);
    this.shared.uDay.value = 1 + Math.max(g.over ? ease(this.back) * 0.12 : 0, this.lit * 0.12);
    const soft = this.calm ? 1 : Math.min(1, dt * 5);
    this.moved.x += (this.slide.x - this.moved.x) * soft;
    this.moved.y += (this.slide.y - this.moved.y) * soft;
    if (!this.room) this.aimCamera();

    herd.begin();
    fx.begin();
    fx.update(dt);

    // ── 바구니 안의 동물
    let worst = 0;
    for (const p of pieces) {
      const s = this.sleeper(p.id, p.kind, p.full);
      if (this.fallen && this.fallen.s === s) continue;
      const fall = p.landed < 0;
      const over = p.over / (RULES.overFor * PHYSICS.rate);
      worst = Math.max(worst, over);
      const top = p.y - p.r;
      const around: Around = {
        place: g.over ? 'up' : fall ? 'fall' : 'bed',
        spin: g.over ? 0 : -p.w, vx: g.over ? 0 : p.vx, vy: -p.vy,
        restless: room < FEEL.restlessAt ? clamp((FEEL.restlessAt - Math.max(room, top - 1.2)) / FEEL.restlessAt, 0, 1) * (top < room + 2.6 ? 1 : 0.1) : 0,
        lean: this.lean(g, p.id, p.x, p.y, p.r), over: g.over ? 0 : over,
      };
      const q = s.update(dt, around);
      q.x = p.px + (p.x - p.px) * k;
      q.y = H - (p.py + (p.y - p.py) * k);
      q.z = this.deep(p.id, p.full);
      q.r = p.r * PLUMP * (1 + s.swell);
      if (s.born < 0.3) {
        // 옛 둘이 포개진 다음에, 솜 사이로 나타난다
        if (s.born < SHOW) continue;
        q.r *= 0.82 + 0.18 * clamp((s.born - SHOW) / 0.08, 0, 1);
      }
      q.solid = true;
      q.close = false;
      if (fall) q.z += (HELD_Z - q.z) * clamp((q.y - H + 2) / 3, 0, 1);
      if (s.offY || s.offZ) {
        const back = Math.exp(-dt * 13);
        q.y += s.offY *= back;
        q.z += s.offZ *= back;
      }
      herd.put(q);
      if (s.style === 'bubble' && s.asleep) this.snot(s, 1);
    }
    if (this.sleepers.size > pieces.length + 6) {
      const alive = new Set(pieces.map((p) => p.id));
      for (const id of this.sleepers.keys()) if (!alive.has(id)) this.sleepers.delete(id);
    }

    // ── 들고 있는 동물: 솜구름에 앉아 꾸벅꾸벅
    const before = this.hx;
    this.hx += (aim - this.hx) * Math.min(1, dt * 30);
    this.hv += ((this.hx - before) / Math.max(dt, 1e-3) - this.hv) * Math.min(1, dt * 12);
    if (this.heldKind !== g.held && !g.over) {
      this.heldKind = g.held;
      this.held = new Sleeper(g.held, ANIMALS[g.held]!.r);
      if (Math.random() < 0.3) this.held.yawn(0.8);
    }
    const grown = clamp(1 - (g.wait / PHYSICS.rate - 0.02) / (RULES.wait * 0.62), 0, 1);
    const pop = grown <= 0 ? 0 : 1 - (1 - grown) ** 3 * (1 - grown * 0.9);
    const { carry, hand } = this;
    const soon = Math.min(1, dt * 22);
    hand.y += ((carry.on ? carry.y : 0) - hand.y) * soon;
    hand.z += ((carry.on ? carry.z : 0) - hand.z) * soon;
    hand.hot += ((carry.on || carry.hot ? 1 : 0) - hand.hot) * Math.min(1, dt * 12);
    if (!g.over && pop > 0.02) {
      const r = ANIMALS[g.held]!.r;
      const q = this.held.update(dt, { place: 'held', spin: 0, vx: this.hv, vy: 0, restless: 0, lean: 0, over: 0 });
      q.x = this.hx;
      const home = H + RULES.dropFrom + (this.calm ? 0 : Math.sin(this.time * 1.7) * 0.05);
      q.y = home + hand.y;
      q.z = HELD_Z + hand.z;
      q.r = r * PLUMP * pop * (1 + 0.07 * hand.hot);
      q.turn = clamp(-this.hv * 0.012, -0.22, 0.22);
      q.solid = false;
      q.close = true;
      herd.put(q);
      this.cloud(q.x - clamp(this.hv * 0.01, -0.2, 0.2), home - r * 0.86 * pop, HELD_Z, r * pop);
    }
    this.guideOn = clamp(this.guideOn + (!g.over && !this.rest && pop > 0.6 ? dt * 6 : -dt * 10), 0, 1);
    if (this.guideOn > 0 && !g.over) this.guide(g, aim, this.guideOn);
    this.rim(worst);

    this.leave(dt);
    this.roll(dt);
    this.snores(g, dt);
    this.rejoice(g, dt);
    this.room?.extra(herd, dt);

    herd.end(dt);
    fx.end();
    this.renderer.render(this.scene, this.room?.camera ?? this.camera);
  }

  /** 곁에 있는 동물 쪽으로 살짝 기댄다 */
  private lean(g: Game, id: number, x: number, y: number, r: number): number {
    let sum = 0;
    for (const o of g.pieces) {
      if (o.id === id) continue;
      const [dx, dy] = [o.x - x, o.y - y];
      const d = Math.hypot(dx, dy);
      if (d < r + o.r + 0.12 && dy > -0.6 * d) sum += dx / d;
    }
    if (x - r < 0.12) sum -= 0.8;
    if (W - x - r < 0.12) sum += 0.8;
    return clamp(-sum * 0.17, -0.3, 0.3);
  }

  private cloud(x: number, y: number, z: number, r: number): void {
    const wide = Math.max(0.55, r);
    for (const [a, b, c, s] of [[-0.8, 0.02, 0.1, 0.34], [0.8, 0.04, 0.05, 0.36], [-0.4, -0.12, 0.45, 0.4], [0.38, -0.14, 0.42, 0.42], [0, -0.16, 0.15, 0.46], [-0.02, -0.02, 0.62, 0.3], [0, 0.0, -0.5, 0.4]] as const) {
      const w = this.calm ? 1 : 1 + Math.sin(this.time * 1.9 + a * 5) * 0.03;
      this.fx.put('puff', x + a * wide, y + b * wide, z + c * wide, s * wide * w, s * wide * 0.8 * w, s * wide * w);
    }
  }

  /** 콧방울: 숨에 맞춰 부풀었다 줄어든다 */
  private snot(s: Sleeper, k: number): void {
    const p = s.pose;
    const size = p.r * (0.13 + (p.breath * 0.5 + 0.5) * 0.17) * k;
    const at = this.point(p, this.herd.toy(p.kind).nose);
    this.fx.put('bubble', at.x + size * 0.45, at.y - size * 0.35, at.z + size * 0.8, size);
  }

  /** 인형 안의 자리 → 바구니 칸 (고개까지 어림해서) */
  private point(p: Pose, [x, y, z]: readonly [number, number, number]): { x: number; y: number; z: number } {
    const nod = this.herd.toy(p.kind).nod;
    const [yaw, roll] = [p.yaw + p.headYaw * nod, p.turn + p.headRoll * nod];
    const u = x * Math.cos(yaw) + z * Math.sin(yaw);
    const d = z * Math.cos(yaw) - x * Math.sin(yaw);
    const v = y - p.headPitch * nod * z;
    return { x: p.x + (u * Math.cos(roll) - v * Math.sin(roll)) * p.r, y: p.y + (u * Math.sin(roll) + v * Math.cos(roll)) * p.r, z: p.z + d * p.r };
  }

  /** 어디에 내려앉나: 작은 솜방울 줄과 처음 닿는 자리의 동그라미 */
  private guide(g: Game, aim: number, k: number): void {
    const { r } = ANIMALS[g.held]!;
    const x = g.aim(aim);
    const y = H - g.landing(x).y;
    const from = H + RULES.dropFrom - r - 0.75;
    const color = GUIDE;
    const flat = this.room !== null;
    const dot = flat ? 0.078 : 0.05;
    const step = 0.62;
    const run = this.calm ? 0 : (this.time * 0.8) % step;
    for (let d = from - run; d > y + r * 1.03 + 0.12; d -= step) this.fx.put('bead', x, d, 0.3, dot * 1.2, dot * 1.2, dot * 1.2, color, (flat ? 0.85 : 0.5) * k * clamp((from - d) * 2, 0, 1));
    const n = Math.max(12, Math.round(r * 15));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (this.calm ? 0 : this.time * 0.25);
      this.fx.put('bead', x + Math.cos(a) * r, y + Math.sin(a) * r, 0.3, dot, dot, dot, color, (flat ? 0.85 : 0.6) * k);
      // 옆에서도 공처럼 보이게 누운 동그라미 하나 더
      if (flat) this.fx.put('bead', x + Math.cos(a) * r, y, 0.3 + Math.sin(a) * r, dot, dot, dot, color, 0.6 * k);
    }
  }

  /** 테두리의 바늘땀: 쌓인 꼭대기가 가까워질수록 또렷하고 따뜻해진다 */
  private rim(worst: number): void {
    if (this.brink < 0.03) return;
    const beat = worst > 0 && !this.calm ? 0.75 + 0.25 * Math.sin(this.time * 9) : 1;
    const color = RIM.set(0xfff0d8).lerp(WARM, clamp(this.brink * 0.7 + worst, 0, 1));
    const n = 15;
    for (let i = 0; i < n; i++) this.fx.put('bead', 0.35 + (i / (n - 1)) * (W - 0.7), H + RULES.overBy, 0.2, 0.2, 0.045 + worst * 0.03, 0.045, color, this.brink * 0.85 * beat);
  }

  private leave(dt: number): void {
    for (const o of this.leaving) {
      o.age += dt;
      const t = clamp(o.age / o.life, 0, 1);
      const p = o.s.update(dt, { place: 'up', spin: 0, vx: 0, vy: 0, restless: 0, lean: 0, over: 0 });
      p.solid = false;
      if (o.dream) {
        // 앞으로 살짝 나와 둥실둥실 떠올라, 솜구름을 타고 멀어진다
        const out = ease(clamp(t * 4, 0, 1));
        p.x = o.x + (o.tx - o.x) * out;
        p.z = o.z + (3.4 - o.z) * out;
        p.y = o.y + (o.ty - o.y) * t * t * (1.6 - 0.6 * t) + (this.calm ? 0 : Math.sin(o.age * 2.2 + o.side) * 0.18);
        p.turn = -o.side * 0.16 * out + Math.sin(o.age * 1.5) * 0.05;
        p.r = ANIMALS[WHALE]!.r * (1 - 0.35 * t);
        p.fade = clamp((1 - t) * 4, 0, 1);
        this.cloud(p.x, p.y - p.r * 0.84, p.z, p.r * 0.9 * out * p.fade);
        if (Math.random() < dt * 7) this.fx.stars(p.x, p.y - p.r, p.z, p.r * 0.6, 1);
      } else {
        // 서로 다가가 볼을 맞대고 폭 안긴다: 뚫고 지나가지 않고, 맞닿은 데가 눌리며 한 덩이가 된다
        const k = 0.66 * ease(t);
        p.x = o.x + (o.tx - o.x) * k;
        p.y = o.y + (o.ty - o.y) * k;
        // 새 동물이 앞에 나타나면 그 뒤로 숨는다 (둘이 겹쳐 비치지 않게)
        const hide = clamp((o.age - SHOW + 0.02) / 0.03, 0, 1);
        p.z = o.z * (1 - t) - hide * 1.7;
        p.happy = 1;
        p.r = ANIMALS[p.kind]!.r * PLUMP * (1 - t * 0.1 - hide * 0.12);
        p.solid = p.hug = true;
      }
      this.herd.put(p);
    }
    this.leaving = this.leaving.filter((o) => o.age < o.life);
  }

  /** 끝: 테두리를 넘은 동물이 데구루루 굴러 앞의 방석에 폭 내려앉는다 */
  private roll(dt: number): void {
    const f = this.fallen;
    if (!f) return;
    f.age += dt;
    f.s.pose.yaw = f.yaw;
    const p = f.s.update(dt, { place: 'up', spin: 0, vx: 0, vy: 0, restless: 0, lean: 0, over: 0 });
    const [ex, ey, ez] = [PILLOW.x, PILLOW.top + f.r * 0.9, PILLOW.z];
    // 앞으로 넘어와(0~0.55초) 깃털처럼 천천히 내려온다(~1.75초)
    const a = ease(clamp(f.age / 0.6, 0, 1));
    const b = clamp((f.age - 0.35) / 1.4, 0, 1);
    const down = 1 - (1 - b) ** 1.7;
    p.x = f.x + (ex - f.x) * ease(b) + (this.calm ? 0 : Math.sin(b * 6.28) * 0.35);
    p.z = (ez - 0.6) * a + 0.6 * b;
    p.y = f.y + a * (1 - b) * 0.7 + (ey - f.y) * down;
    p.turn = -ease(clamp(f.age / 1.7, 0, 1)) * Math.PI * 2;
    p.r = f.r * PLUMP;
    p.solid = false;
    p.warm = 0;
    f.yaw = p.yaw;
    if (this.room) this.toDesk(p, ease(b));
    if (b >= 1 && !f.landed) {
      f.landed = true;
      f.s.squash(0, 1, 0.1);
      const at = this.desk.set(ex, PILLOW.top + 0.2, ez).applyMatrix4(this.shared.uDesk.value);
      this.fx.fluff(at.x, at.y - 0.2, at.z, f.r * 0.8, 10, 0xffffff, 0.6);
      this.fx.feathers(at.x, at.y + 0.3, at.z, f.r, 3);
      this.landed?.();
    }
    this.herd.put(p);
  }
  /** 누운 바구니에서 책상의 방석으로 내려오는 만큼(k) 책상에 바로 선다 */
  private toDesk(p: Pose, k: number): void {
    const m = this.shared.uDesk.value;
    const at = this.desk.set(p.x, p.y, p.z).applyMatrix4(m);
    p.x += (at.x - p.x) * k;
    p.y += (at.y - p.y) * k;
    p.z += (at.z - p.z) * k;
    this.up.identity().slerp(this.q.setFromRotationMatrix(m), k).multiply(this.q.setFromEuler(this.e.set(0, p.yaw, p.turn, 'ZYX')));
    this.e.setFromQuaternion(this.up, 'ZYX');
    [p.pitch, p.yaw, p.turn] = [this.e.x, this.e.y, this.e.z];
  }
  /** 방석에 내려앉는 소리는 밖에서 */
  landed?: () => void;

  /** 자는 동물에게서 z가 하나씩 */
  private snores(g: Game, dt: number): void {
    this.snoreIn -= dt;
    if (this.snoreIn > 0 || g.over) return;
    this.snoreIn = 0.7 + Math.random() * 0.8;
    const list = g.pieces.map((p) => this.sleepers.get(p.id)).filter((s): s is Sleeper => !!s && s.asleep && s.style !== 'bubble');
    const s = list[Math.floor(Math.random() * list.length)];
    if (s) this.fx.snore(s.pose.x + s.pose.r * 0.45, s.pose.y + s.pose.r * 0.75, s.pose.z + s.pose.r * 0.7, 0.16 + s.pose.r * 0.09);
  }

  /** 다음 동물, 결과의 가장 큰 동물: 작은 그림판에 한 마리. 곧바로 이어서 draw를 부를 것 */
  portrait(el: HTMLCanvasElement, kind: number, face: 'drowsy' | 'happy' | 'asleep', back = 0x161a1c): void {
    const size = el.clientWidth || Number(el.getAttribute('width')) || 44;
    const px = Math.round(size * Math.min(3, window.devicePixelRatio || 1));
    const canvas = this.renderer.domElement;
    if (this.room || px > canvas.width || px > canvas.height) return;
    if (el.width !== px) el.width = el.height = px;
    const p = new Sleeper(kind, 1, () => 0.4).pose;
    Object.assign(p, { x: 5, y: 60, z: 0, r: 1, solid: false, turn: 0.04 }, face === 'happy' ? { happy: 1, eyeL: 0, eyeR: 0 } : face === 'asleep' ? { eyeL: 0, eyeR: 0 } : { eyeL: 0.62, eyeR: 0.62 });
    const { herd, renderer } = this;
    herd.begin();
    herd.put(p);
    herd.end();
    const cam = new THREE.PerspectiveCamera((Math.atan(1.5 / 30) * 360) / Math.PI, 1, 1, 60);
    cam.position.set(5.12, 60.2 + Math.sin(0.12) * 30, Math.cos(0.12) * 30);
    cam.lookAt(5.12, 60.2, 0);
    this.basket.visible = this.fx.group.visible = false;
    const ratio = renderer.getPixelRatio();
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, px / ratio, px / ratio);
    renderer.setViewport(0, 0, px / ratio, px / ratio);
    renderer.setClearColor(back);
    renderer.render(this.scene, cam);
    const c = el.getContext('2d')!;
    c.clearRect(0, 0, px, px);
    c.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, px, px);
    renderer.setClearColor(0x0d1011);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
    this.basket.visible = this.fx.group.visible = true;
  }
}

const GUIDE = new THREE.Color(0xfff1da);
const WARM = new THREE.Color(0xffa04a);
const RIM = new THREE.Color();
