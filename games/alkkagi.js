'use strict';

// 알까기. 여기는 심판이고, 판은 따로 만든 화면(alkkagi/ 폴더, 주소는 info.page)에서 둔다.
// 심판은 화면과 똑같은 규칙(alkkagi/src/sim)으로 계산한다. 보내는 것은 언제나 판 전체의 모습 하나라서,
// 끊겼다 돌아와도 그것만 받으면 이어진다.
const info = {
  key: 'alkkagi',
  title: '알까기',
  tagline: '돌을 튕겨 상대 돌을 모두 떨어뜨려요!',
  minPlayers: 2,
  maxPlayers: 2,
  recommended: '2명 전용',
  minutes: '5분',
  kinds: ['meet', 'online', 'vr'],
  page: '/alkkagi/',
};

const catalog = {};
const defaultSettings = {};
const normalizeSettings = () => ({});

// 규칙은 화면과 함께 쓰는 ES 모듈이라 import()로만 부를 수 있다. 못 불러와도 다른 게임은 돌아가야 한다.
let sim = null;
import('../alkkagi/src/sim/index.js').then(m => { sim = m; }, err => console.error('[알까기] 규칙을 불러오지 못함', err));

const startError = () => (sim ? null : '지금은 할 수 없어요. 잠시 후 다시 해 주세요.');

// 자리: side = 어느 쪽 돌인지(0 검은 돌, 1 흰 돌). hiddenAt = 판을 안 보고 있으면 그때부터의 시각, 보고 있으면 null.
// 먼저 들어온 사람이 검은 돌이다.
function create(ctx) {
  const now = Date.now();
  const seats = ctx.connected().filter(p => p.connected).slice(0, info.maxPlayers)
    .map((p, i) => ({ id: p.id, side: i % 2, again: false, came: false, hiddenAt: now }));
  const game = { seats, started: now, round: 0, match: null, last: null };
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
const shooter = game => game.seats.find(s => s.side === game.match.turn);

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
      if (last && last.by === seat.side && ['n', 'stone', 'dx', 'dz', 'power'].every(k => msg[k] === last[k])) return { ok: true };
      if (msg.n !== m.shots) return { ok: false, error: '지난 수예요.' };
      if (m.winner !== null || seat !== shooter(game)) return { ok: false, error: '내 차례가 아니에요.' };
      const r = sim.shoot(m, msg.stone, msg.dx, msg.dz, msg.power, seat.side);
      if (!r.ok) return { ok: false, error: '둘 수 없는 수예요.' };
      game.last = { n: m.shots, by: seat.side, stone: msg.stone, dx: msg.dx, dz: msg.dz, power: msg.power };
      game.match = r.state;
      return undefined;
    }

    case 'again':
      if (m.winner === null) return { ok: false };
      seat.again = true;
      if (game.seats.every(s => s.again)) deal(game);
      return undefined;

    // 둘이 하는 게임이라 한 사람이 나가면 끝난다: 모두 대기실로
    case 'quit':
      ctx.end();
      return undefined;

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

// 방에서 아주 나간 사람이 있으면 끝낸다. 잠깐 끊긴 것은 기다린다.
function onPresence(game, ctx) {
  if (game.seats.some(s => !ctx.room.players.some(p => p.id === s.id && !p.left))) ctx.end();
}

function view(game, ctx, pid) {
  const now = Date.now();
  const m = game.match;
  const awayFor = s => {
    const p = ctx.room.players.find(x => x.id === s.id);
    if (p && p.connected) return s.hiddenAt === null ? null : now - s.hiddenAt;
    return now - ((p && p.awayAt) || now);
  };
  const v = {
    // away = 자리를 비운 지 몇 ms인지, 있으면 null. came = 판에 한 번이라도 왔는지
    seats: game.seats.map(s => ({ id: s.id, side: s.side, again: s.again, came: s.came, away: awayFor(s) })),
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
  if (mine) v.me = { side: mine.side };
  return v;
}

function dispose() {}

module.exports = { info, catalog, defaultSettings, normalizeSettings, startError, create, action, signal, onPresence, view, dispose };
