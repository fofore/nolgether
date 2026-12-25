// 친구와 두는 화면 쪽의 시험: 가짜 서버에 이어 놓고, 끊김과 돌아오기, 나가기, 새 판, 다른 게임을 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Flow, type FlowSink } from '../src/flow.ts';
import { Online, type SiteState } from '../src/online.ts';
import { CLASSIC, createMatch, shoot, type Match, type Shot } from '../src/sim/index.js';

type Msg = Record<string, unknown>;
type Ack = (err: unknown, res?: Msg) => void;

/** 놀게더의 연결 흉내. 보낸 것은 sent에 쌓이고, 답은 answer가 정한다 */
class Fake {
  connected = false;
  sent: { event: string; msg: Msg }[] = [];
  answer: (event: string, msg: Msg) => Msg | null = () => ({ ok: true });
  private readonly on_ = new Map<string, (msg: unknown) => void>();
  on(event: string, f: (msg: never) => void): void {
    this.on_.set(event, f as (msg: unknown) => void);
  }
  hear(event: string, msg?: unknown): void {
    this.on_.get(event)!(msg);
  }
  emit(event: string, msg: Msg = {}): void {
    this.sent.push({ event, msg });
  }
  timeout(): { emit(event: string, msg: Msg, ack: Ack): void } {
    return {
      emit: (event, msg, ack) => {
        this.emit(event, msg);
        const a = this.answer(event, msg);
        if (a) queueMicrotask(() => ack(null, a));
        else queueMicrotask(() => ack(new Error('답 없음')));
      },
    };
  }
  connect(): void {
    this.connected = true;
    this.hear('connect');
  }
  disconnect(): void {
    this.connected = false;
  }
  drop(): void {
    this.connected = false;
    this.hear('disconnect', 'transport close');
  }
  types(event = 'game:action'): unknown[] {
    return this.sent.filter((s) => s.event === event).map((s) => s.msg.type);
  }
}

const page = { hidden: false, addEventListener() {}, createElement: () => ({}), head: { append: (s: { onload(): void }) => s.onload() } };
Object.assign(globalThis, { document: page, window: globalThis, addEventListener() {} });

const quiet: FlowSink = { fresh() {}, shot() {}, event() {}, falling: () => false, changed() {} };
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

function state(side: 0 | 1, m: Match = createMatch(CLASSIC, 0), over: Msg = {}): SiteState {
  const seat = (id: string, s: 0 | 1) => ({ id, side: s, again: false, came: true, away: null });
  return {
    roster: { a: { name: '하나' }, b: { name: '둘' } },
    game: {
      key: 'alkkagi',
      seats: [seat('a', 0), seat('b', 1)],
      team: false,
      up: m.turn ? 'b' : 'a',
      started: 1,
      round: 1,
      match: { first: m.first, turn: m.turn, shots: m.shots, winner: m.winner, stones: m.stones.map((s) => [s.x, s.z, s.on ? 1 : 0]) },
      last: null,
      me: { id: side ? 'b' : 'a', side },
      ...over,
    },
  } as SiteState;
}

/** 판에 앉은 한 사람 */
async function sit(side: 0 | 1 = 0) {
  const s = new Fake();
  Object.assign(globalThis, { io: () => s });
  const o = new Online('표', '1234');
  const f = new Flow(o, quiet);
  const seen: string[] = [];
  o.onChange = () => seen.push(o.ended ?? (o.table ? 'table' : 'none'));
  await o.enter();
  s.connect();
  s.hear('state', state(side));
  await settle();
  o.show(f);
  return { s, o, f, seen };
}

test('이으면 내 자리를 되찾고 판에 왔다고 알린다', async () => {
  const { s, o, f } = await sit(1);
  assert.deepEqual(s.sent[0], { event: 'room:resume', msg: { code: '1234', token: '표' } });
  assert.ok(s.types().includes('here'));
  assert.deepEqual([o.name(o.table!.up), o.lost, f.me, f.phase], ['하나', false, 1, 'think']);
  // 둘째 사람은 판을 반 바퀴 돌려 받는다
  const [x, z] = (state(1).game!.match.stones[7] as number[]).slice(0, 2);
  assert.deepEqual([f.match.stones[7]!.x, f.match.stones[7]!.z], [-x!, -z!]);
});

