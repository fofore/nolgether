'use strict';

// 알까기 "같이하기": 서버를 띄우고 가상의 두 사람이 끝까지 둔다. 서로 상관없는 부분은 한꺼번에 돌린다.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');

const MAIN = 3998;
const SMALL = 3997; // 방의 수를 세고 빈 방을 빨리 치우는 서버
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer(port, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(port), PUBLIC_URL: `http://localhost:${port}`, ...env },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', d => { if (String(d).includes('서버 실행 중')) resolve(child); });
    child.on('exit', code => reject(new Error(`server exited ${code}`)));
  });
}

const sockets = [];
let people = 0;
/** 한 사람. token을 주면 새로 고친 같은 사람 */
function person(name, { port = MAIN, token = `alk-test-token-${++people}`, ip = `10.0.0.${people}` } = {}) {
  const socket = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, extraHeaders: { 'x-forwarded-for': ip } });
  sockets.push(socket);
  const c = { name, token, socket, state: null, aims: [], events: [], waiters: new Set() };
  const wake = () => c.waiters.forEach(w => w());
  socket.on('alk:state', s => { c.state = s; wake(); });
  socket.on('alk:aim', a => { c.aims.push(a); wake(); });
  for (const e of ['alk:left', 'alk:gone', 'alk:replaced']) socket.on(e, () => { c.events.push(e); wake(); });
  c.call = (event, msg = {}) => new Promise((res, rej) => socket.timeout(4000).emit(event, msg, (err, a) => (err ? rej(new Error(`${name} ${event}: 답이 없음`)) : res(a))));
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
  c.create = (n = name) => c.call('alk:create', { name: n, token });
  c.join = (code, n = name) => c.call('alk:join', { code, name: n, token });
  c.resume = code => c.call('alk:resume', { code, token });
  return c;
}

async function pair(a = '하나', b = '둘', options) {
  const host = person(a, options);
  const guest = person(b, options);
  const made = await host.create();
  assert.ok(made.ok, made.error);
  const { code } = made.state;
  const came = await guest.join(code);
  assert.ok(came.ok, came.error);
  await host.until(c => c.state && c.state.match, '친구');
  return { host, guest, code, two: [host, guest] };
}

const healthz = async port => (await (await fetch(`http://localhost:${port}/healthz`)).json()).rooms;
const info = async code => (await fetch(`http://localhost:${MAIN}/api/room/${code}`)).json();

