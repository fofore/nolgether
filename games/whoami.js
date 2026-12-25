'use strict';

const { shuffle, oneOf, normalizeAnswer, setPhase, topOf, chosungOf } = require('./util');
const DATA = require('../data/whoami.json');

// 나는 누구게? 전용 쉬운 단어를 쓴다. "단어|허용답" 형식이라 다르게 불러도 정답 처리할 수 있다.
const CATEGORIES = DATA.categories.map(c => ({
  name: c.name,
  words: c.words.map(entry => {
    const [main, ...aliases] = entry.split('|');
    return { main, answers: [main, ...aliases], category: c.name };
  }),
}));

// 내 차례가 한 번 지날 때마다 힌트가 한 칸씩 열린다: 글자 수 → 초성 → 첫 글자
const HINT_LABELS = ['글자 수 힌트', '초성 힌트', '첫 글자 힌트'];
const MAX_HINT = HINT_LABELS.length - 1;

function hintOf(word, level) {
  const chars = [...word.main];
  let text;
  if (level === 0) text = chars.map(() => '○').join('');
  else if (level === 1) text = chosungOf(word.main);
  else text = chars[0] + chosungOf(chars.slice(1).join(''));
  return {
    level,
    text,
    length: chars.length,
    label: HINT_LABELS[level],
    next: level < MAX_HINT ? HINT_LABELS[level + 1] : null,
  };
}

const info = {
  key: 'whoami',
  title: '나는 누구게?',
  tagline: '내 단어만 몰라요! 질문으로 힌트를 얻어 내 단어를 맞혀보세요.',
  minPlayers: 2,
  recommended: '3~8명',
  minutes: '10분',
  kinds: ['meet', 'online'],
  call: true, // 말로 하는 게임: 멀리서는 통화를 켜고
};

const catalog = { categories: CATEGORIES.map(c => c.name), questions: DATA.questions };
const ANSWERS = ['yes', 'no', 'maybe'];
const defaultSettings = { category: 'random', turnSeconds: 60, penalty: 'none', level: 'normal' };
const OPTION_COUNT = 4; // 쉬움 모드 보기 수

function normalizeSettings(s) {
  return {
    category: oneOf(s.category, ['random', ...catalog.categories], 'random'),
    turnSeconds: oneOf(Number(s.turnSeconds), [0, 30, 60], 60),
    penalty: oneOf(s.penalty, ['none', 'skip'], 'none'),
    level: oneOf(s.level, ['normal', 'easy'], 'normal'),
  };
}

function create(ctx, settings) {
  const s = normalizeSettings(settings);
  const order = shuffle(ctx.connected().map(p => p.id));
  const pool = shuffle(CATEGORIES
    .filter(c => s.category === 'random' || c.name === s.category)
    .flatMap(c => c.words));
  const words = {};
  order.forEach((id, i) => { words[id] = pool[i % pool.length]; });
  // 쉬움 모드: 내 단어와 같은 주제의 다른 단어 3개를 섞어 보기 4개를 만든다.
  // 다른 사람 단어는 보기에서 빼서, 보이는 단어로 쉽게 지울 수 없게 한다.
  const options = {};
  if (s.level === 'easy') {
    const taken = new Set(Object.values(words).map(w => w.main));
    for (const id of order) {
      const word = words[id];
      const decoys = shuffle(CATEGORIES.find(c => c.name === word.category).words
        .map(w => w.main)
        .filter(main => !taken.has(main)))
        .slice(0, OPTION_COUNT - 1);
      options[id] = shuffle([word.main, ...decoys]);
    }
  }
  const game = {
    settings: s,
    order,
    words,
    options,
    turn: -1,
    solved: [],
    wrongs: [],
    skipNext: {},
    turnsDone: {},
    logs: {}, // 사람별 질문 기록: [{ text, answers: { 대답한 사람 id: yes|no|maybe } }]
    asking: null, // 지금 대답을 받는 질문 (logs 안의 항목)
    phase: null,
    deadline: null,
    timer: null,
  };
  nextTurn(game, ctx);
  return game;
}

