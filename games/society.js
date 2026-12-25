'use strict';

const { shuffle, pick, oneOf, setPhase, cleanPenaltyText } = require('./util');

// 제한 시간. 테스트는 _test.setTimes 로 줄인다.
const TIMES = {
  vote: Number(process.env.SOCIETY_VOTE_MS) || 60000, // 찬반 투표
  pick: Number(process.env.SOCIETY_PICK_MS) || 60000, // 대표·부대표가 법안 1장 버리기 (시간이 끝나면 아무거나)
  exec: Number(process.env.SOCIETY_EXEC_MS) || 90000, // 대표가 처형할 사람 고르기 (시간이 끝나면 아무나)
};

const PEACE_GOAL = 5; // 🔵 평화 법안 5장 → 시민 승
const SOCIETY_GOAL = 6; // 🔴 결사 법안 6장 → 결사 승
const LEADER_DANGER = 3; // 🔴 3장 이상 붙은 뒤 수장이 부대표로 통과 → 결사 승
const EXECUTE_AT = [4, 5]; // 정부(투표 통과)가 붙인 🔴 4번째·5번째 → 대표가 1명 처형
const MAX_FAILS = 3; // 3번 연속 부결 → 맨 위 법안이 그냥 붙음 (처형 없음)
const DECK = { peace: 6, society: 11 };

const info = {
  key: 'society',
  title: '비밀결사',
  tagline: '법안 카드를 몰래 골라라! 결사 수장을 찾아내거나 숨겨라',
  minPlayers: 5,
  maxPlayers: 10,
  recommended: '5~10명',
  minutes: '20분',
  kinds: ['meet', 'online'],
  call: true, // 말로 하는 게임: 멀리서는 통화를 켜고
};

const catalog = {};
const defaultSettings = { penalty: 'none', penaltyText: '' };

function normalizeSettings(s) {
  return {
    penalty: oneOf(s.penalty, ['none', 'set'], 'none'),
    penaltyText: cleanPenaltyText(s.penaltyText),
  };
}

// 5~6명: 결사원 1 + 수장 1, 7~8명: 결사원 2 + 수장 1, 9~10명: 결사원 3 + 수장 1. 나머지는 시민.
function rolesFor(count) {
  const members = count >= 9 ? 3 : count >= 7 ? 2 : 1;
  const roles = ['leader', ...Array(members).fill('member')];
  while (roles.length < count) roles.push('citizen');
  return shuffle(roles);
}

const teamOf = role => (role === 'citizen' ? 'citizens' : 'society');

function newDeck() {
  return shuffle([...Array(DECK.peace).fill('peace'), ...Array(DECK.society).fill('society')]);
}

function create(ctx, settings) {
  const seats = ctx.connected().slice(0, info.maxPlayers).map(p => p.id);
  const roles = rolesFor(seats.length);
  const game = {
    settings: normalizeSettings(settings),
    phase: null,
    deadline: null,
    timer: null,
    seats, // 앉은 순서 = 대표가 돌아가는 순서
    roles: Object.fromEntries(seats.map((id, i) => [id, roles[i]])),
    dead: [], // 처형된 사람 (구경만, 역할은 비밀)
    deck: newDeck(),
    discard: [],
    board: { peace: 0, society: 0 },
    tracker: 0, // 연속 부결 수
    presIdx: Math.floor(Math.random() * seats.length) - 1, // 첫 대표는 아무나, 그다음부터 자리 순서
    president: null, // 대표
    nominee: null, // 부대표 후보 (통과하면 부대표)
    lastDeputy: null, // 직전에 통과한 부대표 (바로 다시 지목 못 함)
    votes: {},
    lastVote: null, // 공개된 지난 투표
    hand: [], // 대표·부대표가 들고 있는 법안 (본인만 봄)
    log: [], // 공개 기록
    news: [], // 방금 일어난 일 (화면 위 소식)
    winner: null,
    reason: null,
  };
  startNomination(game, ctx);
  return game;
}

