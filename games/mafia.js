'use strict';

const { shuffle, oneOf, setPhase, ranking, topOf } = require('./util');

const NIGHT_MS = 30000;
const VOTE_MS = 45000;
const WIN_POINTS = 1;

const info = {
  key: 'mafia',
  title: '하룻밤 마피아',
  tagline: '밤은 딱 한 번! 마피아를 한 명이라도 찾아내면 시민 승리예요.',
  minPlayers: 4,
  recommended: '4~10명',
  minutes: '15분',
  kinds: ['meet'],
};

const catalog = {};
const defaultSettings = { rounds: 3, talkSeconds: 180 };

function normalizeSettings(s) {
  return {
    rounds: oneOf(Number(s.rounds), [1, 3, 5], 3),
    talkSeconds: oneOf(Number(s.talkSeconds), [120, 180, 300], 180),
  };
}

const TEAM = { mafia: 'mafia', police: 'citizens', doctor: 'citizens', citizen: 'citizens' };

// 인원에 따라 역할을 나눈다: 4~5명은 마피아 1·경찰 1, 6명부터는 마피아 2·경찰 1·의사 1
function rolesFor(count) {
  const roles = count >= 6 ? ['mafia', 'mafia', 'police', 'doctor'] : ['mafia', 'police'];
  while (roles.length < count) roles.push('citizen');
  return shuffle(roles);
}

function create(ctx, settings) {
  const game = {
    settings: normalizeSettings(settings),
    round: 0,
    history: [],
    phase: null,
    deadline: null,
    timer: null,
    r: null,
  };
  startRound(game, ctx);
  return game;
}

function startRound(game, ctx) {
  const ids = shuffle(ctx.connected().map(p => p.id));
  const roles = rolesFor(ids.length);
  game.round += 1;
  game.r = {
    participants: ids,
    roles: Object.fromEntries(ids.map((id, i) => [id, roles[i]])),
    picks: {}, // 밤에 고른 사람 (역할마다 뜻이 다름)
    killed: null, // 밤에 마피아에게 당한 사람
    saved: false, // 의사가 살렸는지
    votes: {},
    tally: null,
    executed: null,
    winner: null,
  };
  setPhase(game, ctx, 'night', NIGHT_MS, () => endNight(game, ctx));
}

const roleOf = (r, id) => r.roles[id];
const idsWith = (r, role) => r.participants.filter(id => r.roles[id] === role);
const alive = r => r.participants.filter(id => id !== r.killed);

// 밤에는 모두가 한 명씩 고른다. 시민도 고르게 해서 손 움직임으로 역할이 들키지 않게 한다.
function nightActors(game, ctx) {
  return game.r.participants.filter(ctx.isConnected);
}

function checkNight(game, ctx) {
  const list = nightActors(game, ctx);
  if (list.length && list.every(id => game.r.picks[id])) endNight(game, ctx);
}

// 마피아가 고른 사람 중 가장 많이 고른 사람이 대상. 갈리면 그중 한 명.
function mafiaTarget(r) {
  const counts = {};
  for (const id of idsWith(r, 'mafia')) {
    const target = r.picks[id];
    if (target) counts[target] = (counts[target] || 0) + 1;
  }
  const top = topOf(counts);
  return top.length ? shuffle(top)[0] : null;
}

function endNight(game, ctx) {
  const r = game.r;
  const target = mafiaTarget(r);
  const doctor = idsWith(r, 'doctor')[0];
  const savedId = doctor ? r.picks[doctor] : null;
  if (target && target === savedId) r.saved = true;
  else r.killed = target;
  setPhase(game, ctx, 'morning');
}

function voters(game, ctx) {
  return alive(game.r).filter(ctx.isConnected);
}

function openVote(game, ctx) {
  game.r.votes = {};
  setPhase(game, ctx, 'vote', VOTE_MS, () => tallyVotes(game, ctx));
}

function checkVotes(game, ctx) {
  const list = voters(game, ctx);
  if (list.length && list.every(id => game.r.votes[id])) tallyVotes(game, ctx);
}

// 가장 많이 뽑힌 사람이 나간다. 동표거나 아무도 안 뽑으면 아무도 안 나간다.
// 마피아가 한 명이라도 나가면 시민 승리, 아니면 마피아 승리.
function tallyVotes(game, ctx) {
  const r = game.r;
  const counts = {};
  for (const target of Object.values(r.votes)) counts[target] = (counts[target] || 0) + 1;
  r.tally = alive(r).map(id => ({ id, votes: counts[id] || 0 })).sort((a, b) => b.votes - a.votes);
  const top = topOf(counts);
  r.executed = top.length === 1 ? top[0] : null;
  r.winner = r.executed && roleOf(r, r.executed) === 'mafia' ? 'citizens' : 'mafia';
  game.history.push(r);
  setPhase(game, ctx, 'result');
}

function roundPoints(r) {
  const points = {};
  for (const id of r.participants) if (TEAM[r.roles[id]] === r.winner) points[id] = WIN_POINTS;
  return points;
}

function scoresOf(game) {
  const scores = {};
  for (const r of game.history) {
    for (const [id, pts] of Object.entries(roundPoints(r))) scores[id] = (scores[id] || 0) + pts;
  }
  return scores;
}