function remaining(game) {
  return game.order.filter(id => !game.solved.includes(id));
}

function current(game) {
  return game.turn >= 0 ? game.order[game.turn] : null;
}

// 다음 차례를 찾는다. 맞힌 사람, 연결이 끊긴 사람, "한 번 쉬기"인 사람은 건너뛴다.
function nextTurn(game, ctx) {
  // 방금 차례가 끝난 사람은 힌트가 한 칸 열린다.
  const prev = current(game);
  if (prev !== null && !game.solved.includes(prev)) game.turnsDone[prev] = (game.turnsDone[prev] || 0) + 1;
  game.asking = null;
  if (remaining(game).length <= 1) return finish(game, ctx);
  for (let step = 0; step < game.order.length * 2; step++) {
    game.turn = (game.turn + 1) % game.order.length;
    const id = game.order[game.turn];
    if (game.solved.includes(id) || !ctx.isConnected(id)) continue;
    if (game.skipNext[id]) {
      delete game.skipNext[id];
      continue;
    }
    const ms = game.settings.turnSeconds * 1000;
    return setPhase(game, ctx, 'play', ms, () => nextTurn(game, ctx));
  }
  // 남은 사람이 모두 연결이 끊겼으면 기다린다.
  setPhase(game, ctx, 'play');
}

function finish(game, ctx) {
  game.turn = -1;
  setPhase(game, ctx, 'final');
}

function titlesOf(game) {
  const wrong = {};
  for (const w of game.wrongs) if (!w.accepted) wrong[w.id] = (wrong[w.id] || 0) + 1;
  return [
    { title: '추리왕', desc: '가장 먼저 자기 단어를 맞힘', ids: game.solved.slice(0, 1) },
    { title: '헛다리 장인', desc: '가장 많이 틀린 답을 외침', ids: topOf(wrong) },
  ].filter(t => t.ids.length);
}

function action(game, ctx, pid, msg, isHost) {
  const hostDenied = { ok: false, error: '방장만 할 수 있어요.' };
  const isTurn = game.phase === 'play' && current(game) === pid;
  switch (msg.type) {
    case 'guess': {
      if (!isTurn) return { ok: false, error: '내 차례에만 맞힐 수 있어요.' };
      const text = String(msg.text || '').normalize('NFC').trim().slice(0, 30);
      if (!text) return { ok: false, error: '단어를 입력해 주세요.' };
      const word = game.words[pid];
      const correct = word.answers.some(a => normalizeAnswer(a) === normalizeAnswer(text));
      if (correct) {
        game.solved.push(pid);
      } else {
        game.wrongs.push({ id: pid, text });
        if (game.settings.penalty === 'skip') game.skipNext[pid] = true;
      }
      nextTurn(game, ctx);
      return { ok: true, verdict: correct ? 'correct' : 'wrong', rank: correct ? game.solved.length : null };
    }

    // 내 차례에 예/아니오 질문을 하나 올린다. 다른 사람들이 폰으로 대답하면 내 기록에 남는다.
    case 'ask': {
      if (!isTurn) return { ok: false, error: '내 차례에만 질문할 수 있어요.' };
      if (game.asking) return { ok: false, error: '이번 차례에는 이미 질문했어요.' };
      const text = String(msg.text || '').normalize('NFC').trim().slice(0, 40);
      if (!text) return { ok: false, error: '질문을 골라 주세요.' };
      const entry = { text, answers: {} };
      (game.logs[pid] = game.logs[pid] || []).push(entry);
      game.asking = entry;
      return { ok: true };
    }

    case 'answer': {
      if (game.phase !== 'play' || !game.asking) return { ok: false };
      if (pid === current(game) || !game.order.includes(pid)) return { ok: false };
      if (!ANSWERS.includes(msg.value)) return { ok: false };
      game.asking.answers[pid] = msg.value;
      return { ok: true };
    }

    // 방장 인정: 틀린 답이 사실상 맞으면(다른 말로 부름 등) 방장이 정답으로 바꿔 준다.
    case 'accept': {
      if (!isHost) return hostDenied;
      if (game.phase !== 'play') return { ok: false };
      const wrong = game.wrongs[Number(msg.index)];
      if (!wrong || wrong.accepted || game.solved.includes(wrong.id)) return { ok: false };
      if (wrong.id === pid) return { ok: false, error: '내 답은 인정할 수 없어요.' };
      wrong.accepted = true;
      game.solved.push(wrong.id);
      delete game.skipNext[wrong.id];
      if (current(game) === wrong.id || remaining(game).length <= 1) nextTurn(game, ctx);
      return { ok: true };
    }

    // 질문만 하고 다음 사람에게 넘긴다.
    case 'pass':
      if (!isTurn && !isHost) return { ok: false };
      if (game.phase !== 'play') return { ok: false };
      return nextTurn(game, ctx);

    case 'end':
      if (!isHost) return hostDenied;
      if (game.phase !== 'play') return { ok: false };
      return finish(game, ctx);

    default:
      return { ok: false };
  }
}

function onPresence(game, ctx) {
  if (game.phase !== 'play') return;
  const now = current(game);
  if (now === null || !ctx.isConnected(now)) nextTurn(game, ctx);
}

function countsOf(entry) {
  const counts = { yes: 0, no: 0, maybe: 0 };
  for (const value of Object.values(entry.answers)) counts[value]++;
  // 예·아니오 중 더 많은 쪽, 같거나 애매가 많으면 애매
  let result = 'maybe';
  if (counts.yes > counts.no && counts.yes >= counts.maybe) result = 'yes';
  else if (counts.no > counts.yes && counts.no >= counts.maybe) result = 'no';
  return { text: entry.text, ...counts, result };
}

function view(game, ctx, pid) {
  const done = game.phase === 'final';
  const mixed = game.settings.category === 'random';
  const cards = game.order.map(id => {
    const word = game.words[id];
    const rank = game.solved.indexOf(id) + 1;
    // 내 단어는 맞히기 전까지 안 보인다. 큰 화면(pid 없음)에는 맞힌 사람 단어만 보인다.
    const visible = done || rank > 0 || (pid && id !== pid);
    return {
      id,
      word: visible ? word.main : null,
      category: visible || (mixed && id === pid) ? word.category : null,
      rank: rank || null,
      hint: visible ? null : hintOf(word, Math.min(MAX_HINT, game.turnsDone[id] || 0)),
    };
  });
  const v = {
    phase: game.phase,
    current: current(game),
    currentAway: game.phase === 'play' && current(game) !== null && Boolean(ctx.isAway && ctx.isAway(current(game))),
    deadline: game.deadline,
    cards,
    solved: game.solved,
    remaining: remaining(game),
    wrongs: game.wrongs.map((w, index) => ({ ...w, index, canAccept: !done && !w.accepted && !game.solved.includes(w.id) })).slice(-8),
    mixed,
    category: mixed ? null : game.settings.category,
    penalty: game.settings.penalty,
    asking: game.asking ? { by: current(game), ...countsOf(game.asking), mine: (pid && game.asking.answers[pid]) || null } : null,
    logs: Object.fromEntries(Object.entries(game.logs).map(([id, list]) => [id, list.map(countsOf)])),
  };
  if (pid && game.order.includes(pid)) {
    const rank = game.solved.indexOf(pid) + 1;
    v.me = {
      isTurn: game.phase === 'play' && current(game) === pid,
      rank: rank || null,
      skipping: Boolean(game.skipNext[pid]),
      options: game.options[pid] || null,
      tried: game.wrongs.filter(w => w.id === pid).map(w => w.text),
    };
  }
  if (done) {
    const left = remaining(game);
    v.loser = left.length === 1 ? left[0] : null;
    v.titles = titlesOf(game);
  }
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose, _test: { hintOf } };