const isAlive = (game, id) => game.seats.includes(id) && !game.dead.includes(id);
const aliveIds = game => game.seats.filter(id => !game.dead.includes(id));

function addNews(game, entry) {
  game.log.push(entry);
  game.news.push(entry);
}

// 다음 대표: 자리 순서대로, 살아 있는 사람만
function advancePresident(game) {
  const n = game.seats.length;
  for (let i = 1; i <= n; i++) {
    const idx = (game.presIdx + i) % n;
    if (isAlive(game, game.seats[idx])) {
      game.presIdx = idx;
      game.president = game.seats[idx];
      return;
    }
  }
}

function startNomination(game, ctx) {
  advancePresident(game);
  game.nominee = null;
  game.votes = {};
  game.hand = [];
  setPhase(game, ctx, 'nominate');
  skipAwayPresident(game, ctx);
}

// 대표가 자리를 비웠으면(잠깐 끊긴 건 기다려 줌) 다음 사람에게 넘긴다. 모두 비웠으면 그대로 기다린다.
function skipAwayPresident(game, ctx) {
  if (game.phase !== 'nominate' || !aliveIds(game).some(ctx.isConnected)) return;
  for (let i = 0; i < game.seats.length && !ctx.isConnected(game.president); i++) {
    addNews(game, { type: 'skip', id: game.president });
    advancePresident(game);
  }
}

// 부대표로 지목할 수 있는 사람: 살아 있고, 나 아니고, 직전 부대표 아님
function eligible(game) {
  return aliveIds(game).filter(id => id !== game.president && id !== game.lastDeputy);
}

function voters(game, ctx) {
  return aliveIds(game).filter(ctx.isConnected);
}

function openVote(game, ctx) {
  game.votes = {};
  setPhase(game, ctx, 'vote', TIMES.vote, () => resolveVote(game, ctx));
}

function checkVotes(game, ctx) {
  const list = voters(game, ctx);
  if (list.length && list.every(id => game.votes[id])) resolveVote(game, ctx);
}

// 살아 있는 사람의 과반이 찬성해야 통과. 안 한 사람(자리 비움·시간 끝)은 기권 = 찬성 아님.
function resolveVote(game, ctx) {
  game.news = [];
  const alive = aliveIds(game);
  const yes = alive.filter(id => game.votes[id] === 'yes').length;
  const passed = yes * 2 > alive.length;
  game.lastVote = {
    president: game.president,
    nominee: game.nominee,
    voters: alive,
    votes: { ...game.votes },
    yes,
    no: alive.filter(id => game.votes[id] === 'no').length,
    passed,
  };
  if (passed) {
    game.tracker = 0;
    game.lastDeputy = game.nominee;
    addNews(game, { type: 'pass', president: game.president, deputy: game.nominee, yes, total: alive.length });
    if (game.board.society >= LEADER_DANGER && game.roles[game.nominee] === 'leader') {
      return endGame(game, ctx, 'society', 'leaderElected');
    }
    return startLegislation(game, ctx);
  }
  game.tracker += 1;
  addNews(game, { type: 'fail', president: game.president, deputy: game.nominee, yes, total: alive.length, tracker: game.tracker });
  if (game.tracker >= MAX_FAILS) {
    // 3번 연속 부결: 맨 위 법안을 그대로 붙인다. 부결 수·부대표 제한은 처음으로, 처형은 없다.
    game.tracker = 0;
    game.lastDeputy = null;
    ensureDeck(game);
    return enact(game, ctx, game.deck.shift(), true);
  }
  return startNomination(game, ctx);
}

// 뽑기 전에 더미가 3장보다 적으면 버린 법안을 다시 넣고 섞는다.
function ensureDeck(game) {
  if (game.deck.length >= 3) return;
  game.deck = shuffle([...game.deck, ...game.discard]);
  game.discard = [];
  addNews(game, { type: 'reshuffle' });
}

