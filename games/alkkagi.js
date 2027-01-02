'use strict';

// 알까기. 여기는 심판이고, 판은 따로 만든 화면(alkkagi/ 폴더, 주소는 info.page)에서 둔다.
// 심판은 화면과 똑같은 규칙(alkkagi/src/sim)으로 계산한다. 보내는 것은 언제나 판 전체의 모습 하나라서,
// 끊겼다 돌아와도 그것만 받으면 이어진다.
const info = {
  key: 'alkkagi',
  title: '알까기',
  tagline: '돌을 튕겨 상대 돌을 모두 떨어뜨려요!',
  minPlayers: 2,
  maxPlayers: 4,
  watch: true, // 자리보다 사람이 많으면 나머지는 구경한다
  recommended: '1:1 또는 2:2',
  minutes: '5분',
  kinds: ['meet', 'online', 'vr'],
  page: '/alkkagi/',
  // VRMR Games에서 보일 영어
  en: { title: 'Alkkagi', tagline: 'Knock their stones off the board!', recommended: '1 vs 1 or 2 vs 2', minutes: '5 min' },
};

const catalog = {};
// mode: one = 1:1, two = 2:2 (셋이면 2:1). order: 방장이 바꾼 자리 순서(사람 id). 여기 없는 사람은 들어온 순서대로 뒤에.
const defaultSettings = { mode: 'one', order: [] };
const normalizeSettings = s => ({
  mode: s.mode === 'two' ? 'two' : 'one',
  order: [...new Set(Array.isArray(s.order) ? s.order.filter(id => typeof id === 'string') : [])].slice(0, 100),
});
/** 2:2에서 자리를 비운 지 이만큼이면 빼고 할 수 있다. 화면도 이때 묻는다 (alkkagi/src/numbers.ts의 TIME.away) */
const SKIP_MS = 60000;

// 규칙은 화면과 함께 쓰는 ES 모듈이라 import()로만 부를 수 있다. 못 불러와도 다른 게임은 돌아가야 한다.
let sim = null;
import('../alkkagi/src/sim/index.js').then(m => { sim = m; }, err => console.error('[알까기] 규칙을 불러오지 못함', err));

const startError = ({ mode }, count) => {
  if (!sim) return '지금은 할 수 없어요. 잠시 후 다시 해 주세요.';
  return mode === 'two' && count < 3 ? '2:2는 최소 3명이 필요해요.' : null;
};

/**
 * 누가 어디에 앉는지. order의 앞에서부터 seats명이 두고, 나머지는 구경한다.
 * 짝수째(0, 2)는 검은 돌, 홀수째(1, 3)는 흰 돌: 이 순서가 곧 치는 순서다. 대기실도 이것을 보여 준다.
 */
function seating(ctx, { mode, order }) {
  const here = ctx.connected().filter(p => p.connected).map(p => p.id);
  const all = [...order.filter(id => here.includes(id)), ...here.filter(id => !order.includes(id))];
  return { order: all, seats: Math.min(all.length, mode === 'two' ? 4 : 2) };
}

// 자리: side = 어느 쪽 돌인지(0 검은 돌, 1 흰 돌). hiddenAt = 판을 안 보고 있으면 그때부터의 시각, 보고 있으면 null.
function create(ctx, settings) {
  const now = Date.now();
  const { order, seats: n } = seating(ctx, settings);
  const seats = order.slice(0, n).map((id, i) => ({ id, side: i % 2, again: false, came: false, hiddenAt: now }));
  // next = 그쪽 차례가 오면 칠 사람. 같은 편끼리 번갈아 치고, 다음 판에도 이어진다
  const game = { seats, team: settings.mode === 'two', started: now, round: 0, next: [seats[0].id, seats[1].id], match: null, last: null };
  deal(game);
  return game;
}

// 첫 판은 검은 돌부터, 그다음은 번갈아
function deal(game) {
  game.match = sim.createMatch(sim.CLASSIC, game.round % 2);
  game.round += 1;
  game.last = null;
  for (const s of game.seats) s.again = false;
}

const seatOf = (game, pid) => game.seats.find(s => s.id === pid);
/** 지금 칠 사람 */
const shooter = game => seatOf(game, game.next[game.match.turn]);
/** 같은 편에서 seat 다음에 칠 사람. 혼자면 자기 자신 */
function after(game, seat) {
  const side = game.seats.filter(s => s.side === seat.side);
  return side[(side.indexOf(seat) + 1) % side.length];
}

/** 자리를 뺀다. 같은 편이 남아 있으면 혼자 이어서 치고, 한쪽이 비면 모두 대기실로 */
function remove(game, ctx, seat) {
  const mate = after(game, seat);
  if (mate === seat) return ctx.end();
  if (game.next[seat.side] === seat.id) game.next[seat.side] = mate.id;
  game.seats = game.seats.filter(s => s !== seat);
  rematch(game);
}

/** 앉아 있는 모두가 다시 하자고 했으면 다음 판 */
function rematch(game) {
  if (game.match.winner !== null && game.seats.every(s => s.again)) deal(game);
}

