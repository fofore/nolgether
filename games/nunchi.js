'use strict';

const { oneOf, setPhase, ranking, topOf, cleanPenaltyText } = require('./util');

// 카운트다운 3 → 2 → 1 전체 시간, [시작!] 뒤 아무도 안 누를 때 끝내는 시간. 테스트는 환경변수로 줄인다.
const COUNT_MS = Number(process.env.NUNCHI_COUNT_MS) || 3000;
const LIMIT_MS = Number(process.env.NUNCHI_LIMIT_MS) || 15000;
// 앞 사람이 누르고 이 시간 안에 누르면 "동시"(같은 번호, 둘 다 걸림). 바꾸지 않는다.
const WINDOW_MS = 500;

const info = {
  key: 'nunchi',
  title: '눈치 게임',
  tagline: '카운트다운 후 [일어나기]! 동시에 누르거나 꼴찌면 걸려요',
  minPlayers: 3,
  maxPlayers: 10,
  recommended: '3~10명',
  minutes: '5분',
  kinds: ['meet'], // 인터넷 속도 차이로 불공평해서 멀리서는 뺐다
};

const catalog = {};
const defaultSettings = { rounds: 10, penalty: 'none', penaltyText: '' };

function normalizeSettings(s) {
  return {
    rounds: oneOf(Number(s.rounds), [5, 10, 15], 10),
    penalty: oneOf(s.penalty, ['none', 'set'], 'none'),
    penaltyText: cleanPenaltyText(s.penaltyText),
  };
}

function create(ctx, settings) {
  const game = {
    settings: normalizeSettings(settings),
    index: -1,
    history: [], // 끝난 판들 (q)
    phase: null,
    deadline: null,
    timer: null, // 단계 시간 (카운트다운, 제한 시간)
    settleTimer: null, // 마지막 묶음이 확정되는 시간
    q: null,
  };
  nextRound(game, ctx);
  return game;
}

// 판이 시작될 때 있던 사람만 이번 판에 참여한다.
function nextRound(game, ctx) {
  game.index += 1;
  clearTimeout(game.settleTimer);
  game.settleTimer = null;
  if (game.index >= game.settings.rounds) return setPhase(game, ctx, 'final');
  game.q = {
    players: ctx.connected().slice(0, info.maxPlayers).map(p => p.id),
    goAt: Date.now() + COUNT_MS,
    // 누른 순서대로 묶음. 앞 묶음의 마지막 누름에서 0.5초 안에 누르면 그 묶음에 들어간다(이어서 늘어남).
    // 2명 이상인 묶음 = 동시(번호 하나를 같이 쓰고 모두 걸림).
    groups: [], // { ids, lastAt, settled }
    falseStarts: [], // 카운트다운 중에 누름
    last: [], // 꼴찌 (마지막까지 안 누름)
    away: [], // 연결이 끊겨서 빠진 사람
  };
  setPhase(game, ctx, 'count', COUNT_MS, () => startGo(game, ctx));
}

function startGo(game, ctx) {
  setPhase(game, ctx, 'go', LIMIT_MS, () => timeUp(game, ctx));
  checkEnd(game, ctx);
}

const pressedIds = q => q.groups.flatMap(g => g.ids);
const openGroup = q => q.groups.find(g => !g.settled) || null;

// 이번 판에 아직 남아 있는 사람 (안 눌렀고, 부정 출발도 안 했고, 연결돼 있음)
function remaining(game, ctx) {
  const q = game.q;
  const done = new Set([...pressedIds(q), ...q.falseStarts]);
  return q.players.filter(id => !done.has(id) && ctx.isConnected(id));
}

// 0.5초가 지난 묶음을 확정한다. 확정되기 전에는 뒤에 누른 사람이 같은 묶음에 들어올 수 있다.
function settleDue(game, now) {
  const g = openGroup(game.q);
  if (g && now - g.lastAt >= WINDOW_MS) g.settled = true;
}

function scheduleSettle(game, ctx) {
  clearTimeout(game.settleTimer);
  const g = openGroup(game.q);
  if (!g) return;
  game.settleTimer = setTimeout(() => {
    game.settleTimer = null;
    if (game.phase !== 'go') return;
    settleDue(game, Date.now());
    if (openGroup(game.q)) return scheduleSettle(game, ctx); // 타이머가 조금 일찍 깬 경우
    checkEnd(game, ctx);
    ctx.sync();
  }, Math.max(0, g.lastAt + WINDOW_MS - Date.now()));
}

// 남은 사람이 1명 이하이고 확정 안 된 누름이 없으면 판이 끝난다. 남은 1명은 꼴찌.
function checkEnd(game, ctx) {
  if (game.phase !== 'go' || openGroup(game.q)) return;
  const left = remaining(game, ctx);
  if (left.length > 1) return;
  // 나머지가 모두 부정 출발(또는 자리 비움)이라 아무도 일어나지 않았는데 혼자 남은 경우:
  // 꼴찌로 걸지 않고 1번으로 일어난 것으로 친다 (2026-12-19 사용자 결정).
  if (left.length === 1 && game.q.groups.length === 0) {
    game.q.groups.push({ ids: left, lastAt: Date.now(), settled: true });
    return finish(game, ctx);
  }
  game.q.last = left;
  finish(game, ctx);
}

