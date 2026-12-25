'use strict';

// 겨루기: 동물 낮잠과 동물 퍼즐 깨기의 심판. 약속은 shared/room/README.md.
// 판은 저마다의 화면에서 하고, 여기는 언제 시작하고 끝나는지와 지금까지의 합만 맡는다.
// 숫자는 화면과 함께 쓰는 ES 모듈이라 import()로만 부를 수 있다. 못 불러와도 다른 게임은 돌아가야 한다.
let RULES = null;
import('../shared/room/rules.js').then(m => { RULES = m.RULES; }, err => console.error('[겨루기] 규칙을 불러오지 못함', err));

// 시험할 때만 줄인다
const env = name => Number(process.env[name]) || null;
/** 잠깐 자리를 비운 사람(새로 고침, 전화가 옴)은 이만큼은 있는 것으로 보고 기다린다 */
const AWAY_MS = env('VERSUS_AWAY_MS') || 8000;
/** 동물 낮잠: 시간이 끝난 뒤 마지막 점수를 기다리는 시간 */
const DONE_MS = env('VERSUS_DONE_MS') || 4000;
/** 동물 퍼즐 깨기: 시간이 끝나기 직전에 보낸 것이 오는 시간 */
const TAIL_MS = 800;
const LOOK_MS = 200;

const count = n => Number.isSafeInteger(n) && n >= 0;

/**
 * @param o.rows 화면이 보내는 값: 처음 값(first)과, 새 값이 말이 되는지(fits: 새 값, 지난 값, 이 판이 시작한 지 몇 초, 숫자)
 * @param o.by 이것이 큰 사람이 이긴다
 * @param o.pull 둘의 합의 차가 끝까지 벌어지면 바로 끝난다 (동물 퍼즐 깨기)
 * @param o.last 시간이 끝난 뒤 마지막 점수를 따로 받는다 (동물 낮잠)
 */