function startLegislation(game, ctx) {
  ensureDeck(game);
  game.hand = game.deck.splice(0, 3);
  setPhase(game, ctx, 'pres', TIMES.pick, () => presDiscard(game, ctx, Math.floor(Math.random() * game.hand.length)));
}

function presDiscard(game, ctx, index) {
  game.discard.push(...game.hand.splice(index, 1));
  setPhase(game, ctx, 'deputy', TIMES.pick, () => deputyDiscard(game, ctx, Math.floor(Math.random() * game.hand.length)));
}

function deputyDiscard(game, ctx, index) {
  game.discard.push(...game.hand.splice(index, 1));
  const card = game.hand.shift();
  game.hand = [];
  game.news = [];
  enact(game, ctx, card, false);
}

function enact(game, ctx, card, auto) {
  game.board[card] += 1;
  addNews(game, { type: auto ? 'auto' : 'enact', card, president: auto ? null : game.president, deputy: auto ? null : game.nominee });
  if (game.board.peace >= PEACE_GOAL) return endGame(game, ctx, 'citizens', 'peace');
  if (game.board.society >= SOCIETY_GOAL) return endGame(game, ctx, 'society', 'society');
  if (!auto && card === 'society' && EXECUTE_AT.includes(game.board.society)) return startExecution(game, ctx);
  return startNomination(game, ctx);
}

function startExecution(game, ctx) {
  setPhase(game, ctx, 'execute', TIMES.exec, () => execute(game, ctx, pick(aliveIds(game).filter(id => id !== game.president)), true));
}

function execute(game, ctx, target, timedOut = false) {
  game.news = [];
  game.dead.push(target);
  addNews(game, { type: 'execute', id: target, by: game.president, timedOut });
  if (game.roles[target] === 'leader') return endGame(game, ctx, 'citizens', 'leaderExecuted');
  return startNomination(game, ctx);
}

function endGame(game, ctx, winner, reason) {
  game.winner = winner;
  game.reason = reason;
  game.hand = [];
  setPhase(game, ctx, 'end');
}

function action(game, ctx, pid, msg) {
  switch (msg.type) {
    case 'nominate': {
      if (game.phase !== 'nominate') return { ok: false };
      if (pid !== game.president) return { ok: false, error: '대표만 지목할 수 있어요.' };
      if (!eligible(game).includes(msg.target)) return { ok: false, error: '그 사람은 지목할 수 없어요.' };
      game.nominee = msg.target;
      game.news = [];
      return openVote(game, ctx);
    }

    case 'vote': {
      if (game.phase !== 'vote') return { ok: false };
      if (!isAlive(game, pid)) return { ok: false, error: game.seats.includes(pid) ? '처형된 사람은 투표할 수 없어요.' : '이번 게임은 구경만 할 수 있어요.' };
      if (msg.value !== 'yes' && msg.value !== 'no') return { ok: false };
      game.votes[pid] = msg.value;
      return checkVotes(game, ctx);
    }

    case 'discard': {
      const index = Number(msg.index);
      if (!Number.isInteger(index) || index < 0 || index >= game.hand.length) return { ok: false };
      if (game.phase === 'pres') {
        if (pid !== game.president) return { ok: false, error: '대표만 고를 수 있어요.' };
        return presDiscard(game, ctx, index);
      }
      if (game.phase === 'deputy') {
        if (pid !== game.nominee) return { ok: false, error: '부대표만 고를 수 있어요.' };
        return deputyDiscard(game, ctx, index);
      }
      return { ok: false };
    }

    case 'execute': {
      if (game.phase !== 'execute') return { ok: false };
      if (pid !== game.president) return { ok: false, error: '대표만 고를 수 있어요.' };
      if (msg.target === pid || !isAlive(game, msg.target)) return { ok: false, error: '그 사람은 고를 수 없어요.' };
      return execute(game, ctx, msg.target);
    }

    default:
      return { ok: false };
  }
}