/** 자리를 비운 지 몇 ms인지, 있으면 null */
function awayFor(ctx, seat) {
  const now = Date.now();
  const p = ctx.room.players.find(x => x.id === seat.id);
  if (p && p.connected) return seat.hiddenAt === null ? null : now - seat.hiddenAt;
  return now - ((p && p.awayAt) || now);
}

function action(game, ctx, pid, msg) {
  const seat = seatOf(game, pid);
  if (!seat) return { ok: false };
  const m = game.match;
  switch (msg.type) {
    // 판을 보고 있는지 (전화가 잠김, 다른 앱, 안경을 벗음)
    case 'here': {
      const on = msg.on !== false;
      if (on) seat.came = true;
      if (on === (seat.hiddenAt === null)) return undefined;
      seat.hiddenAt = on ? null : Date.now();
      return undefined;
    }

    case 'shot': {
      const { last } = game;
      // 답을 못 받아 다시 보낸 같은 수는 이미 된 것
      if (last && last.id === seat.id && ['n', 'stone', 'dx', 'dz', 'power'].every(k => msg[k] === last[k])) return { ok: true };
      if (msg.n !== m.shots) return { ok: false, error: '지난 수예요.' };
      if (m.winner !== null || seat !== shooter(game)) return { ok: false, error: '내 차례가 아니에요.' };
      const r = sim.shoot(m, msg.stone, msg.dx, msg.dz, msg.power, seat.side);
      if (!r.ok) return { ok: false, error: '둘 수 없는 수예요.' };
      game.last = { n: m.shots, id: seat.id, stone: msg.stone, dx: msg.dx, dz: msg.dz, power: msg.power };
      game.match = r.state;
      game.next[seat.side] = after(game, seat).id;
      return undefined;
    }

    case 'again':
      if (m.winner === null) return { ok: false };
      seat.again = true;
      rematch(game);
      return undefined;

    case 'quit':
      remove(game, ctx, seat);
      return undefined;

    // 오래 안 오는 사람을 빼고 한다. 그 편에 남는 사람이 있을 때만
    case 'skip': {
      const gone = seatOf(game, msg.id);
      if (!gone || after(game, gone) === gone || !(awayFor(ctx, gone) >= SKIP_MS)) return { ok: false };
      remove(game, ctx, gone);
      return undefined;
    }

    default:
      return { ok: false };
  }
}

// 겨누는 모습. 판을 바꾸지 않으므로 모두에게 바로 전하기만 한다. 멈추면 stone 없이.
function signal(game, pid, msg) {
  const seat = seatOf(game, pid);
  const m = game.match;
  if (!seat || m.winner !== null || msg.n !== m.shots || seat !== shooter(game)) return null;
  if (msg.stone === undefined) return { msg: { n: m.shots } };
  if (sim.refuse(m, msg.stone, msg.dx, msg.dz, msg.power, seat.side)) return null;
  const len = Math.sqrt(msg.dx * msg.dx + msg.dz * msg.dz);
  const cut = x => Math.round(x * 1e4) / 1e4;
  return {
    late: true, // 늦으면 버려도 되는 소식
    msg: { n: m.shots, stone: msg.stone, dx: cut(msg.dx / len), dz: cut(msg.dz / len), power: cut(msg.power), ready: msg.ready === true },
  };
}

// 방에서 아주 나간 사람의 자리를 뺀다. 잠깐 끊긴 것은 기다린다.
function onPresence(game, ctx) {
  for (const seat of game.seats) {
    if (ctx.room.game === game && !ctx.room.players.some(p => p.id === seat.id && !p.left)) remove(game, ctx, seat);
  }
}

function view(game, ctx, pid) {
  const m = game.match;
  const v = {
    // away = 자리를 비운 지 몇 ms인지, 있으면 null. came = 판에 한 번이라도 왔는지
    seats: game.seats.map(s => ({ id: s.id, side: s.side, again: s.again, came: s.came, away: awayFor(ctx, s) })),
    team: game.team,
    up: shooter(game).id,
    started: game.started,
    round: game.round,
    match: {
      first: m.first,
      turn: m.turn,
      shots: m.shots,
      winner: m.winner,
      stones: m.stones.map(s => [s.x, s.z, s.on ? 1 : 0]),
    },
    left: [0, 1].map(side => sim.left(m, side)),
    last: game.last,
  };
  const mine = seatOf(game, pid);
  if (mine) v.me = { id: mine.id, side: mine.side };
  return v;
}

function dispose() {}

const game = { info, catalog, defaultSettings, normalizeSettings, startError, seating, create, action, signal, onPresence, view, dispose };
// VRMR Games의 알까기는 둘까지만 둔다 (언제나 1:1). 방에 더 들어온 사람은 구경한다. 놀게더는 그대로 2:2도 된다
const duo = {
  ...game,
  info: { ...info, maxPlayers: 2, recommended: '1:1', en: { ...info.en, recommended: '1 vs 1' } },
  normalizeSettings: s => ({ ...normalizeSettings(s), mode: 'one' }),
};

module.exports = { ...game, duo };
