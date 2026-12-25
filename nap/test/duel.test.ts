// 친구와 겨루기: 다시 굴린 바구니가 하던 것과 같은지, 시계와 끝, 줄지 않는 점수, 등수의 글.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DUEL, PHYSICS } from '../src/numbers.js';
import { Game } from '../src/sim/game.js';
import { Rng } from '../src/sim/rng.js';
import { clockText, moment } from '../src/duel/clock.ts';
import { Duel, type Link, type Phase } from '../src/duel/duel.ts';
import { Diary, Replay } from '../src/duel/log.ts';
import { brief, points, rank, verdict, type Row } from '../src/duel/rank.ts';

const FRAME = 1000 / 60;
const STEPS = PHYSICS.rate / 60;

function shelf(): Pick<Storage, 'getItem' | 'setItem'> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}
/** 굴러간 모든 것 */
const body = (g: Game): unknown => ({ tick: g.tick, score: g.score, over: g.over, held: g.held, next: g.next, wait: g.wait, drops: g.drops, pieces: g.pieces.map((p) => ({ ...p })) });

/** 서버 흉내. 시각은 손으로 넘긴다 */
class Room {
  now = 0;
  told: { score: number; big: number; out: boolean }[] = [];
  done: { score: number; big: number; out: boolean }[] = [];
  readies = 0;
  readonly t: NonNullable<Link['table']>;
  readonly link: Link;

  constructor(sec = 180) {
    const seat = (id: string) => ({ id, ready: id !== 'a', here: true, again: false, score: 0, big: 0, out: false });
    const t = (this.t = { key: 'nap', phase: 'gather', started: 1, round: 1, seed: 5, startAt: 1000, endAt: 1000 + sec * 1000, seats: [seat('a'), seat('b'), seat('c')], me: { id: 'a' }, result: null });
    const me = t.seats[0]!;
    this.link = {
      table: t, ended: null, lost: false, leaving: false,
      name: (id) => id, color: () => '#fff', at: (ms) => ms,
      ready: () => {
        this.readies++;
        me.ready = true;
        t.phase = 'play';
      },
      again: () => {}, leave: () => {},
      tell: (m) => {
        this.told.push(m as never);
        Object.assign(me, m);
      },
      done: (m) => {
        this.done.push(m as never);
        Object.assign(me, m);
      },
    };
  }
}
/** 창 하나. 새로 고치면 새로 만든다 */
class Tab {
  game: Game | null = null;
  phases: Phase[] = [];
  readonly duel: Duel;
  readonly room: Room;
  private readonly rng = new Rng(9);

  constructor(room: Room, store: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.room = room;
    this.duel = new Duel(room.link, '1234', {
      begin: (g) => (this.game = g),
      turned: (to) => this.phases.push(to),
      now: () => room.now,
      store,
    });
    this.duel.able = true;
  }
  /** 한 장면. 놓을 수 있으면 아무 데나 놓는다 */
  frame(play = true): void {
    this.room.now += FRAME;
    const { duel } = this;
    duel.tick();
    const g = this.game;
    if (g && duel.going) {
      for (let i = 0; i < STEPS; i++) {
        if (play && duel.open && g.wait <= 0 && !g.over) {
          const [tick, x] = [g.tick, g.aim(this.rng.next() * 10)];
          if (g.drop(x)) duel.dropped(tick, x);
        }
        g.step();
      }
      g.events.length = 0;
    }
    duel.after();
  }
  until(yes: () => boolean, play = true): void {
    for (let i = 0; i < 60 * 400 && !yes(); i++) this.frame(play);
    assert.ok(yes(), `안 됨: ${yes} (${this.duel.phase})`);
  }
}