test('끊긴 사이에 친 수는 다시 이어지면 보낸다', async () => {
  const { s, f, o } = await sit();
  s.drop();
  assert.equal(o.lost, true);
  assert.ok(f.play({ stone: 2, dx: 0, dz: -1, power: 0.5 }));
  assert.ok(!s.types().includes('shot'));
  s.connect();
  s.hear('state', state(0));
  await settle();
  assert.deepEqual(s.sent.findLast((x) => x.msg.type === 'shot')!.msg, { type: 'shot', stone: 2, dx: 0, dz: -1, power: 0.5, n: 0 });
  assert.equal(o.lost, false);
  // 서버가 받은 뒤에는 다시 보내지 않는다
  const r = shoot(createMatch(CLASSIC, 0), 2, 0, -1, 0.5);
  assert.ok(r.ok);
  const n = s.types().filter((t) => t === 'shot').length;
  const last: Shot & { n: number; id: string } = { n: 0, id: 'a', stone: 2, dx: 0, dz: -1, power: 0.5 };
  s.hear('state', state(0, r.state, { last }));
  s.hear('state', state(0, r.state, { last }));
  assert.equal(s.types().filter((t) => t === 'shot').length, n);
});

test('나가기: 이어져 있으면 바로, 끊겨 있으면 이어진 뒤에', async () => {
  const a = await sit();
  a.o.leave();
  assert.equal(a.s.types().at(-1), 'quit');
  a.s.hear('state', { roster: {}, game: null });
  assert.deepEqual([a.o.ended, a.o.leaving, a.seen.at(-1)], ['over', true, 'over']);

  const b = await sit();
  b.s.drop();
  b.o.leave();
  assert.ok(!b.s.types().includes('quit'));
  b.s.connect();
  b.s.hear('state', state(0));
  await settle();
  assert.ok(b.s.types().includes('quit'));
});

test('게임이 끝나도 연결은 남아서, 안경을 쓴 채로 새 판이 이어진다', async () => {
  const { s, o, f } = await sit();
  const r = shoot(createMatch(CLASSIC, 0), 2, 0, -1, 0.5);
  assert.ok(r.ok);
  s.hear('state', state(0, r.state, { last: { n: 0, id: 'a', stone: 2, dx: 0, dz: -1, power: 0.5 } }));
  s.hear('state', { roster: {}, game: { key: 'telepathy' } });
  assert.deepEqual([o.ended, o.table, s.connected], ['over', null, true]);
  s.sent = [];
  s.hear('state', state(0, undefined, { started: 2 }));
  assert.deepEqual([o.ended, f.match.shots, f.phase], [null, 0, 'aim']);
  assert.ok(s.types().includes('here'));
  // 같은 게임의 다음 판
  s.hear('state', state(0, createMatch(CLASSIC, 1), { started: 2, round: 2 }));
  assert.deepEqual([o.ended, f.phase], [null, 'think']);
});

test('방이나 자리가 없으면, 다른 창이 이어받으면 끝난다', async () => {
  const gone = await sit();
  gone.s.drop();
  gone.s.answer = () => ({ ok: false });
  gone.s.connect();
  await settle();
  assert.deepEqual([gone.o.ended, gone.s.connected], ['missing', false]);

  const two = await sit();
  two.s.hear('replaced');
  assert.deepEqual([two.o.ended, two.s.connected], ['replaced', false]);
  two.s.hear('state', state(0));
  assert.equal(two.o.ended, 'replaced');

  const kicked = await sit();
  kicked.s.hear('kicked');
  assert.equal(kicked.o.ended, 'missing');
});

test('친구가 오는 중, 자리 비움, 한 판 더', async () => {
  const { s, o } = await sit();
  const t = state(0).game!;
  const friend = (over: Msg): void => s.hear('state', state(0, undefined, { seats: [t.seats[0], { ...t.seats[1], ...over }] }));
  friend({ came: false, away: 1000 });
  assert.equal(o.absent?.came, false);
  assert.ok(Math.abs(performance.now() - o.awayAt! - 1000) < 50);
  friend({ again: true });
  assert.deepEqual([o.absent, o.awayAt, o.again.me, o.again.others.length], [null, null, false, 1]);
});