// 제한 시간: 확정 안 된 묶음은 그대로 확정하고, 아직 안 누른 사람은 모두 꼴찌.
function timeUp(game, ctx) {
  const g = openGroup(game.q);
  if (g) g.settled = true;
  game.q.last = remaining(game, ctx);
  finish(game, ctx);
}

function finish(game, ctx) {
  const q = game.q;
  clearTimeout(game.settleTimer);
  game.settleTimer = null;
  const done = new Set([...pressedIds(q), ...q.falseStarts, ...q.last]);
  q.away = q.players.filter(id => !done.has(id));
  q.caught = caughtOf(q);
  game.history.push(q);
  setPhase(game, ctx, 'reveal');
}

function caughtOf(q) {
  return [...q.falseStarts, ...q.groups.filter(g => g.ids.length > 1).flatMap(g => g.ids), ...q.last];
}

function countsOf(game) {
  const counts = {};
  for (const q of game.history) for (const id of q.caught) counts[id] = (counts[id] || 0) + 1;
  return counts;
}

// 걸린 횟수표. 많이 걸린 순, 같으면 같은 등수.
function caughtRows(game, ctx) {
  return ranking(countsOf(game), ctx.room).map(r => ({ id: r.id, count: r.score, rank: r.rank }));
}

function press(game, ctx, pid) {
  const q = game.q;
  if (game.phase !== 'count' && game.phase !== 'go') return { ok: false };
  if (!q.players.includes(pid)) return { ok: false, error: '이번 판은 구경만 할 수 있어요.' };
  if (q.falseStarts.includes(pid) || pressedIds(q).includes(pid)) return { ok: false };
  if (game.phase === 'count') {
    q.falseStarts.push(pid);
    return { ok: true, result: 'falseStart' };
  }
  const now = Date.now();
  settleDue(game, now);
  const open = openGroup(q);
  if (open) {
    open.ids.push(pid);
    open.lastAt = now;
  } else {
    q.groups.push({ ids: [pid], lastAt: now, settled: false });
  }
  scheduleSettle(game, ctx);
  return { ok: true, result: 'pressed', number: q.groups.length };
}

function action(game, ctx, pid, msg, isHost) {
  switch (msg.type) {
    case 'press':
      return press(game, ctx, pid);

    case 'next':
      if (!isHost) return { ok: false, error: '방장만 할 수 있어요.' };
      if (game.phase !== 'reveal') return { ok: false };
      if (game.index + 1 < game.settings.rounds && ctx.connected().length < info.minPlayers) {
        return { ok: false, error: `최소 ${info.minPlayers}명이 있어야 다음 판을 할 수 있어요.` };
      }
      return nextRound(game, ctx);

    default:
      return { ok: false };
  }
}

// 연결이 끊긴 사람은 남은 사람에서 빠진다. 그래서 끊긴 사람 때문에 판이 끝나지 않는 일은 없다.
function onPresence(game, ctx) {
  checkEnd(game, ctx);
}

function view(game, ctx, pid) {
  const q = game.q;
  const v = {
    phase: game.phase,
    index: game.index,
    total: game.settings.rounds,
    // 벌칙 없음이면 null, 벌칙 정하기면 방장이 쓴 글('' 이면 그냥 "벌칙!")
    penalty: game.settings.penalty === 'set' ? game.settings.penaltyText : null,
    deadline: game.deadline,
    tally: caughtRows(game, ctx),
  };
  if (game.phase === 'final') {
    v.kings = topOf(countsOf(game));
    return v;
  }
  const crashed = new Set(q.groups.filter(g => g.ids.length > 1).flatMap(g => g.ids));
  Object.assign(v, {
    players: q.players,
    goAt: q.goAt,
    stepMs: COUNT_MS / 3,
    // 번호 = 묶음 순서. 확정 전(pending)인 혼자 누름은 아직 안전한지 모른다.
    order: q.groups.map((g, i) => ({ n: i + 1, ids: g.ids, crash: g.ids.length > 1, pending: !g.settled })),
    falseStarts: q.falseStarts,
    last: q.last,
    away: q.away,
  });
  if (pid) {
    const gi = q.groups.findIndex(g => g.ids.includes(pid));
    let caught = null;
    if (q.falseStarts.includes(pid)) caught = 'falseStart';
    else if (crashed.has(pid)) caught = 'crash';
    else if (q.last.includes(pid)) caught = 'last';
    v.me = {
      inRound: q.players.includes(pid),
      number: gi >= 0 ? gi + 1 : null,
      pending: gi >= 0 && !q.groups[gi].settled && !crashed.has(pid),
      caught,
    };
  }
  if (game.phase === 'reveal') {
    v.caught = q.caught;
    v.lastRound = game.index + 1 >= game.settings.rounds;
  }
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
  clearTimeout(game.settleTimer);
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose, _test: { WINDOW_MS } };
