// 놀이의 규칙: 풍선이 내 바닥에 떨어지면 상대가 1점, 세 번 안에 넘기고, 7점을 먼저 내면 이긴다.
// 상태는 그대로 주고받을 수 있는 순수한 데이터다. 친 것은 언제나 작은 Hit 하나로 적힌다: 다음 단계에서 친구에게는 이것만 보내면 된다.
import { launch, passes, place, speed, timeFor } from './air.js';
import { BALL, NET, RULES, SERVE, SHOT } from './numbers.js';
import { aim, brush, canSmash } from './shot.js';

/** @typedef {0 | 1} Side */
/** @typedef {import('./air.js').Vec} Vec */
/** @typedef {import('./air.js').Leg} Leg */
/** @typedef {import('./shot.js').Touch} Touch */
/**
 * 친 것 하나. 누가, 언제, 어디서, 어떻게 쳐서 (lx, lz)에 time초 뒤에 떨어지는지. 'drop' = 치지 않고 손에서 놓침 (번수로 안 센다)
 * @typedef {{ by: Side, t: number, kind: import('./shot.js').Kind | 'drop', power: number, x: number, y: number, z: number, lx: number, lz: number, time: number }} Hit
 */
/**
 * 날고 있는 풍선. start = 날기 시작한 때, pace = 시간이 흐르는 빠르기
 * @typedef {{ leg: Leg, start: number, pace: number, kind: Hit['kind'] | 'serve' | 'graze', by: Side, crossed: boolean, graze: ReturnType<typeof brush>, hover: number }} Flight
 */
/**
 * @typedef {object} Match
 * @property {[number, number]} score
 * @property {Side} first 첫 풍선을 친 사람
 * @property {Side | null} winner
 * @property {'rally' | 'point' | 'over'} phase
 * @property {number} t 놀이의 시계 (초)
 * @property {Side} turn 지금 칠 사람
 * @property {number} touches 그 사람이 벌써 친 번수
 * @property {number} crossings 이 랠리에서 넘어간 번수
 * @property {number} last 마지막으로 친 때
 * @property {number} until 새 풍선이 나올 때
 * @property {boolean} wait 참이면 새 풍선을 내지 않고 기다린다
 * @property {number} flights 풍선의 길이 바뀔 때마다 하나씩
 * @property {Flight} flight
 * @property {{ by: Side, since: number, x: number, y: number, z: number } | null} held 손에 눌렸거나 얹힌 풍선
 */
/**
 * @typedef {{ type: 'serve', side: Side } | { type: 'hit', hit: Hit, pace: number } | { type: 'graze', x: number, y: number, z: number }
 *   | { type: 'cross', to: Side } | { type: 'land', side: Side, x: number, z: number, speed: number } | { type: 'over', winner: Side }} Event
 */
/** @typedef {(e: Event) => void} Emit */

const { min } = Math;
const other = (/** @type {Side} */ s) => /** @type {Side} */ (1 - s);
/** 그 편의 눈으로 본 방향: 0번은 그대로, 1번은 반 바퀴 */
export const sign = (/** @type {Side} */ s) => (s === 0 ? 1 : -1);
const quiet = () => {};
const v = { x: 0, y: 0, z: 0 };

/** 랠리 빠르기 @param {number} crossings */
export const paceOf = (crossings) => min(RULES.most, RULES.faster ** crossings);

/** @param {Side} [first] @returns {Match} */
export function createMatch(first = 0) {
  /** @type {Match} */
  const m = { score: [0, 0], first, winner: null, phase: 'rally', t: 0, turn: first, touches: 0, crossings: 0, last: -9, until: 0, wait: false, flights: 0, flight: /** @type {any} */ (null), held: null };
  serve(m, first, quiet);
  return m;
}

/** @param {Match} m @param {Side} side @param {Emit} emit */
function serve(m, side, emit) {
  const s = sign(side);
  const from = { x: SERVE.x * s, y: SERVE.y, z: SERVE.z * s };
  m.phase = 'rally';
  m.turn = side;
  m.touches = m.crossings = 0;
  m.held = null;
  fly(m, launch(from, from.x, BALL.r, from.z, SERVE.time), 'serve', side, m.t, SERVE.pace);
  // 한 판의 첫 풍선은 칠 때까지 떠서 기다린다
  if (m.score[0] + m.score[1] === 0) m.flight.hover = SERVE.hover;
  emit({ type: 'serve', side });
}

