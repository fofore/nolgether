'use strict';

// 서버를 띄우고 가상 참가자 4명으로 라이어 게임과 밸런스 게임을 끝까지 진행해 본다.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(PORT), PUBLIC_URL: URL, PRESENCE_GRACE_MS: '1500', NUNCHI_COUNT_MS: '600', NUNCHI_LIMIT_MS: '2500' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', d => { if (String(d).includes('서버 실행 중')) resolve(child); });
    child.on('exit', code => reject(new Error(`server exited ${code}`)));
  });
}

function client(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, token: `test-token-${Buffer.from(name).toString('hex')}`, state: null, waiters: [] };
  socket.on('state', s => {
    c.state = s;
    c.waiters = c.waiters.filter(w => !w(s));
  });
  c.call = (event, payload = {}) => new Promise(res => socket.emit(event, payload, res));
  c.until = (pred, label) => new Promise((resolve, reject) => {
    if (c.state && pred(c.state)) return resolve(c.state);
    const t = setTimeout(() => reject(new Error(`${name}: timeout waiting for ${label}`)), 4000);
    c.waiters.push(s => {
      if (!pred(s)) return false;
      clearTimeout(t);
      resolve(s);
      return true;
    });
  });
  c.ready = new Promise(r => socket.on('connect', r));
  return c;
}

const phase = p => s => s.game && s.game.phase === p;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CHOSUNG = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const { CATEGORIES } = require('../games/chosung')._test;

// 초성 배틀 정답은 화면에 안 보이므로, 같은 주제·초성의 단어를 차례로 넣어 맞힌다.
async function solveChosung(player, s) {
  const words = CATEGORIES.find(c => c.name === s.game.category).words.filter(w => w.chosung === s.game.chosung);
  for (const w of words) {
    const res = await player.call('game:action', { type: 'guess', text: w.main });
    if (res.verdict === 'correct') return res;
    await sleep(450);
  }
  throw new Error('could not solve chosung question');
}

// ---------------- 비밀결사: 서버 없이 게임 규칙만 (역할·더미·대표를 정해 두고 확인)
async function societyUnitTests() {
  const society = require('../games/society');
  const { rolesFor, rig, setTimes, DECK } = society._test;

  for (const [n, members] of [[5, 1], [6, 1], [7, 2], [8, 2], [9, 3], [10, 3]]) {
    const r = rolesFor(n);
    assert.equal(r.length, n);
    assert.equal(r.filter(x => x === 'leader').length, 1, `${n}명: 수장 1`);
    assert.equal(r.filter(x => x === 'member').length, members, `${n}명: 결사원 ${members}`);
    assert.equal(r.filter(x => x === 'citizen').length, n - 1 - members, `${n}명: 나머지 시민`);
  }
  assert.deepEqual(DECK, { peace: 6, society: 11 }, '평화 6 + 결사 11');
  assert.deepEqual(society.normalizeSettings({}), { penalty: 'none', penaltyText: '' }, '벌칙 기본 없음');

  const fakeCtx = ids => {
    const present = new Set(ids);
    const room = { players: ids.map(id => ({ id, name: id })) };
    return { room, present, connected: () => room.players.filter(p => present.has(p.id)), isConnected: id => present.has(id), sync: () => {} };
  };
  const P5 = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const ROLES5 = { p1: 'leader', p2: 'member', p3: 'citizen', p4: 'citizen', p5: 'citizen' };
  const games = [];
  const setup = (ids, opts, settings = {}) => {
    const ctx = fakeCtx(ids);
    const game = society.create(ctx, settings);
    games.push(game);
    rig(game, ctx, opts);
    const t = { ctx, game, act: (pid, msg) => society.action(game, ctx, pid, msg) || { ok: true }, view: pid => society.view(game, ctx, pid) };
    // 지목 → 모두 투표 (yesIds 만 찬성)
    t.elect = (pres, nominee, yesIds) => {
      assert.equal(game.president, pres, `president should be ${pres}`);
      assert.ok(t.act(pres, { type: 'nominate', target: nominee }).ok, 'nominate');
      for (const id of ids.filter(x => !game.dead.includes(x) && ctx.isConnected(x))) {
        if (game.phase === 'vote') t.act(id, { type: 'vote', value: yesIds.includes(id) ? 'yes' : 'no' });
      }
    };
    // 지목 → 모두 찬성 → 대표·부대표가 첫 장을 버림
    t.govern = (pres, nominee) => {
      t.elect(pres, nominee, ids);
      assert.equal(game.phase, 'pres');
      assert.ok(t.act(pres, { type: 'discard', index: 0 }).ok);
      assert.ok(t.act(nominee, { type: 'discard', index: 0 }).ok);
    };
    return t;
  };
  const deckOf = (...cards) => [...cards, ...Array(17 - cards.length).fill('peace')];

  try {
    // 처음: 모두 지목 단계, 첫 대표는 앉은 사람 중 하나
    const fresh = setup(P5, {});
    assert.ok(P5.includes(fresh.game.president) && fresh.game.phase === 'nominate');
    assert.equal(fresh.game.deck.length + fresh.game.discard.length, 17);

    // 역할 보기: 결사원은 수장 포함 동료를 알고, 수장·시민은 아무도 모름. 남의 역할은 안 보냄.
    const t = setup(P5, { roles: ROLES5, president: 'p1', deck: deckOf('peace', 'society', 'society', 'peace') });
    assert.deepEqual(t.view('p2').me.secret, { role: 'member', mates: [{ id: 'p1', leader: true }] }, '결사원: 수장 포함 동료');
    assert.deepEqual(t.view('p1').me.secret, { role: 'leader' }, '수장: 동료 모름');
    assert.deepEqual(t.view('p3').me.secret, { role: 'citizen' }, '시민: 아무것도 모름');
    for (const pid of [...P5, null]) {
      const v = t.view(pid);
      const json = JSON.stringify(v);
      assert.equal(v.roles, undefined, 'roles hidden during the game');
      const own = pid ? ROLES5[pid] : null;
      for (const role of ['leader', 'member']) {
        if (role !== own && !(own === 'member' && role === 'leader')) assert.ok(!json.includes(`"${role}"`), `${pid} view must not contain ${role}`);
      }
      if (own === 'member') assert.ok(!json.includes('"role":"leader"'), 'member view does not leak role field of others');
    }
    assert.equal(t.view('p3').me.hand, null);

    // 지목 제한: 대표만, 나 말고, 직전 부대표 말고
    const lim = setup(P5, { roles: ROLES5, president: 'p1', lastDeputy: 'p3' });
    assert.ok(!lim.act('p2', { type: 'nominate', target: 'p4' }).ok, 'only 대표 nominates');
    assert.ok(!lim.act('p1', { type: 'nominate', target: 'p1' }).ok, 'cannot nominate self');
    assert.ok(!lim.act('p1', { type: 'nominate', target: 'p3' }).ok, 'cannot nominate previous 부대표');
    assert.deepEqual(lim.view('p2').eligible, ['p2', 'p4', 'p5']);
    assert.ok(lim.act('p1', { type: 'nominate', target: 'p4' }).ok);
    assert.equal(lim.game.phase, 'vote');

    // 투표: 다 하기 전엔 누가 했는지만, 끝나면 누가 뭘 골랐는지 공개. 과반(5명 중 3) 미만 → 부결
    assert.ok(!lim.act('p1', { type: 'vote', value: 'maybe' }).ok);
    lim.act('p1', { type: 'vote', value: 'yes' });
    const mid = lim.view('p2');
    assert.deepEqual(mid.votedIds, ['p1']);
    assert.equal(mid.lastVote, null, 'no vote details before everyone votes');
    assert.equal(mid.me.vote, null);
    assert.equal(lim.view('p1').me.vote, 'yes', 'I see my own vote');
    lim.act('p2', { type: 'vote', value: 'yes' });
    for (const id of ['p3', 'p4', 'p5']) lim.act(id, { type: 'vote', value: 'no' });
    const failed = lim.view('p5');
    assert.equal(failed.phase, 'nominate');
    assert.equal(failed.tracker, 1);
    assert.equal(failed.lastVote.passed, false);
    assert.deepEqual(failed.lastVote.votes, { p1: 'yes', p2: 'yes', p3: 'no', p4: 'no', p5: 'no' }, 'votes revealed after the vote');
    assert.equal(failed.president, 'p2', '대표가 다음 자리로');
    assert.equal(failed.lastDeputy, 'p3', 'failed vote keeps the old 부대표 restriction');

    // 6명: 3 대 3은 과반 아님
    const six = setup([...P5, 'p6'], { roles: { ...ROLES5, p6: 'citizen' }, president: 'p1' });
    six.elect('p1', 'p2', ['p1', 'p2', 'p3']);
    assert.equal(six.game.phase, 'nominate', 'exactly half is not a majority');
    // 기권(투표 안 함) = 찬성 아님: 4명 찬성이면 통과
    six.elect('p2', 'p3', ['p1', 'p2', 'p3', 'p4']);
    assert.equal(six.game.phase, 'pres', '4 of 6 passes');

    // 3번 연속 부결 → 맨 위 법안이 그냥 붙음, 부결 수·부대표 제한 초기화, 🔴 4번째여도 처형 없음
    const auto = setup(P5, { roles: ROLES5, president: 'p1', tracker: 2, lastDeputy: 'p4', board: { peace: 0, society: 3 }, deck: deckOf('society', 'peace') });
    auto.elect('p1', 'p2', []);
    const av = auto.view('p3');
    assert.equal(av.board.society, 4, 'top card auto-enacted');
    assert.equal(av.tracker, 0);
    assert.equal(av.lastDeputy, null, '부대표 제한 초기화');
    assert.equal(av.phase, 'nominate', 'auto-enacted 4th 결사 법안 → no execution');
    assert.ok(av.news.some(n => n.type === 'auto' && n.card === 'society'));
    assert.equal(av.deckCount, 16);

    // 입법: 대표만 3장, 부대표만 2장, 남은 1장이 붙음
    const law = setup(P5, { roles: ROLES5, president: 'p1', deck: deckOf('peace', 'society', 'society', 'peace') });
    law.elect('p1', 'p3', P5);
    assert.equal(law.game.phase, 'pres');
    assert.deepEqual(law.view('p1').me.hand, ['peace', 'society', 'society'], '대표 sees 3');
    for (const id of ['p2', 'p3', 'p4', 'p5', null]) assert.ok(!law.view(id).me || law.view(id).me.hand === null, `${id} sees no cards`);
    assert.ok(!JSON.stringify(law.view('p3')).includes('"hand":['), 'no hand for others');
    assert.ok(!law.act('p3', { type: 'discard', index: 0 }).ok, '부대표 waits for 대표');
    assert.ok(!law.act('p1', { type: 'discard', index: 3 }).ok, 'bad index');
    assert.ok(law.act('p1', { type: 'discard', index: 1 }).ok);
    assert.equal(law.game.phase, 'deputy');
    assert.equal(law.view('p1').me.hand, null, '대표 no longer sees cards');
    assert.deepEqual(law.view('p3').me.hand, ['peace', 'society'], '부대표 sees 2');
    assert.ok(!law.act('p1', { type: 'discard', index: 0 }).ok, '대표 cannot pick for 부대표');
    assert.ok(law.act('p3', { type: 'discard', index: 1 }).ok);
    const lv = law.view('p4');
    assert.deepEqual(lv.board, { peace: 1, society: 0 }, 'remaining card enacted');
    assert.equal(lv.discardCount, 2);
    assert.equal(lv.deckCount, 14);
    assert.equal(lv.phase, 'nominate');
    assert.equal(lv.president, 'p2');
    assert.equal(lv.lastDeputy, 'p3');
    assert.ok(lv.news.some(n => n.type === 'enact' && n.card === 'peace' && n.president === 'p1' && n.deputy === 'p3'));

    // 처형: 정부가 붙인 🔴 4번째·5번째 → 대표가 한 명 처형. 역할은 비밀, 처형된 사람은 투표·지목·대표 불가
    const ex = setup(P5, { roles: ROLES5, president: 'p1', board: { peace: 0, society: 3 }, deck: deckOf(...Array(6).fill('society')) });
    ex.govern('p1', 'p3');
    assert.equal(ex.game.board.society, 4);
    assert.equal(ex.game.phase, 'execute', '4th 결사 법안 by government → execution');
    assert.ok(!ex.act('p2', { type: 'execute', target: 'p4' }).ok, 'only 대표 executes');
    assert.ok(!ex.act('p1', { type: 'execute', target: 'p1' }).ok, 'cannot execute self');
    assert.ok(ex.act('p1', { type: 'execute', target: 'p4' }).ok);
    const ev = ex.view('p4');
    assert.deepEqual(ev.dead, ['p4']);
    assert.equal(ev.me.alive, false);
    assert.equal(ev.roles, undefined, 'executed role stays secret');
    assert.ok(!JSON.stringify(ex.view('p2')).includes('"citizen"'), 'no role of the executed in others view');
    assert.equal(ev.phase, 'nominate');
    assert.equal(ev.president, 'p2');
    assert.ok(!ex.view('p2').eligible.includes('p4'), 'executed cannot be nominated');
    assert.ok(ex.act('p2', { type: 'nominate', target: 'p5' }).ok);
    assert.ok(!ex.act('p4', { type: 'vote', value: 'yes' }).ok, 'executed cannot vote');
    for (const id of ['p1', 'p2', 'p3']) ex.act(id, { type: 'vote', value: 'yes' });
    ex.act('p5', { type: 'vote', value: 'no' });
    assert.equal(ex.game.phase, 'pres', '3 of 4 alive pass');
    ex.act('p2', { type: 'discard', index: 0 });
    ex.act('p5', { type: 'discard', index: 0 });
    assert.equal(ex.game.board.society, 5);
    assert.equal(ex.game.phase, 'execute', '5th 결사 법안 → execution again');
    ex.act('p2', { type: 'execute', target: 'p3' });
    assert.equal(ex.game.president, 'p5', 'rotation skips the executed p4');

    // 수장 처형 → 시민 승리, 모든 역할 공개
    const kill = setup(P5, { roles: ROLES5, president: 'p3', board: { peace: 0, society: 4 }, deck: deckOf('society', 'society', 'society') });
    kill.govern('p3', 'p4');
    assert.equal(kill.game.phase, 'execute');
    kill.act('p3', { type: 'execute', target: 'p1' });
    const kv = kill.view('p2');
    assert.equal(kv.phase, 'end');
    assert.equal(kv.winner, 'citizens');
    assert.equal(kv.reason, 'leaderExecuted');
    assert.deepEqual(kv.roles, ROLES5, 'all roles revealed at the end');
    assert.deepEqual(kv.losers, ['p1', 'p2']);
    assert.strictEqual(kv.penalty, null, '벌칙 없음 → null');

    // 🔴 3장 이상 + 수장이 부대표로 통과 → 결사 승리 (2장일 땐 그냥 진행)
    const early = setup(P5, { roles: ROLES5, president: 'p3', board: { peace: 0, society: 2 } });
    early.elect('p3', 'p1', P5);
    assert.equal(early.game.phase, 'pres', '결사 법안 2장: 수장 부대표여도 계속');
    const elected = setup(P5, { roles: ROLES5, president: 'p3', board: { peace: 1, society: 3 } }, { penalty: 'set', penaltyText: ' 원샷 ' });
    elected.elect('p3', 'p1', ['p1', 'p2', 'p3']);
    const elv = elected.view('p4');
    assert.equal(elv.phase, 'end');
    assert.equal(elv.winner, 'society');
    assert.equal(elv.reason, 'leaderElected');
    assert.deepEqual(elv.losers, ['p3', 'p4', 'p5']);
    assert.equal(elv.penalty, '원샷', '벌칙 정하기 → 글 다듬어서');
    assert.equal(elv.lastVote.passed, true);
    // 반대로 시민이 부대표면 통과해도 계속
    const notLeader = setup(P5, { roles: ROLES5, president: 'p3', board: { peace: 0, society: 3 } });
    notLeader.elect('p3', 'p2', P5);
    assert.equal(notLeader.game.phase, 'pres', '결사원(수장 아님)이 부대표면 계속');

    // 🔵 5장 → 시민 승리 / 🔴 6장 → 결사 승리 (6번째는 처형 없이 바로 끝)
    const peace = setup(P5, { roles: ROLES5, president: 'p1', board: { peace: 4, society: 2 }, deck: deckOf('peace', 'peace', 'peace') });
    peace.govern('p1', 'p2');
    assert.deepEqual([peace.game.phase, peace.game.winner, peace.game.reason], ['end', 'citizens', 'peace']);
    const red = setup(P5, { roles: ROLES5, president: 'p1', board: { peace: 4, society: 5 }, deck: deckOf('society', 'society', 'society') });
    red.govern('p1', 'p2');
    assert.deepEqual([red.game.phase, red.game.winner, red.game.reason], ['end', 'society', 'society']);
    assert.deepEqual(red.view('p3').losers, ['p3', 'p4', 'p5']);

    // 더미가 3장보다 적으면 버린 법안을 다시 섞음
    const re = setup(P5, { roles: ROLES5, president: 'p1', deck: ['peace', 'peace'] });
    re.game.discard = ['society', 'society', 'society', 'society', 'society'];
    re.elect('p1', 'p2', P5);
    assert.equal(re.game.phase, 'pres');
    assert.equal(re.game.hand.length, 3);
    assert.equal(re.game.deck.length + re.game.hand.length, 7, 'discards shuffled back in');
    assert.equal(re.game.discard.length, 0);
    assert.ok(re.view('p3').news.some(n => n.type === 'reshuffle'));

    // 자리 비움: 대표가 비우면 다음 대표로, 투표는 비운 사람을 기다리지 않음(기권)
    const away = setup(P5, { roles: ROLES5, president: 'p1' });
    away.ctx.present.delete('p1');
    society.onPresence(away.game, away.ctx);
    assert.equal(away.game.president, 'p2', 'away 대표 skipped');
    assert.ok(away.view('p3').news.some(n => n.type === 'skip' && n.id === 'p1'));
    assert.deepEqual(away.view('p3').away, ['p1']);
    away.act('p2', { type: 'nominate', target: 'p3' });
    for (const id of ['p2', 'p3', 'p4']) away.act(id, { type: 'vote', value: 'yes' });
    assert.equal(away.game.phase, 'vote', 'waiting for p5');
    away.ctx.present.delete('p5');
    society.onPresence(away.game, away.ctx);
    assert.equal(away.game.phase, 'pres', 'away voter not awaited; 3 of 5 alive = pass');
    assert.equal(away.game.lastVote.votes.p5, undefined, 'away voter = 기권');

    // 시간 끝: 투표 안 하면 부결, 법안은 아무거나 버림, 처형은 대표 말고 아무나
    setTimes({ vote: 40, pick: 40, exec: 40 });
    const slow = setup(P5, { roles: ROLES5, president: 'p1', board: { peace: 0, society: 3 }, deck: deckOf('society', 'society', 'society') });
    slow.act('p1', { type: 'nominate', target: 'p2' });
    await sleep(120);
    assert.equal(slow.game.phase, 'nominate', 'vote timeout');
    assert.equal(slow.game.tracker, 1, 'nobody voted = fail');
    slow.elect('p2', 'p3', P5);
    // 버림 두 번과 처형, 시계 셋이 차례로 울린다. 컴퓨터가 바쁘면 늦게 울리므로 넉넉히 기다린다
    for (let i = 0; i < 40 && (slow.game.board.society < 4 || slow.game.phase === 'execute'); i++) await sleep(50);
    assert.equal(slow.game.board.society, 4, 'pick timeouts discard at random and enact');
    assert.ok(slow.game.phase === 'nominate' || slow.game.reason === 'leaderExecuted', 'exec timeout executes someone');
    assert.equal(slow.game.dead.length, 1);
    assert.notEqual(slow.game.dead[0], 'p2', 'never the 대표');
    assert.ok(slow.game.news.some(n => n.type === 'execute' && n.timedOut));
  } finally {
    setTimes({ vote: 60000, pick: 60000, exec: 90000 });
    games.forEach(g => society.dispose(g));
  }
  console.log('✓ 비밀결사 규칙: 인원별 역할, 결사원만 동료(수장 포함)를 앎, 남의 역할 비공개, 지목 제한, 과반 투표·공개, 3번 부결 자동 법안(처형 없음), 대표 3장·부대표 2장, 4·5번째 처형, 수장 처형/수장 부대표, 5·6장 승리, 다시 섞기, 자리 비움, 시간 끝');
}

