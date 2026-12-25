// 욕조 화면: 판(Game)을 보고 그린다. 있었던 일(events)로 물, 방울, 표정, 말랑함을 움직인다.
import { ANIMALS, FEEL, PHYSICS, RULES, TUB } from '../numbers.js';
import type { Game, Happening, Piece } from '../sim/game.js';
import { ART } from './animals.ts';
import { Effects } from './fx.ts';
import { fit, type Layout } from './layout.ts';
import { Puppet } from './puppet.ts';
import { Sprites } from './sprites.ts';
import { drawInside, drawShell } from './tub.ts';
import { Water } from './water.ts';

const { w: W, h: H } = TUB;
/** 합쳐지며 사라지는 두 마리의 뒷모습 */
interface Ghost { kind: number; x: number; y: number; tx: number; ty: number; turn: number; age: number; life: number; fly: boolean }

export class Stage {
  layout!: Layout;
  readonly sprites = new Sprites();
  readonly fx = new Effects();
  readonly water = new Water();
  private readonly view: HTMLCanvasElement;
  private readonly c: CanvasRenderingContext2D;
  private readonly inside: HTMLCanvasElement;
  private readonly shell: HTMLCanvasElement;
  private dpr = 1;
  private paint!: CanvasGradient;
  private puppets = new Map<number, Puppet>();
  private under = new Map<number, boolean>();
  private ghosts: Ghost[] = [];
  private held = new Puppet();
  private heldKind = -1;
  /** 들고 있는 동물의 자리 (손가락을 부드럽게 따라간다) */
  private hx = W / 2;
  private hv = 0;
  private bob = 0;
  private afraid = false;
  private shake = 0;
  private spill = 0;
  private spilt = 0;
  calm = false;

  private readonly box: HTMLElement;

  constructor(box: HTMLElement) {
    this.box = box;
    const el = (id: string) => box.querySelector<HTMLCanvasElement>(id)!;
    this.inside = el('#inside');
    this.view = el('#view');
    this.shell = el('#shell');
    this.c = this.view.getContext('2d')!;
  }

