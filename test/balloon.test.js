'use strict';

// 풍선 배구: 놀게더의 방에서 시작해 가상의 두 사람이 진짜 규칙(balloon/src/sim)으로 치고 대기실로 돌아온다.
// 두 사람의 시계는 진짜 시간보다 빨리 돈다. 서로 상관없는 부분은 한꺼번에 돌린다.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert/strict');
const { io } = require('socket.io-client');

const PORT = 3990;
const AT = `http://localhost:${PORT}`;
const AWAY_MS = 700;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(PORT), PUBLIC_URL: AT, PRESENCE_GRACE_MS: '5000', VERSUS_COUNT_MS: '100', VERSUS_AWAY_MS: String(AWAY_MS) },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    child.stdout.on('data', d => { if (String(d).includes('서버 실행 중')) resolve(child); });
    child.on('exit', code => reject(new Error(`server exited ${code}`)));
  });
}

/** 규칙: main이 불러온다 */
let sim = null;
const sockets = [];
let people = 0;
/** 한 사람. token을 주면 새로 고쳤거나 대기실과 판 사이를 옮겨 온 같은 사람 */
function person(name, { token = `bal-test-token-${++people}`, ip = `10.2.0.${people}` } = {}) {
  const socket = io(AT, { transports: ['websocket'], forceNew: true, extraHeaders: { 'x-forwarded-for': ip } });
  sockets.push(socket);
  const c = { name, token, socket, state: null, states: 0, heard: [], order: [], waiters: new Set(), hear: null };
  const wake = () => c.waiters.forEach(w => w());
  socket.on('state', s => { c.state = s; c.states++; c.order.push('state'); wake(); });
  socket.on('game:signal', m => { c.heard.push(m); c.order.push(m.type); if (c.hear) c.hear(m); wake(); });
  c.call = (event, msg = {}) => new Promise((res, rej) => socket.timeout(4000).emit(event, msg, (err, a) => (err ? rej(new Error(`${name} ${event}: 답이 없음`)) : res(a))));
  c.act = async (type, msg = {}) => (await c.call('game:action', { ...msg, type })).ok;
  c.tell = async msg => (await c.call('game:signal', { round: game(c).round, ...msg })).ok;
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
  c.join = code => c.call('room:join', { code, name, token });
  c.resume = code => c.call('room:resume', { code, token });
  /** 같은 사람이 다시 연다 (대기실 → 판, 새로 고침) */
  c.reopen = async code => {
    socket.disconnect();
    const again = person(name, { token, ip });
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
/** 주고받은 모양 그대로 (-0은 0이 된다) */
const plain = x => JSON.parse(JSON.stringify(x));
/** 판을 견줄 때: 시계는 화면마다 조금 앞서 있고, 셈의 맨 끝자리는 다를 수 있다 */
const still = m => JSON.parse(JSON.stringify({ ...m, t: 0 }, (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 + 0 : v)));

/** 풍선 배구가 골라진 방을 만든다 (화면의 [방 만들기]처럼) */
async function room(names, kind = 'online') {
  const list = names.map(n => person(n));
  const { ok, error, code } = await list[0].call('room:create', { name: names[0], token: list[0].token, kind, gameKey: 'balloon' });
  assert.ok(ok, error);
  for (const p of list.slice(1)) assert.ok((await p.join(code)).ok);
  await all(list, p => p.state && p.state.players.length === names.length, '모두 들어옴');
  return { list, code };
}
/** 시작하고, 앞의 두 사람이 준비한다 */
async function play(names, kind) {
  const { list, code } = await room(names, kind);
  const started = await list[0].call('game:start');
  assert.ok(started.ok, started.error);
  await all(list, phase('gather'), '모임');
  for (const p of list.slice(0, 2)) assert.ok((await p.act('here')) && (await p.act('ready')));
  await all(list, phase('play'), '시작');
  return { list, code, two: list.slice(0, 2).map(p => new Screen(p)) };
}
const visit = async p => {
  const r = await fetch(AT + p, { redirect: 'manual' });
  return [r.status, r.headers.get('location')];
};

const FRAME = 1 / 60;
/** 한 사람의 화면: 제 시계로 판을 돌리고, 컴퓨터의 손을 빌려 친다 */
class Screen {
  constructor(p, level = 'normal') {
    this.p = p;
    this.side = seat(p).side;
    this.cpu = new sim.Cpu(this.side, level, sim.makeRng(people * 97 + this.side));
    this.sent = 0;
    this.load();
    this.listen();
  }
  listen() {
    this.p.hear = m => { if (m.type !== 'hands' && m.round === this.round && m.n === this.n) this.take(m); };
  }
  /** state에서 시작하거나 이어 한다 */
  load() {
    const g = game(this.p);
    Object.assign(this, { match: structuredClone(g.match), n: g.n, round: g.round });
    this.cpu.reset();
  }
  /** 친구에게서 온 것 */
  take(m) {
    const { match } = this;
    if (m.type === 'hit') {
      sim.advance(match, m.hit.t);
      sim.play(match, m.hit);
    } else {
      if (match.phase === 'point') sim.advance(match, match.until); // 그사이 나온 새 풍선
      sim.advance(match, sim.landing(match).t + 1e-6);
    }
    this.n++;
  }
  /** 내 차례에 생기는 다음 일까지 돌린다. pick을 주면 컴퓨터 대신 그렇게 친다. 보낼 것을 돌려준다 */
  next(pick) {
    const { match: m, cpu, side } = this;
    assert.equal(m.turn, side, '내 차례');
    let out = null;
    const emit = e => {
      if (e.type === 'hit') out = { type: 'hit', hit: e.hit };
      if (e.type === 'land') out = { type: 'land', t: m.t };
    };
    for (let i = 0; !out; i++) {
      assert.ok(i < 60 * 60, '1분 동안 아무 일도 없음');
      const touch = pick ? pick(m) : cpu.update(m, FRAME);
      if (touch) sim.strike(m, side, touch, emit);
      sim.advance(m, m.t + FRAME, emit);
    }
    out.n = this.n++;
    return out;
  }
  async send(out) {
    // 서버가 한꺼번에 받아 주는 것은 50개, 그 뒤로 1초에 30개
    if (++this.sent > 40) await sleep(36);
    return this.p.tell(out);
  }
  /** 다음 일까지 돌려서 보낸다 */
  async go(pick) {
    const out = this.next(pick);
    assert.ok(await this.send(out), `받아 주지 않음: ${JSON.stringify(out)}`);
    return out;
  }
}
const TAP = { kind: 'tap', dx: 0, dz: 0, power: 0 };
/** 칠 수 있게 되면 그 손짓으로 */
const swing = (side, touch) => m => (sim.canHit(m, side) && (m.touches || m.t > m.flight.start + 0.6) ? touch : null);
/** 넘긴다 (세게 밀면 power 1) */
const push = (side, more = {}) => swing(side, { kind: 'push', dx: 0, dz: side ? 1 : -1, power: 0.5, ...more });
const never = () => null;
const other = (two, s) => two[1 - two.indexOf(s)];

/** 두 사람의 판이 끝날 때까지, 또는 stop까지 */
async function rally(two, stop = () => false) {
  while (two[0].match.phase !== 'over' && !stop(two[0].match)) {
    const me = two[two[0].match.turn];
    await me.go();
    await other(two, me).p.until(() => other(two, me).n === me.n, '친구에게 전해짐');
  }
}
/** 서버의 판: 아무 action이나 하면 판 전체가 온다 */
async function table(p) {
  const { states } = p;
  await p.act('here');
  await p.until(c => c.states > states, '판');
  return game(p);
}

const parts = {
  async '모이기: 둘 다 와서 준비돼야 시작, 판의 모양'() {
    const { list: [a, b], code } = await room(['가', '나']);
    assert.ok((await a.call('game:start')).ok);
    await all([a, b], phase('gather'), '모임');
    const g = game(a);
    assert.ok(g.started > 0);
    assert.deepEqual(g, {
      key: 'balloon', phase: 'gather', started: g.started, round: 0, startAt: 0, endAt: 0, seed: 0, match: null, n: 0, result: null, me: { id: id(a) },
      seats: [a, b].map((p, side) => ({ id: id(p), side, ready: false, here: false, again: false })),
    });
    for (const msg of [{ type: 'hit', round: 0, n: 0, hit: {} }, { type: 'land', round: 0, n: 0, t: 0 }, { type: 'hands', round: 0, at: [] }]) assert.ok(!(await a.tell(msg)), '아직 시작 전');
    for (const type of ['again', 'none', undefined]) assert.ok(!(await a.act(type)));
    const a2 = await a.reopen(code); // 대기실에서 판으로
    assert.ok((await a2.act('here')) && (await a2.act('ready')) && (await a2.act('ready')));
    await sleep(150);
    assert.equal(game(a2).phase, 'gather', '아직 안 온 사람을 기다린다');
    const b2 = await b.reopen(code);
    await b2.act('here');
    await a2.until(() => seat(a2, b2).here, '둘째가 옴');
    assert.equal(game(a2).phase, 'gather');
    // 준비했어도 화면을 안 보고 있으면 기다린다
    await a2.act('here', { on: false });
    await b2.act('ready');
    assert.equal((await table(b2)).phase, 'gather');
    await a2.act('here', { on: true });
    await all([a2, b2], phase('play'), '시작');
    const now = game(b2);
    assert.deepEqual([now.round, now.n, now.endAt, now.result, now.match], [1, 0, 0, null, plain(sim.createMatch(0))]);
    assert.ok(now.startAt > now.started);
  },

  async '끝까지 한 판: 두 화면과 서버의 판이 같다, 한 판 더, 나가기'() {
    const { list, two } = await play(['가', '나']);
    const [a, b] = list;
    let hits = 0;
    let lands = 0;
    for (const round of [1, 2]) {
      assert.deepEqual([game(a).round, game(b).match.first, game(b).match.turn], [round, round - 1, round - 1], '번갈아 먼저 친다');
      while (two[0].match.phase !== 'over') {
        const { score } = two[0].match;
        const points = score[0] + score[1];
        const { states } = b;
        // 랠리 가운데에서 한 번씩 맞춰 본다
        await rally(two, m => m.crossings === 3 || m.score[0] + m.score[1] > points);
        if (two[0].match.crossings === 3) {
          const g = await table(a);
          for (const s of two) assert.deepEqual([still(s.match), s.n], [still(g.match), g.n], '치는 도중의 판');
          await rally(two, m => m.score[0] + m.score[1] > points);
        }
        // 떨어지면 저절로 모두에게 판이 온다
        await all(list, p => game(p).n === two[0].n, '떨어진 뒤의 판');
        assert.ok(b.states > states);
        for (const s of two) assert.deepEqual(still(s.match), still(game(s.p).match), '떨어진 뒤의 판');
      }
      await all(list, phase('result'), '결과');
      const { match, result, n } = game(b);
      const winner = match.score[0] === 7 ? 0 : 1;
      assert.deepEqual([match.score[winner], match.winner, match.phase, n], [7, winner, 'over', two[0].n]);
      assert.deepEqual(result, { places: [{ id: id(list[winner]), place: 1 }, { id: id(list[1 - winner]), place: 2 }], how: 'score' });
      hits += [a, b].reduce((sum, p) => sum + p.heard.filter(m => m.type === 'hit').length, 0);
      lands += [a, b].reduce((sum, p) => sum + p.heard.filter(m => m.type === 'land').length, 0);
      for (const p of list) p.heard.length = 0;
      if (round === 2) break;
      assert.ok(await a.act('again'));
      await sleep(80);
      assert.deepEqual([game(b).phase, game(b).seats.map(s => s.again)], ['result', [true, false]]);
      await b.act('again');
      await all(list, p => game(p).round === 2, '둘째 판');
      assert.deepEqual([game(a).phase, game(a).n, game(a).result, game(a).match.score, game(a).seats.map(s => s.again)], ['play', 0, null, [0, 0], [false, false]]);
      two.forEach(s => s.load());
      assert.ok(!(await a.tell({ type: 'land', round: 1, n: 0, t: 1 })), '지난 판의 것');
    }
    assert.ok(hits > 40 && lands >= 14, `친 것 ${hits}, 떨어진 것 ${lands}`);
    assert.ok(await b.act('quit'));
    await all(list, inLobby, '대기실');
    assert.deepEqual([a.state.gameKey, a.state.players.map(p => p.name)], ['balloon', ['가', '나']]);
    assert.ok(!(await a.call('game:signal', { type: 'land', round: 2, n: 0, t: 1 })).ok);
  },

  async '돌리고 내리치고 놓친 것도 그대로'() {
    const { list: [a, b], two: [x, y] } = await play(['가', '나']);
    // 받아 띄우고, 띄우고, 옆을 쳐서 내리친다 (1번 편도 똑같이)
    await x.go(swing(0, TAP));
    const high = side => m => (sim.canHit(m, side) && sim.ready(m) ? { kind: 'push', dx: 0, dz: side ? 1 : -1, power: 1, side: 1 } : null);
    const { hit } = await x.go(high(0));
    assert.deepEqual([hit.kind, hit.by, hit.lz < 0, Math.abs(hit.bend) > 0.15], ['smash', 0, true, true]);
    await b.until(() => y.n === 2, '전해짐');
    assert.deepEqual(b.heard, [0, 1].map(n => ({ from: id(a), type: 'hit', round: 1, n, hit: b.heard[n].hit })));
    assert.deepEqual(b.heard[1].hit, plain(hit), '온 것은 보낸 그대로');
    await y.go(swing(1, TAP));
    await y.go(swing(1, { ...TAP, dz: 1 }));
    const last = (await y.go(swing(1, TAP))).hit;
    assert.deepEqual([last.kind, last.lz > 0], ['over', true], '세 번째는 톡 쳐도 넘어간다');
    await a.until(() => x.n === 5, '전해짐');
    // 위를 쳐서 멀리서 넘기기
    const over = (await x.go(push(0, { top: 1, power: 0.9 }))).hit;
    assert.ok(over.kind === 'over' && over.dive > 0);
    await b.until(() => y.n === 6, '전해짐');
    // 손에 얹고 떨어질 때가 지나도록 있다가 저절로 톡
    const down = sim.landing(y.match).t;
    const late = await y.go(m => {
      if (!m.held && m.t > down - 0.1) sim.hold(m, 1);
      if (m.held) sim.carry(m, m.held.x + 0.004, m.held.y + 0.004, m.held.z);
      return null;
    });
    assert.ok(late.hit.kind === 'tap' && late.hit.t > down + 0.3, `${late.hit.t - down}`);
    // 얹었다가 놓침: 치지 않은 것이라 번수로 안 센다
    const m = y.match;
    while (!sim.hold(m, 1)) sim.advance(m, m.t + FRAME);
    sim.carry(m, m.held.x + 0.1, m.held.y + 0.1, -0.3);
    sim.letGo(m);
    const { leg, start } = m.flight;
    const at = sim.place(leg, leg.time, { x: 0, y: 0, z: 0 });
    const drop = { type: 'hit', n: y.n++, hit: { by: 1, t: start, kind: 'drop', power: 0, x: leg.x, y: leg.y, z: leg.z, lx: at.x, lz: at.z, time: leg.time } };
    assert.ok(await y.send(drop));
    const g = await table(b);
    assert.deepEqual([g.match.touches, g.n, g.match.flight.kind], [1, 8, 'drop']);
    assert.equal((await y.go(never)).type, 'land');
  },

  async '말이 안 되는 것은 버린다'() {
    const { list: [a, b], two: [x, y] } = await play(['가', '나']);
    const good = plain(x.next(swing(0, TAP)));
    const no = async (p, over, why, base = good) => assert.ok(!(await p.tell({ ...base, ...over, hit: { ...base.hit, ...over.hit } })), why);
    // 자리와 차례
    await no(b, {}, '남의 것');
    await no(b, { hit: { by: 1, z: -good.hit.z, lz: -good.hit.lz } }, '내 차례가 아니다');
    // 숫자
    for (const k of ['t', 'power', 'x', 'y', 'z', 'lx', 'lz', 'time', 'bend', 'dive']) for (const v of [null, '1', NaN, Infinity, 1e9, [0.2], true]) await no(a, { hit: { [k]: v } }, `${k} ${v}`);
    for (const k of ['t', 'power', 'x', 'lz', 'time']) await no(a, { hit: { [k]: undefined } }, `${k} 없음`);
    for (const kind of ['fly', '', null, 'constructor', undefined]) await no(a, { hit: { kind } }, `종류 ${kind}`);
    for (const hit of [null, 'x', 7, []]) assert.ok(!(await a.tell({ ...good, hit })));
    await no(a, { hit: { lx: 0.4 } }, '코트 밖');
    await no(a, { hit: { lz: 0.7 } }, '코트 밖');
    await no(a, { hit: { lz: -0.3 } }, '톡인데 넘어간다');
    await no(a, { hit: { kind: 'over', lz: 0.3, time: 1.8 } }, '넘겼는데 내 쪽');
    await no(a, { hit: { kind: 'over', lz: -0.3, time: 0.3 } }, '너무 빠르다');
    await no(a, { hit: { bend: 0.5 } }, '너무 휜다');
    await no(a, { hit: { dive: 1.5 } }, '너무 센 윗 회전');
    await no(a, { hit: { z: -good.hit.z } }, '저쪽 자리');
    await no(a, { hit: { y: 4 } }, '풍선이 없는 자리');
    await no(a, { hit: { kind: 'smash', lz: -0.45, time: 0.72, y: 0.6, z: 0.1 } }, '받자마자는 내리칠 수 없다');
    // 순서와 판
    for (const n of [1, 5, -1, 0.5, '0', null, undefined, 'length']) await no(a, { n }, `${n}째`);
    for (const round of [0, 2, '1', null]) await no(a, { round }, `${round}째 판`);
    for (const type of ['', 'fly', undefined, null]) await no(a, { type }, `${type}`);
    await sleep(700); // 쏟아부어서 버려진 것이 아니게
    assert.ok(!(await a.tell({ type: 'land', n: 0, t: 5 })), '첫 풍선은 떠서 기다린다');
    assert.deepEqual([game(a).n, b.heard], [0, []]);
    assert.ok(await a.tell(good), '제대로 된 것은 받는다');

    // 방금 친 것, 지나간 때, 벌써 떨어진 것
    const { hit } = good;
    const next = { type: 'hit', n: 1, hit: { ...hit, t: hit.t + 0.3, y: hit.y + 0.05 } };
    await no(a, { hit: { t: hit.t + 0.1 } }, '0.15초 안에 또', next);
    await no(a, { hit: { t: hit.t - 0.1 } }, '지난 때', next);
    await no(a, { hit: { t: hit.t + 9 } }, '떨어진 지 오래', next);
    await no(a, { hit: { kind: 'smash', lz: -0.45, time: 0.72, y: 0.12, z: 0.5 } }, '낮고 멀어서 내리칠 수 없다', next);
    await no(a, { hit: { kind: 'smash', lz: -0.45, time: 0.5, y: 0.7, z: 0.15 } }, '가장 센 것보다 빠르다', next);
    const down = sim.landing(x.match).t;
    for (const t of [down - 0.5, 0, NaN, null, '9', Infinity]) assert.ok(!(await a.tell({ type: 'land', n: 1, t })), `떨어진 때 ${t}`);
    assert.ok(!(await b.tell({ type: 'land', n: 1, t: down })), '남의 쪽에 떨어진 것');
    // 넘어오기 전에 친 것
    x.n = 1;
    const over = await x.go(push(0, { power: 0 }));
    await b.until(() => y.n === 2, '넘어옴');
    const ball = sim.ballAt(y.match, over.hit.t + 0.2, { x: 0, y: 0, z: 0 });
    assert.ok(ball.z > 0);
    await no(b, { n: 2, hit: { by: 1, t: over.hit.t + 0.2, x: ball.x, y: ball.y, z: -0.02, lx: 0, lz: -0.3 } }, '아직 저쪽에 있다');
    // 두 번 치고 나면 넘겨야 한다
    await y.go(swing(1, TAP));
    await sleep(300);
    await y.go(swing(1, TAP));
    const third = plain(y.next(swing(1, TAP)));
    for (const kind of ['tap', 'keep']) await no(b, { n: 4, hit: { kind, lz: -0.3 } }, `세 번째 ${kind}`, third);
    assert.ok(await b.tell(third));
    await a.until(() => x.n === 5, '전해짐');
    assert.deepEqual([still(x.match), 5], [still((await table(a)).match), game(a).n], '버린 것은 판을 안 바꾼다');
  },

  async '다시 보낸 것은 알겠다고만, 떨어진 것은 소식이 먼저 그다음에 판'() {
    const { list: [a, b], two: [x, y] } = await play(['가', '나']);
    const one = x.next(swing(0, TAP));
    const two = x.next(push(0));
    assert.ok(!(await a.tell(two)), '하나 건너뛴 것');
    for (const out of [one, two, two, one]) assert.ok(await a.tell(out));
    assert.ok(!(await a.tell({ ...one, hit: { ...one.hit, power: 0.5 } })), '같은 번호, 다른 내용');
    assert.ok(!(await b.tell(two)), '남이 친 것을 다시');
    await b.until(() => y.n === 2, '전해짐');
    assert.equal(b.heard.length, 2, '한 번씩만 전한다');
    b.order.length = 0;
    a.order.length = 0;
    const land = y.next(never);
    assert.equal(land.type, 'land');
    for (let i = 0; i < 2; i++) assert.ok(await b.tell(land));
    await all([a, b], p => game(p).n === 3, '판');
    assert.deepEqual([a.order, b.order], [['land', 'state'], ['state']]);
    assert.deepEqual(a.heard, [{ from: id(b), type: 'land', round: 1, n: 2, t: land.t }]);
    assert.deepEqual([game(a).match.score, game(a).match.turn, game(a).match.phase], [[1, 0], 1, 'point'], '잃은 쪽이 다음 풍선을 친다');
    // 새 풍선이 나오기 전에는 칠 수 없고, 안 치면 또 떨어진다
    assert.ok(!(await b.tell({ type: 'hit', n: 3, hit: { ...plain(two.hit), by: 1, t: land.t + 1, kind: 'tap', z: -0.3, lz: -0.3 } })));
    assert.ok(!(await b.tell({ type: 'land', n: 3, t: land.t + 1 })));
    assert.equal((await y.go(never)).type, 'land');
    await a.until(() => x.n === 4 && game(a).n === 4, '판');
    assert.deepEqual([game(a).match.score, x.match.score], [[2, 0], [2, 0]]);
  },

  async '끊겼다 돌아와 이어 하기'() {
    const { list: [a, b], code, two: [x, y] } = await play(['가', '나']);
    await rally([x, y], m => m.crossings >= 2);
    if (x.match.turn === 1) {
      await y.go(push(1));
      await a.until(() => x.n === y.n, '전해짐');
    }
    b.socket.disconnect();
    await a.until(() => !seat(a, b).here, '자리 비움');
    await x.go(push(0)); // 친구가 없는 사이에 친 것
    assert.ok(!(await person('남').resume(code)).ok, '표가 없으면 못 돌아온다');
    const back = await b.reopen(code);
    y.p = back;
    y.load();
    y.listen();
    assert.deepEqual([still(y.match), y.n], [still(x.match), x.n], '돌아오면 그사이의 것까지 있다');
    await a.until(() => seat(a, back).here, '돌아옴');
    // 보내고 답을 못 받은 채 끊기면 돌아와서 다시 보낸다
    const out = y.next(push(1));
    back.socket.emit('game:signal', { round: 1, ...out });
    await a.until(() => x.n === y.n, '전해짐');
    y.p = await back.reopen(code);
    y.listen();
    assert.equal(game(y.p).n, y.n);
    assert.ok(await y.p.tell(out), '다시 보내기');
    await rally([x, y], m => m.score[0] + m.score[1] >= 2);
    // 전화가 잠김
    await a.act('here', { on: false });
    await y.p.until(() => !seat(y.p, a).here, '잠김');
    await a.act('here', { on: true });
    await y.p.until(() => seat(y.p, a).here, '켜짐');
    await y.p.until(p => game(p).phase === 'play' && game(p).n === y.n, '하던 판 그대로');
  },

  async '나가면 대기실로, 자리를 오래 비우면 한 판 더를 기다린다'() {
    const { list: [a, b], two, code } = await play(['가', '나']);
    // 방에서 아주 나감
    await b.call('room:leave');
    await a.until(inLobby, '대기실');
    assert.ok((await b.join(code)).ok);
    assert.ok((await a.call('game:start')).ok);
    await all([a, b], phase('gather'), '모임');
    for (const p of [a, b]) await p.act('ready');
    await all([a, b], phase('play'), '시작');
    two.forEach((s, side) => { s.side = side; s.load(); });
    // 아무도 안 치면 처음 친 사람 쪽에 자꾸 떨어진다
    const [x, y] = two;
    await x.go(swing(0, TAP));
    while (x.match.phase !== 'over') await x.go(never);
    await all([a, b], phase('result'), '결과');
    assert.deepEqual([game(b).match.score, game(b).result.places[0].id, y.match.score], [[0, 7], id(b), [0, 7]]);
    assert.ok(!(await b.tell({ type: 'land', n: game(b).n, t: 99 })), '끝난 판');
    await a.act('again');
    await a.act('here', { on: false });
    await sleep(AWAY_MS + 100);
    await b.act('again');
    await sleep(100);
    assert.equal(game(b).phase, 'result', '오래 비운 사람 없이는 시작하지 않는다');
    await a.act('here', { on: true });
    await all([a, b], p => game(p).round === 2, '둘째 판');
    assert.equal(game(a).match.turn, 1);
    // 방장이 끝내기
    assert.ok(!(await a.call('game:restart')).ok);
    assert.ok((await a.call('game:end')).ok);
    await all([a, b], inLobby, '대기실');
  },

  async '셋째 사람은 구경, 방장이 두 사람을 고른다, 큰 화면'() {
    const { list, code } = await room(['가', '나', '다'], 'vr');
    const [a, b, c] = list;
    assert.deepEqual([a.state.seating.seats, a.state.seating.order], [2, list.map(id)]);
    const order = [c, b, a].map(id);
    assert.ok((await a.call('lobby:settings', { settings: { order } })).ok);
    assert.ok((await a.call('game:start')).ok);
    await all(list, phase('gather'), '모임');
    assert.deepEqual([game(a).me, game(c).me, game(a).seats.map(s => s.id)], [undefined, { id: id(c) }, [id(c), id(b)]]);
    const tv = person('TV');
    assert.ok((await tv.call('room:screen', { code })).ok);
    for (const p of [c, b]) await p.act('ready');
    await all([...list, tv], phase('play'), '시작');
    const x = new Screen(c);
    const y = new Screen(b);
    const hit = await x.go(swing(0, TAP));
    await all([a, tv], p => p.heard.length === 1, '구경하는 사람도');
    // 자리가 없는 사람의 것은 버린다
    assert.ok(!(await a.tell(hit)));
    assert.ok(!(await a.tell({ type: 'land', n: 1, t: sim.landing(x.match).t })));
    assert.ok(!(await a.tell({ type: 'hands', at: [[0, 0, 0], null] })));
    for (const type of ['ready', 'again', 'quit', 'here']) assert.ok(!(await a.act(type)));
    await x.go(never);
    const late = person('라');
    await late.join(code);
    await all([a, tv, late], p => p.state && game(p).match.score[1] === 1, '점수');
    assert.deepEqual([game(late).me, game(late).phase], [undefined, 'play']);
    // 손의 자리: 숫자만 골라 다른 사람들에게
    c.heard.length = 0;
    assert.ok(await b.tell({ type: 'hands', at: [[0.12345, 0.2, -0.3], null], extra: 'x' }));
    for (const at of [[[1, 2], [NaN, 0, 0]], [[1, 2, 'x'], [0, 0, 1e9]], 'x', undefined, { 0: [1, 2, 3] }]) assert.ok(await b.tell({ type: 'hands', at }));
    await c.until(p => p.heard.length === 6, '손');
    assert.deepEqual(c.heard.map(m => m.at), [[[0.123, 0.2, -0.3], null], ...Array(5).fill([null, null])]);
    assert.deepEqual(Object.keys(c.heard[0]).sort(), ['at', 'from', 'round', 'type']);
    assert.ok(!(await b.tell({ type: 'hands', round: 9, at: [] })));
    assert.equal(y.n, 2, '손의 자리는 일로 안 센다');
    // 구경하던 사람이 나가도 그대로, 겨루던 사람이 나가면 모두 대기실로
    await late.call('room:leave');
    assert.equal((await table(c)).phase, 'play');
    assert.ok(await c.act('quit'));
    await all([...list, tv], inLobby, '대기실');
  },

  // 심판만 따로, 서버 없이 여러 판. 정상적인 것을 하나라도 버리면 놀이가 멈춘다
  async '정상적인 것은 하나도 안 버린다: 여러 솜씨, 느린 화면, 얹고 옮기고 놓치기'() {
    const mod = require('../games/balloon');
    while (mod.startError()) await sleep(10);
    const players = ['a', 'b'].map(x => ({ id: x, connected: true, left: false }));
    const ctx = { room: { players, game: null }, connected: () => players, sync: () => {}, end: () => {} };
    const seen = {};
    for (let i = 0; i < 40; i++) {
      const rng = sim.makeRng(i + 1);
      const g = ctx.room.game = mod.create(ctx, mod.normalizeSettings({}));
      for (const x of ['a', 'b']) {
        mod.action(g, ctx, x, { type: 'here' });
        mod.action(g, ctx, x, { type: 'ready' });
      }
      g.startAt = 0; // 3·2·1은 안 기다린다
      const level = () => ['easy', 'normal', 'hard'][Math.floor(rng() * 3)];
      const cpus = [0, 1].map(side => new sim.Cpu(side, level(), rng));
      const m = sim.createMatch(0);
      /** 화면이 그려지는 틈: 빠른 안경부터 버벅이는 전화까지 */
      const slow = i % 4 === 3 ? 0.1 : 1 / [90, 60, 24][i % 4];
      let n = 0;
      const tell = said => {
        const out = plain({ round: 1, n: n++, ...said });
        const kind = said.hit ? said.hit.kind : 'land';
        seen[kind] = (seen[kind] || 0) + 1;
        const back = mod.signal(g, 'ab'[said.by], out);
        assert.ok(back && back.msg, `${i}번째 판에서 버림: ${JSON.stringify(out)}`);
        assert.deepEqual(still(g.match), still(m));
      };
      const emit = e => {
        if (e.type === 'hit') tell({ type: 'hit', hit: e.hit, by: e.hit.by });
        if (e.type === 'land') tell({ type: 'land', t: m.t, by: e.side });
      };
      while (m.phase !== 'over') {
        const dt = slow * (0.6 + rng() * 0.8);
        const { turn } = m;
        const touch = cpus[turn].update(m, dt);
        if (m.held) {
          // 손을 따라다니다가, 치거나 놓치거나 저절로 톡
          sim.carry(m, m.held.x + (rng() - 0.5) * 0.1, m.held.y + (rng() - 0.4) * 0.08, m.held.z + (rng() - 0.5) * 0.1);
          if (rng() < 0.02) {
            sim.letGo(m);
            const { leg, start } = m.flight;
            const at = sim.place(leg, leg.time, { x: 0, y: 0, z: 0 });
            tell({ type: 'hit', by: turn, hit: { by: turn, t: start, kind: 'drop', power: 0, x: leg.x, y: leg.y, z: leg.z, lx: at.x, lz: at.z, time: leg.time } });
          } else if (rng() < 0.03) sim.strike(m, turn, { kind: 'push', dx: rng() * 2 - 1, dz: rng() * 2 - 1, power: rng(), side: rng() * 2 - 1, top: rng() }, emit);
        } else if (touch) sim.strike(m, turn, touch, emit);
        else if (rng() < dt * 0.5) sim.hold(m, turn);
        sim.advance(m, m.t + dt, emit);
      }
      assert.deepEqual([g.phase, g.result.places[0].id], ['result', 'ab'[m.winner]]);
      await sleep(0); // 셈이 길다: 다른 부분이 답을 듣게
    }
    for (const kind of ['tap', 'keep', 'over', 'smash', 'drop', 'land']) assert.ok(seen[kind] > 20, `${kind} ${seen[kind]}`);
  },

  async '숨은 채로: 고른 방에서만 보인다, 주소'() {
    const { list: [host], code } = await room(['만든이'], 'meet');
    const info = host.state.catalog.games.find(g => g.key === 'balloon');
    assert.deepEqual([info.test, info.title, info.minPlayers, info.maxPlayers, info.page, info.kinds, info.scores], [true, '풍선 배구', 2, 2, '/balloon/', ['meet', 'online', 'vr'], true]);
    assert.ok(!/[가-힣]/.test(JSON.stringify(info.en)));
    assert.deepEqual(host.state.catalog.games.filter(g => g.test).map(g => g.key), ['balloon'], '시험 중인 것은 하나');
    assert.equal(host.state.gameKey, 'balloon');
    assert.ok((await host.call('game:start')).error.includes('최소 2명'));
    const asked = await (await fetch(`${AT}/api/room/${code}`)).json();
    assert.deepEqual([asked.gameKey, asked.gameTitle], ['balloon', '풍선 배구']);
    // 다른 게임을 고르면 목록에서 사라진다
    assert.ok((await host.call('lobby:select', { gameKey: 'puzzle' })).ok);
    await host.until(p => p.state.gameKey === 'puzzle', '다른 게임');
    assert.ok(!host.state.catalog.games.some(g => g.test));
    assert.ok((await host.call('lobby:select', { gameKey: 'balloon' })).ok);
    // 첫 화면이 받는 목록에는 시험 중이라고 적혀 있다
    const home = await (await fetch(`${AT}/`)).text();
    const games = JSON.parse(home.match(/id="game-list">([^<]*)</)[1]);
    assert.equal(games.find(g => g.key === 'balloon').test, true);
    // 다른 방에는 없다
    const other = person('다른이');
    await other.call('room:create', { name: '다른이', token: other.token, kind: 'vr' });
    await other.until(p => p.state, '방');
    assert.equal(other.state.gameKey, 'alkkagi');
    assert.ok(!other.state.catalog.games.some(g => g.test || g.key === 'balloon'));
    // 주소
    assert.deepEqual(await visit('/balloon'), [302, '/balloon/']);
    assert.deepEqual(await visit('/balloon/'), [200, null]);
    assert.deepEqual(await visit(`/balloon/r/${code}?p=2`), [302, `/r/${code}?p=2`], '시작하기 전에는 대기실로');
    assert.deepEqual(await visit('/balloon/r/0000'), [302, '/r/0000']);
    const guest = person('온이');
    await guest.join(code);
    assert.ok((await host.call('game:start')).ok);
    assert.deepEqual(await visit(`/balloon/r/${code}`), [200, null]);
    assert.deepEqual(await visit(`/puzzle/r/${code}`), [302, `/r/${code}`], '다른 게임의 주소면 대기실로');
    const page = await (await fetch(`${AT}/balloon/r/${code}`)).text();
    assert.ok(/<meta name="robots" content="noindex"/.test(page), '아직은 찾기에 안 나온다');
  },
};

async function main() {
  sim = await import('../balloon/src/sim/index.js');
  const server = await startServer();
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
    server.kill();
  }
  console.log(bad ? `\n실패 ${bad}가지` : '\n풍선 배구: 모든 테스트 통과');
  process.exitCode = bad ? 1 : 0;
}

main().catch(err => {
  console.error('✗ 테스트 실패:', err);
  process.exit(1);
});