/** 2:2. a·c가 검은 돌, b·d가 흰 돌. up이 칠 차례 */
function four(me: string | null, up: string, m: Match = createMatch(CLASSIC, 0), over: Msg = {}): SiteState {
  const seats = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, side: i % 2, again: false, came: true, away: null as number | null }));
  const mine = seats.find((s) => s.id === me);
  const r = state(0, m, { seats, team: true, up, me: mine && { id: mine.id, side: mine.side }, ...over });
  return { ...r, roster: { a: { name: '가' }, b: { name: '나' }, c: { name: '다' }, d: { name: '라' } } };
}
const run = (f: Flow): void => {
  for (let i = 0; i < 2000 && f.phase === 'roll'; i++) f.update(1 / 60);
};

test('2:2: 우리 편 차례라도 내 차례가 아니면 기다리고, 같은 편이 치면 굴러간다', async () => {
  const { s, o, f } = await sit();
  s.hear('state', four('c', 'a', undefined, { started: 2 }));
  assert.deepEqual([f.me, f.phase, o.team, o.name(o.who(f.match)), o.side(0), o.side(1)], [0, 'think', true, '가', ['가', '다'], ['나', '라']]);
  assert.equal(f.play({ stone: 2, dx: 0, dz: -1, power: 0.3 }), false);
  s.hear('game:signal', { n: 0, stone: 2, dx: 1, dz: 0, power: 0.1, ready: true });
  f.update(1 / 60);
  assert.equal(o.line.stone, 2);
  const shot = { stone: 2, dx: 1, dz: 0, power: 0.1 };
  const one = shoot(createMatch(CLASSIC, 0), 2, 1, 0, 0.1);
  assert.ok(one.ok);
  s.hear('state', four('c', 'b', one.state, { started: 2, last: { n: 0, id: 'a', ...shot } }));
  f.update(1 / 60);
  assert.equal(f.phase, 'roll');
  assert.equal(o.name(o.who(f.match)), '가', '구르는 동안은 친 사람');
  run(f);
  assert.deepEqual([f.phase, o.name(o.who(f.match))], ['think', '나']);
  const two = shoot(one.state, 7, 1, 0, 0.1);
  assert.ok(two.ok);
  s.hear('state', four('c', 'c', two.state, { started: 2, last: { n: 1, id: 'b', ...shot, stone: 7 } }));
  f.update(1 / 60);
  for (let i = 0; i < 200 && f.phase === 'show'; i++) f.update(1 / 60);
  run(f);
  assert.equal(f.phase, 'aim');
});

test('2:2: 같은 편이 제 차례에 나가면 내가 이어서, 안 오는 사람은 칠 차례인 사람부터', async () => {
  const { s, o, f } = await sit();
  s.hear('state', four('c', 'a', undefined, { started: 2 }));
  assert.equal(f.phase, 'think');
  const all = four('c', 'c').game!.seats;
  s.hear('state', four('c', 'c', undefined, { started: 2, seats: all.slice(1) }));
  assert.deepEqual([f.phase, o.gone], ['aim', '가']);
  const off = all.slice(1).map((x) => (x.id === 'c' ? x : { ...x, away: 5000 }));
  s.hear('state', four('c', 'd', undefined, { started: 2, seats: off }));
  assert.deepEqual([o.absent?.id, o.spare], ['d', true]);
  o.skip();
  assert.deepEqual(s.sent.at(-1)!.msg, { type: 'skip', id: 'd' });
});

test('자리가 없으면 구경하고, 나가기는 아무에게도 알리지 않는다', async () => {
  const { s, o, f } = await sit();
  s.sent = [];
  s.hear('state', four(null, 'a', undefined, { started: 2 }));
  assert.deepEqual([o.watching, o.ended, f.me, f.phase], [true, null, -1, 'think']);
  o.tell();
  o.leave();
  assert.deepEqual([o.ended, s.sent], ['over', []]);
  // 두던 사람이 나가면 남은 판이 이어져도 나는 끝
  const b = await sit();
  b.s.hear('state', four('a', 'a', undefined, { started: 2 }));
  b.o.leave();
  b.s.hear('state', four(null, 'c', undefined, { started: 2 }));
  assert.equal(b.o.ended, 'over');
});
