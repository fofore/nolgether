'use strict';

// 알까기: 놀게더의 방에서 시작해 가상의 두 사람이 끝까지 두고 대기실로 돌아온다. 서로 상관없는 부분은 한꺼번에 돌린다.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');

const MAIN = 3998;
const SMALL = 3997; // 오래된 방을 빨리 치우는 서버
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer(port, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(port), PUBLIC_URL: `http://localhost:${port}`, PRESENCE_GRACE_MS: '300', ...env },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', d => { if (String(d).includes('서버 실행 중')) resolve(child); });
    child.on('exit', code => reject(new Error(`server exited ${code}`)));
  });
}

const sockets = [];
let people = 0;
/** 한 사람. token을 주면 새로 고쳤거나 대기실과 판 사이를 옮겨 온 같은 사람 */
function person(name, { port = MAIN, token = `alk-test-token-${++people}`, ip = `10.0.0.${people}` } = {}) {
  const socket = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, extraHeaders: { 'x-forwarded-for': ip } });
  sockets.push(socket);
  const c = { name, token, socket, state: null, aims: [], events: [], waiters: new Set() };
  const wake = () => c.waiters.forEach(w => w());
  socket.on('state', s => { c.state = s; wake(); });
  socket.on('game:signal', a => { c.aims.push(a); wake(); });
  for (const e of ['connect', 'replaced', 'kicked', 'disconnect']) socket.on(e, () => { c.events.push(e); wake(); });
  c.call = (event, msg = {}) => new Promise((res, rej) => socket.timeout(4000).emit(event, msg, (err, a) => (err ? rej(new Error(`${name} ${event}: 답이 없음`)) : res(a))));
  c.act = (type, msg = {}) => c.call('game:action', { ...msg, type });
  c.aim = msg => c.call('game:signal', msg);
  c.until = (ok, what) => new Promise((resolve, reject) => {
    const t = setTimeout(() => { c.waiters.delete(look); reject(new Error(`${name}: ${what}을(를) 기다리다 끝남`)); }, 4000);
    const look = () => {
      if (!ok(c)) return;
      clearTimeout(t);
      c.waiters.delete(look);
      resolve(c.state);
    };
    c.waiters.add(look);
    look();
  });
  c.create = (msg = {}) => c.call('room:create', { name, token, ...msg });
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
const inMatch = c => c.state && c.state.game && c.state.game.key === 'alkkagi';
const inLobby = c => c.state && !c.state.game;
const away = (p, side) => game(p).seats[side].away;

/** 방을 만들어 알까기를 시작하고, 두 사람 모두 판에 온다 */
async function pair(options, msg = { kind: 'vr' }) {
  const host = person('하나', options);
  const guest = person('둘', options);
  const { ok, error, code } = await host.create(msg);
  assert.ok(ok, error);
  assert.ok((await guest.join(code)).ok);
  if (host.state.gameKey !== 'alkkagi') await host.call('lobby:select', { gameKey: 'alkkagi' });
  const started = await host.call('game:start');
  assert.ok(started.ok, started.error);
  const two = [host, guest];
  await Promise.all(two.map(p => p.until(inMatch, '시작')));
  await Promise.all(two.map(p => p.act('here', { on: true })));
  return { host, guest, code, two };
}

const healthz = async port => (await (await fetch(`http://localhost:${port}/healthz`)).json()).rooms;
const info = async code => (await fetch(`http://localhost:${MAIN}/api/room/${code}`)).json();
const visit = async p => {
  const r = await fetch(`http://localhost:${MAIN}${p}`, { redirect: 'manual' });
  return [r.status, r.headers.get('location')];
};

