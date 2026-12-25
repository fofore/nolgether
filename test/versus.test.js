'use strict';

// 겨루기(동물 낮잠, 동물 퍼즐 깨기): 놀게더의 방에서 시작해 가상의 사람들이 겨루고 대기실로 돌아온다. 서로 상관없는 부분은 한꺼번에 돌린다.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');

const QUICK = 3994; // 한 판이 1.2초
const LONG = 3995; // 한 판이 1분: 시간이 끝나지 않는다
const SMALL = 3996; // 오래된 방을 빨리 치우는 서버
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 30초 대신. 바쁜 컴퓨터에서도 다른 시험이 이 안에 끝나게 넉넉히 */
const GATHER_MS = 2500;
function startServer(port, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(port), PUBLIC_URL: `http://localhost:${port}`, PRESENCE_GRACE_MS: '5000', VERSUS_COUNT_MS: '100', VERSUS_GATHER_MS: String(GATHER_MS), VERSUS_DONE_MS: '500', VERSUS_AWAY_MS: '700', ...env },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', d => { if (String(d).includes('서버 실행 중')) resolve(child); });
    child.on('exit', code => reject(new Error(`server exited ${code}`)));
  });
}

const sockets = [];
let people = 0;
/** 한 사람. token을 주면 새로 고쳤거나 대기실과 판 사이를 옮겨 온 같은 사람 */
function person(name, { port = LONG, token = `ver-test-token-${++people}`, ip = `10.1.0.${people}` } = {}) {
  const socket = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, extraHeaders: { 'x-forwarded-for': ip } });
  sockets.push(socket);
  const c = { name, token, socket, state: null, states: 0, heard: [], events: [], waiters: new Set() };
  const wake = () => c.waiters.forEach(w => w());
  socket.on('state', s => { c.state = s; c.states++; wake(); });
  socket.on('game:signal', m => { c.heard.push(m); wake(); });
  for (const e of ['connect', 'replaced', 'kicked', 'disconnect']) socket.on(e, () => { c.events.push(e); wake(); });
  c.call = (event, msg = {}) => new Promise((res, rej) => socket.timeout(4000).emit(event, msg, (err, a) => (err ? rej(new Error(`${name} ${event}: 답이 없음`)) : res(a))));
  c.act = async (type, msg = {}) => (await c.call('game:action', { ...msg, type })).ok;
  c.tell = async msg => (await c.call('game:signal', { round: c.state.game.round, ...msg })).ok;
  c.until = (ok, what, ms = 5000) => new Promise((resolve, reject) => {
    const t = setTimeout(() => { c.waiters.delete(look); reject(new Error(`${name}: ${what}을(를) 기다리다 끝남`)); }, ms);
    const look = () => {
      if (!ok(c)) return;
      clearTimeout(t);
      c.waiters.delete(look);
      resolve(c.state);
    };
    c.waiters.add(look);
    look();
  });
  c.join = (code, n = name) => c.call('room:join', { code, name: n, token });
  c.resume = code => c.call('room:resume', { code, token });
  /** 같은 사람이 다시 연다 (대기실 → 판, 새로 고침) */
  c.reopen = async code => {
    socket.disconnect();
    const again = person(name, { port, token, ip });
    assert.ok((await again.resume(code)).ok, `${name} 돌아오기`);
    return again;
  };
  return c;
}

const game = p => p.state.game;
const id = p => p.state.me.id;
const seat = (p, who = p) => game(p).seats.find(s => s.id === id(who));
const phase = name => c => c.state && c.state.game && c.state.game.phase === name;
const inLobby = c => c.state && !c.state.game;
const all = (list, ok, what, ms) => Promise.all(list.map(p => p.until(ok, what, ms)));
const BOARD = '0'.repeat(56);
const nap = (score, big = 0, out = false) => ({ score, big, out });
const pull = (sum, leaves = 0, board = BOARD) => ({ sum, leaves, board });

/** 방을 만들고 그 게임을 시작한다 */
async function room(gameKey, names, { port = LONG, kind = 'online' } = {}) {
  const list = names.map(n => person(n, { port }));
  const { ok, error, code } = await list[0].call('room:create', { name: names[0], token: list[0].token, kind, gameKey });
  assert.ok(ok, error);
  for (const p of list.slice(1)) assert.ok((await p.join(code)).ok);
  return { list, code };
}
/** 시작하고, 모두 판에 와서 준비한다 */
async function play(gameKey, names, options) {
  const { list, code } = await room(gameKey, names, options);
  const started = await list[0].call('game:start');
  assert.ok(started.ok, started.error);
  await all(list, phase('gather'), '모임');
  await Promise.all(list.map(p => p.act('here', { on: true })));
  await Promise.all(list.map(p => p.act('ready')));
  await all(list, phase('play'), '시작');
  return { list, code };
}
const visit = async (p, port = LONG) => {
  const r = await fetch(`http://localhost:${port}${p}`, { redirect: 'manual' });
  return [r.status, r.headers.get('location')];
};

