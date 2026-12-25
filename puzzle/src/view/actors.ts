// 특수 동물의 큰 동작. 규칙이 정해 준 시간표(몇 박 뒤에 어느 칸)에 맞춰 움직인다: 맞는 순간과 보이는 순간이 어긋나지 않는다.
import { COLOR } from '../art/pictures.ts';
import { FAN } from '../art/mythic.ts';
import { BUZZ, FEEL, TICKS } from '../numbers.js';
import { H, W, xOf, yOf } from '../sim/kinds.js';
import { pathOf, type FireEvent, type Flight } from '../sim/effects.js';
import type { Fx } from './board-view.ts';
import { rnd, round } from './bits.ts';
import { back, clamp, in2, mix, out3, part, smooth } from './ease.ts';
import type { Painter } from './gl.ts';

export interface Actor {
  /** 이 박이 지나면 치운다 */
  end: number;
  step(now: number, dt: number): void;
  /** 동물들 아래에 / 위에 그리기 */
  under(g: Painter, x0: number, y0: number, cell: number, now: number): void;
  over(g: Painter, x0: number, y0: number, cell: number, now: number): void;
}
type Fire<A extends FireEvent['act']> = Extract<FireEvent, { act: A }>;
type Rgb = readonly [number, number, number];

/** 처음 t박을 넘긴 순간 한 번만 */
function cues(list: [number, () => void][]): (t: number) => void {
  const left = list.slice().sort((a, b) => a[0] - b[0]);
  return (t) => {
    while (left.length && t >= left[0]![0]) left.shift()![1]();
  };
}

export function startActor(e: FireEvent, t0: number, fx: Fx): Actor[] {
  const x = xOf(e.at) + 0.5;
  const y = yOf(e.at) + 0.5;
  if (e.pair) {
    // 둘이 하나가 되는 순간
    for (const [i, k] of e.pair.entries()) {
      fx.bits.add({ pic: 'ring', x, y, size: 0.5 + i * 0.5, end: 4.5, life: 0.36, color: COLOR[k], add: 1, a: 0.9 }, true);
      for (const a of round(9)) fx.bits.add({ pic: 'streak', x, y, vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, drag: 5, aim: true, size: rnd(0.6, 1), end: 0.3, tall: 0.7, life: 0.34, color: [1, 1, 1], fade: COLOR[k], add: 1 });
    }
    fx.bits.add({ pic: 'core', x, y, size: 2.6, end: 0.4, life: 0.24, color: [1, 1, 1], fade: COLOR[e.pair[1]], add: 1 }, true);
    fx.sound.pair();
    fx.buzz(BUZZ.pair);
    fx.shake(0.08);
  }
  switch (e.act) {
    case 'fly':
      fx.sound.dragon(!!e.pair);
      if (!e.pair) fx.buzz(BUZZ.dragon);
      return e.flights.map((f) => flight(e, f, t0, x, y, fx));
    case 'burst':
      return [burst(e, t0, x, y, fx)];
    case 'leap':
      return leap(e, t0, x, y, fx);
    case 'spirit':
      return [spirit(e, t0, x, y, fx)];
    case 'wipe':
      return [wipe(e, t0, x, y, fx)];
  }
}

// ---------- 용: 가까운 끝에서 날아들어 줄 끝까지, 긴 몸이 뒤따른다