/** @param {Match} m @param {Leg} leg @param {Flight['kind']} kind @param {Side} by @param {number} start @param {number} pace */
function fly(m, leg, kind, by, start, pace) {
  const over = kind === 'over' || kind === 'smash';
  m.flights++;
  m.flight = { leg, start, pace, kind, by, crossed: false, graze: over ? brush(leg) : null, hover: 0 };
}

/** 때 t의 풍선 자리 @template {Vec} T @param {Match} m @param {number} t @param {T} out @returns {T} */
export function ballAt(m, t, out) {
  if (m.held) {
    out.x = m.held.x;
    out.y = m.held.y;
    out.z = m.held.z;
    return out;
  }
  const { leg, start, pace, hover } = m.flight;
  const s = (t - start) * pace;
  place(leg, s < 0 ? 0 : s > leg.time && !hover ? leg.time : s, out);
  if (hover && out.y < hover + 0.08) out.y = hover + 0.08 * Math.exp((out.y - hover - 0.08) / 0.08);
  return out;
}

/** 때 t의 풍선 빠르기 (방의 시간으로) @template {Vec} T @param {Match} m @param {number} t @param {T} out @returns {T} */
export function speedAt(m, t, out) {
  const { leg, start, pace } = m.flight;
  speed(leg, min(leg.time, Math.max(0, (t - start) * pace)), out);
  const k = m.held || m.phase !== 'rally' ? 0 : pace;
  out.x *= k;
  out.y *= k;
  out.z *= k;
  return out;
}

/** 떨어질 곳과 때. 떠서 기다리는 풍선이면 때가 아주 멀다 @param {Match} m */
export function landing(m) {
  const { leg, start, pace, hover, graze } = m.flight;
  const l = graze ? graze.next : leg;
  const s = (graze ? graze.at : 0) + l.time;
  place(l, l.time, LAND);
  LAND.t = hover ? Infinity : start + s / pace;
  return LAND;
}
const LAND = { x: 0, y: 0, z: 0, t: 0 };

/** 지금 칠 수 있는지: 내 차례이고, 풍선이 내 쪽에 있고, 방금 친 것이 아니다 @param {Match} m @param {Side} side */
export function canHit(m, side) {
  if (m.phase !== 'rally' || m.turn !== side || m.t - m.last < RULES.gap) return false;
  if (m.held) return m.held.by === side;
  return ballAt(m, m.t, v).z * sign(side) > 0;
}

/** 지금 내리칠 수 있는지 (풍선이 빛난다) @param {Match} m */
export function ready(m) {
  if (m.phase !== 'rally' || m.touches === 0) return false;
  ballAt(m, m.t, v);
  v.z *= sign(m.turn);
  return canSmash(v, m.touches);
}

/** 손이 풍선에 닿아 멈칫하게 한다 @param {Match} m @param {Side} side */
export function hold(m, side) {
  if (m.held || !canHit(m, side)) return false;
  ballAt(m, m.t, v);
  m.held = { by: side, since: m.t, x: v.x, y: v.y, z: v.z };
  return true;
}

/** 손에 얹힌 풍선을 옮긴다 @param {Match} m @param {number} x @param {number} y @param {number} z */
export function carry(m, x, y, z) {
  const h = m.held;
  if (!h) return;
  h.x = x;
  h.y = Math.max(BALL.r, y);
  // 얹은 채로 그물을 넘어가거나 그물에 파묻히지는 못한다
  h.z = sign(h.by) * Math.max(h.y < NET.h + BALL.r ? BALL.r : 0.02, z * sign(h.by));
}

/** 치지 않고 손에서 놓쳤다: 그 자리에서 떨어진다 @param {Match} m @param {Emit} [emit] */
export function letGo(m, emit = quiet) {
  const h = m.held;
  if (!h) return;
  const { side, near, far } = SHOT;
  const lx = Math.max(-side, min(side, h.x));
  const lz = sign(h.by) * Math.max(near, min(far, h.z * sign(h.by)));
  play(m, { by: h.by, t: m.t, kind: 'drop', power: 0, x: h.x, y: h.y, z: h.z, lx, lz, time: timeFor(h.y, h.y + 0.002, BALL.r) }, emit);
}