test('적어 둔 대로 다시 굴리면 하던 바구니와 끝자리까지 같다', () => {
  for (const seed of [5, 77]) {
    const store = shelf();
    const room = new Room();
    room.t.seed = seed;
    const tab = new Tab(room, store);
    tab.until(() => tab.game?.drops === 45 || tab.game?.over === true);
    tab.duel.save();
    const again = new Replay(new Diary(['1234', 1, 1, 'a'].join('.'), seed, store).log);
    assert.equal(again.run(), true);
    assert.deepEqual(body(again.game), body(tab.game!));
    // 조금씩 나누어 굴려도
    const slow = new Replay(new Diary(['1234', 1, 1, 'a'].join('.'), seed, store).log);
    let n = 1;
    while (!slow.run(1)) n++;
    assert.ok(n > 1);
    assert.deepEqual(body(slow.game), body(tab.game!));
    // 이어서 놓아도 갈라지지 않는다
    for (const g of [again.game, tab.game!]) {
      for (let i = 0; i < 600; i++) {
        if (i === 200) g.drop(4);
        g.step();
      }
    }
    assert.deepEqual(body(again.game), body(tab.game!));
  }
});

test('다른 판이나 망가진 것은 이어 하지 않는다', () => {
  const store = shelf();
  const d = new Diary('방.1', 5, store);
  d.drop(10, 3.25);
  assert.deepEqual(new Diary('방.1', 5, store).log.drops, [[10, 3.25]]);
  assert.deepEqual(new Diary('방.2', 5, store).log.drops, []);
  assert.deepEqual(new Diary('방.1', 6, store).log.drops, []);
  store.setItem('nap-duel', '{"key":"방.1","seed":5,"tick":9,"drops":[["1",null]]}');
  assert.deepEqual(new Diary('방.1', 5, store).log.drops, []);
  store.setItem('nap-duel', '{');
  assert.deepEqual(new Diary('방.1', 5, store).log.drops, []);
  assert.deepEqual(new Diary('방.1', 5, null).log.drops, []);
});

test('시계: 3·2·1, 시작!, 남은 시간, 마지막 10초, 끝', () => {
  const at = (sec: number) => moment(sec * 1000, 10_000, 190_000);
  assert.deepEqual([6.4, 7, 7.5, 8, 9.5, 10, 10.5, 10.9].map((s) => at(s).count), [null, 3, 3, 2, 1, 0, 0, null]);
  assert.deepEqual([at(9.9).begun, at(10).begun], [false, true]);
  assert.equal(at(5).left, 180);
  assert.equal(at(5).last, false);
  assert.deepEqual([at(179.9).last, at(180).last, at(189.99).last, at(190).last], [false, true, true, false]);
  assert.deepEqual([at(189.99).over, at(190).over, at(190).left], [false, true, 0]);
  assert.deepEqual([180, 161, 60, 9, 0].map(clockText), ['3:00', '2:41', '1:00', '0:09', '0:00']);
});

test('한 판: 준비, 3·2·1, 놓기, 내려앉기, 마지막 점수', () => {
  const room = new Room(20);
  const tab = new Tab(room, shelf());
  tab.duel.able = false;
  tab.frame();
  assert.deepEqual([tab.duel.phase, room.readies], ['wait', 0]);
  tab.duel.able = true;
  tab.until(() => tab.duel.phase === 'settle');
  assert.equal(room.readies, 1);
  assert.ok(room.now >= room.t.endAt && room.now < room.t.endAt + FRAME * 2);
  const { drops } = tab.game!;
  assert.ok(drops > 15);
  tab.until(() => room.done.length > 0);
  assert.equal(tab.game!.drops, drops);
  assert.ok(room.now <= room.t.endAt + DUEL.settleFor * 1000 + FRAME * 2, `${room.now - room.t.endAt}`);
  assert.equal(room.done[0]!.score, tab.game!.score);
  assert.deepEqual(tab.phases, ['count', 'play', 'settle', 'sent']);
  // 보낸 다음에는 바구니도 점수도 그대로
  const { tick } = tab.game!;
  for (let i = 0; i < 60; i++) tab.frame();
  assert.deepEqual([tab.game!.tick, room.done.length], [tick, 1]);
  room.t.phase = 'result';
  tab.frame();
  assert.equal(tab.duel.phase, 'result');
  // 한 판 더: 새 씨앗, 새 바구니
  Object.assign(room.t, { phase: 'play', round: 2, seed: 6, startAt: room.now + 3500, endAt: room.now + 23500 });
  tab.frame();
  assert.deepEqual([tab.duel.phase, tab.game!.seed, tab.game!.drops], ['count', 6, 0]);
});