  resize(wide: boolean): void {
    const { width, height } = this.box.getBoundingClientRect();
    const l = (this.layout = fit(width, height, wide));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const el of [this.inside, this.view, this.shell]) {
      el.width = Math.round(l.w * this.dpr);
      el.height = Math.round(l.h * this.dpr);
      Object.assign(el.style, { left: `${l.left}px`, width: `${l.w}px`, height: `${l.h}px` });
    }
    this.sprites.size(l.unit * this.dpr);
    for (const [el, draw] of [[this.inside, drawInside], [this.shell, drawShell]] as const) {
      const c = el.getContext('2d')!;
      this.units(c);
      draw(c);
    }
    this.paint = this.c.createLinearGradient(0, H - 6, 0, H);
    this.paint.addColorStop(0, 'rgba(74,190,200,0.55)');
    this.paint.addColorStop(1, 'rgba(24,104,132,0.78)');
  }

  private units(c: CanvasRenderingContext2D): void {
    const { unit, x, y } = this.layout;
    const k = unit * this.dpr;
    c.setTransform(k, 0, 0, k, x * this.dpr, y * this.dpr);
  }

  /** 화면의 가로 자리(px) → 욕조 칸 */
  toTub(clientX: number): number {
    return (clientX - this.box.getBoundingClientRect().left - this.layout.left - this.layout.x) / this.layout.unit;
  }

  /** 새 판 */
  reset(): void {
    this.puppets.clear();
    this.under.clear();
    this.ghosts = [];
    this.fx.clear();
    this.afraid = false;
    this.spill = this.spilt = this.shake = 0;
    this.heldKind = -1;
    this.water.level = 2.6;
  }

  private puppet(id: number): Puppet {
    let p = this.puppets.get(id);
    if (!p) this.puppets.set(id, (p = new Puppet()));
    return p;
  }

  /** 있었던 일을 화면의 움직임으로 */
  happen(e: Happening, g: Game): void {
    const { fx } = this;
    if (e.type === 'drop') {
      // 들고 있던 모습 그대로 이어진다
      this.puppets.set(e.id, this.held);
      const p = g.pieces.find((q) => q.id === e.id);
      if (p) {
        fx.ring(p.x, p.y, p.r * 1.25, p.r * 1.7, '#d9fbff', 0.22, 0.1);
        fx.burst(p.x, p.y, p.r * 1.3, 7, '#c8f6ff', 5);
      }
      this.held = new Puppet();
      this.heldKind = -1;
      this.hv = 0;
    } else if (e.type === 'hit') {
      const a = g.pieces.find((p) => p.id === e.a);
      const b = g.pieces.find((p) => p.id === e.b);
      const amount = e.speed * FEEL.squash;
      // 가벼운 쪽이 더 찌그러진다
      const ma = a ? a.full * a.full : 1;
      const mb = b ? b.full * b.full : 1;
      if (a) this.puppet(a.id).squash(e.nx, e.ny, amount * (b ? Math.min(1.25, (2 * mb) / (ma + mb)) : 1));
      if (b) this.puppet(b.id).squash(e.nx, e.ny, amount * Math.min(1.25, (2 * ma) / (ma + mb)));
      if (e.speed > FEEL.ouchOver) {
        if (a) this.puppet(a.id).hurt();
        if (b) this.puppet(b.id).hurt();
        const r = a ? a.r : 1;
        if (e.y < this.water.surface(e.x)) fx.splash(e.x, e.y, Math.min(0.5, e.speed / 90), r * 0.6);
      }
    } else if (e.type === 'merge') {
      const p = this.puppet(e.id);
      p.swell();
      p.cheer(FEEL.happyFor);
      const { r } = ANIMALS[e.kind]!;
      this.melt(e.from, e.at, e.kind - 1, e.x, e.y, false);
      fx.ring(e.x, e.y, r * 0.7, r * 1.55, '#ffffff', 0.32, 0.24);
      fx.burst(e.x, e.y, r, 7 + e.kind, ART[e.kind]!.color, 7 + e.kind * 0.9);
      fx.bubbles(e.x, e.y, r, 3 + e.kind);
      this.water.push(e.x, r, -2.2 - e.kind * 0.5);
      fx.say(e.x, e.y - r * 0.85 - 0.3, `+${e.points}`, e.chain > 1 ? `${e.chain}번 연달아!` : '', 0.56 + e.kind * 0.035 + Math.min(4, e.chain - 1) * 0.07, e.chain > 1 ? '#7fddb6' : '#fff3c4');
      for (const o of g.pieces) {
        if (o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) < r + o.r + 0.25) this.puppet(o.id).cheer(FEEL.cheerFor);
      }
      if (e.kind >= FEEL.shakeFrom) this.shake = Math.max(this.shake, 0.09 + (e.kind - FEEL.shakeFrom) * 0.05);
    } else if (e.type === 'whales') {
      this.melt(e.from, e.at, ANIMALS.length - 1, e.x, e.y, true);
      const r = ANIMALS.at(-1)!.r;
      fx.ring(e.x, e.y, r, r * 2.6, '#dffcff', 0.7, 0.5);
      fx.ring(e.x, e.y, r * 0.5, r * 2, '#7fddb6', 0.55, 0.3);
      fx.bubbles(e.x, e.y, r * 1.6, 26);
      fx.say(e.x, e.y - 0.5, `+${e.points}`, '고래 둘이 퐁당!', 1.15, '#7fddb6');
      for (const o of g.pieces) this.puppet(o.id).cheer(FEEL.happyFor * 1.6);
      this.water.push(e.x, 3, -14);
      this.shake = 0.35;
    } else if (e.type === 'end') {
      this.spill = 1.5;
      this.shake = 0.16;
      this.water.push(W / 2, 4, 9);
    }
  }

  private melt(ids: [number, number], at: [number, number, number, number], kind: number, x: number, y: number, fly: boolean): void {
    for (const i of [0, 1] as const) {
      const p = this.puppets.get(ids[i]);
      this.ghosts.push({ kind, x: at[i * 2]!, y: at[i * 2 + 1]!, tx: fly ? at[i * 2]! : x, ty: fly ? -4 : y, turn: p?.turn ?? 0, age: 0, life: fly ? 1.15 : 0.1, fly });
      this.puppets.delete(ids[i]);
      this.under.delete(ids[i]);
    }
  }

  /** @param aim 놓을 자리 @param k 걸음 사이의 어디쯤 (0~1) */
  draw(g: Game, dt: number, aim: number, k: number): void {
    const { c, fx, water, sprites } = this;
    const pieces = g.pieces;
    let area = 0;
    let falling: Piece | undefined;
    for (const p of pieces) {
      area += Math.min(1, Math.max(0, (p.y + p.r) / (p.r * 2))) * p.r * p.r * 3.14;
      if (p.landed < 0) falling = p;
    }

    // 물은 동물이 늘수록 차오르고, 끝나면 넘친다
    this.spill = Math.max(0, this.spill - dt);
    const full = Math.min(H - 0.5, 2.6 + (area / W) * 0.62);
    water.update(dt, this.spill > 0 ? H + 0.1 : full, this.calm);
    if (this.spill > 0.25) {
      if (this.spill > 1.45) water.level = Math.max(water.level, H - 1);
      this.spilt += dt * (this.calm ? 30 : 95);
      for (; this.spilt > 1; this.spilt--) {
        const side = Math.random() < 0.5 ? -0.35 : W + 0.35;
        fx.splash(side, -0.25, 0.12, 0.3);
      }
    }

    // 겁
    const room = g.over ? -1 : g.room();
    if (room < FEEL.scaredAt) this.afraid = true;
    else if (room > FEEL.relaxAt) this.afraid = false;

    // 들고 있는 동물
    const before = this.hx;
    this.hx += (aim - this.hx) * Math.min(1, dt * 38);
    this.hv += ((this.hx - before) / Math.max(dt, 1e-3) - this.hv) * Math.min(1, dt * 12);
    this.bob += dt;
    if (this.heldKind !== g.held && !g.over) {
      this.heldKind = g.held;
      this.held.s = 0;
    }
    // 앞의 동물이 비켜난 뒤에 다음 방울이 부푼다
    const grown = Math.min(1, 1 - (g.wait / PHYSICS.rate - 0.02) / (RULES.wait * 0.62));
    const inflate = grown <= 0 ? 0 : 1 - (1 - grown) ** 3 * (1 - grown * 0.9);
    const hy = -RULES.dropFrom + (this.calm ? 0 : Math.sin(this.bob * 2.1) * 0.05);

    const see = falling ? { x: falling.x, y: falling.y } : { x: this.hx, y: hy };
    for (const p of pieces) {
      const u = this.puppet(p.id);
      const fall = p.landed < 0;
      const to = g.over ? { x: W / 2, y: -1.5 } : see;
      u.update(dt, { w: p.w, vx: p.vx, vy: p.vy, fall, toX: fall ? p.vx * 0.2 : to.x - p.x, toY: fall ? 3 : to.y - p.y, afraid: this.afraid, deep: Math.max(0, Math.min(1, p.y / H)) });
      // 물에 풍덩
      const wet = p.y + p.r * 0.4 > water.surface(p.x);
      const was = this.under.get(p.id);
      if (was === false && wet && p.vy > 4) {
        const power = Math.min(1, (p.vy / 45) * Math.sqrt(p.r));
        fx.splash(p.x, water.surface(p.x), power, p.r);
        fx.bubbles(p.x, p.y + p.r * 0.5, p.r, 2 + p.r * 2);
        water.push(p.x, p.r * 1.1, 5 + power * 11);
        this.plop?.(power, p);
      }
      if (was !== wet) this.under.set(p.id, wet);
    }
    if (this.puppets.size > pieces.length + 6) {
      const alive = new Set(pieces.map((p) => p.id));
      for (const id of this.puppets.keys()) if (!alive.has(id)) this.puppets.delete(id);
    }
    this.held.update(dt, { w: 0, vx: 0, vy: 0, fall: false, toX: this.hv * 0.02, toY: 2.4, afraid: false, deep: 0 });
    fx.update(dt);

    // ---- 그리기
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.view.width, this.view.height);
    this.units(c);
    const jolt = this.calm ? 0 : this.shake;
    this.shake = Math.max(0, this.shake - dt * (0.25 + this.shake * 3));
    this.box.style.transform = jolt > 0.004 ? `translate(${(Math.sin(this.bob * 71) * jolt * this.layout.unit).toFixed(1)}px,${(Math.cos(this.bob * 83) * jolt * this.layout.unit).toFixed(1)}px)` : '';

    water.back(c, this.paint);
    if (!g.over && inflate > 0.5) this.guide(g, aim, (inflate - 0.5) * 2);

    for (const back of [true, false]) {
      if (back) {
        // 귀와 지느러미가 욕조 벽 너머로 비치지 않게
        c.save();
        c.beginPath();
        c.rect(-6, -9, W + 12, 9);
        c.roundRect(-0.2, -0.01, W + 0.4, H + 0.21, [0, 0, TUB.corner + 0.2, TUB.corner + 0.2]);
        c.clip();
      }
      for (const p of pieces) {
        const u = this.puppet(p.id);
        const fall = p.landed < 0;
        const fear = u.scared && !this.calm ? Math.sin(this.bob * 47 + p.id * 2) * 0.012 : 0;
        const e = p.over > 40 ? 2.4 : 1;
        this.pose(p.px + (p.x - p.px) * k + fear * e * p.r, p.py + (p.y - p.py) * k, p.r * (1 + u.s), u);
        if (back) sprites.drawBack(c, p.kind);
        else this.head(p.kind, u, fall);
      }
      if (back) c.restore();
    }
    for (const o of this.ghosts) this.ghost(o, dt);
    this.ghosts = this.ghosts.filter((o) => o.age < o.life);

    this.units(c);
    water.front(c);
    if (!g.over && inflate > 0) this.bubble(this.hx, hy, inflate);
    this.units(c);
    fx.draw(c);
    fx.words(c, this.layout.unit * this.dpr, this.dpr);
  }

  /** 물에 들어갈 때의 소리는 밖에서 */
  plop?: (power: number, p: Piece) => void;

  private pose(x: number, y: number, r: number, u: Puppet): void {
    const { unit, x: ox, y: oy } = this.layout;
    const m = unit * this.dpr;
    const cos = Math.cos(u.turn);
    const sin = Math.sin(u.turn);
    const z = r * m;
    // 눌림(화면 쪽) × 고개(돌림)
    this.c.setTransform(
      z * ((1 + u.a) * cos + u.b * sin),
      z * (u.b * cos + (1 - u.a) * sin),
      z * (-(1 + u.a) * sin + u.b * cos),
      z * (-u.b * sin + (1 - u.a) * cos),
      x * m + ox * this.dpr,
      y * m + oy * this.dpr,
    );
  }

  private head(kind: number, u: Puppet, fall: boolean): void {
    // 눈길을 기울어진 고개에 맞춰 되돌린다
    const cos = Math.cos(u.turn);
    const sin = Math.sin(u.turn);
    this.sprites.drawHead(this.c, kind, u.face(fall), u.lx * cos + u.ly * sin, -u.lx * sin + u.ly * cos);
  }

  private ghost(o: Ghost, dt: number): void {
    o.age += dt;
    const k = Math.min(1, o.age / o.life);
    const e = o.fly ? k * k * k : k;
    const x = o.x + (o.tx - o.x) * e;
    const y = o.y + (o.ty - o.y) * e - (o.fly ? Math.sin(Math.min(1, k * 2) * Math.PI) * 0.5 : 0);
    const r = ANIMALS[o.kind]!.r * (o.fly ? 1 - k * k * 0.75 : 1 - k * 0.45);
    const u = new Puppet(() => 0.5);
    u.turn = o.turn;
    u.cheer(1);
    this.c.globalAlpha = o.fly ? Math.min(1, (1 - k) * 3) : 1 - k * 0.7;
    this.pose(x, y, r, u);
    this.sprites.drawBack(this.c, o.kind);
    this.head(o.kind, u, false);
    this.c.globalAlpha = 1;
    // 고래는 물을 뿜는다
    if (o.fly && k < 0.8) this.fx.spout(x, y - r);
  }

  /** 들고 있는 동물은 비눗방울 안에 */
  private bubble(x: number, y: number, k: number): void {
    const { c } = this;
    const kind = this.heldKind < 0 ? 0 : this.heldKind;
    const { r } = ANIMALS[kind]!;
    this.held.turn = Math.max(-0.4, Math.min(0.4, -this.hv * 0.012));
    this.pose(x, y, r * k, this.held);
    this.sprites.drawBack(c, kind);
    this.head(kind, this.held, false);
    this.units(c);
    const R = r * 1.3 * k;
    c.save();
    c.translate(x, y);
    const sway = this.calm ? 0 : Math.max(-0.12, Math.min(0.12, this.hv * 0.004)) + Math.sin(this.bob * 3) * 0.012;
    c.scale(1 + Math.abs(sway), 1 - Math.abs(sway));
    c.beginPath();
    c.arc(0, 0, R, 0, Math.PI * 2);
    c.fillStyle = 'rgba(190,240,255,0.10)';
    c.fill();
    c.lineWidth = 0.05;
    c.strokeStyle = 'rgba(214,250,255,0.75)';
    c.stroke();
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, R * 0.86, 1.12 * Math.PI, 1.38 * Math.PI);
    c.lineWidth = 0.1;
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.stroke();
    c.beginPath();
    c.arc(0, 0, R * 0.88, 0.15 * Math.PI, 0.32 * Math.PI);
    c.lineWidth = 0.055;
    c.strokeStyle = 'rgba(255,190,230,0.6)';
    c.stroke();
    c.restore();
  }

  /** 어디에 떨어지나: 작은 방울 줄과 처음 닿는 자리의 동그라미 */
  private guide(g: Game, aim: number, k: number): void {
    const { c } = this;
    const { r } = ANIMALS[g.held]!;
    const x = g.aim(aim);
    const { y } = g.landing(x);
    c.fillStyle = `rgba(255,255,255,${0.34 * k})`;
    const from = -RULES.dropFrom + r * 1.3 + 0.35;
    for (let d = from; d < y - r - 0.1; d += 0.5) {
      c.beginPath();
      c.arc(x, d, 0.055, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = `rgba(255,255,255,${0.07 * k})`;
    c.fill();
    c.lineWidth = 0.05;
    c.setLineDash([0.18, 0.2]);
    c.strokeStyle = `rgba(255,255,255,${0.42 * k})`;
    c.stroke();
    c.setLineDash([]);
  }

  /** 다음 동물, 결과의 가장 큰 동물: 작은 그림판에 한 마리 */
  portrait(el: HTMLCanvasElement, kind: number, face: 'calm' | 'happy'): void {
    const size = el.clientWidth || 44;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(size * dpr);
    const c = el.getContext('2d')!;
    c.translate(el.width / 2, el.height * 0.58);
    const z = el.width / 3.1;
    c.scale(z, z);
    const look = ART[kind]!;
    look.back(c);
    look.head(c);
    look.face(c, face);
    if (face === 'calm') {
      for (const e of look.eyes) {
        c.beginPath();
        c.arc(e.x, e.y, e.r * 0.68, 0, Math.PI * 2);
        c.fillStyle = '#241f2b';
        c.fill();
        c.beginPath();
        c.arc(e.x - e.r * 0.2, e.y - e.r * 0.24, e.r * 0.24, 0, Math.PI * 2);
        c.fillStyle = '#fff';
        c.fill();
      }
    }
  }
}