async function main() {
  const sim = await import('../alkkagi/src/sim/index.js');
  const board = s => ({ ...sim.createMatch(sim.CLASSIC, s.match.first), turn: s.match.turn, shots: s.match.shots, winner: s.match.winner, stones: s.match.stones.map(([x, z, on], id) => ({ id, owner: id < 5 ? 0 : 1, x, z, on: on === 1 })) });
  const flat = s => ({ code: s.code, game: s.game, again: s.again, match: s.match, last: s.last });

  /** 끝날 때까지 둔다. 한 수마다 두 사람의 판이 같고, 각자 계산한 답과도 끝자리까지 같다 */
  async function playOut(two, seed) {
    const rng = sim.makeRng(seed);
    const brains = [new Array(2).fill('hard'), ['hard', 'easy']][seed % 2];
    while (two[0].state.match.winner === null) {
      const m = board(two[0].state);
      const s = new sim.Thinker(m, brains[m.turn], rng).choose();
      const mine = sim.shoot(m, s.stone, s.dx, s.dz, s.power);
      const res = await two[m.turn].call('alk:shot', { n: m.shots, ...s });
      assert.ok(res.ok, res.error);
      await Promise.all(two.map(p => p.until(c => c.state.match.shots === m.shots + 1, '다음 수')));
      assert.deepEqual(flat(two[0].state), flat(two[1].state), '두 사람의 판이 같다');
      assert.deepEqual(two[0].state.last, { n: m.shots, by: m.turn, ...s });
      assert.equal(JSON.stringify(board(two[1].state)), JSON.stringify(mine.state), '계산이 끝자리까지 같다');
      assert.ok(m.shots < 300);
    }
    return two[0].state.match;
  }

  const parts = {
    async '방 만들기와 들어가기'() {
      const host = person('만든이');
      const made = await host.create();
      const { code, url, seat, players, match } = made.state;
      assert.match(code, /^\d{4}$/);
      assert.deepEqual([seat, players.length, match, url], [0, 1, null, `http://localhost:${MAIN}/alkkagi/r/${code}`]);
      assert.deepEqual(await info(code), { exists: true, alkkagi: true, hostName: '만든이', count: 1, full: false });

      const page = await (await fetch(`${url}`)).text();
      assert.ok(page.includes('만든이님이 알까기에 초대했어요') && page.includes(`content="${url}"`), '링크 미리보기');
      const old = await fetch(`http://localhost:${MAIN}/r/${code}`, { redirect: 'manual' });
      assert.deepEqual([old.status, old.headers.get('location')], [302, `/alkkagi/r/${code}`], '놀게더 주소로 와도 알까기로');
      const QR = require('qrcode');
      assert.equal(await (await fetch(`http://localhost:${MAIN}/qr/${code}.svg`)).text(), await QR.toString(url, { type: 'svg', margin: 1, color: { dark: '#2B2118', light: '#FFFFFF' } }));

      const guest = person('온이');
      assert.ok((await guest.join('0000')).error.includes('찾을 수 없어요'));
      assert.ok((await guest.join(code, '만든이')).error.includes('같은 닉네임'));
      assert.ok((await guest.join(code, '씨 발')).error.includes('사용할 수 없는'));
      assert.ok((await guest.join(code)).ok);
      await host.until(c => c.state && c.state.match, '친구');
      assert.deepEqual([host.state.match.turn, host.state.game, guest.state.seat], [0, 1, 1], '첫 판은 만든 사람부터');
      assert.ok(!JSON.stringify(guest.state).includes(host.token), '표는 남에게 안 보인다');

      const third = person('셋째');
      assert.equal((await third.join(code)).error, '방이 가득 찼어요.');
      assert.equal((await info(code)).full, true);
      for (const [e, msg] of [['alk:shot', { n: 0, stone: 0, dx: 0, dz: -1, power: 1 }], ['alk:aim', { n: 0, stone: 0, dx: 0, dz: -1, power: 1 }], ['alk:again', {}], ['alk:here', { on: false }], ['alk:leave', {}]]) await third.call(e, msg);
      assert.equal((await third.resume(code)).ok, false);
      await sleep(50);
      assert.deepEqual([host.state.match.shots, host.events, guest.aims, host.state.players.map(p => p.away)], [0, [], [], [null, null]], '두 사람 말고는 아무것도 못 한다');

      // 이름: 비워도 되고, 무엇이 와도 안전하다
      const odd = person('x');
      assert.equal((await odd.create('')).state.players[0].name, '');
      assert.ok((await (await fetch(`http://localhost:${MAIN}/alkkagi/r/${(await odd.create('')).state.code}`)).text()).includes('알까기 한 판 해요!'));
      const tag = await odd.create('<b>"&\u202e글자가 아주 길어요');
      assert.equal(tag.state.players[0].name, '<b>"&글자가 아');
      assert.ok((await (await fetch(tag.state.url)).text()).includes('&lt;b&gt;&quot;&amp;글자가 아님이'));
      for (const name of [5, null, {}, ['a'], { toString: 1 }]) assert.equal((await odd.create(name)).ok, true);
    },

    async '한 판 끝까지, 다시 하기'() {
      const { two, code } = await pair();
      const [host, guest] = two;
      assert.ok(!(await host.call('alk:again')).ok, '두는 중에는 다시 하기가 없다');
      const first = await playOut(two, 4);
      assert.ok([0, 1, 'draw'].includes(first.winner));
      assert.ok(!(await two[first.turn].call('alk:shot', { n: first.shots, stone: 0, dx: 0, dz: -1, power: 1 })).ok, '끝난 판에는 못 친다');
      await guest.call('alk:again');
      await guest.call('alk:again');
      await host.until(c => c.state.again[1], '다시 하자는 말');
      assert.deepEqual([host.state.game, host.state.again, host.state.match.winner], [1, [false, true], first.winner], '한 사람만으로는 안 된다');
      await host.call('alk:again');
      await Promise.all(two.map(p => p.until(c => c.state.game === 2, '둘째 판')));
      assert.deepEqual([host.state.match.first, host.state.match.turn, host.state.match.shots, host.state.again, host.state.last], [1, 1, 0, [false, false], null], '둘째 판은 들어온 사람부터');
      await playOut(two, 5);
      await Promise.all(two.map(p => p.call('alk:again')));
      await host.until(c => c.state.game === 3, '셋째 판');
      assert.equal(host.state.match.turn, 0);
      assert.equal(host.state.code, code);
    },

    async '잘못된 수는 거절'() {
      const { host, guest } = await pair();
      const good = { n: 0, stone: 2, dx: 0, dz: -1, power: 0.5 };
      const no = async (p, over) => assert.equal((await p.call('alk:shot', { ...good, ...over })).ok, false, JSON.stringify(over));
      await no(guest, { stone: 7, dz: 1 }); // 남의 차례
      await no(guest, {});
      await no(host, { stone: 7 }); // 남의 돌
      for (const stone of [-1, 99, 1.5, '2', null, [2], {}]) await no(host, { stone });
      for (const dx of ['1', null, {}, [], 1e300]) await no(host, { dx });
      await no(host, { dx: 0, dz: 0 });
      for (const power of [-0.01, 1.01, 1e9, '0.5', null, {}]) await no(host, { power });
      for (const n of [1, -1, '0', null]) await no(host, { n });
      for (const msg of [null, 7, 'x', [], undefined]) assert.equal((await host.call('alk:shot', msg)).ok, false);
      assert.equal(host.state.match.shots, 0, '판은 그대로');
      assert.ok((await host.call('alk:shot', good)).ok);
      assert.ok((await host.call('alk:shot', good)).ok, '답을 못 받아 다시 보낸 같은 수는 한 번만 센다');
      await no(host, { dx: 0.5 });
      await no(host, { n: 1, stone: 1 });
      await guest.until(c => c.state.match.shots === 1, '첫 수');
      await sleep(30);
      assert.equal(guest.state.match.shots, 1);
    },

    async '겨누는 모습'() {
      const { host, guest } = await pair();
      const a = { n: 0, stone: 1, dx: 3, dz: -4, power: 0.41239, ready: true };
      for (const over of [{ stone: 8 }, { dx: 'a' }, { power: 2 }, { n: 3 }]) assert.ok(!(await host.call('alk:aim', { ...a, ...over })).ok);
      assert.ok(!(await guest.call('alk:aim', { ...a, stone: 8 })).ok, '남의 차례');
      assert.deepEqual(guest.aims, []);
      await host.call('alk:aim', { ...a, extra: 'x'.repeat(500) });
      await guest.until(c => c.aims.length === 1, '겨눔');
      assert.deepEqual(guest.aims[0], { n: 0, stone: 1, dx: 0.6, dz: -0.8, power: 0.4124, ready: true });
      await host.call('alk:aim', { n: 0 });
      await guest.until(c => c.aims.length === 2, '멈춤');
      assert.deepEqual(guest.aims[1], { n: 0 });
      assert.deepEqual(host.aims, []);
      // 쏟아부으면 버린다
      const all = await Promise.all(Array.from({ length: 300 }, () => host.call('alk:aim', a)));
      const passed = all.filter(r => r.ok).length;
      assert.ok(passed >= 30 && passed < 120, `300번 가운데 ${passed}번`);
      await sleep(400);
      assert.ok((await host.call('alk:shot', { n: 0, stone: 1, dx: 0, dz: -1, power: 0.2 })).ok, '조금 쉬면 다시 된다');
    },

    async '끊겼다 돌아오기'() {
      const { host, guest, code } = await pair();
      await host.call('alk:shot', { n: 0, stone: 2, dx: 0, dz: -1, power: 0.7 });
      await guest.until(c => c.state.match.shots === 1, '첫 수');
      const before = flat(guest.state);
      guest.socket.disconnect();
      await host.until(c => c.state.players[1].away !== null, '자리 비움');
      const back = person('둘', { token: guest.token });
      assert.ok(!(await person('남').resume(code)).ok, '표가 없으면 못 돌아온다');
      const r = await back.resume(code);
      assert.ok(r.ok);
      assert.equal(r.state.seat, 1);
      assert.deepEqual(flat(r.state), before, '두던 판 그대로');
      await host.until(c => c.state.players[1].away === null, '돌아옴');
      assert.ok((await back.call('alk:shot', { n: 1, stone: 7, dx: 0, dz: 1, power: 0.3 })).ok, '이어서 둔다');

      // 전화가 잠김
      await host.call('alk:here', { on: false });
      await back.until(c => c.state.players[0].away !== null, '잠김');
      await sleep(60);
      await host.call('alk:here', { on: true });
      await back.until(c => c.state.players[0].away === null, '켜짐');

      // 같은 사람이 다른 창으로 오면 앞의 창은 물러난다. 초대 링크로 다시 들어와도 제자리
      const other = person('하나', { token: host.token });
      assert.equal((await other.join(code)).state.seat, 0);
      await host.until(c => c.events.includes('alk:replaced'), '다른 창');
      assert.ok(!(await host.call('alk:shot', { n: 2, stone: 2, dx: 0, dz: -1, power: 0.3 })).ok);
      assert.ok((await other.resume(code)).ok, '같은 연결로 또 물어도 괜찮다');
      assert.ok((await other.call('alk:shot', { n: 2, stone: 2, dx: 0, dz: -1, power: 0.3 })).ok);
    },

    async '나가기'() {
      const { host, guest, code } = await pair();
      await guest.call('alk:leave');
      await host.until(c => c.events.includes('alk:left'), '나감');
      assert.deepEqual(await info(code), { exists: false });
      assert.deepEqual(await host.resume(code), { ok: false });

      // 자리를 비운 사이에 친구가 나갔으면, 돌아왔을 때 알려 준다
      const b = await pair();
      b.host.socket.disconnect();
      await b.guest.until(c => c.state.players[0].away !== null, '자리 비움');
      await b.guest.call('alk:leave');
      assert.deepEqual(await info(b.code), { exists: false });
      assert.ok(!(await b.guest.resume(b.code)).left);
      const back = person('하나', { token: b.host.token });
      assert.deepEqual(await back.resume(b.code), { ok: false, left: true });
      assert.deepEqual(await back.resume(b.code), { ok: false });

      // 화면이 가려진 채 연결만 남아 있던 친구에게도
      const c = await pair();
      await c.guest.call('alk:here', { on: false });
      await c.host.call('alk:leave');
      assert.deepEqual(await info(c.code), { exists: false });
      assert.deepEqual(await person('둘', { token: c.guest.token }).resume(c.code), { ok: false, left: true });
    },

    async '놀게더 방과 번호를 나눠 쓴다'() {
      const site = person('사이트');
      const made = await site.call('room:create', { name: '방장', token: site.token });
      assert.ok(made.ok);
      const res = await person('손님').join(made.code);
      assert.deepEqual([res.ok, res.site], [false, true], '놀게더 방의 번호였다고 알려 준다');
      assert.equal((await info(made.code)).alkkagi, undefined);
      assert.equal((await fetch(`http://localhost:${MAIN}/r/${made.code}`, { redirect: 'manual' })).status, 200);
      const alk = (await person('알').create()).state.code;
      assert.ok(!(await site.call('room:join', { code: alk, name: '방장', token: site.token })).ok);
      assert.equal((await fetch(`http://localhost:${MAIN}/alkkagi`, { redirect: 'manual' })).status, 302);
      const home = await (await fetch(`http://localhost:${MAIN}/alkkagi/`)).text();
      assert.ok(home.includes('og:title') && !home.includes('<!--META-->'));

      // 방 만들기 제한도 함께 센다
      const greedy = person('욕심', { ip: '10.9.9.9' });
      let n = 0;
      for (let i = 0; i < 12; i++) if ((await greedy.call('room:create', { name: 'x', token: greedy.token })).ok) n++;
      for (let i = 0; i < 12; i++) if ((await greedy.create()).ok) n++;
      assert.equal(n, 20);
    },

    async '방의 수와 빈 방 치우기'() {
      const at = { port: SMALL };
      assert.equal(await healthz(SMALL), 0);
      const site = person('사이트', at);
      await site.call('room:create', { name: '방장', token: site.token });
      const { host, guest, code } = await pair('하나', '둘', at);
      assert.equal(await healthz(SMALL), 2);
      const alone = person('혼자', at);
      await alone.create();
      assert.equal(await healthz(SMALL), 3);
      await alone.create();
      assert.equal(await healthz(SMALL), 3, '새 방을 만들면 있던 방은 없어진다');
      await alone.call('alk:leave');
      assert.equal(await healthz(SMALL), 2);
      host.socket.disconnect();
      await sleep(1300);
      assert.equal(await healthz(SMALL), 2, '한 사람이라도 있으면 남는다');
      guest.socket.disconnect();
      await sleep(200);
      assert.equal(await healthz(SMALL), 2, '모두 끊겨도 바로 없애지는 않는다');
      await sleep(1500);
      assert.equal(await healthz(SMALL), 1, '모두 나간 채로 오래되면 치운다');
      assert.ok(!(await person('하나', { ...at, token: host.token }).resume(code)).ok);
    },
  };

  const servers = await Promise.all([startServer(MAIN), startServer(SMALL, { ALKKAGI_EMPTY_MS: '1000' })]);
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
  console.log(bad ? `\n실패 ${bad}가지` : '\n알까기 같이하기: 모든 테스트 통과');
  process.exitCode = bad ? 1 : 0;
}

main().catch(err => {
  console.error('✗ 테스트 실패:', err);
  process.exit(1);
});