test('계속 흔들려도 2.5초면 끝내고, 가려진 화면에서도 마지막 점수를 보낸다', () => {
  const room = new Room(20);
  const tab = new Tab(room, shelf());
  tab.until(() => tab.duel.phase === 'play');
  tab.until(() => tab.game!.drops === 12);
  // 장면이 멈춘 채로 시간이 다 됐다
  room.now = room.t.endAt + 100;
  tab.duel.nudge();
  assert.equal(room.done.length, 1);
  assert.equal(room.done[0]!.score, tab.game!.score);
  assert.equal(tab.duel.phase, 'sent');
});

test('넘치면 그 점수로 끝나고, 새로 고쳐도 다시 하지 못한다', () => {
  const room = new Room();
  const store = shelf();
  const tab = new Tab(room, store);
  tab.until(() => tab.duel.phase === 'out');
  assert.equal(tab.game!.over, true);
  assert.deepEqual(room.done.at(-1), { score: tab.game!.score, big: tab.game!.biggest, out: true });
  for (const s of [store, shelf()]) {
    const back = new Tab(room, s);
    back.until(() => back.duel.phase === 'out');
    for (let i = 0; i < 120; i++) back.frame();
    assert.equal(back.duel.open, false);
    assert.equal(room.t.seats[0]!.score, tab.game!.score);
    assert.equal(room.t.seats[0]!.out, true);
  }
});

test('새로 고쳐도 하던 바구니 그대로이고, 점수는 어떤 때에도 줄지 않는다', () => {
  const room = new Room();
  const store = shelf();
  let tab = new Tab(room, store);
  tab.until(() => tab.duel.score > 300);
  // 적지 못하고 사라진 화면: 마지막 1초는 다시 하지만 점수는 그대로
  tab = new Tab(room, store);
  tab.until(() => tab.duel.phase === 'play', false);
  assert.ok(tab.game!.drops > 10);
  assert.ok(tab.duel.score >= room.told.at(-1)!.score);
  tab.until(() => tab.duel.score > 700);
  // 적어 둔 것이 없는 다른 창: 새 바구니지만 점수는 그대로
  const kept = tab.duel.score;
  tab = new Tab(room, shelf());
  tab.until(() => tab.duel.phase === 'play', false);
  assert.equal(tab.game!.score, 0);
  assert.equal(tab.duel.score, kept);
  for (let i = 0; i < 600; i++) tab.frame();
  tab.until(() => room.done.length > 0);
  const all = [...room.told, ...room.done].map((m) => m.score);
  assert.ok(all.every((s, i) => i === 0 || s >= all[i - 1]!), String(all));
});

test('등수: 같은 점수는 같은 등수, 좁으면 앞의 몇 명과 나', () => {
  const people = (scores: number[], me: number): Row[] => rank(scores.map((score, i) => ({ id: String(i), name: `친구${i}`, color: '#fff', score, me: i === me })));
  const show = (rows: Row[]): string => rows.map((r) => `${r.place}${r.me ? '나' : r.id}`).join(' ');
  assert.equal(show(people([50, 90, 90, 10], 0)), '11 12 3나 43');
  const ten = people([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 2);
  assert.equal(show(brief(ten, 3)), '19 28 8나');
  assert.equal(show(brief(people([1, 9, 3, 4, 5], 1), 3)), '1나 24 33');
  assert.equal(brief(ten, 5).length, 5);
  assert.equal(brief(ten, 10).length, 10);
  assert.equal(points(12345), '12,345');
  assert.equal(verdict(people([5, 9, 3], 1)), '1등이에요!');
  assert.equal(verdict(people([9, 9, 3], 1)), '함께 1등이에요!');
  assert.equal(verdict(people([5, 9, 3], 2)), '3등이에요');
});