function flight(e: Fire<'fly'>, f: Flight, t0: number, ox: number, oy: number, fx: Fx): Actor {
  const path = pathOf(f);
  const n = path.length;
  const big = f.wide === 3;
  const scale = big ? 2.35 : 1.12;
  const color: Rgb = COLOR.dragon;
  const hot: Rgb = big ? [1, 0.55, 0.18] : [0.6, 1, 0.9];
  const ash: Rgb = big ? [1, 0.12, 0.03] : [0.03, 0.42, 0.6];
  const mid = f.line + 0.5;
  /** 줄을 따라 u칸째의 자리. side = 옆으로 */
  const spot = (u: number, side = 0) => {
    const along = f.back ? n - 1 - u + 0.5 : u + 0.5;
    return f.dir === 'h' ? { x: along, y: mid + side } : { x: mid + side, y: along };
  };
  const sway = (u: number) => Math.sin(u * 1.35 + 0.6) * (big ? 0.3 : 0.2);
  const heading = f.dir === 'h' ? (f.back ? Math.PI : 0) : f.back ? -Math.PI / 2 : Math.PI / 2;
  const flip = f.dir === 'h' && f.back ? -1 : 1;
  const joints = 11;
  const gap = 0.36 * scale;
  const u = (now: number) => (now - t0 - e.lead) / e.step;
  let passed = 0;
  const entry = spot(-1);
  const cue = cues([
    [e.lead - 1, () => fx.shake(big ? FEEL.shakeBig : FEEL.shakeDragon)],
    [e.lead + n * e.step, () => fx.shake((big ? FEEL.shakeBig : FEEL.shakeDragon) * 0.8)],
  ]);
  return {
    end: t0 + e.lead + (n + joints * gap + 2) * e.step,
    step(now) {
      cue(now - t0);
      const h = u(now);
      // 지나간 칸마다 불길과 밀어내기
      while (passed < n && h >= passed - 0.3) {
        for (const c of path[passed]!) {
          for (let i = 0; i < 3; i++) {
            fx.bits.add({ pic: 'flame', x: xOf(c) + rnd(0, 1), y: yOf(c) + rnd(0.2, 1), vx: rnd(-0.5, 0.5), vy: rnd(-2.2, -0.6), size: rnd(0.6, 1.1), end: 0.3, tall: 1.3, life: rnd(0.32, 0.62), color: hot, fade: ash, add: 0.95 });
          }
        }
        const p = spot(passed);
        fx.shove(p.x, p.y, f.wide / 2 + 1.6, big ? 0.55 : 0.3);
        passed++;
      }
      if (h > -2 && h < n + 1) {
        const p = spot(h - 0.4, sway(h - 0.4));
        for (let i = 0; i < 2; i++) fx.bits.add({ pic: 'dot', x: p.x + rnd(-0.3, 0.3) * scale, y: p.y + rnd(-0.3, 0.3) * scale, vx: rnd(-2.5, 2.5), vy: rnd(-3, 2), drag: 2, size: rnd(0.07, 0.17) * (big ? 1.4 : 1), end: 0.2, life: rnd(0.3, 0.6), color: [1, 1, 0.9], fade: hot, add: 1 });
      }
    },
    under(g, x0, y0, cell, now) {
      // 줄 전체가 달아오른다
      const t = now - t0;
      const h = u(now);
      const cool = 1 - part(t, e.lead + n * e.step, e.lead + n * e.step + 14);
      const warn = out3(part(t, 0, e.lead)) * 0.3;
      const [a, b] = [-0.5, clamp(h, -0.5, n - 0.5)];
      const strip = (from: number, to: number, wide: number, alpha: number, c: Rgb) => {
        const m = spot((from + to) / 2);
        const long = (to - from) * cell;
        if (long > 0) g.put('band', x0 + m.x * cell, y0 + m.y * cell, long, wide * cell, f.dir === 'h' ? 0 : Math.PI / 2, { r: c[0], g: c[1], b: c[2], a: alpha, add: 1 });
      };
      if (t < e.lead + 6) strip(-0.5, n - 0.5, f.wide * 1.02, warn * (1 - part(t, e.lead, e.lead + 6)), color);
      strip(a, b, f.wide * 1.25, 0.6 * cool, ash);
      strip(a, b, f.wide * 0.7, 0.75 * cool, hot);
    },
    over(g, x0, y0, cell, now) {
      const t = now - t0;
      // 제자리에서 튀어 올라 빛줄기가 되어 끝으로
      if (t < e.lead) {
        const k = in2(t / e.lead);
        const [px, py] = [mix(ox, entry.x, k), mix(oy, entry.y, k)];
        const s = cell * mix(1.5, 0.9, k) * (big ? 1.5 : 1);
        g.put('glow', x0 + px * cell, y0 + py * cell, s * 2, s * 2, 0, { r: color[0], g: color[1], b: color[2], add: 1 });
        const a = Math.atan2(entry.y - oy, entry.x - ox);
        g.put('streak', x0 + px * cell, y0 + py * cell, s * (1.2 + 2 * k), s, a, { add: 1, a: 0.9 });
      }
      const h = u(now);
      if (h < -3) return;
      const edge = (v: number) => clamp(1 - (Math.max(-v, v - (n - 1)) - 0.6) / 1.6);
      const flap = 1 + Math.sin(now * 0.5) * 0.04;
      for (let i = joints; i >= 1; i--) {
        const v = h - 0.25 * scale - i * gap;
        if (v < -3 || v > n + 2) continue;
        const p = spot(v, sway(v) * flip);
        const q = spot(v + 0.1, sway(v + 0.1) * flip);
        const taper = i > joints - 6 ? mix(0.45, 1, (joints - i) / 6) : 1;
        const s = cell * 0.98 * scale * taper;
        g.put(i === joints ? 'dragonTail' : 'dragonBody', x0 + p.x * cell, y0 + p.y * cell, s * (i === joints ? 1.7 : 1), s * flip * (i === joints ? 1.5 : 1), Math.atan2(q.y - p.y, q.x - p.x), { a: edge(v), flash: big ? 0.1 : 0 });
      }
      const p = spot(h, sway(h) * flip);
      const a = edge(h);
      const s = cell * 1.62 * scale;
      g.put('glow', x0 + p.x * cell, y0 + p.y * cell, s * 1.7, s * 1.7, 0, { r: hot[0], g: hot[1], b: hot[2], a: 0.8 * a, add: 1 });
      const q = spot(h + 0.1, sway(h + 0.1) * flip);
      g.put('dragonHead', x0 + p.x * cell, y0 + p.y * cell, s * flap, s * flip * flap, mix(heading, Math.atan2(q.y - p.y, q.x - p.x) + (heading === Math.PI && q.y < p.y ? Math.PI * 2 : 0), 0.5), { a });
    },
  };
}