/** 화면 쪽의 연결: 다 하면 시계를 멈춘다 */
const links = [];

const parts = {
  async '주소, 게임 목록, 인원'() {
    const { list: [host], code } = await room('nap', ['만든이']);
    const info = Object.fromEntries(host.state.catalog.games.map(g => [g.key, g]));
    assert.deepEqual(['nap', 'puzzle'].map(k => [info[k].minPlayers, info[k].maxPlayers, info[k].page, info[k].kinds]), [[2, 10, '/nap/', ['meet', 'online', 'vr']], [2, 2, '/puzzle/', ['meet', 'online', 'vr']]]);
    assert.ok((await host.call('game:start')).error.includes('최소 2명'));
    for (const key of ['nap', 'puzzle']) {
      assert.deepEqual(await visit(`/${key}`), [302, `/${key}/`]);
      assert.deepEqual(await visit(`/${key}/`), [200, null]);
      assert.deepEqual(await visit(`/${key}/r/${code}?p=2`), [302, `/r/${code}?p=2`], '시작하기 전에는 대기실로');
      assert.deepEqual(await visit(`/${key}/r/0000`), [302, '/r/0000']);
      assert.deepEqual(await visit(`/${key}/r/%2F%2Fevil.com`), [302, '/r/%2F%2Fevil.com']);
    }
    assert.deepEqual(await visit('/puzzle/dragon.html'), [200, null]);
    const guest = person('온이');
    await guest.join(code);
    assert.equal(host.state.seating, null, '동물 낮잠은 고를 자리가 없다');
    assert.ok((await host.call('game:start')).ok);
    assert.deepEqual(await visit(`/nap/r/${code}`), [200, null]);
    assert.deepEqual(await visit(`/puzzle/r/${code}`), [302, `/r/${code}`], '다른 게임의 주소면 대기실로');
    const page = await (await fetch(`http://localhost:${LONG}/nap/r/${code}`)).text();
    assert.ok(page.includes('만든이님이 놀게더에 초대했어요') && page.includes(`content="http://localhost:${LONG}/r/${code}"`), '링크 미리보기는 대기실 것');
    const a = await host.call('clock');
    assert.ok(Math.abs(a.now - Date.now()) < 1000, '서버의 시각');
    // 가장 큰 동물의 번호가 놀이와 같은지
    const { WHALE } = await import('../nap/src/numbers.js');
    const { RULES } = await import('../shared/room/rules.js');
    assert.equal(WHALE, 9, 'games/nap.js의 WHALE도 고친다');
    assert.deepEqual([RULES.nap.seats, RULES.puzzle.seats], [info.nap.maxPlayers, info.puzzle.maxPlayers]);
  },

  async '모이기: 모두 준비되면 시작'() {
    const { list, code } = await room('nap', ['가', '나', '다']);
    const [a, b, c] = list;
    await a.call('game:start');
    await all(list, phase('gather'), '모임');
    const g = game(a);
    assert.deepEqual([g.key, g.round, g.startAt, g.endAt, g.result, g.me], ['nap', 0, 0, 0, null, { id: id(a) }]);
    assert.deepEqual(g.seats, list.map(p => ({ id: id(p), ready: false, here: false, again: false, ...nap(0) })));
    for (const type of ['again', 'done', 'none', undefined]) assert.ok(!(await a.act(type, { round: 0, ...nap(1) })));
    assert.ok(!(await a.tell(nap(1))), '아직 시작 전');
    // 판으로 옮겨 온다
    const [a2, b2] = await Promise.all([a.reopen(code), b.reopen(code)]);
    for (const p of [a2, b2]) assert.ok((await p.act('here')) && (await p.act('ready')) && (await p.act('ready')));
    await sleep(300);
    assert.equal(game(a2).phase, 'gather', '아직 안 온 사람을 기다린다');
    const c2 = await c.reopen(code);
    await c2.act('here');
    await a2.until(() => seat(a2, c2).here, '셋째가 옴');
    assert.equal(game(a2).phase, 'gather');
    await c2.act('ready');
    await all([a2, b2, c2], phase('play'), '시작');
    const now = game(c2);
    assert.deepEqual([now.round, now.endAt - now.startAt, now.seed === game(a2).seed, Number.isSafeInteger(now.seed)], [1, 60000, true, true]);
    assert.ok(now.startAt > now.started);
  },

  async '모이기: 30초가 지나면 준비된 사람끼리, 늦은 사람은 남은 시간'() {
    const { list } = await room('nap', ['가', '나', '다']);
    const [a, b, late] = list;
    await a.call('game:start');
    await all(list, phase('gather'), '모임');
    const from = Date.now();
    await a.act('ready');
    await sleep(GATHER_MS + 200);
    assert.equal(game(a).phase, 'gather', '혼자서는 시간이 지나도 시작하지 않는다');
    await b.act('ready');
    await all([a, b, late], phase('play'), '시작');
    assert.ok(Date.now() - from >= GATHER_MS);
    assert.deepEqual([seat(a, late).ready, game(late).me], [false, { id: id(late) }]);
    await late.act('ready');
    await a.until(() => seat(a, late).ready, '늦게 옴');
    assert.ok(await late.tell(nap(30, 2)), '남은 시간 동안 한다');
  },

  async '모이기: 왔다가 간 사람은 기다리지 않는다'() {
    const { list } = await room('nap', ['가', '나', '다']);
    const [a, b, c] = list;
    await a.call('game:start');
    await all(list, phase('gather'), '모임');
    const from = Date.now();
    await c.act('here');
    c.socket.disconnect();
    for (const p of [a, b]) await p.act('ready');
    await sleep(80);
    assert.equal(game(a).phase, 'gather', '잠깐은 기다린다');
    await a.until(phase('play'), '시작');
    assert.ok(Date.now() - from >= 650);
  },

  async '점수: 바로 전해지고, 판 전체를 다시 보내지는 않는다'() {
    const { list, code } = await play('nap', ['가', '나', '다']);
    const [a, b, c] = list;
    const tv = person('TV');
    assert.ok((await tv.call('room:screen', { code })).ok);
    const seen = list.map(p => p.states);
    assert.ok(await a.tell({ ...nap(120, 3), extra: 'x'.repeat(500) }));
    await all([b, c, tv], p => p.heard.length === 1, '점수');
    assert.deepEqual([b.heard[0], tv.heard[0]], Array(2).fill({ from: id(a), round: 1, ...nap(120, 3) }));
    assert.deepEqual([a.heard, list.map(p => p.states)], [[], seen]);
    // 나중에 온 사람은 처음부터 지금 점수를 안다
    const late = person('늦은이');
    await late.join(code);
    await late.until(phase('play'), '구경');
    assert.deepEqual([game(late).me, game(late).seats.map(s => s.score)], [undefined, [120, 0, 0]]);
    for (const [type, msg] of [['ready'], ['again'], ['quit'], ['here', { on: false }], ['done', { round: 1, ...nap(5) }]]) assert.ok(!(await late.act(type, msg)), type);
    assert.ok(!(await late.tell(nap(5))));
    assert.deepEqual(game(late).seats.length, 3);
    await late.call('room:leave');
    await b.tell(nap(50, 1));
    await a.until(p => p.heard.length === 1, '구경하던 사람이 나가도 그대로');
  },

  async '점수: 이상한 것은 버린다'() {
    const [{ list: [a, b] }, { list: [x, y] }] = await Promise.all([play('nap', ['가', '나']), play('puzzle', ['다', '라'])]);
    assert.ok(await a.tell(nap(500, 5)));
    for (const score of [499, -1, 1.5, '600', null, NaN, 1e9, [600], undefined]) assert.ok(!(await a.tell({ ...nap(0, 5), score })), `점수 ${score}`);
    for (const big of [4, 10, 5.5, '6', null]) assert.ok(!(await a.tell({ ...nap(600), big })), `동물 ${big}`);
    for (const out of [0, 'true', null, undefined]) assert.ok(!(await a.tell({ ...nap(600, 5), out })));
    for (const round of [0, 2, '1', null]) assert.ok(!(await a.tell({ round, ...nap(600, 5) })), `${round}째 판`);
    for (const msg of [null, 7, 'x', [], undefined]) assert.equal((await a.call('game:signal', msg)).ok, false);
    assert.ok(await a.tell(nap(500, 5)), '같은 합은 또 와도 된다');
    await b.until(p => p.heard.length === 2, '두 번');
    assert.ok(await b.tell(nap(10, 1, true)));
    assert.ok(!(await b.tell(nap(10, 1, false))), '넘친 바구니는 되돌아오지 않는다');

    assert.ok(await x.tell(pull(20, 3)));
    for (const bad of [pull(19, 3), pull(20, 2), pull(20.5, 3), pull(1e6, 3), pull(20, 1e6), pull(20, 3, ''), pull(20, 3, `${BOARD}0`), pull(20, 3, '가'.repeat(56)), pull(20, 3, null), nap(40)]) assert.ok(!(await x.tell(bad)), JSON.stringify(bad));
    await y.until(p => p.heard.length === 1, '한 번');
    assert.deepEqual(y.heard, [{ from: id(x), round: 1, ...pull(20, 3) }]);
    assert.ok(!(await x.act('done', { round: 1, ...pull(20, 3) })), '동물 퍼즐 깨기에는 없다');
    assert.equal(game(y).limit, LIMIT);
    // 쏟아부으면 버리지만, 그 다음 것은 간다
    const many = await Promise.all(Array.from({ length: 200 }, (_, i) => x.tell(pull(20, 3 + Math.floor(i / 50)))));
    assert.ok(many.filter(Boolean).length < 90);
    await sleep(120);
    assert.ok(await x.tell(pull(21, 9)));
  },

  async '동물 낮잠: 시간이 끝나면 마지막 점수까지, 같은 점수는 같은 등수, 다시 하기'() {
    const { list } = await play('nap', ['가', '나', '다', '라'], { port: QUICK });
    const [a, b, c, d] = list;
    const { endAt, seed } = game(a);
    await Promise.all([a.tell(nap(100, 2)), b.tell(nap(300, 4)), c.tell(nap(50, 1)), d.tell(nap(10))]);
    await sleep(endAt - Date.now() + 60);
    assert.equal(game(a).phase, 'play', '내려앉는 것을 기다린다');
    for (const [p, last] of [[a, nap(300, 4)], [b, nap(300, 4)], [c, nap(70, 2)]]) assert.ok(await p.act('done', { round: 1, ...last }));
    assert.equal(game(a).phase, 'play', '한 사람이 아직');
    assert.ok(!(await d.act('done', { round: 1, ...nap(5) })), '줄어든 점수는 안 받지만');
    await all(list, phase('result'), '결과');
    assert.deepEqual(game(d).result, { how: 'time', places: [[a, 1], [b, 1], [c, 3], [d, 4]].map(([p, place]) => ({ id: id(p), place })) });
    assert.deepEqual(game(d).seats.map(s => s.score), [300, 300, 70, 10]);
    assert.ok(!(await a.tell(nap(999, 5))) && !(await a.act('done', { round: 1, ...nap(999, 5) })), '끝난 판');
    // 다시 하기: 모두 눌러야
    for (const p of [a, b, b, c]) assert.ok(await p.act('again'));
    await sleep(260);
    assert.deepEqual([game(d).phase, game(d).seats.map(s => s.again)], ['result', [true, true, true, false]]);
    await d.act('again');
    await all(list, p => game(p).round === 2, '둘째 판');
    const next = game(b);
    assert.deepEqual([next.phase, next.result, next.seats.map(s => [s.score, s.big, s.out, s.again, s.ready])], ['play', null, Array(4).fill([0, 0, false, false, true])]);
    assert.notEqual(next.seed, seed);
    assert.ok(next.startAt > endAt);
    assert.ok(!(await a.tell({ round: 1, ...nap(400, 4) })), '지난 판의 점수');
    // done이 안 오면 조금 기다렸다가 끝난다
    await a.tell(nap(7));
    await sleep(next.endAt - Date.now());
    assert.equal(game(a).phase, 'play');
    const { result } = (await a.until(phase('result'), '결과')).game;
    assert.ok(Date.now() - next.endAt >= 480);
    assert.deepEqual(result.places.map(p => p.place), [1, 2, 2, 2]);
  },

  async '동물 낮잠: 모두 넘치면 바로 끝'() {
    const { list, code } = await play('nap', ['가', '나', '다']);
    const [a, b, c] = list;
    await a.tell(nap(10, 1, true));
    await b.tell(nap(40, 3, true));
    await sleep(260);
    assert.equal(game(c).phase, 'play');
    // 새로 고치는 사이에 끝나 버리지 않는다
    const c2 = await c.reopen(code);
    await sleep(260);
    assert.equal(game(c2).phase, 'play');
    await c2.tell(nap(20, 2, true));
    await all([a, b, c2], phase('result'), '결과');
    assert.deepEqual(game(a).result, { how: 'time', places: [[b, 1], [c2, 2], [a, 3]].map(([p, place]) => ({ id: id(p), place })) });
    // 판을 떠난 사람은 기다리지 않고 다음 판으로. 돌아오면 이어서 한다
    b.socket.disconnect();
    const from = Date.now();
    for (const p of [a, c2]) await p.act('again');
    await a.until(p => game(p).round === 2, '둘째 판');
    assert.ok(Date.now() - from >= 500, '잠깐은 기다린다');
    const b2 = person('나', { token: b.token });
    assert.ok((await b2.resume(code)).ok);
    assert.deepEqual([game(b2).round, seat(b2).ready, seat(b2).here], [2, true, true]);
    assert.ok(await b2.tell(nap(9)));
  },

  async '동물 퍼즐 깨기: 끝까지 당기면 바로 끝, 비기기, 시간이 다 되면'() {
    const [{ list: [a, b] }, { list: [x, y] }] = await Promise.all([play('puzzle', ['가', '나']), play('puzzle', ['다', '라'], { port: QUICK })]);
    await a.tell(pull(LIMIT - 1, 4));
    await b.tell(pull(30));
    await a.tell(pull(LIMIT + 29, 4));
    await sleep(40);
    assert.deepEqual([game(a).phase, seat(a, b).sum], ['play', 0], '차이가 하나 모자라다: 아직. 판 전체는 다시 안 온다');
    await a.tell(pull(LIMIT + 30, 5));
    await all([a, b], phase('result'), '끝');
    assert.deepEqual(game(b).result, { how: 'pull', places: [{ id: id(a), place: 1 }, { id: id(b), place: 2 }] });
    assert.deepEqual(game(b).seats.map(s => [s.sum, s.leaves]), [[LIMIT + 30, 5], [30, 0]]);
    assert.ok(!(await b.tell(pull(200))), '끝난 뒤에는 안 받는다');
    for (const p of [a, b]) await p.act('again');
    await all([a, b], p => game(p).round === 2, '둘째 판');
    assert.deepEqual(game(a).seats.map(s => [s.sum, s.leaves, s.board]), Array(2).fill([0, 0, '']));

    // 비기기, 그다음 판은 더 당긴 쪽이
    const { endAt } = game(x);
    await Promise.all([x.tell(pull(12)), y.tell(pull(10))]);
    await sleep(endAt - Date.now() + 30);
    assert.ok(await y.tell(pull(12)), '끝나기 직전에 맞춘 것이 조금 늦게 와도');
    await all([x, y], phase('result'), '결과');
    assert.deepEqual([game(x).result.how, game(x).result.places.map(p => p.place)], ['time', [1, 1]]);
    for (const p of [x, y]) await p.act('again');
    await all([x, y], p => game(p).round === 2, '둘째 판');
    await y.tell(pull(1));
    await all([x, y], phase('result'), '결과');
    assert.deepEqual(game(x).result, { how: 'time', places: [{ id: id(y), place: 1 }, { id: id(x), place: 2 }] });
  },

  async '동물 퍼즐 깨기: 방장이 두 사람을 고르고 나머지는 구경'() {
    const { list, code } = await room('puzzle', ['가', '나', '다', '라'], { kind: 'vr' });
    const [a, b, c, d] = list;
    const names = p => p.state.seating.order.map(x => p.state.roster[x].name).join('');
    await a.until(p => names(p) === '가나다라', '자리');
    assert.equal(a.state.seating.seats, 2);
    const order = [d, b, c, a].map(id);
    assert.ok(!(await b.call('lobby:settings', { settings: { order } })).ok, '방장만');
    assert.ok((await a.call('lobby:settings', { settings: { order } })).ok);
    await d.until(p => names(p) === '라나다가', '바뀐 자리');
    assert.ok((await a.call('game:start')).ok, '넷이어도 시작');
    await all(list, phase('gather'), '모임');
    assert.deepEqual([game(a).me, game(d).me, game(a).seats.map(s => s.id)], [undefined, { id: id(d) }, [id(d), id(b)]]);
    for (const p of [b, d]) await p.act('ready');
    await all(list, phase('play'), '시작');
    await d.tell(pull(7));
    await all([a, b, c], p => p.heard.length === 1, '구경하는 사람도');
    // 구경하던 방장이 끝내면 모두 대기실로
    assert.ok(!(await a.call('game:restart')).ok);
    assert.ok((await a.call('game:end')).ok);
    await all(list, inLobby, '대기실');
    assert.deepEqual([a.state.code, a.state.players.length, a.state.gameKey, names(a)], [code, 4, 'puzzle', '라나다가']);
    // 다른 게임을 하고 돌아와도
    assert.ok((await a.call('lobby:select', { gameKey: 'nap' })).ok);
    assert.ok((await a.call('game:start')).ok);
    await all(list, p => p.state.game && p.state.game.key === 'nap', '동물 낮잠');
    assert.equal(game(a).seats.length, 4);
  },

  async '나가기'() {
    // 둘이면 모두 대기실로
    const duo = await play('puzzle', ['가', '나']);
    const [a, b] = duo.list;
    await a.tell(pull(5));
    assert.ok(await b.act('quit'));
    await all(duo.list, inLobby, '대기실');
    assert.deepEqual(a.state.players.map(p => p.name), ['가', '나']);
    assert.ok(!(await a.call('game:signal', { round: 1, ...pull(6) })).ok);
    // 방에서 아주 나가도, 내보내도
    assert.ok((await a.call('game:start')).ok);
    await b.until(phase('gather'), '다시');
    await b.call('room:leave');
    await a.until(inLobby, '대기실');
    // 셋이면 남은 사람끼리 이어서
    const { list } = await play('nap', ['다', '라', '마']);
    const [x, y, z] = list;
    await y.tell(nap(30, 2));
    await x.act('quit');
    await all([y, z], p => game(p).seats.length === 2, '둘');
    assert.deepEqual([game(x).me, game(x).phase, seat(x, y).score], [undefined, 'play', 30], '나간 사람은 대기실에서 점수를 본다');
    assert.ok(!(await x.tell(nap(5))));
    for (const p of [y, z]) await p.tell(nap(40, 2, true));
    await all(list, phase('result'), '결과');
    // 다시 하기를 기다리게 한 사람이 나가면
    const w = person('바');
    await w.join(x.state.code);
    assert.equal(game(w).phase, 'result');
    await y.act('again');
    await z.call('room:leave');
    await all([x, y, w], inLobby, '대기실');
  },

  async '모이거나 기다리는 중에 나가면 남은 사람끼리 넘어간다'() {
    const { list } = await room('nap', ['가', '나', '다']);
    const [a, b, c] = list;
    await a.call('game:start');
    await all(list, phase('gather'), '모임');
    for (const p of [a, b]) await p.act('ready');
    await c.act('quit');
    await all([a, b], phase('play'), '시작');
    assert.equal(game(a).seats.length, 2);

    const three = (await play('nap', ['라', '마', '바'])).list;
    for (const p of three) await p.tell(nap(1, 0, true));
    await all(three, phase('result'), '결과');
    for (const p of three.slice(0, 2)) await p.act('again');
    await three[2].act('quit');
    await all(three.slice(0, 2), p => game(p).round === 2, '둘째 판');
    // 넘치기를 기다리게 한 사람이 나가면 끝난다
    const more = (await play('nap', ['사', '아', '자'])).list;
    for (const p of more.slice(0, 2)) await p.tell(nap(2, 0, true));
    await more[2].act('quit');
    await more[0].until(phase('result'), '결과');
    assert.equal(game(more[0]).result.places.length, 2);
  },

  async '끊겼다 돌아오기'() {
    const { list: [a, b], code } = await play('puzzle', ['가', '나']);
    await b.tell(pull(25, 2));
    const before = game(b);
    b.socket.disconnect();
    await a.until(() => !seat(a, b).here, '자리 비움');
    await a.tell(pull(40, 1));
    assert.ok(!(await person('남').resume(code)).ok, '표가 없으면 못 돌아온다');
    const back = person('나', { token: b.token });
    assert.ok((await back.resume(code)).ok);
    assert.deepEqual([game(back).round, game(back).seed, game(back).startAt, seat(back).sum, seat(back, a).sum], [1, before.seed, before.startAt, 25, 40], '하던 판 그대로');
    await a.until(() => seat(a, b).here, '돌아옴');
    assert.ok(!(await back.tell(pull(20, 2))), '적어 둔 것보다 줄지는 않는다');
    assert.ok(await back.tell(pull(26, 2)));
    // 전화가 잠김
    await a.act('here', { on: false });
    await back.until(() => !seat(back, a).here, '잠김');
    assert.ok(await a.tell(pull(41, 1)));
    await a.act('here', { on: true });
    await back.until(() => seat(back, a).here, '켜짐');
    // 다른 창이 이어받으면 앞의 창은 물러난다
    const other = person('가', { token: a.token });
    assert.ok((await other.join(code)).ok);
    await a.until(p => p.events.includes('replaced'), '다른 창');
    assert.ok(!(await a.act('again')));
    assert.ok(await other.tell(pull(LIMIT + 26, 1)));
    await back.until(phase('result'), '끝까지 당김');
  },

  async '열 사람'() {
    const names = Array.from({ length: 10 }, (_, i) => `사람${i + 1}`);
    const { list, code } = await room('nap', names, { port: QUICK, kind: 'meet' });
    const extra = person('열하나', { port: QUICK });
    await extra.join(code);
    assert.ok((await list[0].call('game:start')).error.includes('10명만'));
    await extra.call('room:leave');
    assert.ok((await list[0].call('game:start')).ok);
    await all(list, phase('gather'), '모임');
    await Promise.all(list.map(p => p.act('ready')));
    await all(list, phase('play'), '시작');
    assert.ok((await extra.join(code)).ok);
    for (let n = 1; n <= 4; n++) await Promise.all(list.map((p, i) => p.tell(nap(n * 10 * (i + 1), n))));
    await all([...list, extra], p => p.heard.length === (p === extra ? 40 : 36), '모두의 점수');
    await sleep(game(list[0]).endAt - Date.now());
    await Promise.all(list.map((p, i) => p.act('done', { round: 1, ...nap(50 * (i + 1), 5) })));
    await all([...list, extra], phase('result'), '결과');
    assert.deepEqual(game(extra).result.places, [...list].reverse().map((p, i) => ({ id: id(p), place: i + 1 })));
    // 하나씩 나가다가 하나만 남으면 끝
    for (const p of list.slice(0, 8)) await p.act('quit');
    await list[9].until(p => game(p).seats.length === 2 && game(p).result.places.length === 2, '둘');
    await list[8].act('quit');
    await all([...list, extra], inLobby, '대기실');
  },

  async '치우기'() {
    // 심판만 따로: 끝나면 시계가 멈춘다
    const mod = require('../games/puzzle');
    while (mod.startError({}, 2)) await sleep(10);
    const players = ['a', 'b'].map(x => ({ id: x, connected: true, left: false }));
    let synced = 0;
    const ctx = { room: { players, game: null }, connected: () => players, sync: () => { synced++; }, end: () => { mod.dispose(ctx.room.game); ctx.room.game = null; } };
    const g = ctx.room.game = mod.create(ctx, mod.normalizeSettings({ order: [1, 'b', 'b', null] }));
    assert.deepEqual(g.seats.map(s => s.id), ['b', 'a']);
    for (const x of ['a', 'b']) mod.action(g, ctx, x, { type: 'ready' });
    assert.equal(g.phase, 'play');
    players[1].left = true;
    mod.onPresence(g, ctx);
    assert.equal(ctx.room.game, null);
    g.endAt = 0;
    await sleep(500);
    assert.deepEqual([g.phase, synced], ['play', 0]);
    // 서버: 오래된 방
    const { list: [a], code } = await play('nap', ['가', '나'], { port: SMALL });
    await a.until(c => c.events.includes('disconnect'), '연결을 끊음');
    await a.until(c => c.socket.connected, '다시 이음');
    assert.ok(!(await a.resume(code)).ok);
  },

  // 화면 쪽의 연결(shared/room/link.ts)을 브라우저 없이. 타입을 벗겨 주는 노드(22.18 이상)에서만.
  async '화면 쪽: 이어지기, 시계, 점수 보내기, 다시 보내기'() {
    if (!process.features.typescript) return;
    const { list, code } = await room('nap', ['가', '나'], { port: QUICK });
    const saved = new Map();
    let left = '';
    Object.assign(globalThis, {
      window: { io: () => { const s = io(`http://localhost:${QUICK}`, { transports: ['websocket'], forceNew: true, reconnectionDelay: 50 }); sockets.push(s); return s; } },
      document: Object.assign(new EventTarget(), { hidden: false, head: { append: s => setTimeout(() => s.onload()) }, createElement: () => ({}) }),
      location: { search: '', pathname: `/nap/r/${code}`, replace: to => { left = to; } },
      localStorage: { getItem: k => saved.get(k) ?? null },
      sessionStorage: { setItem: (k, v) => saved.set(k, v) },
    });
    globalThis.addEventListener ??= () => {};
    for (const [i, p] of list.entries()) {
      globalThis.location.search = `?p=${i}`;
      saved.set(`nolgether.token.${i}`, p.token);
      const { RoomLink, roomCode } = await import(`../shared/room/link.ts?${i}`);
      assert.equal(roomCode(), code);
      const link = new RoomLink({ key: 'nap', code });
      link.heard = [];
      link.onSignal = (from, s) => link.heard.push([from, s.score]);
      links.push(link);
    }
    const [a, b] = links;
    const until = async (ok, what) => {
      for (const t = Date.now(); !ok(); await sleep(10)) assert.ok(Date.now() - t < 5000, `${what}을(를) 기다리다 끝남`);
    };
    const ids = list.map(id);
    await list[0].call('game:start');
    a.ready(); // 이어지기 전에 준비돼도
    await Promise.all(links.map(l => l.enter()));
    await until(() => a.table && b.table, '판');
    assert.deepEqual([a.name(ids[1]), a.color(ids[1]).length, a.mine.id], ['나', 7, ids[0]]);
    b.ready();
    await until(() => links.every(l => l.table.phase === 'play'), '시작');
    const gap = performance.now() - Date.now();
    for (const l of links) assert.ok(Math.abs(l.at(l.table.startAt) - (l.table.startAt + gap)) < 40, '화면의 시계로');
    // 잦으면 마지막 것만, 1초에 4번까지
    const { endAt } = a.table;
    let score = 0;
    const from = performance.now();
    while (performance.now() - from < 600) {
      a.tell(nap(++score));
      await sleep(5);
    }
    assert.equal(a.mine.score, score, '내 것은 바로');
    await until(() => b.table.seats[0].score === score, '마지막 것');
    assert.ok(b.heard.length <= 4 && b.heard.every(([who]) => who === ids[0]), `${b.heard.length}번`);
    // 끊긴 사이의 것은 다시 이어지면 간다
    a.socket.io.engine.close();
    await until(() => a.lost, '끊김');
    a.tell(nap(++score));
    a.done(nap(++score, 1));
    b.done(nap(3));
    await until(() => a.table.phase === 'result' && b.table.phase === 'result', '결과');
    assert.ok(Date.now() < endAt + 900);
    assert.deepEqual(b.table.seats.map(s => s.score), [score, 3]);
    a.again();
    b.again();
    await until(() => links.every(l => l.table.round === 2), '둘째 판');
    assert.equal(a.mine.score, 0, '지난 판의 점수는 버린다');
    b.leave();
    await until(() => links.every(l => l.ended === 'over'), '끝');
    b.toLobby();
    assert.deepEqual([left, saved.has('nolgether.note')], [`/r/${code}?p=1`, false], '내가 나갔으면 까닭이 없다');
    a.toLobby();
    assert.equal(saved.get('nolgether.note'), '게임이 끝나서 대기실로 왔어요');
  },
};

/** 밧줄을 끝까지 당기는 힘. 균형을 고쳐도 시험은 그대로 */
let LIMIT = 0;

async function main() {
  LIMIT = (await import('../shared/room/rules.js')).RULES.puzzle.limit;
  const servers = await Promise.all([startServer(QUICK, { VERSUS_PLAY_MS: '1200' }), startServer(LONG, { VERSUS_PLAY_MS: '60000' }), startServer(SMALL, { VERSUS_PLAY_MS: '60000', ROOM_TTL_MS: '1000' })]);
  let bad = 0;
  try {
    await Promise.all(Object.entries(parts).map(async ([name, run]) => {
      try {
        await run();
        console.log(`✓ ${name}`);
      } catch (err) {
        bad++;
        console.error(`✗ ${name}:`, err.stack);
      }
    }));
  } finally {
    links.forEach(l => l.end('missing'));
    sockets.forEach(s => s.disconnect());
    servers.forEach(s => s.kill());
  }
  console.log(bad ? `\n실패 ${bad}가지` : '\n겨루기: 모든 테스트 통과');
  process.exitCode = bad ? 1 : 0;
}

main().catch(err => {
  console.error('✗ 테스트 실패:', err);
  process.exit(1);
});
