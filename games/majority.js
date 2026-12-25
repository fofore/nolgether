'use strict';

const { shuffle, oneOf, normalizeAnswer, setPhase, ranking, topOf } = require('./util');
const DATA = require('../data/majority.json');

const MAX_ANSWER = 15;

const info = {
  key: 'majority',
  title: '대세를 따르라',
  tagline: '다들 쓸 것 같은 답을 쓰세요! 혼자 튀면 짝짝이 양말 🧦',
  minPlayers: 3,
  recommended: '4~10명',
  minutes: '10분',
  kinds: ['meet', 'online'],
};

const catalog = { categories: DATA.categories.map(c => c.name) };
const defaultSettings = { count: 8, category: 'random', seconds: 30 };

function normalizeSettings(s) {
  return {
    count: oneOf(Number(s.count), [5, 8, 12], 8),
    category: oneOf(s.category, ['random', ...catalog.categories], 'random'),
    seconds: oneOf(Number(s.seconds), [20, 30, 45], 30),
  };
}

function create(ctx, settings) {
  const s = normalizeSettings(settings);
  const pool = DATA.categories
    .filter(c => s.category === 'random' || c.name === s.category)
    .flatMap(c => c.questions.map(text => ({ text, category: c.name })));
  const game = {
    settings: s,
    questions: shuffle(pool).slice(0, s.count),
    index: -1,
    history: [], // 공개된 문제들 (q)
    phase: null,
    deadline: null,
    timer: null,
    q: null,
  };
  nextQuestion(game, ctx);
  return game;
}

function nextQuestion(game, ctx) {
  game.index += 1;
  if (game.index >= game.questions.length) return setPhase(game, ctx, 'final');
  game.q = { ...game.questions[game.index], players: ctx.connected().map(p => p.id), answers: {}, groups: null };
  setPhase(game, ctx, 'answer', game.settings.seconds * 1000, () => reveal(game, ctx));
}

function answerers(game, ctx) {
  return game.q.players.filter(ctx.isConnected);
}

function checkAll(game, ctx) {
  const list = answerers(game, ctx);
  if (list.length && list.every(id => game.q.answers[id])) reveal(game, ctx);
}

// 띄어쓰기·대소문자·문장부호만 다른 답은 같은 묶음으로 친다. 나머지는 방장이 합친다.
function reveal(game, ctx) {
  const q = game.q;
  const byKey = new Map();
  for (const [id, text] of Object.entries(q.answers)) {
    const key = normalizeAnswer(text);
    if (!byKey.has(key)) byKey.set(key, { label: text, ids: [] });
    byKey.get(key).ids.push(id);
  }
  q.groups = [...byKey.values()];
  game.history.push(q);
  setPhase(game, ctx, 'reveal');
}

// 가장 많이 나온 답(2명 이상)이 대세. 동률이면 모두 대세.
function scoreOf(q) {
  const live = (q.groups || []).filter(g => g.ids.length);
  const max = Math.max(0, ...live.map(g => g.ids.length));
  const majority = max >= 2 ? live.filter(g => g.ids.length === max) : [];
  const lonely = live.filter(g => g.ids.length === 1);
  return {
    majority,
    points: Object.fromEntries(majority.flatMap(g => g.ids.map(id => [id, 1]))),
    // 혼자 다른 답을 쓴 사람이 딱 한 명일 때만 그 사람이 양말을 받는다.
    sockTo: majority.length && lonely.length === 1 ? lonely[0].ids[0] : null,
  };
}

function sockHolder(game) {
  let holder = null;
  for (const q of game.history) holder = scoreOf(q).sockTo || holder;
  return holder;
}

function scoresOf(game) {
  const scores = {};
  for (const q of game.history) {
    for (const [id, pts] of Object.entries(scoreOf(q).points)) scores[id] = (scores[id] || 0) + pts;
  }
  return scores;
}

function titlesOf(game) {
  const hits = {};
  const alone = {};
  for (const q of game.history) {
    for (const id of Object.keys(scoreOf(q).points)) hits[id] = (hits[id] || 0) + 1;
    for (const g of q.groups) if (g.ids.length === 1) alone[g.ids[0]] = (alone[g.ids[0]] || 0) + 1;
  }
  return [
    { title: '대세왕', desc: '대세 답을 가장 많이 맞힘', ids: topOf(hits) },
    { title: '독고다이', desc: '혼자만 다른 답을 가장 많이 씀', ids: topOf(alone) },
  ].filter(t => t.ids.length);
}

function action(game, ctx, pid, msg, isHost) {
  const q = game.q;
  const hostDenied = { ok: false, error: '방장만 할 수 있어요.' };
  switch (msg.type) {
    case 'answer': {
      if (game.phase !== 'answer') return { ok: false };
      if (!q.players.includes(pid)) return { ok: false, error: '이번 문제는 구경만 할 수 있어요.' };
      const text = String(msg.text || '').normalize('NFC').trim().slice(0, MAX_ANSWER);
      if (!normalizeAnswer(text)) return { ok: false, error: '답을 써 주세요.' };
      q.answers[pid] = text;
      checkAll(game, ctx);
      return { ok: true };
    }

    case 'close':
      if (!isHost) return hostDenied;
      if (game.phase !== 'answer') return { ok: false };
      return reveal(game, ctx);

    // 비슷한 답(후라이드·프라이드)을 방장이 한 묶음으로 합친다.
    case 'merge': {
      if (!isHost) return hostDenied;
      if (game.phase !== 'reveal') return { ok: false };
      const from = q.groups[Number(msg.from)];
      const into = q.groups[Number(msg.into)];
      if (!from || !into || from === into || !from.ids.length || !into.ids.length) return { ok: false };
      into.ids.push(...from.ids);
      if (!into.merged) into.merged = [];
      into.merged.push(from.label, ...(from.merged || []));
      from.ids = [];
      return { ok: true };
    }

    case 'next':
      if (!isHost) return hostDenied;
      if (game.phase !== 'reveal') return { ok: false };
      if (game.index + 1 < game.questions.length && ctx.connected().length < info.minPlayers) {
        return { ok: false, error: `최소 ${info.minPlayers}명이 있어야 다음 문제를 할 수 있어요.` };
      }
      return nextQuestion(game, ctx);

    default:
      return { ok: false };
  }
}

function onPresence(game, ctx) {
  if (game.phase === 'answer') checkAll(game, ctx);
}

function view(game, ctx, pid) {
  const q = game.q;
  const v = {
    phase: game.phase,
    index: game.index,
    total: game.questions.length,
    deadline: game.deadline,
    sock: sockHolder(game),
    ranking: ranking(scoresOf(game), ctx.room),
  };
  if (game.phase !== 'final') {
    Object.assign(v, {
      question: q.text,
      category: q.category,
      answeredCount: Object.keys(q.answers).length,
      answerTotal: answerers(game, ctx).length,
    });
  }
  if (pid && game.phase !== 'final') {
    v.me = { inRound: q.players.includes(pid), answer: q.answers[pid] || null };
  }
  if (game.phase === 'reveal') {
    const score = scoreOf(q);
    v.groups = q.groups
      .map((g, index) => ({ index, label: g.label, merged: g.merged || [], ids: g.ids, majority: score.majority.includes(g) }))
      .filter(g => g.ids.length)
      .sort((a, b) => b.ids.length - a.ids.length);
    v.points = score.points;
    v.sockTo = score.sockTo;
    v.noAnswer = q.players.filter(id => !q.answers[id]);
    v.last = game.index + 1 >= game.questions.length;
  }
  if (game.phase === 'final') v.titles = titlesOf(game);
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose, _test: { scoreOf } };
