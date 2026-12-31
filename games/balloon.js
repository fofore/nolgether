'use strict';

// 풍선 배구. 여기는 심판이고, 판은 따로 만든 화면(balloon/ 폴더, 주소는 info.page)에서 한다. 약속은 balloon/기획.md의 "함께하기".
// 친 사람의 화면이 바로 판정하고 알려 오면, 심판은 화면과 똑같은 규칙(balloon/src/sim)으로 같은 판을 따라 굴리며 말이 되는 것만 받는다.
// 모이고 다시 하고 나가는 흐름은 games/versus.js와 같다.
const info = {
  key: 'balloon',
  // 시험 중: 첫 화면과 게임 목록에는 안 보이고 /balloon/의 [방 만들기]로만 시작한다. 정식으로 걸 때 이 한 줄을 지운다 (맨 위 README).
  test: true,
  title: '풍선 배구',
  tagline: '그물 너머로 풍선을 넘겨요!',
  minPlayers: 2,
  maxPlayers: 2,
  watch: true, // 자리보다 사람이 많으면 나머지는 구경한다
  recommended: '1:1',
  minutes: '3분',
  kinds: ['meet', 'online', 'vr'],
  page: '/balloon/',
  // VRMR Games에서 보일 영어
  en: { title: 'Balloon Volley', tagline: 'Tap the balloon over the net!', recommended: '1 vs 1', minutes: '3 min' },
  scores: true, // 자리가 없는 사람은 대기실에서 점수를 본다
};

// 규칙과 숫자는 화면과 함께 쓰는 ES 모듈이라 import()로만 부를 수 있다. 못 불러와도 다른 게임은 돌아가야 한다.
let sim = null;
let RULES = null;
Promise.all([import('../balloon/src/sim/index.js'), import('../shared/room/rules.js')])
  .then(([s, r]) => { sim = s; RULES = r.RULES; }, err => console.error('[풍선 배구] 규칙을 불러오지 못함', err));

// 시험할 때만 줄인다
const env = name => Number(process.env[name]) || null;
/** 잠깐 자리를 비운 사람(새로 고침, 전화가 옴)은 이만큼은 있는 것으로 본다 */
const AWAY_MS = env('VERSUS_AWAY_MS') || 8000;

// order: 방장이 바꾼 자리 순서(사람 id). 앞의 두 사람이 하고 나머지는 구경한다
const defaultSettings = { order: [] };
const normalizeSettings = s => ({ order: [...new Set(Array.isArray(s.order) ? s.order.filter(id => typeof id === 'string') : [])].slice(0, 100) });
const startError = () => (sim ? null : '지금은 할 수 없어요. 잠시 후 다시 해 주세요.');

/** 누가 하는지. 대기실도 이것을 보여 준다 */
function seating(ctx, { order = [] }) {
  const here = ctx.connected().filter(p => p.connected).map(p => p.id);
  const all = [...order.filter(id => here.includes(id)), ...here.filter(id => !order.includes(id))];
  return { order: all, seats: Math.min(all.length, info.maxPlayers) };
}

function create(ctx, settings) {
  return {
    phase: 'gather',
    started: Date.now(),
    round: 0,
    startAt: 0,
    match: null,
    log: [], // 이 판에서 받아들인 일(hit, land)을 차례대로: { from, said }
    result: null,
    // came = 판에 한 번이라도 왔다. hiddenAt = 화면을 안 보고 있으면 그때부터의 시각
    seats: seating(ctx, settings).order.slice(0, info.maxPlayers).map((id, side) => ({ id, side, ready: false, again: false, came: false, hiddenAt: null })),
  };
}

// ---------------------------------------------------------------- 모이기, 다시 하기

/** 자리를 비운 지 몇 ms인지. 있으면 null, 온 적이 없으면 끝없이 */
function awayFor(ctx, seat) {
  const p = ctx.room.players.find(x => x.id === seat.id && !x.left);
  if (!seat.came || !p) return Infinity;
  if (p.connected) return seat.hiddenAt === null ? null : Date.now() - seat.hiddenAt;
  return Date.now() - (p.awayAt || 0);
}
const isHere = (ctx, seat) => awayFor(ctx, seat) === null;
/** 있거나 곧 돌아올 사람 */
const near = (ctx, seat) => (awayFor(ctx, seat) ?? 0) < AWAY_MS;

// 첫 판은 0번 자리부터, 다음 판은 번갈아 먼저 친다
function deal(game) {
  game.phase = 'play';
  game.match = sim.createMatch(game.round % 2);
  game.round += 1;
  game.startAt = Date.now() + (env('VERSUS_COUNT_MS') || RULES.countMs);
  game.log = [];
  game.result = null;
  for (const s of game.seats) s.again = false;
}

/** 때가 되었으면 다음으로. 둘뿐이라 언제나 둘 다여야 한다: 준비된 사람끼리 먼저 시작하는 30초(gatherMs)는 쓸 일이 없다 */
function look(game, ctx) {
  const all = ok => game.seats.every(ok);
  if (game.phase === 'gather' ? all(s => s.ready && isHere(ctx, s)) : game.phase === 'result' && all(s => s.again && near(ctx, s))) deal(game);
}

function action(game, ctx, pid, msg) {
  const seat = game.seats.find(s => s.id === pid);
  if (!seat) return { ok: false };
  switch (msg.type) {
    // 화면을 보고 있는지 (전화가 잠김, 다른 앱, 안경을 벗음)
    case 'here': {
      const on = msg.on !== false;
      if (on) seat.came = true;
      if (on !== (seat.hiddenAt === null)) seat.hiddenAt = on ? null : Date.now();
      break;
    }
    case 'ready':
      seat.came = seat.ready = true;
      break;
    case 'again':
      if (game.phase !== 'result') return { ok: false };
      seat.again = true;
      break;
    case 'quit': // 혼자서는 할 수 없으니 모두 대기실로
      ctx.end();
      return undefined;
    default:
      return { ok: false };
  }
  look(game, ctx);
  return undefined;
}

// 방에서 아주 나간 사람이 있으면 모두 대기실로. 잠깐 끊긴 것은 기다린다.
function onPresence(game, ctx) {
  if (game.seats.some(s => !ctx.room.players.some(p => p.id === s.id && !p.left))) return ctx.end();
  look(game, ctx);
}

// ---------------------------------------------------------------- 친 것과 떨어진 것

// 정상적인 것을 버리면 놀이가 멈춘다. 그래서 규칙이 만들 수 있는 것보다 조금씩 넉넉하게 본다.
/** 손에 얹힌 풍선은 떨어질 때가 지나서도 칠 수 있다: 얹고 있는 시간(sim의 RULES.rest)에 느린 장면 몇 개를 더해서 (초) */
const LATE = 0.5;
/** 얹은 손이 그사이 옮겼을 수 있는 길이 (m) */
const CARRY = 1.5;
/** 화면이 센 떨어진 때가 우리보다 이만큼 빨라도 된다 (초) */
const EARLY = 0.1;
/** 어떤 것도 이보다 오래 떠 있지 않고, 한 판의 시계도 이보다 길지 않다 (초) */
const LONGEST = 6.1;
const FOREVER = 1e5;
const SLACK = 0.001;

const KINDS = ['tap', 'keep', 'over', 'smash', 'drop'];
/** 그 사이의 숫자인지. NaN과 끝없는 수도 걸러진다 */
const within = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;

/** 친 것의 숫자가 규칙이 만들 수 있는 것인지. 아는 것만 골라 담아 돌려주고, 아니면 null */
function clean(h, side) {
  if (!h || typeof h !== 'object' || h.by !== side || !KINDS.includes(h.kind)) return null;
  const { by, t, kind, power, x, y, z, lx, lz, time, bend = 0, dive = 0 } = h;
  const { SHOT, SPIN } = sim;
  const s = sim.sign(side); // 친 편의 눈으로 보면 제 쪽이 +z
  const over = kind === 'over' || kind === 'smash';
  const ok = [t, power, x, y, z, lx, lz, time, bend, dive].every(Number.isFinite)
    && within(t, 0, FOREVER) && within(power, 0, 1)
    && within(x, -9, 9) && within(y, 0, 9) && within(z * s, 0, 9)
    // 떨어질 곳: 넘긴 것은 저쪽 코트 안, 나머지는 내 쪽 코트 안
    && within(lx, -SHOT.side - SLACK, SHOT.side + SLACK) && within(lz * (over ? -s : s), SHOT.near - SLACK, SHOT.far + SLACK)
    // 가장 센 힘은 누구에게나 같다: 이보다 빨리 넘어가지 않는다
    && within(time, kind === 'smash' ? SHOT.smash.fast - SLACK : over ? 0.6 : 0.03, LONGEST)
    && within(bend, -SPIN.bend - SLACK, SPIN.bend + SLACK) && within(dive, 0, 1);
  return ok ? { by, t, kind, power, x, y, z, lx, lz, time, bend, dive } : null;
}