// ---------- 불사조: 웅크렸다가 날개를 활짝 펴며 터진다

/** 날개를 편 불사조. open = 0 접음 ~ 1 활짝 */
function bird(g: Painter, px: number, py: number, s: number, open: number, a: number, add: number, flash: number): void {
  for (const side of [-1, 1]) {
    // 날개 그림의 어깨는 (40,130): 거기를 축으로 돌린다
    const turn = side * mix(1.05, -0.32, open);
    const w = s * mix(0.75, 1.18, open);
    const [dx, dy] = [((100 - 40) / 200) * w * side, ((100 - 130) / 200) * w];
    const cx = px + side * s * 0.13 + dx * Math.cos(turn) - dy * Math.sin(turn);
    const cy = py - s * 0.02 + dx * Math.sin(turn) + dy * Math.cos(turn);
    g.put('phoenixWing', cx, cy, w * side, w, turn, { a, add, flash });
  }
  g.put('phoenixBody', px, py + s * 0.05, s, s, 0, { a, add, flash });
}

function burst(e: Fire<'burst'>, t0: number, x: number, y: number, fx: Fx): Actor {
  const two = !!e.pair;
  // 여러 마리가 겹쳐 터지면 눈부시지 않게 조금씩 덜어 낸다
  const crowd = fx.crowd(t0 + e.lead);
  const soft = crowd > 1 ? 1 / Math.sqrt(crowd) : 1;
  const light = (fx.calm ? 0.35 : 0.8) * soft;
  const reach = Math.sqrt(e.r2) + 0.6;
  const fire: Rgb = [1, 0.72, 0.24];
  const ember: Rgb = [1, 0.14, 0.03];
  fx.sound.phoenixUp(e.lead / TICKS);
  const boom = () => {
    fx.sound.boom(two);
    if (!two) fx.buzz(BUZZ.phoenix);
    fx.shake(two ? FEEL.shakeBig : FEEL.shakePhoenix);
    fx.shove(x, y, reach + 3, two ? 1.5 : 1.05);
    fx.bits.add({ pic: 'core', x, y, size: reach * (crowd > 2 ? 1 : 1.7), end: 1.25, life: 0.2, color: [1, 1, 0.92], fade: fire, add: 1, a: light }, true);
    // 큰 빛은 화면을 넓게 칠해 전화가 버거워한다: 앞의 두 마리까지만
    if (crowd <= 2) fx.bits.add({ pic: 'glow', x, y, size: reach * 3.4, end: 1.15, life: 0.5, color: fire, fade: ember, add: 1, a: light }, true);
    for (const [w, k] of [[0, 1], [0.05, 0.72]] as const) fx.bits.add({ pic: 'ring', x, y, size: reach * 0.5 * k, end: 4.7, life: 0.42, wait: w, color: [1, 0.95, 0.7], fade: ember, add: 1 }, true);
    // 불꽃 깃털이 꽃처럼
    const n = Math.round((two ? 40 : 24) * soft);
    for (const a of round(n, 0.3)) {
      const v = rnd(0.55, 1) * reach * 6;
      fx.bits.add({ pic: 'flame', x: x + Math.cos(a) * 0.3, y: y + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 5.2, turn: a + Math.PI / 2, size: rnd(0.8, 1.6) * (two ? 1.25 : crowd > 2 ? 0.75 : 1), end: 0.3, tall: 1.5, life: rnd(0.34, 0.66), color: fire, fade: ember, add: 0.95 });
    }
    for (const a of round(Math.round((two ? 26 : 15) * soft))) {
      const v = rnd(0.6, 1.1) * reach * 3.6;
      fx.bits.add({ pic: 'feather', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, drag: 2.6, pull: 3.2, turn: rnd(0, 6), spin: rnd(-6, 6), size: rnd(0.24, 0.44), end: 0.7, tall: 1.2, life: rnd(0.7, 1.2), color: rnd(0, 1) > 0.5 ? [1, 0.82, 0.3] : [1, 0.42, 0.16], fade: [0.9, 0.14, 0.05] });
    }
    for (const a of round(crowd > 2 ? 3 : 9)) fx.bits.add({ pic: 'puff', x: x + Math.cos(a) * reach * 0.5, y: y + Math.sin(a) * reach * 0.5, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4 - 0.7, drag: 1.5, size: rnd(1, 1.7), end: 1.5, life: rnd(0.6, 0.95), wait: 0.1, color: [0.34, 0.12, 0.09], fade: [0.09, 0.07, 0.08], a: 0.5, bloom: 0.2 });
  };
  const cue = cues([[e.lead, boom]]);
  return {
    end: t0 + e.lead + 34,
    step(now, dt) {
      const t = now - t0;
      cue(t);
      // 불씨가 빨려 든다
      if (t < e.lead - 3 && Math.random() < dt * 60 * 0.9) {
        const a = rnd(0, 6.283);
        const d = rnd(1.2, two ? 3 : 2);
        const life = 0.2;
        fx.bits.add({ pic: 'streak', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: (-Math.cos(a) * d) / life, vy: (-Math.sin(a) * d) / life, aim: true, size: rnd(0.4, 0.8), end: 0.4, tall: 0.6, life, color: fire, fade: ember, add: 1, bloom: 0.3 });
      }
    },
    under(g, x0, y0, cell, now) {
      const t = now - t0;
      const k = t < e.lead ? in2(t / e.lead) : 1 - part(t, e.lead, e.lead + 24);
      const s = cell * reach * (crowd > 2 ? 1.3 : 2.3) * (0.6 + 0.4 * k);
      g.put('glow', x0 + x * cell, y0 + y * cell, s, s, 0, { r: 1, g: 0.35, b: 0.08, a: 0.85 * k, add: 1 });
    },
    over(g, x0, y0, cell, now) {
      const t = now - t0;
      const [px, py] = [x0 + x * cell, y0 + y * cell];
      if (t < e.lead) {
        // 웅크림: 눌리면서 달아오른다
        const u = t / e.lead;
        const s = cell * (two ? mix(1.4, 2.3, smooth(u)) : mix(1.2, 1.7, smooth(u)));
        const j = fx.calm ? 0 : Math.sin(t * 2.4) * 0.03 * u * cell;
        g.put('glow', px, py, s * 2.4, s * 2.4, 0, { r: 1, g: 0.6, b: 0.2, a: u, add: 1 });
        bird(g, px + j, py + s * 0.04 * u, s, mix(0.45, -0.1, smooth(u)), 1, 0, 0.75 * in2(u));
      } else {
        const u = part(t, e.lead, e.lead + 26);
        const s = cell * (two ? 4.6 : crowd > 2 ? 2.3 : 3.1) * mix(0.62, 1.12, out3(clamp(u * 1.7)));
        const a = (1 - in2(u)) * soft;
        bird(g, px, py - cell * 0.75 * out3(u), s, back(clamp(u * 3.2), 1.4), a, mix(0.25, 1, u), 0.6 * (1 - clamp(u * 4)));
      }
    },
  };
}