// ---------------- 비밀결사: 실제 서버 (인원 5~10명, 시작 화면의 비밀 정보)
async function societySocketTests() {
  const crowd = ['일', '이', '삼', '사', '오', '육', '칠', '팔', '구', '십', '십일'].map(n => client(`결사${n}`));
  try {
    await Promise.all(crowd.map(p => p.ready));
    const [boss] = crowd;
    const sroom = await boss.call('room:create', { name: boss.name, token: boss.token });
    assert.ok(sroom.ok);
    for (const p of crowd.slice(1, 4)) assert.ok((await p.call('room:join', { code: sroom.code, name: p.name, token: p.token })).ok);
    await boss.until(s => s.players.length === 4, '4 players');
    await boss.call('lobby:select', { gameKey: 'society' });
    assert.deepEqual(boss.state.settings, { penalty: 'none', penaltyText: '' }, 'society defaults: 벌칙 없음');
    assert.ok(boss.state.catalog.games.some(g => g.key === 'society' && g.minPlayers === 5 && g.maxPlayers === 10), 'listed in lobby');
    const few = await boss.call('game:start');
    assert.ok(!few.ok && few.error.includes('최소 5명'), '4 players rejected');
    for (const p of crowd.slice(4)) assert.ok((await p.call('room:join', { code: sroom.code, name: p.name, token: p.token })).ok);
    await boss.until(s => s.players.length === 11, '11 players');
    const many = await boss.call('game:start');
    assert.ok(!many.ok && many.error.includes('10명만'), '11 players rejected');
    for (const p of crowd.slice(5)) await p.call('room:leave');
    await boss.until(s => s.players.length === 5, 'back to 5');
    assert.ok((await boss.call('game:start')).ok, 'society start with 5');
    const five = crowd.slice(0, 5);
    await Promise.all(five.map(p => p.until(s => s.game && s.game.phase === 'nominate' && s.game.me && s.game.me.secret, 'society nominate')));
    const sid = p => p.state.me.id;
    const roleOf = p => p.state.game.me.secret.role;
    const leader = five.find(p => roleOf(p) === 'leader');
    const member = five.find(p => roleOf(p) === 'member');
    assert.equal(five.filter(p => roleOf(p) === 'citizen').length, 3, '5명: 시민 3');
    assert.ok(leader && member);
    assert.deepEqual(member.state.game.me.secret.mates, [{ id: sid(leader), leader: true }], '결사원 sees 수장');
    assert.equal(leader.state.game.me.secret.mates, undefined, '수장 sees nobody');
    for (const p of five) assert.equal(p.state.game.roles, undefined, 'no roles in anyone view');

    // 한 번 정부를 꾸려 법안까지: 대표만 3장
    const pres = five.find(p => sid(p) === p.state.game.president);
    const nominee = five.find(p => p !== pres);
    assert.ok((await pres.call('game:action', { type: 'nominate', target: sid(nominee) })).ok);
    await Promise.all(five.map(p => p.until(s => s.game.phase === 'vote', 'society vote')));
    for (const p of five) assert.ok((await p.call('game:action', { type: 'vote', value: 'yes' })).ok);
    await pres.until(s => s.game.phase === 'pres' && s.game.me.hand, 'pres hand');
    assert.equal(pres.state.game.me.hand.length, 3);
    for (const p of five.filter(x => x !== pres)) {
      const s = await p.until(st => st.game.phase === 'pres', 'others in pres');
      assert.equal(s.game.me.hand, null, 'others see no cards');
    }
    assert.equal(pres.state.game.lastVote.yes, 5);
    assert.ok((await pres.call('game:action', { type: 'discard', index: 0 })).ok);
    await nominee.until(s => s.game.phase === 'deputy' && s.game.me.hand && s.game.me.hand.length === 2, 'deputy hand');
    assert.ok((await nominee.call('game:action', { type: 'discard', index: 0 })).ok);
    const after = await boss.until(s => s.game.phase === 'nominate' && s.game.board.peace + s.game.board.society === 1, 'enacted');
    assert.equal(after.game.lastDeputy, sid(nominee));
    assert.ok((await boss.call('game:end')).ok);
    console.log('✓ 비밀결사 서버: 5명 미만·10명 초과 시작 막기, 시작 때 역할·동료 비밀 정보, 투표·대표 3장·부대표 2장·법안 붙이기');
  } finally {
    crowd.forEach(p => p.socket.close());
  }
}