/** 손짓으로 친다. 칠 수 없으면 null @param {Match} m @param {Side} side @param {Touch} touch @param {Emit} [emit] @returns {Hit | null} */
export function strike(m, side, touch, emit = quiet) {
  if (!canHit(m, side)) return null;
  const s = sign(side);
  ballAt(m, m.t, v);
  const { x, y, z } = v;
  const a = aim({ x: x * s, y, z: z * s }, m.touches, m.touches >= RULES.touches - 1, s === 1 ? touch : { ...touch, dx: -touch.dx, dz: -touch.dz });
  /** @type {Hit} */
  const hit = { by: side, t: m.t, kind: a.kind, power: a.power, x, y, z, lx: a.x * s, lz: a.z * s, time: a.time };
  play(m, hit, emit);
  return hit;
}

/** 친 것을 규칙에 넣는다. 친구가 친 것도 이리로 @param {Match} m @param {Hit} hit @param {Emit} [emit] */
export function play(m, hit, emit = quiet) {
  const { by, t, kind, x, y, z, lx, lz, time } = hit;
  const pace = paceOf(m.crossings);
  m.held = null;
  if (kind !== 'drop') {
    m.last = t;
    m.touches++;
  }
  fly(m, launch({ x, y, z }, lx, BALL.r, lz, time), kind, by, t, pace);
  if (kind === 'over' || kind === 'smash') {
    m.turn = other(by);
    m.touches = 0;
    m.crossings++;
  }
  if (kind !== 'drop') emit({ type: 'hit', hit, pace });
}

/** 시계를 t까지 돌리며 그사이 생긴 일을 알린다 @param {Match} m @param {number} t @param {Emit} [emit] */
export function advance(m, t, emit = quiet) {
  if (t <= m.t) return;
  if (m.phase === 'point') {
    if (m.wait) m.until = Math.max(m.until, t + 0.4);
    if (t >= m.until) {
      const side = m.turn;
      m.t = m.until;
      serve(m, side, emit);
    }
  }
  if (m.phase === 'rally' && m.held) {
    const { by, since } = m.held;
    m.t = t;
    // 얹고만 있으면 저절로 톡
    if (t - since >= RULES.rest && !strike(m, by, { kind: 'tap', dx: 0, dz: 0, power: 0 }, emit)) letGo(m, emit);
    return;
  }
  while (m.phase === 'rally') {
    const f = m.flight;
    const s = (t - f.start) * f.pace;
    if (f.graze && s >= f.graze.at) {
      const { at, next } = f.graze;
      emit({ type: 'graze', x: next.x, y: next.y, z: next.z });
      fly(m, next, 'graze', f.by, f.start + at / f.pace, f.pace);
      continue;
    }
    if (!f.crossed && (f.kind === 'over' || f.kind === 'smash' || f.kind === 'graze')) {
      const c = passes(f.leg, 0);
      if (c >= 0 && s >= c) {
        f.crossed = true;
        emit({ type: 'cross', to: m.turn });
      }
    }
    if (!f.hover && s >= f.leg.time) land(m, f, emit);
    break;
  }
  m.t = t;
}

/** @param {Match} m @param {Flight} f @param {Emit} emit */
function land(m, f, emit) {
  place(f.leg, f.leg.time, v);
  const side = /** @type {Side} */ (v.z > 0 ? 0 : 1);
  const { x, z } = v;
  const to = other(side);
  m.score[to]++;
  m.t = f.start + f.leg.time / f.pace;
  // 점수를 잃은 쪽이 다음 풍선을 먼저 친다
  m.turn = side;
  m.touches = 0;
  m.phase = 'point';
  m.until = m.t + RULES.pause;
  if (m.score[to] >= RULES.goal) {
    m.winner = to;
    m.phase = 'over';
  }
  speed(f.leg, f.leg.time, v);
  emit({ type: 'land', side, x, z, speed: Math.hypot(v.x, v.y, v.z) * f.pace });
  if (m.winner !== null) emit({ type: 'over', winner: m.winner });
}