// ---------- 백호: 높이 뛰어올라 덮치고, 발톱 세 줄

function leap(e: Fire<'leap'>, t0: number, x: number, y: number, fx: Fx): Actor[] {
  const ice: Rgb = [0.55, 0.85, 1];
  if (!e.to.length) {
    for (const a of round(6)) fx.bits.add({ pic: 'puff', x, y, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, drag: 3, size: 0.6, end: 1.4, life: 0.4, color: ice, a: 0.6 }, true);
    return [];
  }
  return e.to.map((to, i) => {
    /** 여럿이면 부채처럼 갈라져 뛴다 */
    const fan = e.to.length > 1 ? (i - (e.to.length - 1) / 2) * 1.15 : 0;
    let goal = fx.where(to.id, to.at);
    const land = () => {
      fx.sound.claw(goal.x / W);
      if (!e.pair) fx.buzz(BUZZ.tiger);
      fx.shake(FEEL.shakeTiger);
      fx.shove(goal.x, goal.y, 2.4, 0.75);
      fx.bits.add({ pic: 'ring', x: goal.x, y: goal.y, size: 0.6, end: 4, life: 0.3, color: ice, add: 1 }, true);
      for (const a of round(8)) fx.bits.add({ pic: 'streak', x: goal.x, y: goal.y, vx: Math.cos(a) * 9, vy: Math.sin(a) * 9, drag: 6, aim: true, size: rnd(0.45, 0.85), end: 0.3, tall: 0.6, life: 0.28, color: [1, 1, 1], fade: ice, add: 1 });
    };
    const cue = cues([
      [to.start, () => {
        fx.sound.leap();
        for (const a of round(6)) fx.bits.add({ pic: 'puff', x: x + Math.cos(a) * 0.25, y: y + 0.3, vx: Math.cos(a) * 2.4, vy: -Math.abs(Math.sin(a)) * 0.8, drag: 4, size: 0.42, end: 1.7, life: 0.36, color: [0.8, 0.92, 1], a: 0.65 });
        fx.shove(x, y, 1.6, 0.3);
      }],
      [to.start + 9, () => fx.mark(to.id, t0 + to.start + 9, 'tiger')],
      [to.t, land],
    ]);
    const place = (t: number) => {
      const u = clamp((t - to.start - 4) / (to.t - to.start - 4));
      const far = Math.hypot(goal.x - x, goal.y - y);
      const k = mix(u, in2(u), 0.45);
      const high = Math.sin(Math.PI * Math.pow(u, 0.82)) * (1 + far * 0.2);
      return { u, x: mix(x, goal.x, k) + Math.sin(Math.PI * u) * fan, y: mix(y, goal.y, k), high };
    };
    return {
      end: t0 + to.t + 18,
      step(now, dt) {
        const t = now - t0;
        if (t < to.t) goal = fx.where(to.id, to.at);
        cue(t);
        if (t > to.start + 4 && t < to.t && Math.random() < dt * 60 * 0.8) {
          const p = place(t);
          fx.bits.add({ pic: 'puff', x: p.x + rnd(-0.25, 0.25), y: p.y - p.high + rnd(-0.1, 0.3), size: rnd(0.3, 0.6), end: 0.4, life: 0.32, color: ice, fade: [0.25, 0.5, 1], add: 0.8, a: 0.55 });
        }
      },
      under(g, x0, y0, cell, now) {
        const t = now - t0;
        if (t < to.start || t > to.t) return;
        const p = place(t);
        const s = cell * (1.5 - p.high * 0.18);
        g.put('glow', x0 + p.x * cell, y0 + (p.y + 0.3) * cell, s, s * 0.6, 0, { r: 0, g: 0, b: 0, a: 0.8 });
      },
      over(g, x0, y0, cell, now) {
        const t = now - t0;
        if (t < to.start) return;
        const at = (cx: number, cy: number) => [x0 + cx * cell, y0 + cy * cell] as const;
        if (t < to.t + 5) {
          const p = place(t);
          const crouch = part(t, to.start, to.start + 4);
          const after = part(t, to.t, to.t + 5);
          const sq = t < to.start + 4 ? Math.sin(crouch * Math.PI) * 0.28 : after * 0.3;
          const s = cell * 1.25 * (1 + p.high * 0.42) * (1 + after * 0.15);
          const tilt = clamp((goal.x - x) * 0.09, -0.4, 0.4) * Math.sin(p.u * Math.PI);
          const [px, py] = at(p.x, p.y - p.high);
          const a = 1 - in2(after);
          g.put('glow', px, py, s * 1.8, s * 1.8, 0, { r: ice[0], g: ice[1], b: ice[2], a: 0.6 * a, add: 1 });
          g.put('tiger', px, py, s * (1 + sq * 0.5), s * (1 - sq), tilt, { a });
          // 두 앞발: 오를 때는 벌리고 덮칠 때 내리친다
          const swipe = in2(part(p.u, 0.62, 1));
          for (const side of [-1, 1]) {
            const lift = mix(-0.1, 0.36, swipe) - p.high * 0.05;
            g.put('paw', px + side * s * mix(0.4, 0.27, swipe), py + s * lift, s * 0.36, s * 0.36, side * mix(0.7, 0.12, swipe), { a });
          }
          if (e.carry) g.put(e.carry, px, py - s * 0.52, s * 0.72, s * 0.72, e.carry === 'dragon' && e.d === 'v' ? -Math.PI / 2 : 0, { a });
        }
        // 발톱 자국: 위에서 아래로 긋는다
        const c = t - to.t;
        if (c >= -1 && c < 13) {
          for (let i = -1; i <= 1; i++) {
            const u = part(c, -1 + (i + 1) * 0.8, 4 + (i + 1) * 0.8);
            if (u <= 0) continue;
            const a = 1 - part(c, 6, 13);
            const long = cell * 2.1;
            const [px, py] = at(goal.x + i * 0.36 + (1 - u) * 0.28, goal.y - (1 - u) * 0.75 + Math.abs(i) * 0.06);
            g.put('claw', px, py, cell * 1.5, long * u, 0.12, { r: 0.35, g: 0.75, b: 1, a: a * 0.9, add: 1 });
            g.put('claw', px, py, cell * 0.95, long * u * 0.94, 0.12, { a, flash: 1 });
          }
        }
      },
    };
  });
}