// 대표가 자리를 비우면 다음 대표로, 투표 중 자리를 비운 사람은 기다리지 않는다.
// 법안·처형을 고르는 사람이 비우면 시간이 끝날 때 아무거나 고른다.
function onPresence(game, ctx) {
  if (game.phase === 'nominate') skipAwayPresident(game, ctx);
  if (game.phase === 'vote') checkVotes(game, ctx);
}

// 내 역할. 결사원만 같은 편(결사원·수장)을 안다. 수장과 시민은 아무도 모른다.
function secretFor(game, pid) {
  const role = game.roles[pid];
  const s = { role };
  if (role === 'member') {
    s.mates = game.seats
      .filter(id => id !== pid && game.roles[id] !== 'citizen')
      .map(id => ({ id, leader: game.roles[id] === 'leader' }));
  }
  return s;
}

function view(game, ctx, pid) {
  const phase = game.phase;
  const v = {
    phase,
    deadline: game.deadline,
    seats: game.seats,
    dead: game.dead,
    away: game.seats.filter(id => !ctx.isConnected(id)),
    president: game.president,
    nominee: ['vote', 'pres', 'deputy', 'execute'].includes(phase) ? game.nominee : null,
    lastDeputy: game.lastDeputy,
    eligible: phase === 'nominate' ? eligible(game) : [],
    board: { ...game.board },
    goals: { peace: PEACE_GOAL, society: SOCIETY_GOAL, danger: LEADER_DANGER, execute: EXECUTE_AT, fails: MAX_FAILS },
    tracker: game.tracker,
    deckCount: game.deck.length,
    discardCount: game.discard.length,
    memberCount: game.seats.filter(id => game.roles[id] === 'member').length,
    // 투표 중에는 누가 했는지만, 무엇을 골랐는지는 다 끝나고 공개
    votedIds: phase === 'vote' ? Object.keys(game.votes) : [],
    voterCount: phase === 'vote' ? voters(game, ctx).length : 0,
    lastVote: game.lastVote,
    news: game.news,
    log: game.log,
    // 벌칙 없음이면 null, 벌칙 정하기면 방장이 쓴 글('' 이면 그냥 "벌칙!")
    penalty: game.settings.penalty === 'set' ? game.settings.penaltyText : null,
  };
  if (pid) {
    const inGame = game.seats.includes(pid);
    v.me = {
      inGame,
      alive: isAlive(game, pid),
      vote: phase === 'vote' ? game.votes[pid] || null : null,
      secret: inGame ? secretFor(game, pid) : null,
      // 법안은 지금 고르는 사람만 본다 (대표 3장, 부대표 2장)
      hand: (phase === 'pres' && pid === game.president) || (phase === 'deputy' && pid === game.nominee) ? [...game.hand] : null,
    };
  }
  if (phase === 'end') {
    Object.assign(v, {
      roles: game.roles,
      winner: game.winner,
      reason: game.reason,
      losers: game.seats.filter(id => teamOf(game.roles[id]) !== game.winner),
    });
  }
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
}

// 테스트용: 역할·더미·대표를 정해 두고 지목 단계부터 다시 시작한다.
function rig(game, ctx, { roles, deck, president, board, lastDeputy = null, tracker = 0 } = {}) {
  if (roles) game.roles = { ...roles };
  if (deck) {
    game.deck = [...deck];
    game.discard = [];
  }
  if (board) game.board = { ...board };
  game.lastDeputy = lastDeputy;
  game.tracker = tracker;
  game.news = [];
  if (president) game.presIdx = game.seats.indexOf(president) - 1;
  startNomination(game, ctx);
}

function setTimes(times) {
  Object.assign(TIMES, times);
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose, _test: { rolesFor, rig, setTimes, DECK } };