function versus({ info, rows, by, pull = false, last = false }) {
  const { key } = info;
  const defaultSettings = info.watch ? { order: [] } : {};
  // order: 방장이 바꾼 자리 순서(사람 id). 앞에서부터 겨루고 나머지는 구경한다
  const normalizeSettings = s => (info.watch ? { order: [...new Set(Array.isArray(s.order) ? s.order.filter(id => typeof id === 'string') : [])].slice(0, 100) } : {});
  const startError = () => (RULES ? null : '지금은 할 수 없어요. 잠시 후 다시 해 주세요.');

  /** 누가 겨루는지. 대기실도 이것을 보여 준다 */
  function seating(ctx, { order = [] }) {
    const here = ctx.connected().filter(p => p.connected).map(p => p.id);
    const all = [...order.filter(id => here.includes(id)), ...here.filter(id => !order.includes(id))];
    return { order: all, seats: Math.min(all.length, info.maxPlayers) };
  }

  function create(ctx, settings) {
    const { order, seats } = seating(ctx, settings);
    const game = {
      phase: 'gather',
      started: Date.now(),
      round: 0,
      seed: 0,
      startAt: 0,
      endAt: 0,
      result: null,
      // came = 판에 한 번이라도 왔다. hiddenAt = 화면을 안 보고 있으면 그때부터의 시각
      seats: order.slice(0, seats).map(id => ({ id, ready: false, again: false, came: false, hiddenAt: null, done: false, ...rows.first })),
    };
    game.clock = setInterval(() => { if (look(game, ctx)) ctx.sync(); }, LOOK_MS);
    return game;
  }

  function dispose(game) {
    clearInterval(game.clock);
  }

  /** 자리를 비운 지 몇 ms인지. 있으면 null, 온 적이 없으면 끝없이 */
  function awayFor(ctx, seat) {
    if (!seat.came) return Infinity;
    const p = ctx.room.players.find(x => x.id === seat.id && !x.left);
    if (!p) return Infinity;
    if (p.connected) return seat.hiddenAt === null ? null : Date.now() - seat.hiddenAt;
    return Date.now() - (p.awayAt || 0);
  }
  const isHere = (ctx, seat) => awayFor(ctx, seat) === null;
  /** 있거나 곧 돌아올 사람 */
  const near = (ctx, seat) => (awayFor(ctx, seat) ?? 0) < AWAY_MS;

  function deal(game) {
    const now = Date.now();
    game.phase = 'play';
    game.round += 1;
    game.seed = Math.floor(Math.random() * 2 ** 32);
    game.startAt = now + (env('VERSUS_COUNT_MS') || RULES.countMs);
    game.endAt = game.startAt + (env('VERSUS_PLAY_MS') || RULES[key].seconds * 1000);
    game.result = null;
    for (const s of game.seats) Object.assign(s, { again: false, done: false }, rows.first);
  }

  function finish(game, how) {
    const places = game.seats
      .map(s => ({ id: s.id, place: 1 + game.seats.filter(x => x[by] > s[by]).length }))
      .sort((a, b) => a.place - b.place);
    game.phase = 'result';
    game.result = { places, how };
  }

  /** 때가 되었으면 다음으로 넘어간다. 바뀌었으면 true */
  function look(game, ctx) {
    const now = Date.now();
    const ready = game.seats.filter(s => s.ready);
    if (game.phase === 'gather') {
      if (ready.filter(s => isHere(ctx, s)).length < 2) return false;
      const late = now - game.started >= (env('VERSUS_GATHER_MS') || RULES.gatherMs);
      // 아직 안 온 사람도 기다린다. 왔다가 간 사람은 안 기다린다
      if (!late && game.seats.some(s => !s.ready && (!s.came || near(ctx, s)))) return false;
      deal(game);
      return true;
    }
    const playing = ready.filter(s => near(ctx, s));
    if (game.phase === 'play') {
      if (last) {
        const over = now >= game.endAt && (now >= game.endAt + DONE_MS || playing.every(s => s.done));
        if (!over && !(playing.length && playing.every(s => s.out))) return false;
      } else if (now < game.endAt + TAIL_MS) return false;
      finish(game, 'time');
      return true;
    }
    if (playing.filter(s => s.again).length < 2 || !playing.every(s => s.again)) return false;
    deal(game);
    return true;
  }

  /** 자리를 뺀다. 둘보다 적어지면 모두 대기실로 */
  function remove(game, ctx, seat) {
    game.seats = game.seats.filter(s => s !== seat);
    if (game.seats.length < 2) return ctx.end();
    if (game.result) game.result.places = game.result.places.filter(p => p.id !== seat.id);
    look(game, ctx);
  }

  /** 이 판의 지금까지의 합을 받아 적는다. 줄어들거나 말이 안 되면 버린다 */
  function take(game, seat, msg) {
    if (game.phase !== 'play' || msg.round !== game.round) return false;
    const s = (Date.now() - game.startAt) / 1000 + 1; // 시계가 조금 다를 수 있다
    if (!rows.fits(msg, seat, s, RULES[key])) return false;
    for (const k of Object.keys(rows.first)) seat[k] = msg[k];
    return true;
  }
  const told = seat => Object.fromEntries(Object.keys(rows.first).map(k => [k, seat[k]]));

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
      case 'quit':
        remove(game, ctx, seat);
        return undefined;
      case 'done': {
        if (!last || game.phase !== 'play' || msg.round !== game.round) return { ok: false };
        const ok = take(game, seat, msg);
        seat.done = true; // 숫자가 이상해도 더 기다리지는 않는다
        look(game, ctx);
        return { ok };
      }
      default:
        return { ok: false };
    }
    look(game, ctx);
    return undefined;
  }

  // 지금까지의 합. 적어 두고, 판 전체를 다시 보내지 않고 바뀐 자리만 모두에게 전한다.
  function signal(game, pid, msg, ctx) {
    const seat = game.seats.find(s => s.id === pid);
    if (!seat || !take(game, seat, msg)) return null;
    const out = { msg: { from: seat.id, round: game.round, ...told(seat) } };
    const [a, b] = game.seats;
    const end = pull ? Math.abs(a[by] - b[by]) >= RULES[key].limit : seat.out && look(game, ctx);
    if (end) {
      if (pull) finish(game, 'pull');
      ctx.sync();
    }
    return out;
  }

  // 방에서 아주 나간 사람의 자리를 뺀다. 잠깐 끊긴 것은 기다린다.
  function onPresence(game, ctx) {
    for (const seat of game.seats) {
      if (ctx.room.game === game && !ctx.room.players.some(p => p.id === seat.id && !p.left)) remove(game, ctx, seat);
    }
  }

  function view(game, ctx, pid) {
    const v = {
      phase: game.phase,
      started: game.started,
      round: game.round,
      seed: game.seed,
      startAt: game.startAt,
      endAt: game.endAt,
      seats: game.seats.map(s => ({ id: s.id, ready: s.ready, here: isHere(ctx, s), again: s.again, ...told(s) })),
      result: game.result,
    };
    if (pull) v.limit = RULES[key].limit;
    if (game.seats.some(s => s.id === pid)) v.me = { id: pid };
    return v;
  }

  return { info, catalog: {}, defaultSettings, normalizeSettings, startError, ...(info.watch && { seating }), create, action, signal, onPresence, view, dispose };
}

module.exports = { versus, count };