// ---------- 구미호: 그 동물의 모습으로 변해 여우불을 하나씩 붙이고, 한꺼번에 데려간다

const TAILS = ['foxTail0', 'foxTail1', 'foxTail2', 'foxTail3', 'foxTail4'] as const;

/** 부채처럼 편 아홉 꼬리 */
function tails(g: Painter, px: number, py: number, s: number, open: number, sway: number, a: number, flash: number, add = 0): void {
  for (const i of [0, 8, 1, 7, 2, 6, 3, 5, 4]) {
    const turn = FAN[i]! * open + Math.sin(sway + i * 0.9) * 0.07;
    // 꼬리의 뿌리는 (100,190)
    const long = s * 1.05;
    const r = long * 0.45;
    g.put(TAILS[(i * 2) % 5]!, px + Math.sin(turn) * r, py + s * 0.12 - Math.cos(turn) * r, s * 0.62, long, turn, { a, flash, add });
  }
}

function spirit(e: Fire<'spirit'>, t0: number, x: number, y: number, fx: Fx): Actor {
  const violet = COLOR.fox;
  const mine: Rgb = e.turn ? COLOR[e.turn] : COLOR[e.animal];
  const change = e.start - 7;
  fx.dim(0.85, t0 + e.end);
  fx.sound.foxUp();
  if (!e.pair) fx.buzz(BUZZ.fox);
  const cue = cues([
    [change, () => {
      fx.sound.morph();
      fx.bits.add({ pic: 'core', x, y, size: 3, end: 0.5, life: 0.26, color: [1, 1, 1], fade: mine, add: 1 }, true);
      fx.bits.add({ pic: 'ring', x, y, size: 0.8, end: 4.5, life: 0.4, color: mine, add: 1 }, true);
      for (const a of round(12)) fx.bits.add({ pic: 'puff', x, y, vx: Math.cos(a) * 4, vy: Math.sin(a) * 4, drag: 4, size: 0.6, end: 1.4, life: 0.45, color: [1, 1, 1], fade: mine, a: 0.7 });
    }],
    ...e.marks.map((m, i): [number, () => void] => [m.t, () => {
      const p = fx.where(m.id, m.at);
      fx.mark(m.id, t0 + m.t, 'fox');
      fx.sound.orb(i);
      fx.bits.add({ pic: 'ring', x: p.x, y: p.y, size: 0.5, end: 3.2, life: 0.24, color: mine, add: 1 }, true);
      for (const a of round(4)) fx.bits.add({ pic: 'spark', x: p.x, y: p.y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, drag: 4, size: 0.3, end: 0.1, life: 0.3, color: [1, 1, 1], fade: mine, add: 1 });
    }]),
    [e.end, () => {
      if (!e.turn) {
        fx.sound.foxBurst(e.marks.length);
        fx.shake(FEEL.shakePhoenix * 0.8);
      }
      fx.bits.add({ pic: 'core', x, y, size: 2.6, end: 0.3, life: 0.3, color: [1, 1, 1], fade: violet, add: 1 }, true);
      for (const a of round(14)) fx.bits.add({ pic: 'spark', x, y, vx: Math.cos(a) * 6, vy: Math.sin(a) * 6, drag: 4, size: 0.45, end: 0.1, life: 0.5, spin: 3, color: [1, 1, 1], fade: mine, add: 1 });
      fx.shove(x, y, 2.2, 0.5);
    }],
  ]);
  /** 여우불의 길: 옆으로 휘어 난다 */
  const orb = (i: number, now: number) => {
    const m = e.marks[i]!;
    const u = (now - t0 - (m.t - e.flight)) / e.flight;
    if (u < 0 || u > 1) return null;
    const to = fx.where(m.id, m.at);
    const [dx, dy] = [to.x - x, to.y - y];
    const k = mix(u, in2(u), 0.6);
    const bow = Math.sin(Math.PI * u) * (i % 2 ? 0.34 : -0.34);
    return { x: x + dx * k - dy * bow, y: y + dy * k + dx * bow - Math.sin(Math.PI * u) * 0.35, u };
  };
  return {
    end: t0 + e.end + 6,
    step(now) {
      cue(now - t0);
      for (let i = 0; i < e.marks.length; i++) {
        const p = orb(i, now);
        if (p) fx.bits.add({ pic: 'glow', x: p.x, y: p.y, size: rnd(0.7, 0.95), end: 0.2, life: 0.26, color: mine, fade: violet, add: 1, a: 0.8 });
      }
    },
    under(g, x0, y0, cell, now) {
      const t = now - t0;
      const k = smooth(part(t, 0, 10)) * (1 - part(t, e.end, e.end + 6));
      const s = cell * 5 * k;
      g.put('glow', x0 + x * cell, y0 + y * cell, s, s, 0, { r: violet[0], g: violet[1], b: violet[2], a: 0.8 * k, add: 1 });
    },
    over(g, x0, y0, cell, now) {
      const t = now - t0;
      const [px, py0] = [x0 + x * cell, y0 + y * cell];
      const up = smooth(part(t, 0, e.start));
      const gone = part(t, e.end, e.end + 6);
      const s = cell * mix(1.25, 2.1, back(up, 1.6)) * (1 + 0.04 * Math.sin(t * 0.25)) * (1 - gone);
      const py = py0 - cell * 0.12 * up;
      const near = Math.max(0, 1 - Math.abs(t - change) / 4);
      if (s > 0) {
        tails(g, px, py, s, mix(0.55, 1.12, out3(part(t, 0, change))), t * 0.16, 1, near);
        if (t < change) g.put('foxFace', px, py + s * 0.12, s * 0.68, s * 0.68, 0, { flash: near });
        else {
          const pop = back(part(t, change, change + 9), 3);
          g.put(e.animal, px, py + s * 0.1, s * 0.66 * mix(0.5, 1, pop), s * 0.66 * mix(0.5, 1, pop), 0, { flash: near });
          if (e.turn) g.put(e.turn, px, py - s * 0.42, s * 0.5 * pop, s * 0.5 * pop, 0, {});
        }
      }
      for (let i = 0; i < e.marks.length; i++) {
        const p = orb(i, now);
        if (!p) continue;
        const r = cell * 0.62;
        g.put('glow', x0 + p.x * cell, y0 + p.y * cell, r * 2, r * 2, 0, { r: mine[0], g: mine[1], b: mine[2], add: 1 });
        g.put('core', x0 + p.x * cell, y0 + p.y * cell, r * 0.7, r * 0.7, 0, { add: 1 });
      }
    },
  };
}