/** 놀이의 시계 t까지 와 있을 판의 복사본. 새 풍선이 나올 때가 지났으면 나와 있다. 풍선이 떠 있지 않으면 null */
function rally(match, t) {
  const m = structuredClone(match);
  if (m.phase === 'point' && t >= m.until) sim.advance(m, m.until);
  return m.phase === 'rally' ? m : null;
}

/** 친 것을 넣은 새 판. 그때 그렇게 칠 수 없었으면 null */
function strike(match, hit) {
  const m = rally(match, hit.t);
  if (!m || m.turn !== hit.by || hit.t < m.t) return null;
  if (hit.kind !== 'drop') {
    if (hit.t - m.last < sim.RULES.gap - SLACK) return null; // 방금 친 풍선
    if (m.touches >= sim.RULES.touches - 1 && hit.kind !== 'over' && hit.kind !== 'smash') return null; // 세 번째는 넘어간다
  }
  const down = sim.landing(m).t;
  if (hit.t > down + sim.RULES.rest + LATE) return null; // 벌써 떨어졌다
  sim.advance(m, Math.min(hit.t, down - 1e-6));
  const s = sim.sign(hit.by);
  const ball = sim.ballAt(m, m.t, { x: 0, y: 0, z: 0 });
  if (ball.z * s <= -SLACK || Math.hypot(hit.x - ball.x, hit.y - ball.y, hit.z - ball.z) > CARRY) return null; // 아직 저쪽에 있거나 너무 멀다
  if (hit.kind === 'smash' && !sim.canSmash({ x: hit.x * s, y: hit.y + 0.01, z: hit.z * s }, m.touches, hit.dive)) return null;
  m.t = hit.t; // 얹고 있던 동안에는 풍선이 떨어지지 않는다
  sim.play(m, hit);
  return m;
}

/** 떨어질 때까지 돌린 새 판. 아직 떨어질 때가 아니면 null */
function land(match, side, t) {
  const m = within(t, 0, FOREVER) ? rally(match, t) : null;
  if (!m || m.turn !== side) return null;
  const down = sim.landing(m).t;
  if (t < down - EARLY) return null; // 떠서 기다리는 첫 풍선은 down이 끝없이 멀다
  sim.advance(m, down + 1e-6);
  return m;
}

/** 손의 자리 [왼손, 오른손]에서 숫자만. 없으면 null */
const handsOf = at => [0, 1].map(i => {
  const p = Array.isArray(at) ? at[i] : null;
  return Array.isArray(p) && p.length === 3 && p.every(v => within(v, -9, 9)) ? p.map(v => Math.round(v * 1e3) / 1e3) : null;
});

function signal(game, pid, msg) {
  const seat = game.seats.find(s => s.id === pid);
  const { type, round, n } = msg;
  if (!seat || !game.round || round !== game.round) return null;
  if (type === 'hands') return { late: true, msg: { from: pid, type, round, at: handsOf(msg.at) } };

  const said = type === 'hit' ? { hit: clean(msg.hit, seat.side) } : type === 'land' ? { t: msg.t } : null;
  if (!said || said.hit === null || !Number.isSafeInteger(n)) return null;
  const was = game.log[n];
  // 답을 못 받아 다시 보낸 것은 벌써 된 것: 알겠다고만 한다
  if (was) return was.from === pid && JSON.stringify(was.said) === JSON.stringify(said) ? {} : null;
  if (game.phase !== 'play' || n !== game.log.length || Date.now() < game.startAt - 1000) return null;
  const match = said.hit ? strike(game.match, said.hit) : land(game.match, seat.side, said.t);
  if (!match) return null;
  game.match = match;
  game.log.push({ from: pid, said });
  if (match.winner !== null) {
    game.phase = 'result';
    game.result = { places: [match.winner, 1 - match.winner].map((side, i) => ({ id: game.seats[side].id, place: i + 1 })), how: 'score' };
  }
  // 판 전체는 무거워서 떨어졌을 때만 모두에게 보낸다
  return { msg: { from: pid, type, round, n, ...said }, sync: type === 'land' };
}

function view(game, ctx, pid) {
  const v = {
    phase: game.phase,
    started: game.started,
    round: game.round,
    startAt: game.startAt,
    endAt: 0,
    seed: 0,
    seats: game.seats.map(s => ({ id: s.id, side: s.side, ready: s.ready, here: isHere(ctx, s), again: s.again })),
    match: game.match,
    n: game.log.length,
    result: game.result,
  };
  if (game.seats.some(s => s.id === pid)) v.me = { id: pid };
  return v;
}

function dispose() {}

module.exports = { info, catalog: {}, defaultSettings, normalizeSettings, startError, seating, create, action, signal, onPresence, view, dispose };