async function main() {
  const sim = await import('../alkkagi/src/sim/index.js');
  const board = g => ({ ...sim.createMatch(sim.CLASSIC, g.match.first), turn: g.match.turn, shots: g.match.shots, winner: g.match.winner, stones: g.match.stones.map(([x, z, on], id) => ({ id, owner: id < 5 ? 0 : 1, x, z, on: on === 1 })) });
  const flat = g => ({ round: g.round, again: g.seats.map(s => s.again), match: g.match, last: g.last });

  /** 끝날 때까지 둔다. 한 수마다 두 사람의 판이 같고, 각자 계산한 답과도 끝자리까지 같다 */
  async function playOut(two, seed) {
    const rng = sim.makeRng(seed);
    const brains = [new Array(2).fill('hard'), ['hard', 'easy']][seed % 2];
    while (game(two[0]).match.winner === null) {
      const m = board(game(two[0]));
      const s = new sim.Thinker(m, brains[m.turn], rng).choose();
      const mine = sim.shoot(m, s.stone, s.dx, s.dz, s.power);
      const res = await two[m.turn].act('shot', { n: m.shots, ...s });
      assert.ok(res.ok, res.error);
      await Promise.all(two.map(p => p.until(c => game(c).match.shots === m.shots + 1, '다음 수')));
      assert.deepEqual(flat(game(two[0])), flat(game(two[1])), '두 사람의 판이 같다');
      assert.deepEqual(game(two[0]).last, { n: m.shots, id: two[m.turn].state.me.id, ...s });
      assert.equal(JSON.stringify(board(game(two[1]))), JSON.stringify(mine.state), '계산이 끝자리까지 같다');
      assert.ok(m.shots < 300);
    }
    return game(two[0]).match;
  }

  /** 대기실에서 다른 게임을 골라 시작하고 다시 끝낸다 */
  async function another(host, guest, gameKey = 'telepathy') {
    assert.ok((await host.call('lobby:select', { gameKey })).ok);
    assert.ok((await host.call('game:start')).ok);
    await Promise.all([host, guest].map(p => p.until(c => c.state.game && c.state.game.key === gameKey, gameKey)));
    assert.ok((await host.call('game:end')).ok);
    await Promise.all([host, guest].map(p => p.until(inLobby, '대기실')));
  }

  const parts = {
    async '방의 종류마다 그 종류의 게임만'() {
      const host = person('방장');
      const lists = {};
      for (const kind of ['meet', 'online', 'vr', undefined, 'toString']) {
        const made = await host.create({ kind });
        assert.ok(made.ok);
        await host.until(c => c.state && c.state.code === made.code, '방');
        lists[kind] = [host.state.kind, host.state.gameKey, host.state.catalog.games.filter(g => g.kinds.includes(host.state.kind)).map(g => g.key)];
      }
      const online = ['chosung', 'liar', 'whoami', 'balance', 'majority', 'image', 'society', 'telepathy', 'weknow', 'alkkagi', 'puzzle', 'nap'];
      const all = [...online.slice(0, 6), 'nunchi', ...online.slice(6)];
      assert.deepEqual(lists, {
        meet: ['meet', 'chosung', all],
        online: ['online', 'chosung', online],
        vr: ['vr', 'alkkagi', ['alkkagi', 'puzzle', 'nap']],
        undefined: ['meet', 'chosung', all],
        toString: ['meet', 'chosung', all],
      });
      // 고른 게임이 있으면 그 게임으로, 그 종류에 없는 게임은 못 고른다
      const picked = await host.create({ kind: 'online', gameKey: 'alkkagi' });
      await host.until(c => c.state.code === picked.code, '방');
      assert.equal(host.state.gameKey, 'alkkagi');
      assert.ok(!(await host.call('lobby:select', { gameKey: 'nunchi' })).ok);
      const vr = await host.create({ kind: 'vr', gameKey: 'liar' });
      await host.until(c => c.state.code === vr.code, '방');
      assert.equal(host.state.gameKey, 'alkkagi');
      for (const gameKey of ['chosung', 'none', 'toString', null, {}]) assert.ok(!(await host.call('lobby:select', { gameKey })).ok);
      assert.equal(host.state.gameKey, 'alkkagi');
    },

    async '대기실에서 시작, 링크와 코드'() {
      const host = person('만든이');
      const { code } = await host.create({ gameKey: 'alkkagi' });
      assert.deepEqual(await info(code), { exists: true, hostName: '만든이', count: 1, gameKey: 'alkkagi', gameTitle: '알까기', playing: false });
      assert.ok((await host.call('game:start')).error.includes('최소 2명'));
      assert.deepEqual(await visit(`/alkkagi/r/${code}?p=2`), [302, `/r/${code}?p=2`], '두기 전에는 알까기 주소로 와도 대기실로');
      assert.deepEqual(await visit('/alkkagi/r/0000'), [302, '/r/0000']);
      assert.deepEqual(await visit('/alkkagi/r/%2F%2Fevil.com'), [302, '/r/%2F%2Fevil.com']);
      assert.deepEqual(await visit('/alkkagi'), [302, '/alkkagi/']);
      assert.deepEqual(await visit(`/r/${code}`), [200, null]);

      const [guest, third] = [person('온이'), person('셋째')];
      await guest.join(code);
      await third.join(code);
      const ids = [host, guest, third].map(p => p.state.me.id);
      assert.deepEqual(host.state.seating, { order: ids, seats: 2 }, '1:1이면 셋째는 구경');
      await third.call('room:leave');
      assert.ok((await host.call('game:start')).ok);
      await guest.until(inMatch, '시작');
      assert.deepEqual([game(host).me, game(guest).me, game(host).match.turn, game(host).round], [{ id: ids[0], side: 0 }, { id: ids[1], side: 1 }, 0, 1], '먼저 들어온 사람이 검은 돌이고 먼저');
      assert.deepEqual([away(host, 1) === null, game(host).seats[1].came], [false, false], '아직 판에 안 왔다');
      assert.ok(!JSON.stringify(guest.state).includes(host.token), '표는 남에게 안 보인다');
      assert.equal((await info(code)).playing, true);
      assert.deepEqual(await visit(`/alkkagi/r/${code}`), [200, null], '두는 중이면 판');
      const page = await (await fetch(`http://localhost:${MAIN}/alkkagi/r/${code}`)).text();
      assert.ok(page.includes('만든이님이 놀게더에 초대했어요') && page.includes(`content="http://localhost:${MAIN}/r/${code}"`), '링크 미리보기는 대기실 것');

      // 대기실에서 판으로 옮겨 와도 같은 사람
      const [h, g] = await Promise.all([host.reopen(code), guest.reopen(code)]);
      await Promise.all([h, g].map(p => p.act('here', { on: true })));
      await h.until(c => c.state.game.seats.every(s => s.away === null && s.came), '둘 다 판에');
      const home = await (await fetch(`http://localhost:${MAIN}/alkkagi/`)).text();
      assert.ok(home.includes('og:title') && !home.includes('<!--META-->'));
    },

    async '한 판 끝까지, 다시 하기, 다른 게임'() {
      const { two, code } = await pair({}, { kind: 'online' });
      const [host, guest] = two;
      assert.ok(!(await host.act('again')).ok, '두는 중에는 다시 하기가 없다');
      const first = await playOut(two, 4);
      assert.ok([0, 1, 'draw'].includes(first.winner));
      assert.ok(!(await two[first.turn].act('shot', { n: first.shots, stone: 0, dx: 0, dz: -1, power: 1 })).ok, '끝난 판에는 못 친다');
      await guest.act('again');
      await guest.act('again');
      await host.until(c => game(c).seats[1].again, '다시 하자는 말');
      assert.deepEqual([game(host).round, game(host).seats.map(s => s.again), game(host).match.winner], [1, [false, true], first.winner], '한 사람만으로는 안 된다');
      assert.ok(!(await host.call('game:restart')).ok, '다시 하기는 판에서만');
      await host.act('again');
      await Promise.all(two.map(p => p.until(c => game(c).round === 2, '둘째 판')));
      assert.deepEqual([game(host).match.first, game(host).match.turn, game(host).match.shots, game(host).seats.map(s => s.again), game(host).last], [1, 1, 0, [false, false], null], '둘째 판은 흰 돌부터');
      const second = await playOut(two, 5);

      await host.act('quit');
      await Promise.all(two.map(p => p.until(inLobby, '대기실')));
      assert.deepEqual([host.state.code, host.state.players.map(p => p.name), host.state.gameKey], [code, ['하나', '둘'], 'alkkagi'], '같은 방, 같은 사람');
      assert.notEqual(second.winner, null);
      await another(host, guest);
      await host.call('lobby:select', { gameKey: 'alkkagi' });
      assert.ok((await host.call('game:start')).ok, '다른 게임 뒤에 다시 알까기');
      await guest.until(inMatch, '다시 알까기');
      assert.deepEqual([game(guest).round, game(guest).match.shots, game(guest).match.turn], [1, 0, 0]);
    },

    async '잘못된 수는 거절'() {
      const { host, guest } = await pair();
      const good = { n: 0, stone: 2, dx: 0, dz: -1, power: 0.5 };
      const no = async (p, over) => assert.equal((await p.act('shot', { ...good, ...over })).ok, false, JSON.stringify(over));
      await no(guest, { stone: 7, dz: 1 }); // 남의 차례
      await no(guest, {});
      await no(host, { stone: 7 }); // 남의 돌
      for (const stone of [-1, 99, 1.5, '2', null, [2], {}]) await no(host, { stone });
      for (const dx of ['1', null, {}, [], 1e300]) await no(host, { dx });
      await no(host, { dx: 0, dz: 0 });
      for (const power of [-0.01, 1.01, 1e9, '0.5', null, {}]) await no(host, { power });
      for (const n of [1, -1, '0', null]) await no(host, { n });
      for (const msg of [null, 7, 'x', [], undefined]) assert.equal((await host.call('game:action', msg)).ok, false);
      assert.equal(game(host).match.shots, 0, '판은 그대로');
      assert.ok((await host.act('shot', good)).ok);
      assert.ok((await host.act('shot', good)).ok, '답을 못 받아 다시 보낸 같은 수는 한 번만 센다');
      await no(host, { dx: 0.5 });
      await no(host, { n: 1, stone: 1 });
      await guest.until(c => game(c).match.shots === 1, '첫 수');
      await sleep(30);
      assert.equal(game(guest).match.shots, 1);
    },

    async '겨누는 모습'() {
      const { host, guest } = await pair();
      const a = { n: 0, stone: 1, dx: 3, dz: -4, power: 0.41239, ready: true };
      for (const over of [{ stone: 8 }, { dx: 'a' }, { power: 2 }, { n: 3 }]) assert.ok(!(await host.aim({ ...a, ...over })).ok);
      assert.ok(!(await guest.aim({ ...a, stone: 8 })).ok, '남의 차례');
      assert.deepEqual(guest.aims, []);
      const seen = guest.state;
      await host.aim({ ...a, extra: 'x'.repeat(500) });
      await guest.until(c => c.aims.length === 1, '겨눔');
      assert.deepEqual(guest.aims[0], { n: 0, stone: 1, dx: 0.6, dz: -0.8, power: 0.4124, ready: true });
      await host.aim({ n: 0 });
      await guest.until(c => c.aims.length === 2, '멈춤');
      assert.deepEqual(guest.aims[1], { n: 0 });
      assert.deepEqual(host.aims, []);
      assert.equal(guest.state, seen, '방의 모습을 다시 보내지는 않는다');
      // 쏟아부으면 버린다
      const all = await Promise.all(Array.from({ length: 300 }, () => host.aim(a)));
      const passed = all.filter(r => r.ok).length;
      assert.ok(passed >= 30 && passed < 120, `300번 가운데 ${passed}번`);
      assert.ok((await host.act('shot', { n: 0, stone: 1, dx: 0, dz: -1, power: 0.2 })).ok, '그래도 칠 수는 있다');
    },

    async '끊겼다 돌아오기'() {
      const { host, guest, code } = await pair();
      await host.act('shot', { n: 0, stone: 2, dx: 0, dz: -1, power: 0.7 });
      await guest.until(c => game(c).match.shots === 1, '첫 수');
      const before = flat(game(guest));
      guest.socket.disconnect();
      await host.until(c => away(c, 1) !== null, '자리 비움');
      await sleep(500);
      assert.ok(inMatch(host) && away(host, 1) >= 250, '잠깐 기다리는 시간이 지나도 판은 남는다');
      assert.ok(!(await person('남').resume(code)).ok, '표가 없으면 못 돌아온다');
      const back = person('둘', { token: guest.token });
      assert.ok((await back.resume(code)).ok);
      assert.deepEqual([game(back).me.side, flat(game(back))], [1, before], '두던 판 그대로');
      await host.until(c => away(c, 1) === null, '돌아옴');
      assert.ok((await back.act('shot', { n: 1, stone: 7, dx: 0, dz: 1, power: 0.3 })).ok, '이어서 둔다');

      // 전화가 잠김
      await host.act('here', { on: false });
      await back.until(c => away(c, 0) !== null, '잠김');
      assert.equal(back.state.players[0].connected, true);
      await host.act('here', { on: true });
      await back.until(c => away(c, 0) === null, '켜짐');

      // 같은 사람이 다른 창으로 오면 앞의 창은 물러난다. 초대 링크로 다시 들어와도 제자리
      const other = person('하나', { token: host.token });
      assert.ok((await other.join(code)).ok);
      assert.equal(game(other).me.side, 0);
      await host.until(c => c.events.includes('replaced'), '다른 창');
      assert.ok(!(await host.act('shot', { n: 2, stone: 2, dx: 0, dz: -1, power: 0.3 })).ok);
      assert.ok((await other.resume(code)).ok, '같은 연결로 또 물어도 괜찮다');
      assert.ok((await other.act('shot', { n: 2, stone: 2, dx: 0, dz: -1, power: 0.3 })).ok);
    },

    async '한 사람이 나가면 모두 대기실로'() {
      const { host, guest, code } = await pair();
      await guest.act('quit');
      await Promise.all([host, guest].map(p => p.until(inLobby, '대기실')));
      assert.deepEqual(host.state.players.map(p => [p.name, p.connected]), [['하나', true], ['둘', true]]);
      assert.ok(host.state.me.isHost);
      assert.ok(!(await guest.act('shot', { n: 0, stone: 2, dx: 0, dz: -1, power: 0.5 })).ok);

      // 방장이 끝내기
      assert.ok((await host.call('game:start')).ok);
      await guest.until(inMatch, '다시 시작');
      assert.ok(!(await guest.call('game:end')).ok, '방장만');
      assert.ok((await host.call('game:end')).ok);
      await guest.until(inLobby, '대기실');

      // 방에서 아주 나가거나 내보내면 판도 끝난다
      await host.call('game:start');
      await guest.until(inMatch, '다시 시작');
      await host.call('room:leave');
      await guest.until(inLobby, '대기실');
      assert.deepEqual([guest.state.players.map(p => p.name), guest.state.me.isHost, guest.state.code], [['둘'], true, code], '남은 사람이 방장');
      await host.join(code);
      await guest.until(c => c.state.players.length === 2, '다시 들어옴');
      assert.ok((await guest.call('game:start')).ok);
      await host.until(inMatch, '시작');
      await guest.call('player:kick', { playerId: host.state.me.id });
      await host.until(c => c.events.includes('kicked'), '내보냄');
      await guest.until(inLobby, '대기실');
    },

    async '방장이 끊긴 채 안 돌아오면'() {
      const { host, guest, code } = await pair({}, { kind: 'meet' });
      host.socket.disconnect();
      await guest.until(c => away(c, 0) !== null, '자리 비움');
      await guest.act('quit');
      await guest.until(inLobby, '대기실');
      assert.deepEqual(guest.state.players.map(p => [p.name, p.connected]), [['하나', false], ['둘', true]]);
      // 방장은 열다섯 초 뒤에 넘어온다 (놀게더의 다른 게임과 같다). 그때까지 돌아오면 그대로
      const t = Date.now();
      while (!guest.state.me.isHost && Date.now() - t < 18000) await sleep(200);
      assert.ok(guest.state.me.isHost, '방장 넘겨받기');
      const mate = person('새 친구');
      await mate.join(code);
      await another(guest, mate);
      const late = person('하나', { token: host.token });
      assert.ok((await late.resume(code)).ok);
      assert.deepEqual([inLobby(late), late.state.me.isHost], [true, false], '늦게 돌아와도 대기실');
    },

    async '두는 중에 온 사람과 TV'() {
      const { host, guest, code } = await pair();
      const tv = person('TV');
      assert.ok((await tv.call('room:screen', { code })).ok);
      const third = person('셋째');
      assert.ok((await third.join(code)).ok);
      for (const p of [tv, third]) {
        await p.until(inMatch, '구경');
        assert.deepEqual([game(p).me, game(p).seats.map(s => p.state.roster[s.id].name), game(p).left], [undefined, ['하나', '둘'], [5, 5]]);
      }
      const shot = { n: 0, stone: 2, dx: 0, dz: -1, power: 0.5 };
      for (const [type, msg] of [['shot', shot], ['again'], ['here', { on: false }], ['quit']]) assert.ok(!(await third.act(type, msg)).ok, type);
      assert.ok(!(await third.aim(shot)).ok);
      assert.deepEqual([game(host).match.shots, away(host, 0), away(host, 1)], [0, null, null], '구경하는 사람은 아무것도 못 한다');
      await third.call('room:leave');
      await sleep(50);
      assert.ok(inMatch(host), '구경하던 사람이 나가도 그대로');
      await host.act('shot', shot);
      await tv.until(c => game(c).match.shots === 1, 'TV에도');
      await guest.act('quit');
      await tv.until(inLobby, 'TV 대기실');
    },

    async '2:2: 자리, 차례, 겨눔, 다시 하기'() {
      const [a, b, c, d, e] = ['가', '나', '다', '라', '마'].map(n => person(n));
      const { code } = await a.create({ gameKey: 'alkkagi' });
      for (const p of [b, c]) await p.join(code);
      const id = p => p.state.me.id;
      const names = p => p.state.seating.order.map(x => p.state.roster[x].name).join('');
      assert.ok(!(await b.call('lobby:settings', { settings: { mode: 'two' } })).ok, '방장만');
      await a.call('lobby:settings', { settings: { mode: 'two' } });
      await b.until(s => s.state.settings.mode === 'two', '2:2');
      assert.deepEqual([names(b), b.state.seating.seats], ['가나다', 3], '셋이면 2:1');
      for (const p of [d, e]) await p.join(code);
      assert.deepEqual([names(a), a.state.seating.seats], ['가나다라마', 4]);

      // 방장이 두 사람의 자리를 맞바꾼다: 라와 마, 나와 다
      await a.call('lobby:settings', { settings: { order: [a, c, b, e, d].map(id) } });
      await e.until(s => names(s) === '가다나마라', '자리');
      for (const order of [null, 'x', [1, {}, null, id(a), id(a)]]) assert.ok((await a.call('lobby:settings', { settings: { order } })).ok);
      assert.equal(names(a), '가나다라마', '엉뚱한 순서는 들어온 순서로');
      await a.call('lobby:settings', { settings: { order: [a, c, b, e, d].map(id) } });

      assert.ok((await a.call('game:start')).ok, '다섯이어도 시작');
      const four = [a, c, b, e];
      await Promise.all([...four, d].map(p => p.until(inMatch, '시작')));
      assert.deepEqual([four.map(p => game(p).me.side), game(d).me, game(a).team], [[0, 1, 0, 1], undefined, true]);

      const turn = [0, 0];
      const pass = async (who, n) => {
        const mine = who.state.game.me.side;
        const stone = game(who).match.stones.findIndex((s, i) => s[2] === 1 && (i < 5 ? 0 : 1) === mine);
        const shot = { n, stone, dx: 1, dz: 0, power: 0.02 };
        for (const p of [...four, d]) {
          if (p === who) continue;
          assert.ok(!(await p.act('shot', shot)).ok, '남의 차례');
          assert.ok(!(await p.aim(shot)).ok);
        }
        assert.equal(game(who).up, id(who));
        const heard = four.concat(d).map(p => p.aims.length);
        assert.ok((await who.aim(shot)).ok);
        await Promise.all([...four, d].map((p, i) => p === who || p.until(x => x.aims.length === heard[i] + 1, '겨눔은 모두에게')));
        assert.ok((await who.act('shot', shot)).ok);
        assert.ok((await who.act('shot', shot)).ok, '다시 보낸 같은 수');
        await Promise.all([...four, d].map(p => p.until(x => game(x).match.shots === n + 1, '다음 수')));
        turn[mine]++;
      };
      for (let n = 0; n < 9; n++) await pass(four[n % 4], n);
      assert.deepEqual(turn, [5, 4], '가 다 나 마 가 …');

      // 새로 고쳐도 제 차례. 끝까지 두고 넷 다 눌러야 다음 판
      const back = await c.reopen(code);
      four[1] = back;
      assert.deepEqual([game(back).me.side, game(back).up], [1, id(back)]);
      const rng = sim.makeRng(3);
      const at = p => four.findIndex(x => id(x) === game(p).up);
      let next = 1;
      while (game(a).match.winner === null) {
        const m = board(game(a));
        assert.equal(at(a), next, '차례가 한 사람씩');
        const s = new sim.Thinker(m, ['hard', 'easy'][m.turn], rng).choose();
        assert.ok((await four[next].act('shot', { n: m.shots, ...s })).ok);
        await Promise.all(four.map(p => p.until(x => game(x).match.shots === m.shots + 1, '다음 수')));
        next = (next + 1) % 4;
      }
      await d.until(x => game(x).match.winner !== null, '구경하는 사람도 결과');
      assert.ok(!(await d.act('again')).ok);
      for (const p of four.slice(0, 3)) await p.act('again');
      await sleep(40);
      assert.equal(game(a).round, 1);
      await four[3].act('again');
      await Promise.all(four.map(p => p.until(x => game(x).round === 2, '다음 판')));
      const m = game(a).match;
      assert.deepEqual([m.turn, m.shots, four[at(a)].state.game.me.side], [1, 0, 1], '다음 판은 흰 돌부터');

      // 다른 게임으로
      await a.call('game:end');
      await Promise.all([...four, d].map(p => p.until(inLobby, '대기실')));
      await another(a, d, 'image');
      assert.equal(a.state.players.length, 5);
    },

    async '2:2: 나가기, 혼자 이어 하기, 2:1'() {
      const make = async n => {
        const all = ['가', '나', '다', '라'].slice(0, n).map(x => person(x));
        const { code } = await all[0].create({ gameKey: 'alkkagi' });
        for (const p of all.slice(1)) await p.join(code);
        await all[0].call('lobby:settings', { settings: { mode: 'two' } });
        return { all, code };
      };
      const up = p => p.state.roster[game(p).up].name;
      const shoot = async (who, all) => {
        const g = game(who);
        const stone = g.match.stones.findIndex((s, i) => s[2] === 1 && (i < 5 ? 0 : 1) === g.me.side);
        assert.ok((await who.act('shot', { n: g.match.shots, stone, dx: 1, dz: 0, power: 0.02 })).ok);
        await Promise.all(all.map(p => p.until(x => game(x).match.shots === g.match.shots + 1, '다음 수')));
      };

      const two = await make(2);
      assert.ok((await two.all[0].call('game:start')).error.includes('3명'));

      // 2:1: 혼자인 쪽은 그쪽 차례마다
      const three = await make(3);
      const [x, y, z] = three.all;
      assert.ok((await x.call('game:start')).ok);
      await Promise.all(three.all.map(p => p.until(inMatch, '시작')));
      const order = [];
      for (let n = 0; n < 6; n++) {
        order.push(up(x));
        await shoot(three.all.find(p => p.name === up(x)), three.all);
      }
      assert.equal(order.join(''), '가나다나가나');
      await y.act('quit'); // 혼자인 쪽이 비면 끝
      await Promise.all(three.all.map(p => p.until(inLobby, '대기실')));
      assert.equal(z.state.players.length, 3);

      // 2:2에서 제 차례인 사람이 나가면 같은 편이 바로 이어서
      const { all, code } = await make(4);
      const [a, b, c, d] = all;
      await a.call('game:start');
      await Promise.all(all.map(p => p.until(inMatch, '시작')));
      await shoot(a, all);
      await shoot(b, all);
      assert.equal(up(a), '다');
      await c.act('quit');
      await a.until(p => game(p).seats.length === 3, '셋');
      assert.deepEqual([up(a), game(c).me, c.state.game.key], ['가', undefined, 'alkkagi'], '나간 사람은 방에 남아 구경');
      assert.ok(!(await c.act('again')).ok);
      await shoot(a, all);
      assert.equal(up(a), '라');
      // 방에서 아주 나가도 같은 길
      await d.call('room:leave');
      await a.until(p => game(p).seats.length === 2, '둘');
      assert.equal(up(a), '나');
      await shoot(b, [a, b]);
      await shoot(a, [a, b]);
      assert.equal(up(b), '나', '혼자 남으면 차례마다');
      assert.ok(!(await a.act('skip', { id: b.state.me.id })).ok, '있는 사람은 못 뺀다');
      b.socket.disconnect();
      await a.until(p => away(p, 1) !== null, '자리 비움');
      const back = person('나', { token: b.token });
      assert.ok((await back.resume(code)).ok);
      assert.equal(game(back).me.side, 1);
      await a.call('room:leave');
      await back.until(inLobby, '대기실');
      assert.deepEqual(back.state.players.map(p => p.name), ['나', '다']);
    },

    async '오래 안 오는 사람 빼기'() {
      // 60초를 기다릴 수 없어서 심판만 따로
      const alk = require('../games/alkkagi');
      while (alk.startError({ mode: 'one' }, 2)) await sleep(10);
      const make = () => {
        const players = ['a', 'b', 'c', 'd'].map(id => ({ id, connected: true, left: false }));
        const ctx = { room: { players, game: null }, connected: () => players, end: () => { ctx.room.game = null; } };
        const g = alk.create(ctx, alk.normalizeSettings({ mode: 'two' }));
        ctx.room.game = g;
        for (const p of players) alk.action(g, ctx, p.id, { type: 'here', on: true });
        return { g, ctx, players };
      };
      const { g, ctx, players } = make();
      const skip = id => (alk.action(g, ctx, 'b', { type: 'skip', id }) || { ok: true }).ok;
      Object.assign(players[0], { connected: false, awayAt: Date.now() - 59000 });
      assert.deepEqual(['a', 'c', 'x', null].map(skip), [false, false, false, false], '아직이거나 있는 사람');
      assert.ok(!alk.action(g, ctx, 'z', { type: 'skip', id: 'a' }).ok, '구경하는 사람은 못 한다');
      players[0].awayAt = Date.now() - 60000;
      assert.ok(skip('a'));
      assert.deepEqual([g.seats.map(s => s.id).join(''), g.next], ['bcd', ['c', 'b']]);
      Object.assign(players[2], { connected: false, awayAt: Date.now() - 90000 });
      assert.ok(!skip('c'), '한쪽을 비우지는 못한다');
      // 끝난 판에서 기다리던 사람을 빼면 바로 다음 판
      players[2].connected = true;
      g.match = { ...g.match, winner: 0 };
      for (const id of ['b', 'c']) alk.action(g, ctx, id, { type: 'again' });
      assert.equal(g.round, 1);
      g.seats.find(s => s.id === 'd').hiddenAt = Date.now() - 70000; // 전화를 끈 채
      assert.ok(skip('d'));
      assert.equal(g.round, 2);
      // 한꺼번에 둘이 방에서 나가도
      const both = make();
      both.players[1].left = both.players[3].left = true;
      alk.onPresence(both.g, both.ctx);
      assert.equal(both.ctx.room.game, null);
    },

    async '이름'() {
      const odd = person('x');
      const make = async name => {
        const res = await odd.create({ name });
        if (res.ok) await odd.until(c => c.state && c.state.code === res.code, '방');
        return res.ok ? odd.state.me.name : res.error;
      };
      assert.equal(await make('<b>"&\u202e글자가 아주 길어요'), '<b>"&글자가 아');
      assert.equal(await make('일이삼사오육칠팔구\u{1F600}'), '일이삼사오육칠팔구');
      assert.ok((await make('\u202e\u200b')).includes('닉네임을 입력'));
      for (const name of [5, null, {}, ['a'], { toString: 1 }]) assert.ok((await make(name)).includes('닉네임을 입력'));
    },

    async '오래된 방 치우기'() {
      const at = { port: SMALL };
      assert.equal(await healthz(SMALL), 0);
      const { host, code } = await pair(at);
      assert.equal(await healthz(SMALL), 1, '알까기를 두어도 방은 하나');
      // 열어 둔 화면은 다시 이으면서 방이 없어진 것을 안다
      await host.until(c => c.events.includes('disconnect'), '연결을 끊음');
      assert.equal(await healthz(SMALL), 0);
      await host.until(c => c.socket.connected, '다시 이음');
      assert.ok(!(await host.resume(code)).ok);
    },
  };

  const servers = await Promise.all([startServer(MAIN), startServer(SMALL, { ROOM_TTL_MS: '1000' })]);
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
    sockets.forEach(s => s.disconnect());
    servers.forEach(s => s.kill());
  }
  console.log(bad ? `\n실패 ${bad}가지` : '\n알까기: 모든 테스트 통과');
  process.exitCode = bad ? 1 : 0;
}

main().catch(err => {
  console.error('✗ 테스트 실패:', err);
  process.exit(1);
});