// ---------- 구미호 둘: 온 판이 어두워지고, 꼬리가 소용돌이치다 판을 쓸어 버린다

function wipe(e: Fire<'wipe'>, t0: number, x: number, y: number, fx: Fx): Actor {
  const violet = COLOR.fox;
  fx.dim(1, t0 + e.lead + 20);
  fx.sound.wipeUp(e.lead / TICKS);
  const far = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
  const cue = cues([
    [e.lead, () => {
      fx.sound.wipe();
      fx.shake(FEEL.shakeBig);
      fx.bits.add({ pic: 'core', x, y, size: 6, end: 1.4, life: 0.3, color: [1, 1, 1], fade: violet, add: 1, a: fx.calm ? 0.3 : 0.75 }, true);
      for (const a of round(36)) {
        const v = rnd(8, 20);
        fx.bits.add({ pic: 'streak', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.6, aim: true, size: rnd(0.9, 1.9), end: 0.4, tall: 0.5, life: rnd(0.4, 0.7), color: [1, 1, 1], fade: Object.values(COLOR)[Math.floor(rnd(0, 5))], add: 1 });
      }
    }],
    [e.lead + 12, () => fx.shake(FEEL.shakeBig * 0.7)],
  ]);
  return {
    end: t0 + e.lead + far * e.spread + 24,
    step(now, dt) {
      const t = now - t0;
      cue(t);
      if (t < e.lead - 4 && Math.random() < dt * 60) {
        const a = rnd(0, 6.283);
        const d = rnd(2, 4.5);
        const life = 0.3;
        fx.bits.add({ pic: 'streak', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: (-Math.cos(a) * d) / life, vy: (-Math.sin(a) * d) / life, aim: true, size: rnd(0.5, 1.1), end: 0.4, tall: 0.5, life, color: Object.values(COLOR)[Math.floor(rnd(0, 5))], add: 1, bloom: 0.3 });
      }
    },
    under(g, x0, y0, cell, now) {
      const t = now - t0;
      const k = smooth(part(t, 0, e.lead)) * (1 - part(t, e.lead, e.lead + 20));
      g.put('glow', x0 + x * cell, y0 + y * cell, cell * 9 * k, cell * 9 * k, t * 0.05, { r: 0.6, g: 0.4, b: 1, a: k, add: 1 });
    },
    over(g, x0, y0, cell, now) {
      const t = now - t0;
      const [px, py] = [x0 + x * cell, y0 + y * cell];
      const u = part(t, 0, e.lead);
      const out = part(t, e.lead, e.lead + 14);
      const s = cell * mix(1.3, 3.1, smooth(u)) * (1 + out * 1.6);
      if (out < 1) {
        // 두 마리의 꼬리가 온 둘레로 소용돌이친다
        const spin = in2(u) * 5;
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2 * mix(0.6, 1, u) + spin;
          const r = s * 0.42;
          g.put(TAILS[i % 5]!, px + Math.sin(a) * r, py - Math.cos(a) * r, s * 0.46, s * 0.86, a + 0.35 * u, { a: 1 - out, flash: in2(u) * 0.7, add: out });
        }
        g.put('foxFace', px, py, s * 0.62, s * 0.62, 0, { a: 1 - out, flash: in2(part(u, 0.6, 1)), add: out });
      }
      // 번져 나가는 고리: 칸이 맞는 때와 같은 빠르기
      const r = (t - e.lead) / e.spread;
      if (r > 0 && r < far + 3) {
        const d = (r + 0.4) * 2.2 * cell;
        const a = 1 - part(r, far - 1, far + 3);
        g.put('ring', px, py, d, d, 0, { r: violet[0], g: violet[1], b: violet[2], a, add: 1 });
        g.put('ring', px, py, d * 0.86, d * 0.86, 0, { r: 1, g: 0.6, b: 0.8, a: a * 0.6, add: 1 });
      }
    },
  };
}