async function main() {
  const server = await startServer();
  const players = ['방장', '철수', '영희', '민수'].map(client);
  const [host, ...guests] = players;
  try {
    await Promise.all(players.map(p => p.ready));

    // 방 만들기 + 입장
    const created = await host.call('room:create', { name: host.name, token: host.token });
    assert.ok(created.ok, 'room create');
    const code = created.code;
    assert.match(code, /^\d{4}$/);

    const dup = await guests[0].call('room:join', { code, name: '방장', token: 'test-token-dup-00000' });
    assert.ok(!dup.ok && dup.error.includes('닉네임'), 'duplicate name rejected');
    const bad = await guests[0].call('room:join', { code: '0000', name: 'x', token: guests[0].token });
    assert.ok(!bad.ok, 'unknown room rejected');

    for (const g of guests) assert.ok((await g.call('room:join', { code, name: g.name, token: g.token })).ok);
    await host.until(s => s.players.length === 4, '4 players');
    assert.equal(host.state.me.isHost, true);

    const notHost = await guests[0].call('game:start');
    assert.ok(!notHost.ok, 'guest cannot start');

    // ---------------- 라이어 게임
    assert.equal(host.state.gameKey, 'chosung', 'default game is 초성 배틀');
    assert.ok((await host.call('lobby:select', { gameKey: 'telepathy' })).ok);
    const tooMany = await host.call('game:start');
    assert.ok(!tooMany.ok && tooMany.error.includes('2명만'), 'telepathy rejects 4 players');
    assert.ok((await host.call('lobby:select', { gameKey: 'liar' })).ok);
    assert.ok((await host.call('lobby:settings', { settings: { rounds: 1 } })).ok);
    assert.ok((await host.call('game:start')).ok, 'liar start');
    await Promise.all(players.map(p => p.until(phase('talk'), 'talk')));

    const liar = players.find(p => p.state.game.me.isLiar);
    const citizens = players.filter(p => p !== liar);
    assert.ok(liar, 'one liar');
    assert.equal(players.filter(p => p.state.game.me.isLiar).length, 1);
    const word = citizens[0].state.game.me.word;
    assert.ok(word && citizens.every(c => c.state.game.me.word === word), 'citizens share word');
    assert.equal(liar.state.game.me.word, null, 'liar has no word');
    assert.equal(host.state.game.word, undefined, 'word hidden during talk');

    assert.ok((await host.call('game:action', { type: 'startVote' })).ok);
    await Promise.all(players.map(p => p.until(phase('vote'), 'vote')));

    const self = await liar.call('game:action', { type: 'vote', target: liar.state.me.id });
    assert.ok(!self.ok, 'cannot vote self');

    const liarId = liar.state.me.id;
    for (const c of citizens) await c.call('game:action', { type: 'vote', target: liarId });
    await liar.call('game:action', { type: 'vote', target: citizens[0].state.me.id });
    await host.until(phase('guess'), 'guess');
    assert.equal(host.state.game.liarId, liarId);

    const wrongGuess = word === '강아지' ? '고양이' : '강아지';
    assert.ok((await liar.call('game:action', { type: 'guess', text: wrongGuess })).ok);
    const result = await host.until(phase('result'), 'liar result');
    assert.equal(result.game.winner, 'citizens');
    for (const c of citizens) assert.equal(result.game.points[c.state.me.id], 1, 'catcher +1');

    // 방장이 판정을 뒤집으면 라이어 승리로 점수가 바뀐다
    await host.call('game:action', { type: 'flipJudge' });
    const flipped = await host.until(s => s.game.winner === 'liar', 'flip');
    assert.equal(flipped.game.points[liarId], 3, 'liar +3 after flip');
    await host.call('game:action', { type: 'flipJudge' });
    await host.until(s => s.game.winner === 'citizens', 'flip back');

    await host.call('game:action', { type: 'next' });
    const liarFinal = await host.until(phase('final'), 'liar final');
    assert.ok(liarFinal.game.titles.some(t => t.title === '명탐정'));
    console.log('✓ 라이어 게임: 역할 배정, 투표, 정답 맞히기, 판정 바꾸기, 최종 결과');

    // 정답을 맞히는 경우와 동표 재투표도 확인
    await host.call('game:restart');
    await Promise.all(players.map(p => p.until(s => phase('talk')(s) && s.game.round === 1, 'talk again')));
    const liar2 = players.find(p => p.state.game.me.isLiar);
    const others = players.filter(p => p !== liar2);
    const word2 = others[0].state.game.me.word;
    await host.call('game:action', { type: 'startVote' });
    await host.until(phase('vote'), 'vote 2');
    // 2:2 동표 만들기
    const [x, y] = others;
    await x.call('game:action', { type: 'vote', target: liar2.state.me.id });
    await y.call('game:action', { type: 'vote', target: liar2.state.me.id });
    await others[2].call('game:action', { type: 'vote', target: x.state.me.id });
    await liar2.call('game:action', { type: 'vote', target: x.state.me.id });
    const tie = await host.until(phase('tie'), 'tie');
    assert.equal(tie.game.tied.length, 2);
    await host.call('game:action', { type: 'startVote' });
    await host.until(s => phase('vote')(s) && s.game.revote, 'revote');
    for (const p of players) {
      const target = p === liar2 ? x.state.me.id : liar2.state.me.id;
      await p.call('game:action', { type: 'vote', target });
    }
    await host.until(phase('guess'), 'guess 2');
    await liar2.call('game:action', { type: 'guess', text: ` ${word2} ` });
    const r2 = await host.until(phase('result'), 'result 2');
    assert.equal(r2.game.winner, 'liar', 'liar guessed correctly');
    assert.equal(r2.game.guessCorrect, true);
    console.log('✓ 라이어 게임: 동표 → 재투표, 라이어 정답 시 라이어 승리');

    // ---------------- 밸런스 게임
    await host.call('game:end');
    await host.until(s => !s.game, 'back to lobby');
    await host.call('lobby:select', { gameKey: 'balance' });
    await host.call('lobby:settings', { settings: { count: 5 } });
    assert.ok((await host.call('game:start')).ok, 'balance start');
    await Promise.all(players.map(p => p.until(phase('answer'), 'answer')));
    assert.equal(host.state.game.total, 5);

    const early = await guests[0].call('game:action', { type: 'predict', side: 'A' });
    assert.ok(!early.ok, 'cannot predict before choosing');

    // 3명 A, 1명 B. 모두 A가 다수라고 예측
    for (const [i, p] of players.entries()) {
      await p.call('game:action', { type: 'choose', side: i === 3 ? 'B' : 'A' });
      await p.call('game:action', { type: 'predict', side: 'A' });
    }
    const br = await host.until(phase('result'), 'balance result');
    assert.equal(br.game.result.majority, 'A');
    assert.equal(br.game.result.aCount, 3);
    assert.equal(br.game.result.lonely.id, players[3].state.me.id);
    assert.ok(br.game.ranking.every(r => r.score === 1), 'everyone predicted right');

    // 나머지 4문제는 방장이 바로 공개하며 넘긴다
    for (let i = 1; i < 5; i++) {
      await host.call('game:action', { type: 'next' });
      await host.until(s => phase('answer')(s) && s.game.index === i, `q${i}`);
      await host.call('game:action', { type: 'reveal' });
      await host.until(phase('result'), `r${i}`);
    }
    await host.call('game:action', { type: 'next' });
    const bf = await host.until(phase('final'), 'balance final');
    assert.ok(bf.game.titles.some(t => t.title === '나 혼자 다른 길'));
    console.log('✓ 밸런스 게임: 선택, 다수 예측, 혼자만 다른 선택, 최종 결과');

    // ---------------- 재접속과 방장 위임
    guests[0].socket.disconnect();
    await host.until(s => s.players.find(p => p.name === '철수').connected === false, 'disconnect shown');
    const again = client('철수');
    again.token = guests[0].token;
    await again.ready;
    assert.ok((await again.call('room:resume', { code, token: again.token })).ok, 'resume');
    await host.until(s => s.players.find(p => p.name === '철수').connected, 'reconnected');

    await host.call('room:leave');
    const newHost = await again.until(s => s.hostId !== host.state.me.id, 'host transferred');
    assert.ok(newHost.players.every(p => p.name !== '방장'), 'host removed');
    console.log('✓ 재접속, 방장이 나가면 다음 사람에게 방장 위임');

    // 게임 도중에 참가자가 나가도 남은 사람끼리 계속 진행된다
    assert.equal(newHost.me.isHost, true);
    await again.call('game:end');
    await again.call('lobby:select', { gameKey: 'balance' });
    assert.ok((await again.call('game:start')).ok);
    await again.until(phase('answer'), 'answer after host change');
    const leaver = guests[1];
    assert.ok((await leaver.call('room:leave')).ok);
    await again.until(s => s.game.playerCount === 2, 'leaver gone');
    for (const p of [again, guests[2]]) {
      await p.call('game:action', { type: 'choose', side: 'A' });
      await p.call('game:action', { type: 'predict', side: 'A' });
    }
    await again.until(phase('result'), 'result without leaver');
    assert.ok(again.state.players.every(p => p.name !== leaver.name), 'leaver removed from players');
    console.log('✓ 게임 중 나가기: 남은 사람끼리 계속 진행');

    // 여기부터는 2명(again = 방장, mate)이 남은 방에서 진행한다.
    const mate = guests[2];
    const pair = [again, mate];
    const id = p => p.state.me.id;

    // ---------------- 텔레파시
    await again.call('game:end');
    await again.call('lobby:select', { gameKey: 'telepathy' });
    await again.call('lobby:settings', { settings: { count: 5 } });
    assert.ok((await again.call('game:start')).ok, 'telepathy start');
    await Promise.all(pair.map(p => p.until(phase('answer'), 'tp answer')));
    for (const p of pair) await p.call('game:action', { type: 'choose', side: 'A' });
    const tp1 = await again.until(phase('result'), 'tp result 1');
    assert.equal(tp1.game.result.same, true, 'same choice = 통함');

    await again.call('game:action', { type: 'next' });
    await again.until(s => phase('answer')(s) && s.game.index === 1, 'tp q2');
    await again.call('game:action', { type: 'choose', side: 'A' });
    await mate.call('game:action', { type: 'choose', side: 'B' });
    const tp2 = await again.until(phase('result'), 'tp result 2');
    assert.equal(tp2.game.result.same, false);

    for (let i = 2; i < 5; i++) {
      await again.call('game:action', { type: 'next' });
      await again.until(s => phase('answer')(s) && s.game.index === i, `tp q${i + 1}`);
      await again.call('game:action', { type: 'reveal' });
      await again.until(phase('result'), `tp r${i + 1}`);
    }
    await again.call('game:action', { type: 'next' });
    const tpf = await again.until(phase('final'), 'tp final');
    assert.equal(tpf.game.summary.percent, 20, '1 match out of 5');
    const page = await fetch(`${URL}/r/${code}`).then(r => r.text());
    assert.ok(page.includes(`${again.name}님이 놀게더에 초대했어요`) && page.includes('og-image.png'), 'room link preview');
    const roomInfo = await fetch(`${URL}/api/room/${code}`).then(r => r.json());
    assert.deepEqual(
      { exists: roomInfo.exists, hostName: roomInfo.hostName, count: roomInfo.count, gameTitle: roomInfo.gameTitle },
      { exists: true, hostName: again.name, count: 2, gameTitle: '텔레파시' },
      'room info for invite page',
    );
    const missing = await fetch(`${URL}/api/room/0000`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).exists, false, 'unknown room info');
    assert.equal((await fetch(`${URL}/api/room/abc`)).status, 404, 'bad room code');
    console.log('✓ 텔레파시: 2명 제한, 같은 선택이면 통함, 텔레파시 지수 / 방 링크 미리보기');

    // ---------------- 알까기: 같은 방에서 시작했다가 돌아온다 (자세한 것은 test/alkkagi.test.js)
    await again.call('game:end');
    await again.until(s => !s.game, 'lobby before alkkagi');
    await again.call('lobby:select', { gameKey: 'alkkagi' });
    assert.ok((await again.call('game:start')).ok, 'alkkagi start');
    await Promise.all(pair.map(p => p.until(s => s.game && s.game.key === 'alkkagi' && s.game.me, 'alkkagi')));
    const black = again.state.game.me.side === 0 ? again : mate;
    assert.ok((await black.call('game:action', { type: 'shot', n: 0, stone: 2, dx: 0, dz: -1, power: 0.5 })).ok, 'alkkagi shot');
    await Promise.all(pair.map(p => p.until(s => s.game.match.shots === 1, 'alkkagi next turn')));
    assert.ok((await mate.call('game:action', { type: 'quit' })).ok);
    await Promise.all(pair.map(p => p.until(s => !s.game && s.code === code && s.players.length === 2, 'back in lobby')));
    const onlineRoom = client('멀리');
    await onlineRoom.ready;
    assert.ok((await onlineRoom.call('room:create', { name: '멀리', token: onlineRoom.token, kind: 'online' })).ok);
    assert.equal((await onlineRoom.until(s => s.kind === 'online', 'online room')).gameKey, 'chosung');
    assert.equal((await onlineRoom.call('lobby:select', { gameKey: 'mafia' })).ok, false, 'mafia is not an online game');
    await onlineRoom.call('room:leave');
    onlineRoom.socket.disconnect();
    console.log('✓ 알까기: 같은 방에서 시작하고 돌아오기 / 방의 종류마다 그 종류의 게임만');

    // ---------------- 초성 배틀
    await again.call('game:end');
    await again.call('lobby:select', { gameKey: 'chosung' });
    await again.call('lobby:settings', { settings: { count: 5 } });
    assert.ok((await again.call('game:start')).ok, 'chosung start');
    const cq = await mate.until(phase('question'), 'cs question');
    assert.equal(cq.game.answer, undefined, 'answer hidden during question');

    const mismatch = await mate.call('game:action', { type: 'guess', text: '가나다라마바사아' });
    assert.equal(mismatch.verdict, 'mismatch');
    await sleep(450);
    // 초성만 같은 가짜 단어(예: ㄱㅊㅉㄱ → 가차짜가)
    const fake = [...cq.game.chosung.replace(/\s/g, '')].map(ch => String.fromCharCode(0xac00 + CHOSUNG.indexOf(ch) * 588)).join('');
    const near = await mate.call('game:action', { type: 'guess', text: fake });
    assert.equal(near.verdict, 'near');
    const slow = await mate.call('game:action', { type: 'guess', text: fake });
    assert.equal(slow.verdict, 'slow', 'rapid resubmit throttled');

    const solved = await solveChosung(again, cq);
    assert.equal(solved.rank, 1);
    await again.call('game:action', { type: 'reveal' });
    const cr = await again.until(phase('reveal'), 'cs reveal');
    assert.ok(cr.game.answer, 'answer shown after question');
    const nearEntry = cr.game.near.find(e => e.id === id(mate));
    assert.ok(nearEntry && nearEntry.text === fake);
    const notHostAccept = await mate.call('game:action', { type: 'accept', index: nearEntry.index });
    assert.ok(!notHostAccept.ok, 'only host can accept');
    await again.call('game:action', { type: 'accept', index: nearEntry.index });
    const accepted = await again.until(s => s.game.points[id(mate)] === 1, 'near answer accepted');
    assert.equal(accepted.game.points[id(again)], 3);

    // 둘 다 맞히면 제한시간 전에 자동으로 정답 공개
    await again.call('game:action', { type: 'next' });
    const cq2 = await again.until(s => phase('question')(s) && s.game.index === 1, 'cs q2');
    await solveChosung(mate, cq2);
    await solveChosung(again, cq2);
    const cr2 = await again.until(phase('reveal'), 'cs auto reveal');
    assert.equal(cr2.game.solvers[0], id(mate));
    assert.equal(cr2.game.points[id(mate)], 3);
    assert.equal(cr2.game.points[id(again)], 2);

    for (let i = 2; i < 5; i++) {
      await again.call('game:action', { type: 'next' });
      await again.until(s => phase('question')(s) && s.game.index === i, `cs q${i + 1}`);
      await again.call('game:action', { type: 'reveal' });
      await again.until(phase('reveal'), `cs r${i + 1}`);
    }
    await again.call('game:action', { type: 'next' });
    const cf = await again.until(phase('final'), 'cs final');
    assert.ok(cf.game.titles.some(t => t.title === '초성 천재'));
    assert.equal(cf.game.ranking.find(r => r.id === id(again)).score, 5);
    assert.equal(cf.game.ranking.find(r => r.id === id(mate)).score, 4);
    const { judge } = require('../games/chosung')._test;
    const kalguksu = CATEGORIES.find(c => c.name === '음식').words.find(w => w.main === '칼국수');
    assert.equal(judge(kalguksu, '콩국수'), 'correct', 'same topic + same chosung word also counts');
    console.log('✓ 초성 배틀: 정답·같은 초성 다른 단어·초성 불일치·아쉬운 답 판정, 연타 방지, 방장 인정, 자동 공개, 순위 점수');

    // ---------------- 우리 얼마나 알까
    await again.call('game:end');
    await again.call('lobby:select', { gameKey: 'weknow' });
    await again.call('lobby:settings', { settings: { count: 6 } });
    assert.ok((await again.call('game:start')).ok, 'weknow start');
    const wq = await again.until(phase('answer'), 'wk answer');
    assert.ok(!wq.game.text.includes('{name}'), 'subject name filled in');
    const subjectOf = s => (s.game.subjectId === id(again) ? again : mate);
    const guesserOf = s => (s.game.subjectId === id(again) ? mate : again);
    await guesserOf(wq).call('game:action', { type: 'pick', option: 1 });
    await sleep(100);
    assert.equal(again.state.game.phase, 'answer', 'waits for the subject');
    await subjectOf(wq).call('game:action', { type: 'pick', option: 1 });
    const wr = await again.until(phase('result'), 'wk result');
    assert.deepEqual(wr.game.correct, [id(guesserOf(wq))]);

    await again.call('game:action', { type: 'next' });
    const wq2 = await again.until(s => phase('answer')(s) && s.game.index === 1, 'wk q2');
    assert.notEqual(wq2.game.subjectId, wq.game.subjectId, 'subject rotates');
    await subjectOf(wq2).call('game:action', { type: 'pick', option: 0 });
    await guesserOf(wq2).call('game:action', { type: 'pick', option: 2 });
    const wr2 = await again.until(phase('result'), 'wk result 2');
    assert.deepEqual(wr2.game.correct, []);

    for (let i = 2; i < 6; i++) {
      await again.call('game:action', { type: 'next' });
      await again.until(s => phase('answer')(s) && s.game.index === i, `wk q${i + 1}`);
      await again.call('game:action', { type: 'reveal' });
      await again.until(phase('result'), `wk r${i + 1}`);
    }
    await again.call('game:action', { type: 'next' });
    const wf = await again.until(phase('final'), 'wk final');
    assert.equal(wf.game.summary.pair, true);
    assert.equal(wf.game.summary.score, 50, 'unanswered questions are not counted');
    console.log('✓ 우리 얼마나 알까: 주인공 차례 돌기, 주인공 답 대기, 궁합 점수');

    // ---------------- 나는 누구게?
    await again.call('game:end');
    await again.call('lobby:select', { gameKey: 'whoami' });
    await again.call('lobby:settings', { settings: { turnSeconds: 0, penalty: 'skip' } });
    assert.ok((await again.call('game:start')).ok, 'whoami start');
    const wa = await again.until(phase('play'), 'wa play');
    const cardOf = (viewer, owner) => viewer.state.game.cards.find(c => c.id === id(owner));
    assert.equal(cardOf(again, again).word, null, 'own word hidden');
    assert.ok(cardOf(again, mate).word, "partner's word visible");
    assert.equal(cardOf(again, mate).hint, null, 'no hint on visible words');
    const ownHint = cardOf(again, again).hint;
    assert.equal(ownHint.level, 0, 'starts with length hint');
    assert.equal(ownHint.text, '○'.repeat(ownHint.length));

    const first = wa.game.current === id(again) ? again : mate;
    const second = first === again ? mate : again;
    const notMyTurn = await second.call('game:action', { type: 'guess', text: '아무거나' });
    assert.ok(!notMyTurn.ok, 'cannot guess on someone else\'s turn');

    // 질문 도우미: 내 차례에 질문 하나, 다른 사람은 예/아니오/애매로 대답, 기록에 남음
    assert.ok(!(await second.call('game:action', { type: 'ask', text: '먹을 수 있어?' })).ok, 'cannot ask on others turn');
    assert.ok((await first.call('game:action', { type: 'ask', text: '먹을 수 있어?' })).ok, 'ask');
    assert.ok(!(await first.call('game:action', { type: 'ask', text: '살아 있어?' })).ok, 'one question per turn');
    assert.ok(!(await first.call('game:action', { type: 'answer', value: 'yes' })).ok, 'cannot answer own question');
    assert.ok(!(await second.call('game:action', { type: 'answer', value: 'idk' })).ok, 'only yes/no/maybe');
    assert.ok((await second.call('game:action', { type: 'answer', value: 'yes' })).ok, 'answer');
    await first.until(s => s.game.asking && s.game.asking.yes === 1 && s.game.asking.result === 'yes', 'answer counted');
    await second.call('game:action', { type: 'answer', value: 'no' });
    await first.until(s => s.game.asking.no === 1 && s.game.asking.yes === 0, 'answer changed');
    assert.equal((await second.until(s => s.game.asking.mine === 'no', 'my answer shown')).game.asking.by, id(first));
    await first.call('game:action', { type: 'pass' });
    await again.until(s => s.game.current === id(second), 'turn passed');
    const log = (await first.until(s => !s.game.asking, 'question closes with the turn')).game.logs[id(first)];
    assert.deepEqual(log.map(q => [q.text, q.result]), [['먹을 수 있어?', 'no']], 'question log kept');
    await first.until(s => cardOf(first, first).hint.level === 1, 'chosung hint after own turn');
    assert.equal(cardOf(second, second).hint.level, 0, 'others still at length hint');
    await second.call('game:action', { type: 'pass' });
    await again.until(s => s.game.current === id(first), 'turn back');

    const wrong = await first.call('game:action', { type: 'guess', text: '절대정답아님' });
    assert.equal(wrong.verdict, 'wrong');
    await again.until(s => s.game.current === id(second), 'turn after wrong');
    await first.until(s => cardOf(first, first).hint.level === 2, 'first letter hint after second turn');

    // second의 단어는 first 화면에 보인다. 띄어쓰기를 넣어도 정답 처리
    const answer = cardOf(first, second).word;
    const easyWords = require('../data/whoami.json').categories.flatMap(c => c.words.map(w => w.split('|')[0]));
    assert.ok(easyWords.includes(answer), 'whoami uses its own easy word list');
    const right = await second.call('game:action', { type: 'guess', text: ` ${answer} ` });
    assert.equal(right.verdict, 'correct');
    assert.equal(right.rank, 1);
    const waf = await again.until(phase('final'), 'wa final');
    assert.equal(waf.game.loser, id(first), 'last one left loses');
    assert.ok(waf.game.cards.every(c => c.word), 'all words revealed at the end');
    assert.ok(waf.game.titles.some(t => t.title === '헛다리 장인' && t.ids.includes(id(first))));
    const { hintOf } = require('../games/whoami')._test;
    const hw = { main: '강아지' };
    assert.equal(hintOf(hw, 0).text, '○○○');
    assert.equal(hintOf(hw, 1).text, 'ㄱㅇㅈ');
    assert.equal(hintOf(hw, 2).text, '강ㅇㅈ');
    assert.equal(hintOf({ main: 'PC방' }, 1).text, 'PCㅂ');
    console.log('✓ 나는 누구게?: 내 단어 숨김, 차례 넘기기, 틀리면 다음 사람, 정답 탈출, 마지막 사람 벌칙, 점점 열리는 힌트, 질문·대답 기록');

    // ---------------- 잠깐 끊김: 금방 돌아오면 차례 유지, 오래 끊기면 다음 사람 (테스트에서는 1.5초)
    await again.call('game:restart');
    let away = await again.until(s => phase('play')(s) && s.game.current, 'wa restart');
    if (away.game.current === id(again)) {
      await again.call('game:action', { type: 'pass' });
      away = await again.until(s => s.game.current === id(mate), 'mate turn');
    }
    const mateId = id(mate);
    mate.socket.disconnect();
    await again.until(s => s.game.currentAway && s.game.current === mateId, 'away but turn kept');
    const back = client(mate.name);
    back.token = mate.token;
    await back.ready;
    assert.ok((await back.call('room:resume', { code, token: back.token })).ok, 'resume within grace');
    await again.until(s => !s.game.currentAway && s.game.current === mateId, 'back in time keeps turn');
    await sleep(1800);
    assert.equal(again.state.game.current, mateId, 'turn not skipped after coming back');
    back.socket.disconnect();
    await again.until(s => s.game.current === id(again), 'long absence passes the turn');
    console.log('✓ 잠깐 끊김: 금방 돌아오면 차례 유지, 오래 끊기면 다음 사람');

    // ---------------- 나는 누구게? 쉬움 모드(보기 4개)와 방장 인정
    const mate2 = client(mate.name);
    mate2.token = mate.token;
    await mate2.ready;
    assert.ok((await mate2.call('room:resume', { code, token: mate2.token })).ok, 'mate back');
    await mate2.until(s => s.me, 'mate2 state');
    await again.call('game:end');
    await again.call('lobby:select', { gameKey: 'whoami' });
    await again.call('lobby:settings', { settings: { level: 'easy', turnSeconds: 0, penalty: 'skip' } });
    assert.ok((await again.call('game:start')).ok, 'easy start');
    const easy = await again.until(s => phase('play')(s) && s.game.current, 'easy play');
    if (easy.game.current === id(again)) {
      await again.call('game:action', { type: 'pass' });
      await again.until(s => s.game && s.game.current === id(mate2), 'mate2 turn');
    }
    const turnP = mate2;
    const otherP = again;
    await otherP.until(s => s.game && s.game.phase === 'play', 'other sees play');
    const myOptions = (await turnP.until(s => s.game && s.game.me && s.game.me.options, 'options')).game.me.options;
    const realWord = cardOf(otherP, turnP).word;
    assert.equal(myOptions.length, 4, '4 choices');
    assert.ok(myOptions.includes(realWord), 'choices include my word');
    assert.ok(!myOptions.includes(cardOf(turnP, otherP).word), "other player's word is not a choice");
    const wrongPick = myOptions.find(o => o !== realWord);
    assert.equal((await turnP.call('game:action', { type: 'guess', text: wrongPick })).verdict, 'wrong');
    await turnP.until(s => s.game.me.tried.includes(wrongPick), 'tried choice remembered');
    assert.ok(!(await mate2.call('game:action', { type: 'accept', index: 0 })).ok, 'only host accepts, never own answer');
    const wrongEntry = (await again.until(s => s.game.wrongs.some(w => w.canAccept), 'can accept')).game.wrongs.find(w => w.id === id(turnP));
    assert.ok((await again.call('game:action', { type: 'accept', index: wrongEntry.index })).ok, 'host accepts');
    const ef = await again.until(phase('final'), 'accepted answer ends 2-player game');
    assert.deepEqual(ef.game.solved, [id(turnP)], 'accepted player escaped');
    assert.ok(ef.game.wrongs.find(w => w.index === wrongEntry.index).accepted, 'marked accepted');
    assert.ok(!(ef.game.titles || []).some(t => t.title === '헛다리 장인'), 'accepted answer is not a miss');
    console.log('✓ 나는 누구게? 쉬움 모드: 보기 4개, 틀린 보기 기억, 방장 인정');
    mate2.socket.close();

    // ---------------- 하룻밤 마피아 (새 방, 6명: 마피아 2 · 경찰 1 · 의사 1 · 시민 2)
    const crew = ['가람', '나래', '다솜', '라온', '마루', '바다'].map(client);
    try {
      await Promise.all(crew.map(p => p.ready));
      const boss = crew[0];
      const mroom = await boss.call('room:create', { name: boss.name, token: boss.token });
      assert.ok(mroom.ok, 'mafia room');
      for (const p of crew.slice(1)) assert.ok((await p.call('room:join', { code: mroom.code, name: p.name, token: p.token })).ok);
      await boss.until(s => s.players.length === 6, '6 players');
      await boss.call('lobby:select', { gameKey: 'mafia' });
      await boss.call('lobby:settings', { settings: { rounds: 3 } });
      assert.ok((await boss.call('game:start')).ok, 'mafia start');
      await Promise.all(crew.map(p => p.until(s => s.game && s.game.phase === 'night' && s.game.me && s.game.me.secret, 'night')));

      const mid = p => p.state.me.id;
      const byRole = role => crew.filter(p => p.state.game.me.secret.role === role);
      const nightRound = async ({ victim, save }) => {
        const mafias = byRole('mafia');
        const police = byRole('police')[0];
        const doctor = byRole('doctor')[0];
        assert.equal(mafias.length, 2, '2 mafia with 6 players');
        assert.ok(police && doctor, 'police and doctor with 6 players');
        assert.deepEqual(mafias[0].state.game.me.secret.mates, [mid(mafias[1])], 'mafia see each other');
        assert.ok(!byRole('citizen')[0].state.game.me.secret.mates, 'citizens do not see mafia');
        assert.equal(boss.state.game.roles, undefined, 'roles hidden during the round');
        const sameTeam = await mafias[0].call('game:action', { type: 'pick', target: mid(mafias[1]) });
        assert.ok(!sameTeam.ok, 'mafia cannot pick mafia');
        for (const m of mafias) await m.call('game:action', { type: 'pick', target: mid(victim) });
        await police.call('game:action', { type: 'pick', target: mid(mafias[0]) });
        const checked = (await police.until(s => s.game.me.secret.checked, 'police result')).game.me.secret.checked;
        assert.deepEqual(checked, { id: mid(mafias[0]), mafia: true }, 'police sees mafia');
        assert.ok(!(await police.call('game:action', { type: 'pick', target: mid(doctor) })).ok, 'police checks once');
        await doctor.call('game:action', { type: 'pick', target: mid(save) });
        for (const p of crew) {
          if (!p.state.game.me.secret.pick) await p.call('game:action', { type: 'pick', target: mid(p === crew[0] ? crew[1] : crew[0]) });
        }
        return (await boss.until(s => s.game.phase === 'morning', 'morning')).game;
      };

      // 1판: 의사가 마피아 대상을 살림 → 아무도 안 당함. 모두 마피아 한 명을 뽑아 시민 승리
      const citizen1 = byRole('citizen')[0];
      const m1 = await nightRound({ victim: citizen1, save: citizen1 });
      assert.equal(m1.killed, null, 'doctor saved');
      assert.equal(m1.saved, true);
      await boss.call('game:action', { type: 'startTalk' });
      await boss.until(s => s.game.phase === 'talk', 'talk');
      await boss.call('game:action', { type: 'startVote' });
      await boss.until(s => s.game.phase === 'vote', 'vote');
      const target = byRole('mafia')[0];
      for (const p of crew) await p.call('game:action', { type: 'vote', target: mid(p === target ? byRole('mafia')[1] : target) });
      const r1 = (await boss.until(s => s.game.phase === 'result', 'result 1')).game;
      assert.equal(r1.executed, mid(target));
      assert.equal(r1.winner, 'citizens', 'one mafia out = citizens win');
      assert.equal(r1.points[mid(target)], undefined, 'mafia gets no point');
      assert.equal(Object.values(r1.points).length, 4, 'all 4 citizens-team players score');

      // 2판: 마피아가 한 명을 쫓아냄 → 그 사람은 투표 못 함. 동표면 아무도 안 나가고 마피아 승리
      await boss.call('game:action', { type: 'next' });
      await Promise.all(crew.map(p => p.until(s => s.game.phase === 'night' && s.game.round === 2 && s.game.me.secret, 'night 2')));
      const victim2 = byRole('citizen').find(p => p !== boss) || byRole('citizen')[0];
      const m2 = await nightRound({ victim: victim2, save: byRole('police')[0] });
      assert.equal(m2.killed, mid(victim2), 'mafia kill');
      assert.equal((await victim2.until(s => s.game.me.dead, 'dead')).game.me.dead, true);
      await boss.call('game:action', { type: 'startTalk' });
      await boss.call('game:action', { type: 'startVote' });
      await boss.until(s => s.game.phase === 'vote', 'vote 2');
      assert.ok(!(await victim2.call('game:action', { type: 'vote', target: mid(crew.find(p => p !== victim2)) })).ok, 'dead cannot vote');
      const alive2 = crew.filter(p => p !== victim2);
      // 남은 5명이 a 2표, b 2표, c 1표로 나눠 찍음 → 동표
      const [a, b, c, d, e] = alive2;
      for (const [voter, pickTarget] of [[a, b], [b, a], [c, a], [d, b], [e, c]]) {
        assert.ok((await voter.call('game:action', { type: 'vote', target: mid(pickTarget) })).ok);
      }
      const r2 = (await boss.until(s => s.game.phase === 'result' && s.game.round === 2, 'result 2')).game;
      assert.equal(r2.executed, null, 'tie = nobody out');
      assert.equal(r2.winner, 'mafia', 'nobody out = mafia win');

      // 3판 후 최종 결과
      await boss.call('game:action', { type: 'next' });
      await boss.until(s => s.game.phase === 'night' && s.game.round === 3, 'night 3');
      await boss.call('game:action', { type: 'endNight' });
      await boss.call('game:action', { type: 'startTalk' });
      await boss.call('game:action', { type: 'startVote' });
      await boss.call('game:action', { type: 'closeVote' });
      await boss.until(s => s.game.phase === 'result' && s.game.round === 3, 'result 3');
      await boss.call('game:action', { type: 'next' });
      const mf = (await boss.until(phase('final'), 'mafia final')).game;
      assert.ok(mf.titles.some(t => t.title === '눈치왕'), 'titles');
      assert.equal(mf.ranking.length, 6);
      console.log('✓ 하룻밤 마피아: 역할 나누기, 마피아끼리만 서로 앎, 경찰 확인, 의사 살림, 당한 사람 투표 금지, 승패·점수·칭호');
    } finally {
      crew.forEach(p => p.socket.close());
    }

    // ---------------- 대세를 따르라 (새 방, 4명)
    const herd = ['하나', '두리', '세찬', '네오'].map(client);
    try {
      await Promise.all(herd.map(p => p.ready));
      const [h1, h2, h3, h4] = herd;
      const hroom = await h1.call('room:create', { name: h1.name, token: h1.token });
      for (const p of [h2, h3, h4]) assert.ok((await p.call('room:join', { code: hroom.code, name: p.name, token: p.token })).ok);
      await h1.until(s => s.players.length === 4, '4 players');
      await h1.call('lobby:select', { gameKey: 'majority' });
      await h1.call('lobby:settings', { settings: { count: 5, seconds: 45 } });
      assert.ok((await h1.call('game:start')).ok, 'majority start');
      await Promise.all(herd.map(p => p.until(s => s.game && s.game.phase === 'answer', 'answer')));
      const hid = p => p.state.me.id;
      const say = async (p, text) => assert.ok((await p.call('game:action', { type: 'answer', text })).ok);

      // 1문제: 치킨 2명(띄어쓰기 달라도 같은 답), 피자 1, 콜라 1 → 치킨이 대세, 혼자가 둘이라 양말 없음
      await say(h1, '치킨');
      await h2.until(s => s.game.answeredCount === 1, 'count updates');
      assert.equal(h2.state.game.groups, undefined, 'answers hidden until reveal');
      await say(h2, ' 치 킨 ');
      await say(h3, '피자');
      await say(h4, '콜라');
      const q1 = (await h1.until(s => s.game.phase === 'reveal', 'reveal 1')).game;
      assert.deepEqual(q1.groups.map(g => g.ids.length), [2, 1, 1]);
      assert.ok(q1.groups[0].majority && q1.points[hid(h1)] === 1 && q1.points[hid(h2)] === 1, 'majority scores');
      assert.equal(q1.sockTo, null, 'two loners = no sock');
      assert.ok(!(await h4.call('game:action', { type: 'answer', text: '늦은 답' })).ok, 'no answers after reveal');
      // 방장이 콜라를 피자에 합치면 2:2 동률 → 둘 다 대세
      const idxOf = label => q1.groups.find(g => g.label === label).index;
      assert.ok(!(await h2.call('game:action', { type: 'merge', from: idxOf('콜라'), into: idxOf('피자') })).ok, 'only host merges');
      assert.ok((await h1.call('game:action', { type: 'merge', from: idxOf('콜라'), into: idxOf('피자') })).ok);
      const q1m = (await h1.until(s => s.game.groups.length === 2, 'merged')).game;
      assert.ok(q1m.groups.every(g => g.majority), 'tie = both majority');
      assert.equal(Object.keys(q1m.points).length, 4, 'everyone scores after merge');

      // 2문제: 셋이 라면, 한 명만 우동 → 우동 쓴 사람이 양말
      await h1.call('game:action', { type: 'next' });
      await h1.until(s => s.game.phase === 'answer' && s.game.index === 1, 'q2');
      for (const p of [h1, h2, h3]) await say(p, '라면');
      await say(h4, '우동');
      const q2 = (await h1.until(s => s.game.phase === 'reveal' && s.game.index === 1, 'reveal 2')).game;
      assert.equal(q2.sockTo, hid(h4), 'lone answer gets the sock');
      assert.equal(q2.sock, hid(h4));

      // 남은 문제는 아무도 안 쓰고 넘김 → 점수·양말 변화 없음
      for (let i = 2; i < 5; i++) {
        await h1.call('game:action', { type: 'next' });
        await h1.until(s => s.game.phase === 'answer' && s.game.index === i, `q${i + 1}`);
        await h1.call('game:action', { type: 'close' });
        await h1.until(s => s.game.phase === 'reveal' && s.game.index === i, `reveal ${i + 1}`);
      }
      await h1.call('game:action', { type: 'next' });
      const hf = (await h1.until(phase('final'), 'majority final')).game;
      assert.equal(hf.sock, hid(h4), 'sock holder at the end gets the penalty');
      assert.equal(hf.ranking.find(r => r.id === hid(h1)).score, 2);
      assert.equal(hf.ranking.find(r => r.id === hid(h4)).score, 1);
      assert.ok(hf.titles.some(t => t.title === '대세왕'));
      console.log('✓ 대세를 따르라: 같은 답 묶기, 대세 점수, 방장 합치기·동률, 짝짝이 양말, 최종 벌칙');
    } finally {
      herd.forEach(p => p.socket.close());
    }

    // ---------------- 이미지 게임 (새 방, 3명)
    const imgs = ['가람', '나래', '다온'].map(client);
    try {
      await Promise.all(imgs.map(p => p.ready));
      const [i1, i2, i3] = imgs;
      const iroom = await i1.call('room:create', { name: i1.name, token: i1.token });
      for (const p of [i2, i3]) assert.ok((await p.call('room:join', { code: iroom.code, name: p.name, token: p.token })).ok);
      await i1.until(s => s.players.length === 3, '3 players');
      await i1.call('lobby:select', { gameKey: 'image' });
      assert.deepEqual(i1.state.settings, { rounds: 10, spice: 'mild', penalty: 'none', penaltyText: '' }, 'image defaults: 벌칙 없음');
      await i1.call('lobby:settings', { settings: { rounds: 5, spice: 'spicy' } });
      assert.ok(!(await i2.call('lobby:settings', { settings: { penalty: 'set' } })).ok, 'only host sets 벌칙');
      assert.ok((await i1.call('game:start')).ok, 'image start');
      await Promise.all(imgs.map(p => p.until(s => s.game && s.game.phase === 'pick', 'pick')));
      const iid = p => p.state.me.id;
      const pick = async (p, target) => assert.ok((await p.call('game:action', { type: 'pick', target: iid(target) })).ok);
      const spicy = require('../data/image.json').spicy;
      assert.ok(spicy.includes(i1.state.game.question), 'spicy question');
      assert.deepEqual([...i1.state.game.candidates].sort(), imgs.map(iid).sort(), 'everyone is a candidate');
      assert.strictEqual(i2.state.game.penalty, null, '벌칙 없음 → view 에 벌칙 글 없음');

      // 1번: 가람이 다온 → 나래로 바꿈, 나래는 자기 자신, 다온은 가람 → 나래 2표 벌칙
      await pick(i1, i3);
      await pick(i1, i2);
      await i2.until(s => s.game.pickedCount === 1, 'count updates');
      assert.equal(i1.state.game.me.pick, iid(i2), 'pick can change');
      assert.equal(i2.state.game.me.pick, null, 'others do not see my pick');
      assert.ok(!('picks' in i2.state.game) && !('votes' in i2.state.game), 'picks hidden until reveal');
      assert.ok(!(await i2.call('game:action', { type: 'pick', target: 'nobody' })).ok, 'unknown target rejected');
      await pick(i2, i2);
      await pick(i3, i1);
      const r1 = (await i1.until(s => s.game.phase === 'reveal', 'image reveal 1')).game;
      assert.deepEqual(r1.penalized, [iid(i2)], 'most voted gets the penalty');
      assert.deepEqual(r1.votes.map(v => v.votes), [2, 1, 0], 'votes sorted');
      assert.deepEqual(r1.picks.find(x => x.from === iid(i2)), { from: iid(i2), to: iid(i2) }, 'self pick allowed and shown');
      assert.deepEqual(r1.picks.find(x => x.from === iid(i3)), { from: iid(i3), to: iid(i1) }, 'who picked whom');
      assert.equal(r1.ranking, undefined, 'no points ranking');
      assert.ok(!(await i3.call('game:action', { type: 'pick', target: iid(i1) })).ok, 'no picks after reveal');
      assert.ok(!(await i2.call('game:action', { type: 'next' })).ok, 'only host goes next');

      // 2번: 1표씩 동점 + 다온 기권 → 나래·다온 모두 벌칙
      await i1.call('game:action', { type: 'next' });
      await i1.until(s => s.game.phase === 'pick' && s.game.index === 1, 'image q2');
      await pick(i1, i2);
      await pick(i2, i3);
      await i1.call('game:action', { type: 'close' });
      const r2 = (await i1.until(s => s.game.phase === 'reveal' && s.game.index === 1, 'image reveal 2')).game;
      assert.deepEqual([...r2.penalized].sort(), [iid(i2), iid(i3)].sort(), 'tie = all tied penalized');
      assert.deepEqual(r2.noPick, [iid(i3)], 'no pick = 기권');

      // 남은 질문은 아무도 안 고름 → 벌칙 없음
      for (let i = 2; i < 5; i++) {
        await i1.call('game:action', { type: 'next' });
        await i1.until(s => s.game.phase === 'pick' && s.game.index === i, `image q${i + 1}`);
        await i1.call('game:action', { type: 'close' });
        const r = (await i1.until(s => s.game.phase === 'reveal' && s.game.index === i, `image reveal ${i + 1}`)).game;
        assert.deepEqual(r.penalized, [], 'nobody voted = nobody penalized');
      }
      await i1.call('game:action', { type: 'next' });
      const ifin = (await i1.until(phase('final'), 'image final')).game;
      assert.deepEqual(ifin.kings, [iid(i2)], '이미지왕 = most penalties');
      assert.deepEqual(ifin.penalties.map(r => [r.id, r.count]), [[iid(i2), 2], [iid(i3), 1], [iid(i1), 0]]);
      assert.strictEqual(ifin.penalty, null, '벌칙 없음 → 끝 화면에도 벌칙 글 없음');

      // 벌칙 정하기: 방장이 쓴 글이 다듬어져서(앞뒤 공백·제어 문자 빼고 20글자) 모두에게 간다.
      assert.ok((await i1.call('game:end')).ok, 'back to lobby');
      await i2.until(s => !s.game, 'lobby again');
      await i1.call('lobby:settings', { settings: { penalty: 'set', penaltyText: '  원샷\n‮ ' } });
      const seen = await i2.until(s => s.settings.penalty === 'set', 'guest sees 벌칙 setting');
      assert.equal(seen.settings.penaltyText, '원샷', 'penalty text trimmed, control chars stripped');
      const long = '노래 한 곡 부르고 춤까지 추고 원샷 두 번 하기 끝';
      await i1.call('lobby:settings', { settings: { penaltyText: long } });
      assert.equal(i1.state.settings.penaltyText, [...long].slice(0, 20).join('').trim(), 'penalty text cut to 20');
      assert.equal([...i1.state.settings.penaltyText].length <= 20, true);
      await i1.call('lobby:settings', { settings: { penaltyText: { evil: 1 } } });
      assert.equal(i1.state.settings.penaltyText, '', 'non-string penalty text ignored');
      await i1.call('lobby:settings', { settings: { penaltyText: '원샷' } });
      assert.equal(i1.state.settings.penalty, 'set', 'text change keeps mode');
      assert.ok((await i1.call('game:start')).ok, 'image start (벌칙 정하기)');
      const pg = (await i3.until(s => s.game && s.game.phase === 'pick', 'pick with 벌칙')).game;
      assert.equal(pg.penalty, '원샷', 'view carries the penalty text');
      await i1.call('game:action', { type: 'close' });
      const pr = (await i1.until(s => s.game.phase === 'reveal', 'reveal with 벌칙')).game;
      assert.equal(pr.penalty, '원샷');
      assert.ok((await i1.call('game:end')).ok);
      await i1.until(s => !s.game, 'lobby after 벌칙 game');
      await i1.call('lobby:settings', { settings: { penaltyText: '' } });
      assert.ok((await i1.call('game:start')).ok);
      const pe = (await i2.until(s => s.game && s.game.phase === 'pick', 'pick with empty 벌칙')).game;
      assert.strictEqual(pe.penalty, '', '벌칙 정하기 + 빈 글 → "" (화면엔 그냥 벌칙!)');
      assert.ok((await i1.call('game:end')).ok);
      console.log('✓ 이미지 게임: 동시 지목(비밀·바꾸기·셀프 가능), 공개 때 누가 누구를, 최다 득표·동점 모두·기권, 이미지왕, 벌칙 없음(기본)/정하기(글 다듬기·20글자)');
    } finally {
      imgs.forEach(p => p.socket.close());
    }

    // ---------------- 눈치 게임 (새 방, 4명). 테스트 서버는 카운트다운 0.6초, 제한 시간 2.5초. 동시 판정 0.5초는 그대로.
    const ncs = ['가온', '누리', '다솜', '라온'].map(client);
    try {
      await Promise.all(ncs.map(p => p.ready));
      const [na, nb, nc, nd] = ncs;
      const nroom = await na.call('room:create', { name: na.name, token: na.token });
      for (const p of [nb, nc, nd]) assert.ok((await p.call('room:join', { code: nroom.code, name: p.name, token: p.token })).ok);
      await na.until(s => s.players.length === 4, '4 players');
      await na.call('lobby:select', { gameKey: 'nunchi' });
      assert.deepEqual(na.state.settings, { rounds: 10, penalty: 'none', penaltyText: '' }, 'nunchi defaults: 10판, 벌칙 없음');
      await na.call('lobby:settings', { settings: { rounds: 5 } });
      assert.ok((await na.call('game:start')).ok, 'nunchi start');
      const nid = p => p.state.me.id;
      const press = p => p.call('game:action', { type: 'press' });
      const ids = (...ps) => ps.map(nid).sort();
      const atGo = i => na.until(s => s.game.index === i && s.game.phase === 'go', `nunchi go ${i + 1}`);
      const atReveal = i => na.until(s => s.game.index === i && s.game.phase === 'reveal', `nunchi reveal ${i + 1}`);
      const next = async i => {
        assert.ok((await na.call('game:action', { type: 'next' })).ok);
        await na.until(s => s.game.index === i && s.game.phase === 'count', `nunchi count ${i + 1}`);
      };

      // 1판: 라온 부정 출발, 가온 1번, 누리·다솜 동시(0.5초 안) → 누리·다솜·라온 걸림
      const c1 = (await nd.until(s => s.game && s.game.phase === 'count', 'countdown')).game;
      assert.deepEqual([...c1.players].sort(), ids(...ncs), 'everyone sits in round 1');
      assert.strictEqual(c1.penalty, null, '벌칙 없음 → view 에 벌칙 글 없음');
      const fs1 = await press(nd);
      assert.ok(fs1.ok && fs1.result === 'falseStart', 'press during countdown = 부정 출발');
      assert.ok(!(await press(nd)).ok, 'false starter cannot press again');
      assert.equal((await nd.until(s => s.game.me.caught === 'falseStart', 'false start view')).game.falseStarts[0], nid(nd));
      await atGo(0);
      assert.equal((await press(na)).number, 1);
      const pend = (await na.until(s => s.game.me.number === 1, 'pending 1')).game;
      assert.ok(pend.me.pending && pend.order[0].pending, 'a press is pending until 0.5초 passes');
      await na.until(s => s.game.me.number === 1 && !s.game.me.pending, 'safe 1');
      await sleep(150);
      assert.ok(!(await press(na)).ok, 'cannot press twice');
      await Promise.all([press(nb), press(nc)]);
      const r1 = (await atReveal(0)).game;
      assert.deepEqual(r1.order.map(o => [o.n, [...o.ids].sort(), o.crash]), [[1, [nid(na)], false], [2, ids(nb, nc), true]], 'two presses within 0.5초 = 동시, share number 2');
      assert.deepEqual(r1.falseStarts, [nid(nd)]);
      assert.deepEqual(r1.last, [], 'collision used up everyone → no 꼴찌');
      assert.deepEqual([...r1.caught].sort(), ids(nb, nc, nd), 'collision + false start caught');
      assert.equal(nb.state.game.me.caught, 'crash');
      assert.ok(!(await press(nd)).ok, 'no press after reveal');
      assert.ok(!(await nb.call('game:action', { type: 'next' })).ok, 'only host goes next');

      // 2판: 0.5초보다 넉넉히 떨어져 누름 → 1·2·3번 안전, 남은 라온 꼴찌
      await next(1);
      await atGo(1);
      await press(na);
      await sleep(700);
      await press(nb);
      await sleep(700);
      await press(nc);
      const r2 = (await atReveal(1)).game;
      assert.deepEqual(r2.order.map(o => [o.n, o.ids, o.crash]), [[1, [nid(na)], false], [2, [nid(nb)], false], [3, [nid(nc)], false]], 'presses > 0.5초 apart = safe numbers');
      assert.deepEqual(r2.last, [nid(nd)], 'last remaining = 꼴찌');
      assert.deepEqual(r2.caught, [nid(nd)]);

      // 3판: 0.3초 간격으로 이어 누름 → 한 묶음(동시 3명), 라온 꼴찌
      await next(2);
      await atGo(2);
      await press(na);
      await sleep(300);
      await press(nb);
      await sleep(300);
      await press(nc);
      const r3 = (await atReveal(2)).game;
      assert.equal(r3.order.length, 1, 'chain within 0.5초 grows one group');
      assert.deepEqual([...r3.order[0].ids].sort(), ids(na, nb, nc));
      assert.deepEqual(r3.last, [nid(nd)]);

      // 4판: 아무도 안 누름 → 제한 시간에 모두 꼴찌
      await next(3);
      await atGo(3);
      const r4 = (await atReveal(3)).game;
      assert.deepEqual([...r4.last].sort(), ids(...ncs), 'time limit: everyone left is 꼴찌');

      // 5판: 라온 연결 끊김 → 기다리다가 빠짐(꼴찌 아님), 다솜이 꼴찌
      await next(4);
      await atGo(4);
      const ndId = nid(nd);
      nd.socket.close();
      await press(na);
      await sleep(700);
      await press(nb);
      const r5 = (await atReveal(4)).game;
      assert.deepEqual(r5.last, [nid(nc)], 'disconnected player does not block the round');
      assert.deepEqual(r5.away, [ndId], 'disconnected player shown as away, not caught');
      assert.ok(r5.lastRound);
      await na.call('game:action', { type: 'next' });
      const nf = (await na.until(phase('final'), 'nunchi final')).game;
      assert.deepEqual([...nf.kings].sort(), [nid(nc), ndId].sort(), 'most caught = 눈치 꽝 (tie = both)');
      assert.deepEqual(nf.tally.map(r => [r.id, r.count]).slice(0, 2).map(r => r[1]), [4, 4]);
      assert.equal(nf.tally.find(r => r.id === nid(na)).count, 2);
      assert.equal(nf.tally.find(r => r.id === nid(nb)).count, 3);
      assert.strictEqual(nf.penalty, null);
      assert.equal(nf.ranking, undefined, 'no points ranking');

      // 벌칙 정하기: 이미지 게임과 같은 글 다듬기, view 에 벌칙 글
      assert.ok((await na.call('game:end')).ok);
      await nb.until(s => !s.game, 'nunchi lobby');
      await na.call('lobby:settings', { settings: { penalty: 'set', penaltyText: '  원샷\n ' } });
      assert.equal((await nb.until(s => s.settings.penalty === 'set', 'guest sees 벌칙')).settings.penaltyText, '원샷');
      assert.ok((await na.call('game:start')).ok, 'nunchi start (벌칙 정하기)');
      const pc = (await nc.until(s => s.game && s.game.phase === 'count', 'count with 벌칙')).game;
      assert.equal(pc.penalty, '원샷', 'view carries the penalty text');
      // 나머지가 모두 부정 출발 → 혼자 남은 가온은 꼴찌가 아니라 1번으로 살아남음
      const solo = pc.players.filter(id => id !== nid(na));
      for (const p of [nb, nc, nd].filter(p => solo.includes(nid(p)))) assert.equal((await press(p)).result, 'falseStart');
      const rs = (await na.until(s => s.game.phase === 'reveal', 'solo survivor reveal')).game;
      assert.deepEqual(rs.last, [], 'everyone else false-started → survivor is not 꼴찌');
      assert.deepEqual(rs.order.map(o => [o.n, o.ids, o.crash]), [[1, [nid(na)], false]], 'survivor counts as 1번');
      assert.ok(!rs.caught.includes(nid(na)));
      assert.ok((await na.call('game:end')).ok);
      console.log('✓ 눈치 게임: 카운트다운 부정 출발, 0.5초 안 동시(이어지는 묶음), 떨어져 누르면 번호, 꼴찌·제한 시간, 끊긴 사람 빠짐, 눈치 꽝, 벌칙 없음/정하기');
    } finally {
      ncs.forEach(p => p.socket.close());
    }

    // ---------------- 유령 받아쓰기 (새 방, 3명: 유령 1 + 맞히는 사람 2)
    const { composeJamo } = require('../games/ghost')._test;
    assert.equal(composeJamo([...'ㅃㅏㄹㄱㅏㅇ']), '빨강');
    assert.equal(composeJamo([...'ㄷㅏㄹㄱ']), '닭');
    assert.equal(composeJamo([...'ㄱㅗㅏㅇ']), '광');
    // 글자를 자음·모음으로 나눈다 (테스트에서 비밀 단어를 쳐 보려고)
    const JAMO_CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
    const JAMO_JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
    const JAMO_JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
    const toJamo = word => [...word].flatMap(ch => {
      const c = ch.charCodeAt(0) - 0xac00;
      if (c < 0 || c > 11171) return [ch];
      return [...(JAMO_CHO[Math.floor(c / 588)] + JAMO_JUNG[Math.floor((c % 588) / 28)] + JAMO_JONG[c % 28])];
    });
    assert.equal(composeJamo(toJamo('바다 색')), '바다 색');
    const { inkOf } = require('../games/ghost')._test;
    assert.equal(inkOf([...'ㅂㅏㄹ ㄱㅏ']), 'ㅂ ㅏ ㄹ / ㄱ ㅏ', 'answer shows raw strokes');

    const ghosts = ['유나', '진우', '하늘'].map(client);
    try {
      await Promise.all(ghosts.map(p => p.ready));
      const [g1] = ghosts;
      const groom = await g1.call('room:create', { name: g1.name, token: g1.token });
      for (const p of ghosts.slice(1)) assert.ok((await p.call('room:join', { code: groom.code, name: p.name, token: p.token })).ok);
      await g1.until(s => s.players.length === 3, '3 players');
      await g1.call('lobby:select', { gameKey: 'ghost' });
      await g1.call('lobby:settings', { settings: { rounds: 1 } });
      assert.ok((await g1.call('game:start')).ok, 'ghost start');
      await Promise.all(ghosts.map(p => p.until(s => s.game && s.game.phase === 'vote' && s.game.me, 'vote')));
      const gid = p => p.state.me.id;
      const spirit = ghosts.find(p => p.state.game.me.isGhost);
      const [a, b] = ghosts.filter(p => p !== spirit);
      const word = spirit.state.game.me.word;
      assert.ok(word, 'ghost sees the secret word');
      assert.equal(a.state.game.me.word, undefined, 'others do not');
      assert.equal(a.state.game.cards.length, 4, '4 question cards');
      assert.ok(a.state.game.category, 'easy mode shows the topic');
      assert.ok(!(await spirit.call('game:action', { type: 'vote', index: 0 })).ok, 'ghost does not vote');

      // 1번 질문: 유령이 "ㅋ" 한 획 쓰고 다 씀 → 둘 다 틀림 → 다음 질문
      await a.call('game:action', { type: 'vote', index: 1 });
      await b.call('game:action', { type: 'vote', index: 1 });
      const q1 = (await a.until(s => s.game.phase === 'ink' && s.game.writing, 'ink 1')).game;
      assert.equal(q1.question, q1.cards[1], 'most voted card');
      assert.ok(!(await a.call('game:action', { type: 'jamo', text: 'ㄱ' })).ok, 'only ghost writes');
      assert.ok(!(await a.call('game:action', { type: 'stop' })).ok, 'cannot stop before any stroke');
      assert.ok((await spirit.call('game:action', { type: 'jamo', text: 'ㅋ' })).ok);
      await a.until(s => s.game.ink === 'ㅋ' && s.game.strokes === 1, 'stroke shows to everyone');
      await spirit.call('game:action', { type: 'done' });
      await a.until(s => !s.game.writing && s.game.finished, 'ghost done');
      assert.equal((await a.call('game:action', { type: 'guess', text: '절대아님' })).verdict, 'wrong');
      assert.ok(!(await a.call('game:action', { type: 'guess', text: '또아님' })).ok, 'one guess per question');
      await b.call('game:action', { type: 'guess', text: '역시아님' });
      const v2 = (await a.until(s => s.game.phase === 'vote' && s.game.qNumber === 2, 'next question')).game;
      assert.deepEqual(v2.asked.map(x => x.shown), ['ㅋ'], 'old answers stay visible');
      assert.equal(v2.me.guess, null, 'guess resets each question');

      // 2번 질문: 유령이 비밀 단어를 쓰려 하면 막힘. 한 명이 [그만!] → 유령은 더 못 씀 → 다른 사람이 정답
      await a.call('game:action', { type: 'vote', index: 0 });
      await b.call('game:action', { type: 'vote', index: 2 });
      await spirit.until(s => s.game.phase === 'ink' && s.game.writing, 'ink 2');
      const strokes = toJamo(word);
      let blocked = false;
      for (const j of strokes) {
        const res = await spirit.call('game:action', { type: 'jamo', text: j });
        if (!res.ok) { blocked = true; break; }
      }
      assert.ok(blocked, 'ghost cannot write the secret word');
      assert.ok((await a.call('game:action', { type: 'stop' })).ok);
      await b.until(s => s.game.stopped && s.game.stoppedBy === gid(a) && !s.game.writing, 'stopped');
      assert.ok(!(await spirit.call('game:action', { type: 'jamo', text: 'ㅋ' })).ok, 'no writing after stop');
      assert.equal((await b.call('game:action', { type: 'guess', text: ` ${word} ` })).verdict, 'correct');
      const gr = (await a.until(s => s.game.phase === 'result', 'ghost result')).game;
      assert.equal(gr.winner, gid(b));
      assert.deepEqual(gr.points, { [gid(b)]: 2, [gid(spirit)]: 1 }, 'winner +2, ghost +1');
      assert.equal(gr.word, word);
      await g1.call('game:action', { type: 'next' });
      const gf = (await g1.until(phase('final'), 'ghost final')).game;
      assert.ok(gf.titles.some(t => t.title === '받아쓰기 달인'));
      // 일반 난이도: 주제는 유령만 안다
      await g1.call('game:end');
      await g1.call('lobby:settings', { settings: { level: 'normal' } });
      assert.ok((await g1.call('game:start')).ok, 'ghost normal start');
      await Promise.all(ghosts.map(p => p.until(s => s.game && s.game.phase === 'vote' && s.game.me, 'vote normal')));
      const spirit2 = ghosts.find(p => p.state.game.me.isGhost);
      const other2 = ghosts.find(p => p !== spirit2);
      assert.equal(other2.state.game.category, null, 'normal mode hides the topic');
      assert.ok(spirit2.state.game.category, 'ghost still sees the topic');
      await g1.call('game:end');
      console.log('✓ 유령 받아쓰기: 질문 4장 투표, 유령만 한 획씩 쓰기(자모 그대로 보임), 비밀 단어 금지, 그만, 질문마다 정답 한 번, 점수, 쉬움·일반 주제 공개');
    } finally {
      ghosts.forEach(p => p.socket.close());
    }

    // ---------------- 유령 받아쓰기 팀전 (새 방, 4명 = 팀마다 유령 1 + 맞히는 사람 1)
    const { startError: ghostStartError } = require('../games/ghost');
    assert.ok(ghostStartError({ mode: 'team' }, 3), 'team mode needs 4+');
    assert.equal(ghostStartError({ mode: 'solo' }, 3), null);
    const squad = ['소라', '바람', '구름', '노을'].map(client);
    try {
      await Promise.all(squad.map(p => p.ready));
      const [t1] = squad;
      const troom = await t1.call('room:create', { name: t1.name, token: t1.token });
      for (const p of squad.slice(1)) assert.ok((await p.call('room:join', { code: troom.code, name: p.name, token: p.token })).ok);
      await t1.until(s => s.players.length === 4, '4 players');
      await t1.call('lobby:select', { gameKey: 'ghost' });
      await t1.call('lobby:settings', { settings: { mode: 'team', rounds: 1, level: 'normal' } });
      assert.ok((await t1.call('game:start')).ok, 'team start');
      await Promise.all(squad.map(p => p.until(s => s.game && s.game.phase === 'teams', 'teams')));
      assert.ok(!(await squad[1].call('game:action', { type: 'shuffle' })).ok, 'only host shuffles');
      assert.ok((await t1.call('game:action', { type: 'shuffle' })).ok);
      await t1.call('game:action', { type: 'begin' });
      await Promise.all(squad.map(p => p.until(s => s.game.phase === 'vote' && s.game.me && s.game.me.team, 'team vote')));
      const tid = p => p.state.me.id;
      const g0 = t1.state.game;
      const inTeam = t => squad.filter(p => g0.teams[t].includes(tid(p)));
      const ghostOf = t => squad.find(p => p.state.me.id === g0.ghosts[t]);
      const guesserOf = t => inTeam(t).find(p => p !== ghostOf(t));
      assert.equal(g0.qTeam, 'A', 'team A goes first in round 1');
      const [aGhost, aGuess, bGhost, bGuess] = [ghostOf('A'), guesserOf('A'), ghostOf('B'), guesserOf('B')];
      assert.equal(aGhost.state.game.me.word, bGhost.state.game.me.word, 'both ghosts share the word');
      assert.equal(aGuess.state.game.me.word, undefined);
      assert.equal(aGuess.state.game.category, null, 'normal: topic hidden');
      assert.equal(aGuess.state.game.cards.length, 4, 'active team sees cards');
      assert.equal(bGuess.state.game.cards, null, 'other team does not see cards');
      assert.ok(!(await bGuess.call('game:action', { type: 'vote', index: 0 })).ok, 'other team cannot vote');

      // 🟠 차례: 질문은 🟠만 알고, 획은 🔵도 본다. 🔵는 그만·정답 불가. 🟠가 틀리면 🔵 차례
      await aGuess.call('game:action', { type: 'vote', index: 3 });
      await aGuess.until(s => s.game.phase === 'ink' && s.game.question, 'A ink');
      assert.equal((await bGuess.until(s => s.game.phase === 'ink', 'B sees ink')).game.question, null, 'question hidden from other team');
      assert.ok(!(await bGhost.call('game:action', { type: 'jamo', text: 'ㅋ' })).ok, 'other ghost cannot write');
      assert.ok((await aGhost.call('game:action', { type: 'jamo', text: 'ㅋ' })).ok);
      await bGuess.until(s => s.game.ink === 'ㅋ', 'other team sees strokes');
      assert.ok(!(await bGuess.call('game:action', { type: 'stop' })).ok, 'other team cannot stop');
      assert.ok(!(await bGuess.call('game:action', { type: 'guess', text: '아무거나' })).ok, 'other team cannot guess now');
      assert.ok((await aGuess.call('game:action', { type: 'stop' })).ok);
      assert.equal((await aGuess.call('game:action', { type: 'guess', text: '절대아님' })).verdict, 'wrong');
      const bTurn = (await bGuess.until(s => s.game.phase === 'vote' && s.game.qTeam === 'B', 'B turn')).game;
      assert.equal(bTurn.asked[0].question, null, 'other team question stays secret');
      assert.equal(bTurn.asked[0].shown, 'ㅋ', 'other team strokes stay visible');
      assert.ok((await aGuess.until(s => s.game.asked && s.game.asked.length === 1, 'A log')).game.asked[0].question, 'own team sees its question');

      // 🔵 차례: 유령은 비밀 단어를 못 씀, 🔵가 맞혀서 승리
      await bGuess.call('game:action', { type: 'vote', index: 0 });
      await bGhost.until(s => s.game.phase === 'ink' && s.game.writing && s.game.qTeam === 'B', 'B ink');
      const secretWord = bGhost.state.game.me.word;
      let stopped = false;
      for (const j of toJamo(secretWord)) {
        if (!(await bGhost.call('game:action', { type: 'jamo', text: j })).ok) { stopped = true; break; }
      }
      assert.ok(stopped, 'ghost cannot write the secret word in team mode');
      assert.equal((await bGuess.call('game:action', { type: 'guess', text: secretWord })).verdict, 'correct');
      const tr = (await t1.until(s => s.game.phase === 'result', 'team result')).game;
      assert.equal(tr.winnerTeam, 'B');
      assert.deepEqual(Object.keys(tr.points).sort(), [tid(bGhost), tid(bGuess)].sort(), 'whole winning team scores');
      assert.ok(tr.asked.every(a => a.question), 'all questions revealed after the round');
      await t1.call('game:action', { type: 'next' });
      const tf = (await t1.until(phase('final'), 'team final')).game;
      assert.deepEqual(tf.wins, { A: 0, B: 1 });
      console.log('✓ 유령 받아쓰기 팀전: 팀 나누기·섞기, 팀별 유령, 상대 팀은 질문 비밀·획 보임, 차례마다 팀 정답 한 번, 이긴 팀 모두 점수');
    } finally {
      squad.forEach(p => p.socket.close());
    }

    again.socket.close();

    await societyUnitTests();
    await societySocketTests();

    console.log('\n모든 테스트 통과');
  } finally {
    players.forEach(p => p.socket.close());
    server.kill();
  }
}

main().catch(err => {
  console.error('✗ 테스트 실패:', err.message);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 100);
});
