'use strict';

const { shuffle, oneOf, setPhase, topOf } = require('./util');
const DATA = require('../data/image.json');

const PICK_MS = 15000;

const info = {
  key: 'image',
  title: '이미지 게임',
  tagline: '누가 제일 ~할 것 같아? 동시에 지목! 제일 많이 뽑힌 사람은?',
  minPlayers: 3,
  recommended: '3~10명',
  minutes: '10분',
};

const catalog = {};
const defaultSettings = { rounds: 10, spice: 'mild', penalty: 'none', penaltyText: '' };
const PENALTY_MAX = 20;

// 방장이 직접 쓰는 벌칙 글. 보이지 않는 글자(줄바꿈·제어 문자·방향 바꾸기 문자)는 빼고 20글자까지.
function cleanPenaltyText(raw) {
  if (typeof raw !== 'string') return '';
  const text = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim();
  return [...text].slice(0, PENALTY_MAX).join('').trim();
}

function normalizeSettings(s) {
  return {
    rounds: oneOf(Number(s.rounds), [5, 10, 15], 10),
    spice: oneOf(s.spice, ['mild', 'spicy'], 'mild'),
    penalty: oneOf(s.penalty, ['none', 'set'], 'none'),
    penaltyText: cleanPenaltyText(s.penaltyText),
  };
}

function create(ctx, settings) {
  const s = normalizeSettings(settings);
  const game = {
    settings: s,
    questions: shuffle(DATA[s.spice]).slice(0, s.rounds),
    index: -1,
    history: [], // 공개된 질문들 (q)
    phase: null,
    deadline: null,
    timer: null,
    q: null,
  };
  nextQuestion(game, ctx);
  return game;
}

// 질문이 시작될 때 있던 사람이 지목할 수 있고, 지목 대상도 된다.
function nextQuestion(game, ctx) {
  game.index += 1;
  if (game.index >= game.questions.length) return setPhase(game, ctx, 'final');
  game.q = { text: game.questions[game.index], players: ctx.connected().map(p => p.id), picks: {}, votes: null, penalized: null };
  setPhase(game, ctx, 'pick', PICK_MS, () => reveal(game, ctx));
}

function pickers(game, ctx) {
  return game.q.players.filter(ctx.isConnected);
}

function checkAll(game, ctx) {
  const list = pickers(game, ctx);
  if (list.length && list.every(id => game.q.picks[id])) reveal(game, ctx);
}

// 표를 가장 많이 받은 사람이 이번 질문의 주인공(벌칙 모드면 벌칙). 동률이면 모두. 아무도 안 골랐으면 없음.
function reveal(game, ctx) {
  const q = game.q;
  const votes = Object.fromEntries(q.players.map(id => [id, 0]));
  for (const target of Object.values(q.picks)) votes[target] = (votes[target] || 0) + 1;
  const max = Math.max(0, ...Object.values(votes));
  q.votes = votes;
  q.penalized = max > 0 ? Object.keys(votes).filter(id => votes[id] === max) : [];
  game.history.push(q);
  setPhase(game, ctx, 'reveal');
}

function penaltiesOf(game) {
  const counts = {};
  for (const q of game.history) for (const id of q.penalized) counts[id] = (counts[id] || 0) + 1;
  return counts;
}

// 뽑힌(벌칙) 횟수표. 많이 받은 순, 같으면 같은 등수.
function penaltyRows(game, ctx) {
  const counts = penaltiesOf(game);
  const rows = ctx.room.players
    .filter(p => !p.left || counts[p.id])
    .map(p => ({ id: p.id, count: counts[p.id] || 0 }))
    .sort((a, b) => b.count - a.count);
  rows.forEach((row, i) => {
    row.rank = i > 0 && rows[i - 1].count === row.count ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

function action(game, ctx, pid, msg, isHost) {
  const q = game.q;
  const hostDenied = { ok: false, error: '방장만 할 수 있어요.' };
  switch (msg.type) {
    case 'pick': {
      if (game.phase !== 'pick') return { ok: false };
      if (!q.players.includes(pid)) return { ok: false, error: '이번 질문은 구경만 할 수 있어요.' };
      const target = String(msg.target || '');
      if (!q.players.includes(target)) return { ok: false, error: '그 사람은 고를 수 없어요.' };
      q.picks[pid] = target;
      checkAll(game, ctx);
      return { ok: true };
    }

    case 'close':
      if (!isHost) return hostDenied;
      if (game.phase !== 'pick') return { ok: false };
      return reveal(game, ctx);

    case 'next':
      if (!isHost) return hostDenied;
      if (game.phase !== 'reveal') return { ok: false };
      if (game.index + 1 < game.questions.length && ctx.connected().length < info.minPlayers) {
        return { ok: false, error: `최소 ${info.minPlayers}명이 있어야 다음 질문을 할 수 있어요.` };
      }
      return nextQuestion(game, ctx);

    default:
      return { ok: false };
  }
}

function onPresence(game, ctx) {
  if (game.phase === 'pick') checkAll(game, ctx);
}

function view(game, ctx, pid) {
  const q = game.q;
  const v = {
    phase: game.phase,
    index: game.index,
    total: game.questions.length,
    spice: game.settings.spice,
    // 벌칙 없음이면 null, 벌칙 정하기면 방장이 쓴 글('' 이면 그냥 "벌칙!")
    penalty: game.settings.penalty === 'set' ? game.settings.penaltyText : null,
    deadline: game.deadline,
    penalties: penaltyRows(game, ctx),
  };
  if (game.phase !== 'final') {
    Object.assign(v, {
      question: q.text,
      candidates: q.players,
      pickedCount: Object.keys(q.picks).length,
      pickTotal: pickers(game, ctx).length,
    });
  }
  // 공개 전에는 내 선택만 알려 준다. 누가 누구를 골랐는지는 공개 때 모두에게.
  if (pid && game.phase !== 'final') {
    v.me = { inRound: q.players.includes(pid), pick: q.picks[pid] || null };
  }
  if (game.phase === 'reveal') {
    v.votes = q.players
      .map(id => ({ id, votes: q.votes[id] || 0, voters: q.players.filter(from => q.picks[from] === id) }))
      .sort((a, b) => b.votes - a.votes);
    v.picks = q.players.filter(id => q.picks[id]).map(id => ({ from: id, to: q.picks[id] }));
    v.penalized = q.penalized;
    v.noPick = q.players.filter(id => !q.picks[id]);
    v.last = game.index + 1 >= game.questions.length;
  }
  if (game.phase === 'final') v.kings = topOf(penaltiesOf(game));
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose };
