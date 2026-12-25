'use strict';

const { shuffle, pick, oneOf, normalizeAnswer, setPhase, ranking, topOf } = require('./util');
const WORDS = require('../data/whoami.json');
const DATA = require('../data/ghost.json');

const VOTE_MS = 20000; // 질문 카드 4장을 읽고 고를 시간. 모두 투표하면 바로 넘어간다
const WRITE_MS = 45000; // 유령이 답을 쓰는 시간
const GUESS_MS = 15000; // [그만!] 또는 다 쓴 뒤 정답을 쓸 시간
const MAX_QUESTIONS = 8;
const CARD_COUNT = 4;
const MAX_STROKES = 24;
const WIN_POINTS = 2;
const GHOST_POINTS = 1;

const info = {
  key: 'ghost',
  title: '유령 받아쓰기',
  tagline: '유령이 답을 한 획씩 써요. 비밀 단어를 먼저 맞히세요!',
  minPlayers: 3,
  recommended: '4~10명',
  minutes: '10분',
  kinds: ['meet'],
};

const catalog = {};
const defaultSettings = { mode: 'solo', rounds: 3, level: 'easy' };

function normalizeSettings(s) {
  return {
    rounds: oneOf(Number(s.rounds), [1, 3, 5], 3),
    level: oneOf(s.level, ['easy', 'normal'], 'easy'), // 쉬움: 주제를 알려 줌, 일반: 주제 비밀
    mode: oneOf(s.mode, ['solo', 'team'], 'solo'), // 개인전 / 팀전
  };
}

const WORD_POOL = WORDS.categories.flatMap(c => c.words.map(entry => {
  const [main, ...aliases] = entry.split('|');
  return { main, answers: [main, ...aliases], category: c.name };
}));

// ---------------------------------------------------------------- 자음·모음 한 획씩 합치기
// 휴대폰 한글 자판처럼 자음·모음을 차례로 넣으면 글자로 합쳐진다. 예) ㅃㅏㄹㄱㅏㅇ → 빨강

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const VOWEL_PAIRS = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
const FINAL_PAIRS = { 'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ' };
const SPLIT_FINAL = Object.fromEntries(Object.entries(FINAL_PAIRS).map(([pair, f]) => [f, [...pair]]));
const KEYS = new Set([...CHO, ...JUNG, ' ']);

const isVowel = j => JUNG.includes(j);

// 화면에는 유령이 누른 자음·모음을 합치지 않고 그대로 보여 준다. 띄어쓰기는 '/'. 예) ㅂ ㅏ ㄹ / ㄱ ㅏ
function inkOf(list) {
  return list.map(j => (j === ' ' ? '/' : j)).join(' ');
}

function composeJamo(list) {
  let out = '';
  let cur = null; // { cho, jung, jong }
  const flush = () => {
    if (!cur) return;
    if (cur.cho && cur.jung) {
      out += String.fromCharCode(0xac00 + CHO.indexOf(cur.cho) * 588 + JUNG.indexOf(cur.jung) * 28 + JONG.indexOf(cur.jong || ''));
    } else out += cur.cho || cur.jung;
    cur = null;
  };
  for (const j of list) {
    if (!KEYS.has(j) || j === ' ') {
      flush();
      out += j;
    } else if (!isVowel(j)) {
      if (cur && cur.cho && cur.jung && !cur.jong && JONG.includes(j)) cur.jong = j;
      else if (cur && cur.jong && FINAL_PAIRS[cur.jong + j]) cur.jong = FINAL_PAIRS[cur.jong + j];
      else {
        flush();
        cur = { cho: j };
      }
    } else if (cur && cur.jong) {
      // 받침 뒤에 모음이 오면 받침이 다음 글자 첫소리로 넘어간다. 빨ㄱ + ㅏ → 빨가
      const split = SPLIT_FINAL[cur.jong];
      const next = split ? split[1] : cur.jong;
      cur.jong = split ? split[0] : '';
      flush();
      cur = { cho: next, jung: j };
    } else if (cur && cur.jung && VOWEL_PAIRS[cur.jung + j]) {
      cur.jung = VOWEL_PAIRS[cur.jung + j];
    } else if (cur && cur.cho && !cur.jung) {
      cur.jung = j;
    } else {
      flush();
      cur = { jung: j };
    }
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- 진행

function create(ctx, settings) {
  const s = normalizeSettings(settings);
  if (s.mode === 'team') return createTeam(ctx, s);
  const game = {
    mode: 'solo',
    settings: s,
    order: shuffle(ctx.connected().map(p => p.id)),
    round: 0,
    usedWords: [],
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
  // 유령은 돌아가며 한 명. 연결이 끊긴 사람은 건너뛴다.
  let ghost = null;
  for (let i = 0; i < game.order.length && !ghost; i++) {
    const id = game.order[(game.round + i) % game.order.length];
    if (ctx.isConnected(id)) ghost = id;
  }
  if (!ghost) ghost = ctx.connected()[0].id;
  const pool = WORD_POOL.filter(w => !game.usedWords.includes(w.main));
  const word = pick(pool.length ? pool : WORD_POOL);
  game.usedWords.push(word.main);
  game.round += 1;
  game.r = {
    ghost,
    word,
    players: ctx.connected().map(p => p.id).filter(id => id !== ghost),
    usedCards: [],
    asked: [], // 지난 질문: { question, shown, guesses }
    q: null,
    winner: null,
  };
  startQuestion(game, ctx);
}

function guessers(game, ctx) {
  return game.r.players.filter(ctx.isConnected);
}

function startQuestion(game, ctx) {
  const r = game.r;
  if (r.asked.length >= MAX_QUESTIONS) return finishRound(game, ctx);
  let pool = DATA.questions.filter(q => !r.usedCards.includes(q));
  if (pool.length < CARD_COUNT) pool = DATA.questions;
  r.q = {
    cards: shuffle(pool).slice(0, CARD_COUNT),
    votes: {},
    question: null,
    jamo: [],
    writing: false,
    stopped: false,
    stoppedBy: null,
    done: false,
    guessed: {}, // 이번 질문에 정답을 써 본 사람: 쓴 답 (질문마다 한 번)
  };
  setPhase(game, ctx, 'vote', VOTE_MS, () => closeVote(game, ctx));
}

function checkVotes(game, ctx) {
  const list = guessers(game, ctx);
  if (list.length && list.every(id => game.r.q.votes[id] !== undefined)) closeVote(game, ctx);
}

// 질문 카드 3장 중 표를 가장 많이 받은 것. 동표면 그중 하나.
function closeVote(game, ctx) {
  const q = game.r.q;
  const counts = {};
  for (const i of Object.values(q.votes)) counts[i] = (counts[i] || 0) + 1;
  const top = topOf(counts);
  q.question = q.cards[top.length ? Number(pick(top)) : 0];
  game.r.usedCards.push(q.question);
  q.writing = true;
  setPhase(game, ctx, 'ink', WRITE_MS, () => openGuessWindow(game, ctx));
}

// 유령이 다 쓰거나, 누가 [그만!]을 누르거나, 쓰는 시간이 끝나면 정답 쓸 시간만 남는다.
function openGuessWindow(game, ctx) {
  game.r.q.writing = false;
  setPhase(game, ctx, 'ink', GUESS_MS, () => endQuestion(game, ctx));
}

function endQuestion(game, ctx) {
  const r = game.r;
  const q = r.q;
  if (q.question) r.asked.push({ question: q.question, shown: inkOf(q.jamo), guesses: q.guessed, stoppedBy: q.stoppedBy });
  if (r.winner) return finishRound(game, ctx);
  startQuestion(game, ctx);
}

function finishRound(game, ctx) {
  game.history.push(game.r);
  setPhase(game, ctx, 'result');
}

function roundPoints(r) {
  if (!r.winner) return {};
  return { [r.winner]: WIN_POINTS, [r.ghost]: GHOST_POINTS };
}

function scoresOf(game) {
  const scores = {};
  for (const r of game.history) {
    for (const [id, pts] of Object.entries(roundPoints(r))) scores[id] = (scores[id] || 0) + pts;
  }
  return scores;
}

function titlesOf(game) {
  const wins = {};
  const ghostWins = {};
  for (const r of game.history) {
    if (!r.winner) continue;
    wins[r.winner] = (wins[r.winner] || 0) + 1;
    ghostWins[r.ghost] = (ghostWins[r.ghost] || 0) + 1;
  }
  return [
    { title: '받아쓰기 달인', desc: '비밀 단어를 가장 많이 맞힘', ids: topOf(wins) },
    { title: '친절한 유령', desc: '유령일 때 가장 많이 맞히게 함', ids: topOf(ghostWins) },
  ].filter(t => t.ids.length);
}

function action(game, ctx, pid, msg, isHost) {
  if (game.mode === 'team') return teamAction(game, ctx, pid, msg, isHost);
  const r = game.r;
  const q = r.q;
  const hostDenied = { ok: false, error: '방장만 할 수 있어요.' };
  const isGuesser = r.players.includes(pid);
  switch (msg.type) {
    case 'vote': {
      if (game.phase !== 'vote' || !isGuesser) return { ok: false };
      const i = Number(msg.index);
      if (!(i >= 0 && i < q.cards.length)) return { ok: false };
      q.votes[pid] = i;
      return checkVotes(game, ctx);
    }

    // 유령이 자음이나 모음을 하나 쓴다. 바로 모두에게 보인다. 지울 수 없다.
    case 'jamo': {
      if (game.phase !== 'ink' || pid !== r.ghost || !q.writing) return { ok: false };
      const j = String(msg.text || '');
      if (!KEYS.has(j)) return { ok: false };
      if (q.jamo.length >= MAX_STROKES) return { ok: false, error: '더 쓸 수 없어요.' };
      const next = composeJamo([...q.jamo, j]);
      const said = normalizeAnswer(next);
      if (r.word.answers.some(a => said.includes(normalizeAnswer(a)))) return { ok: false, error: '비밀 단어는 쓸 수 없어요.' };
      q.jamo.push(j);
      return { ok: true };
    }

    case 'done':
      if (game.phase !== 'ink' || pid !== r.ghost || !q.writing || !q.jamo.length) return { ok: false };
      q.done = true;
      return openGuessWindow(game, ctx);

    // 알 것 같으면 유령이 더 못 쓰게 멈춘다. 더 쓰면 남들도 알게 되니까.
    case 'stop':
      if (game.phase !== 'ink' || !isGuesser || !q.writing || !q.jamo.length) return { ok: false };
      q.stopped = true;
      q.stoppedBy = pid;
      return openGuessWindow(game, ctx);

    case 'guess': {
      if (game.phase !== 'ink' || !isGuesser) return { ok: false };
      if (q.guessed[pid] !== undefined) return { ok: false, error: '이번 질문에서는 이미 맞혀 봤어요.' };
      const text = String(msg.text || '').normalize('NFC').trim().slice(0, 20);
      if (!normalizeAnswer(text)) return { ok: false, error: '정답을 써 주세요.' };
      q.guessed[pid] = text;
      const correct = r.word.answers.some(a => normalizeAnswer(a) === normalizeAnswer(text));
      if (correct) {
        r.winner = pid;
        endQuestion(game, ctx);
      } else if (guessers(game, ctx).every(id => q.guessed[id] !== undefined)) {
        endQuestion(game, ctx);
      }
      return { ok: true, verdict: correct ? 'correct' : 'wrong' };
    }

    case 'skip':
      if (!isHost) return hostDenied;
      if (game.phase === 'vote') return closeVote(game, ctx);
      if (game.phase === 'ink') return endQuestion(game, ctx);
      return { ok: false };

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
  if (game.mode === 'team') {
    if (game.phase === 'vote') checkTeamVotes(game, ctx);
    return;
  }
  if (game.phase === 'vote') checkVotes(game, ctx);
}

function view(game, ctx, pid) {
  if (game.mode === 'team') return teamView(game, ctx, pid);
  const r = game.r;
  const q = r.q;
  const done = game.phase === 'result' || game.phase === 'final';
  const v = {
    phase: game.phase,
    round: game.round,
    rounds: game.settings.rounds,
    ghost: r.ghost,
    level: game.settings.level,
    // 일반 난이도에서는 주제를 유령만 안다. 판이 끝나면 모두에게 공개.
    category: game.settings.level === 'easy' || pid === r.ghost || done ? r.word.category : null,
    qNumber: Math.min(r.asked.length + 1, MAX_QUESTIONS),
    qMax: MAX_QUESTIONS,
    deadline: game.deadline,
    asked: r.asked.map(a => ({ question: a.question, shown: a.shown, guesses: a.guesses })),
    ranking: ranking(scoresOf(game), ctx.room),
  };
  if (!done && q) {
    Object.assign(v, {
      cards: q.cards,
      votedCount: Object.keys(q.votes).length,
      voterCount: guessers(game, ctx).length,
      question: q.question,
      ink: inkOf(q.jamo),
      strokes: q.jamo.length,
      writing: q.writing,
      stopped: q.stopped,
      stoppedBy: q.stoppedBy,
      finished: q.done,
      guessed: q.guessed,
    });
  }
  if (pid) {
    v.me = {
      isGhost: pid === r.ghost,
      isGuesser: r.players.includes(pid),
      vote: q && q.votes[pid] !== undefined ? q.votes[pid] : null,
      guess: q && q.guessed[pid] !== undefined ? q.guessed[pid] : null,
    };
    if (pid === r.ghost) v.me.word = r.word.main;
  }
  if (done) {
    v.word = r.word.main;
    v.winner = r.winner;
    v.points = roundPoints(r);
    v.lastRound = game.round >= game.settings.rounds;
  }
  if (game.phase === 'final') v.titles = titlesOf(game);
  return v;
}

function dispose(game) {
  clearTimeout(game.timer);
}

// ================================================================ 팀전
// 두 팀(A=🟠, B=🔵)이 번갈아 묻는다. 팀마다 유령이 한 명씩 있고 둘 다 같은 비밀 단어를 안다.
// 차례인 팀만 질문을 알고, 상대 팀은 질문은 모른 채 유령이 쓰는 획만 본다.
// 정답은 차례인 팀이 한 번(팀원 누구든 먼저 쓴 답이 팀 답). 먼저 맞힌 팀의 팀원 모두 +1.

const TEAM_KEYS = ['A', 'B'];
const TEAM_TURNS = 6; // 팀마다 차례 수. 둘 다 다 쓰면 무승부
const TEAM_MIN = 4;

function splitTeams(ids) {
  const order = shuffle(ids);
  const half = Math.ceil(order.length / 2);
  return { A: order.slice(0, half), B: order.slice(half) };
}

function teamOf(game, id) {
  return TEAM_KEYS.find(t => game.teams[t].includes(id)) || null;
}

function createTeam(ctx, settings) {
  const game = {
    mode: 'team',
    settings,
    teams: splitTeams(ctx.connected().map(p => p.id)),
    round: 0,
    usedWords: [],
    history: [],
    phase: null,
    deadline: null,
    timer: null,
    r: null,
  };
  // 시작 전에 팀을 보여 주고, 방장이 섞거나 시작한다.
  setPhase(game, ctx, 'teams');
  return game;
}

function teamGhost(game, team, ctx) {
  const list = game.teams[team];
  for (let i = 0; i < list.length; i++) {
    const id = list[(game.round - 1 + i) % list.length];
    if (ctx.isConnected(id)) return id;
  }
  return list[0];
}

function startTeamRound(game, ctx) {
  const pool = WORD_POOL.filter(w => !game.usedWords.includes(w.main));
  const word = pick(pool.length ? pool : WORD_POOL);
  game.usedWords.push(word.main);
  game.round += 1;
  game.r = {
    word,
    ghosts: { A: teamGhost(game, 'A', ctx), B: teamGhost(game, 'B', ctx) },
    members: { A: [...game.teams.A], B: [...game.teams.B] },
    turnTeam: game.round % 2 ? 'A' : 'B', // 판마다 먼저 하는 팀을 바꾼다
    turns: { A: 0, B: 0 },
    usedCards: [],
    asked: [], // { team, question, shown, guess, correct }
    q: null,
    winnerTeam: null,
  };
  startTeamTurn(game, ctx);
}

// 차례인 팀에서 유령을 뺀 사람들
function teamGuessers(game, team, ctx) {
  const r = game.r;
  return r.members[team].filter(id => id !== r.ghosts[team] && ctx.isConnected(id));
}

function startTeamTurn(game, ctx) {
  const r = game.r;
  if (r.turns.A >= TEAM_TURNS && r.turns.B >= TEAM_TURNS) return finishTeamRound(game, ctx);
  const team = r.turnTeam;
  r.turns[team] += 1;
  let pool = DATA.questions.filter(q => !r.usedCards.includes(q));
  if (pool.length < CARD_COUNT) pool = DATA.questions;
  r.q = {
    team,
    cards: shuffle(pool).slice(0, CARD_COUNT),
    votes: {},
    question: null,
    jamo: [],
    writing: false,
    stopped: false,
    stoppedBy: null,
    done: false,
    guess: null,
    guessBy: null,
  };
  setPhase(game, ctx, 'vote', VOTE_MS, () => closeTeamVote(game, ctx));
}

function checkTeamVotes(game, ctx) {
  const q = game.r.q;
  const list = teamGuessers(game, q.team, ctx);
  if (list.length && list.every(id => q.votes[id] !== undefined)) closeTeamVote(game, ctx);
}

function closeTeamVote(game, ctx) {
  const q = game.r.q;
  const counts = {};
  for (const i of Object.values(q.votes)) counts[i] = (counts[i] || 0) + 1;
  const top = topOf(counts);
  q.question = q.cards[top.length ? Number(pick(top)) : 0];
  game.r.usedCards.push(q.question);
  q.writing = true;
  setPhase(game, ctx, 'ink', WRITE_MS, () => openTeamGuess(game, ctx));
}

function openTeamGuess(game, ctx) {
  game.r.q.writing = false;
  setPhase(game, ctx, 'ink', GUESS_MS, () => endTeamTurn(game, ctx));
}

function endTeamTurn(game, ctx) {
  const r = game.r;
  const q = r.q;
  if (q.question) {
    r.asked.push({ team: q.team, question: q.question, shown: inkOf(q.jamo), guess: q.guess, correct: Boolean(r.winnerTeam) && q.guess !== null });
  }
  if (r.winnerTeam) return finishTeamRound(game, ctx);
  r.turnTeam = q.team === 'A' ? 'B' : 'A';
  if (r.turns[r.turnTeam] >= TEAM_TURNS) r.turnTeam = q.team; // 한 팀만 차례가 남은 경우
  startTeamTurn(game, ctx);
}

function finishTeamRound(game, ctx) {
  game.history.push(game.r);
  setPhase(game, ctx, 'result');
}

function teamRoundPoints(r) {
  if (!r.winnerTeam) return {};
  return Object.fromEntries(r.members[r.winnerTeam].map(id => [id, 1]));
}

function teamScoresOf(game) {
  const scores = {};
  for (const r of game.history) {
    for (const [id, pts] of Object.entries(teamRoundPoints(r))) scores[id] = (scores[id] || 0) + pts;
  }
  return scores;
}

function teamWins(game) {
  const wins = { A: 0, B: 0 };
  for (const r of game.history) if (r.winnerTeam) wins[r.winnerTeam] += 1;
  return wins;
}

function teamTitles(game) {
  const guessed = {};
  for (const r of game.history) {
    for (const a of r.asked) if (a.correct && a.guessBy) guessed[a.guessBy] = (guessed[a.guessBy] || 0) + 1;
  }
  return [{ title: '받아쓰기 달인', desc: '팀 정답을 가장 많이 맞힘', ids: topOf(guessed) }].filter(t => t.ids.length);
}

function teamAction(game, ctx, pid, msg, isHost) {
  const r = game.r;
  const q = r && r.q;
  const hostDenied = { ok: false, error: '방장만 할 수 있어요.' };
  const active = q ? teamGuessers(game, q.team, ctx).includes(pid) : false;
  switch (msg.type) {
    case 'shuffle':
      if (!isHost) return hostDenied;
      if (game.phase !== 'teams') return { ok: false };
      game.teams = splitTeams(ctx.connected().map(p => p.id));
      return { ok: true };

    case 'begin':
      if (!isHost) return hostDenied;
      if (game.phase !== 'teams') return { ok: false };
      if (TEAM_KEYS.some(t => game.teams[t].filter(ctx.isConnected).length < 2)) return { ok: false, error: '팀마다 2명 이상 있어야 해요. 팀을 섞어 주세요.' };
      return startTeamRound(game, ctx);

    case 'vote': {
      if (game.phase !== 'vote' || !active) return { ok: false };
      const i = Number(msg.index);
      if (!(i >= 0 && i < q.cards.length)) return { ok: false };
      q.votes[pid] = i;
      return checkTeamVotes(game, ctx);
    }

    case 'jamo': {
      if (game.phase !== 'ink' || pid !== r.ghosts[q.team] || !q.writing) return { ok: false };
      const j = String(msg.text || '');
      if (!KEYS.has(j)) return { ok: false };
      if (q.jamo.length >= MAX_STROKES) return { ok: false, error: '더 쓸 수 없어요.' };
      const said = normalizeAnswer(composeJamo([...q.jamo, j]));
      if (r.word.answers.some(a => said.includes(normalizeAnswer(a)))) return { ok: false, error: '비밀 단어는 쓸 수 없어요.' };
      q.jamo.push(j);
      return { ok: true };
    }

    case 'done':
      if (game.phase !== 'ink' || pid !== r.ghosts[q.team] || !q.writing || !q.jamo.length) return { ok: false };
      q.done = true;
      return openTeamGuess(game, ctx);

    case 'stop':
      if (game.phase !== 'ink' || !active || !q.writing || !q.jamo.length) return { ok: false };
      q.stopped = true;
      q.stoppedBy = pid;
      return openTeamGuess(game, ctx);

    // 팀 정답은 차례마다 한 번. 팀원 중 먼저 쓴 사람의 답이 팀 답.
    case 'guess': {
      if (game.phase !== 'ink' || !active) return { ok: false };
      if (q.guess !== null) return { ok: false, error: '이번 차례 팀 정답은 이미 썼어요.' };
      const text = String(msg.text || '').normalize('NFC').trim().slice(0, 20);
      if (!normalizeAnswer(text)) return { ok: false, error: '정답을 써 주세요.' };
      q.guess = text;
      q.guessBy = pid;
      const correct = r.word.answers.some(a => normalizeAnswer(a) === normalizeAnswer(text));
      if (correct) r.winnerTeam = q.team;
      endTeamTurn(game, ctx);
      if (correct) r.asked[r.asked.length - 1].guessBy = pid;
      return { ok: true, verdict: correct ? 'correct' : 'wrong' };
    }

    case 'skip':
      if (!isHost) return hostDenied;
      if (game.phase === 'vote') return closeTeamVote(game, ctx);
      if (game.phase === 'ink') return endTeamTurn(game, ctx);
      return { ok: false };

    case 'next':
      if (!isHost) return hostDenied;
      if (game.phase !== 'result') return { ok: false };
      if (game.round >= game.settings.rounds) return setPhase(game, ctx, 'final');
      return startTeamRound(game, ctx);

    default:
      return { ok: false };
  }
}

function teamView(game, ctx, pid) {
  const r = game.r;
  const q = r && r.q;
  const done = game.phase === 'result' || game.phase === 'final';
  const myTeam = pid ? teamOf(game, pid) : null;
  const v = {
    mode: 'team',
    phase: game.phase,
    round: game.round,
    rounds: game.settings.rounds,
    level: game.settings.level,
    teams: game.teams,
    wins: teamWins(game),
    deadline: game.deadline,
    ranking: ranking(teamScoresOf(game), ctx.room),
    maxTurns: TEAM_TURNS,
  };
  if (pid) v.me = { team: myTeam };
  if (!r) return v;
  const isGhost = pid && (r.ghosts.A === pid || r.ghosts.B === pid);
  Object.assign(v, {
    ghosts: r.ghosts,
    turnTeam: r.turnTeam,
    turns: r.turns,
    category: game.settings.level === 'easy' || isGhost || done ? r.word.category : null,
    // 상대 팀 질문은 판이 끝날 때까지 비밀
    asked: r.asked.map(a => ({ team: a.team, question: done || a.team === myTeam ? a.question : null, shown: a.shown, guess: a.guess })),
  });
  if (!done && q) {
    const mine = q.team === myTeam;
    Object.assign(v, {
      qTeam: q.team,
      cards: mine ? q.cards : null,
      votedCount: Object.keys(q.votes).length,
      voterCount: teamGuessers(game, q.team, ctx).length,
      question: mine ? q.question : null,
      ink: inkOf(q.jamo),
      strokes: q.jamo.length,
      writing: q.writing,
      stopped: q.stopped,
      stoppedBy: q.stoppedBy,
      finished: q.done,
      teamGuess: q.guess,
    });
  }
  if (pid) {
    Object.assign(v.me, {
      isGhost: Boolean(isGhost),
      isActiveGhost: Boolean(q && pid === r.ghosts[q.team]),
      isActive: Boolean(q && !done && teamGuessers(game, q.team, ctx).includes(pid)),
      vote: q && q.votes[pid] !== undefined ? q.votes[pid] : null,
    });
    if (isGhost) v.me.word = r.word.main;
  }
  if (done) {
    v.word = r.word.main;
    v.winnerTeam = r.winnerTeam;
    v.points = teamRoundPoints(r);
    v.lastRound = game.round >= game.settings.rounds;
  }
  if (game.phase === 'final') v.titles = teamTitles(game);
  return v;
}

function startError(settings, count) {
  if (settings.mode === 'team' && count < TEAM_MIN) return `팀전은 최소 ${TEAM_MIN}명이 필요해요. (6명 이상 추천)`;
  return null;
}

module.exports = { info, catalog, defaultSettings, normalizeSettings, create, action, onPresence, view, dispose, startError, _test: { composeJamo, inkOf } };