function titlesOf(game) {
  const mafiaWins = {};
  const sharp = {};
  const framed = {};
  for (const r of game.history) {
    if (r.winner === 'mafia') for (const id of idsWith(r, 'mafia')) mafiaWins[id] = (mafiaWins[id] || 0) + 1;
    for (const [voter, target] of Object.entries(r.votes)) {
      if (TEAM[r.roles[voter]] === 'citizens' && r.roles[target] === 'mafia') sharp[voter] = (sharp[voter] || 0) + 1;
    }
    if (r.executed && r.roles[r.executed] !== 'mafia') framed[r.executed] = (framed[r.executed] || 0) + 1;
  }
  return [
    { title: '마피아 장인', desc: '마피아로 가장 많이 이김', ids: topOf(mafiaWins) },
    { title: '눈치왕', desc: '마피아에게 가장 많이 투표함', ids: topOf(sharp) },
    { title: '억울한 시민', desc: '시민인데 쫓겨남', ids: topOf(framed) },
  ].filter(t => t.ids.length);
}

function action(game, ctx, pid, msg, isHost) {
  const r = game.r;
  const hostDenied = { ok: false, error: '방장만 할 수 있어요.' };
  switch (msg.type) {
    case 'pick': {
      if (game.phase !== 'night') return { ok: false };
      if (!r.participants.includes(pid)) return { ok: false, error: '이번 판은 구경만 할 수 있어요.' };
      const target = msg.target;
      if (!r.participants.includes(target) || target === pid) return { ok: false };
      const role = roleOf(r, pid);
      if (role === 'mafia' && roleOf(r, target) === 'mafia') return { ok: false, error: '같은 편은 고를 수 없어요.' };
      if (role === 'police' && r.picks[pid]) return { ok: false, error: '경찰은 한 번만 확인할 수 있어요.' };
      r.picks[pid] = target;
      return checkNight(game, ctx);
    }

    case 'endNight':
      if (!isHost) return hostDenied;
      if (game.phase !== 'night') return { ok: false };
      return endNight(game, ctx);

    case 'startTalk':
      if (!isHost) return hostDenied;
      if (game.phase !== 'morning') return { ok: false };
      return setPhase(game, ctx, 'talk', game.settings.talkSeconds * 1000, () => openVote(game, ctx));

    case 'startVote':
      if (!isHost) return hostDenied;
      if (game.phase !== 'talk') return { ok: false };
      return openVote(game, ctx);

    case 'vote':
      if (game.phase !== 'vote') return { ok: false };
      if (!alive(r).includes(pid)) return { ok: false, error: '당한 사람은 투표할 수 없어요.' };
      if (msg.target === pid || !alive(r).includes(msg.target)) return { ok: false };
      r.votes[pid] = msg.target;
      return checkVotes(game, ctx);

    case 'closeVote':
      if (!isHost) return hostDenied;
      if (game.phase !== 'vote') return { ok: false };
      return tallyVotes(game, ctx);

    case 'next':
      if (!isHost) return hostDenied;
      if (game.phase !== 'result') return { ok: false };
      if (game.round >= game.settings.rounds) return setPhase(game, ctx, 'final');
      if (ctx.connected().length < info.minPlayers) return { ok: false, error: `최소 ${info.minPlayers}명이 있어야 다음 판을 할 수 있어요.` };
      return startRound(game, ctx);

    default:
      return { ok: false };
  }
}

function onPresence(game, ctx) {
  if (game.phase === 'night') checkNight(game, ctx);
  if (game.phase === 'vote') checkVotes(game, ctx);
}

// 내 역할 카드에 들어갈 비밀 정보. 꾹 누를 때만 보인다.
function secretFor(r, pid, phase) {
  const role = roleOf(r, pid);
  const s = { role, pick: r.picks[pid] || null };
  if (role === 'mafia') {
    s.mates = idsWith(r, 'mafia').filter(id => id !== pid);
    s.matePicks = Object.fromEntries(s.mates.map(id => [id, r.picks[id] || null]));
  }
  if (role === 'police' && r.picks[pid]) s.checked = { id: r.picks[pid], mafia: roleOf(r, r.picks[pid]) === 'mafia' };
  if (role === 'doctor' && phase !== 'night') s.savedSomeone = r.saved;
  return s;
}

function view(game, ctx, pid) {
  const r = game.r;
  const done = game.phase === 'result' || game.phase === 'final';
  const v = {
    phase: game.phase,
    round: game.round,
    rounds: game.settings.rounds,
    deadline: game.deadline,
    participants: r.participants,
    alive: alive(r),
    nightDone: game.phase === 'night' ? Object.keys(r.picks).length : null,
    nightTotal: nightActors(game, ctx).length,
    mafiaCount: idsWith(r, 'mafia').length,
    hasDoctor: idsWith(r, 'doctor').length > 0,
    votedCount: Object.keys(r.votes).length,
    voterCount: voters(game, ctx).length,
    ranking: ranking(scoresOf(game), ctx.room),
  };
  if (game.phase !== 'night') {
    v.killed = r.killed;
    v.saved = r.saved;
  }
  if (pid) {
    const inRound = r.participants.includes(pid);
    v.me = {
      inRound,
      dead: inRound && r.killed === pid && game.phase !== 'night',
      secret: inRound ? secretFor(r, pid, game.phase) : null,
      vote: r.votes[pid] || null,
    };
  }
  if (done) {
    Object.assign(v, {
      roles: r.roles,
      picks: r.picks,
      tally: r.tally,
      votes: r.votes,
      executed: r.executed,
      winner: r.winner,
      points: roundPoints(r),
      lastRound: game.round >= game.settings.rounds,
    });
  }
  if (game.phase === 'final') v.titles = titlesOf(game);
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose, _test: { rolesFor } };
