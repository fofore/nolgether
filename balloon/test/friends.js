// 두 화면과 심판을 한 시계 위에서 돌린다: 늦음, 흔들림, 멈춤, 끊김을 마음대로 넣는다. 시험(friend.test.js)과 숫자 재기(node test/lag.js)가 함께 쓴다.
// 심판은 진짜(../games/balloon.js), 두 사람은 폰으로 하는 사람의 흉내(person.js). 사람은 눌렀다가 떼므로 그만큼 풍선이 멈춘 것도 넣는다.
import { createRequire } from 'node:module';
import { Flow } from '../src/flow.ts';
import { Friend } from '../src/online/friend.ts';
import { turnHit, turnMatch } from '../src/online/turn.ts';
import { ballAt, makeRng, passes, speedAt } from '../src/sim/index.js';
import { Person } from './person.js';

process.env.VERSUS_COUNT_MS = '1';
export const referee = createRequire(import.meta.url)('../../games/balloon.js');
const { max, min, hypot } = Math;
/** 1초 멈춤 */
const HALT = 1;

/**
 * lag = 내가 친 것이 친구에게 가고 친구가 친 것이 돌아오기까지 (초), shake = 소식마다 이만큼까지 이르거나 늦다,
 * stall = 이 비율의 소식은 1초 멈췄다 온다 (그 뒤의 것도 함께 밀린다), freeze = 장면마다 이 비율로 화면이 1초 멈춘다,
 * cut = 보낼 때마다 이 비율로 끊긴다: 오가던 것이 모두 사라지고 1초 뒤에 다시 이어진다, press = 손가락으로 누르고 있는 시간
 * @typedef {{ lag: number, shake?: number, stall?: number, freeze?: number, cut?: number, who?: [string, string], press?: [number, number], hint?: boolean, fps?: [number, number] }} Way
 */

/** 한 판을 끝까지 @param {number} seed @param {Way} way @param {0 | 1} [first] */
export async function meet(seed, way, first = 0) {
  const { lag, shake = 0, stall = 0, freeze = 0, cut = 0, who = ['보통', '보통'], press = [0.05, 0.16], hint = true, fps = [60, 72] } = way;
  while (referee.startError()) await new Promise((done) => setTimeout(done, 5));
  const rng = makeRng(seed);
  let now = 0;
  let order = 0;
  /** @type {{ at: number, k: number, f: () => void }[]} */
  let events = [];
  const later = (at, f) => events.push({ at, k: order++, f });

  // ── 심판 (rooms.js가 하는 일까지)
  const ids = ['a', 'b'];
  const ctx = { room: { players: ids.map((id) => ({ id, connected: true })) }, connected: () => ctx.room.players, end() {} };
  const game = referee.create(ctx, { order: ids });
  if (first) game.round = 1;
  for (const id of ids) for (const type of ['here', 'ready']) referee.action(game, ctx, id, { type, on: true });
  if (game.phase !== 'play') throw new Error('시작하지 않는다');
  const refused = [];

  const seen = { back: [], ahead: [], jump: 0, lost: 0, received: 0, waits: [], cross: 0, slowest: 1, swaps: 0, wrong: 0 };

  class Screen {
    constructor(id, side) {
      Object.assign(this, { id, side, on: true, line: 0, up: 0, down: 0, lastAt: 0, acks: new Set(), hold: null, asleep: 0, was: null, got: null, mine: null });
      this.person = new Person(0, who[side], makeRng(seed * 7 + side));
      this.friend = new Friend((m) => this.post(m), () => later(now + 1e-4, () => this.reconnect(0)));
      this.friend.expect(lag / 2);
      this.flow = new Flow([null, null], { fresh() {}, event: (e) => this.event(e) }, this.friend);
      this.state(referee.view(game, ctx, id));
      later(rng() / 60, () => this.frame());
    }
    turn(news) {
      return this.side && news.hit ? { ...news, hit: turnHit(news.hit) } : news;
    }
    /** 이 연결로 가는 것: 먼저 보낸 것이 먼저 닿는다. 끊기면 사라진다 */
    go(way, f) {
      const { line } = this;
      const at = max(this[way] + 1e-6, now + max(0.0005, lag / 4 + (rng() * 2 - 1) * shake * 0.5) + (rng() < stall ? HALT : 0));
      this[way] = at;
      later(at, () => line === this.line && f());
    }
    post(m) {
      return new Promise((done) => {
        if (!this.on) return done({ ok: false, silent: true });
        const ack = (a) => this.acks.delete(ack) && done(a);
        this.acks.add(ack);
        if (rng() < cut) return this.lose();
        const msg = JSON.parse(JSON.stringify({ round: game.round, ...this.turn(m) }));
        this.go('up', () => {
          const out = referee.signal(game, this.id, msg);
          if (!out) {
            refused.push({ msg, now });
            return this.go('down', () => ack({ ok: false }));
          }
          const other = screens[1 - this.side];
          const text = out.msg && JSON.stringify(out.msg);
          if (text && other.on) other.go('down', () => other.friend.hear(other.turn(JSON.parse(text))));
          if (out.sync) for (const s of screens) if (s.on) s.sync();
          this.go('down', () => ack({ ok: true }));
        });
      });
    }
    /** 누른 순간 그 풍선의 자리를 */
    press() {
      const { x, y, z } = this.flow.match.held;
      const s = this.side ? -1 : 1;
      const out = referee.signal(game, this.id, { type: 'hands', round: game.round, at: [null, [x * s, y, z * s]] });
      const other = screens[1 - this.side];
      if (!this.on || !hint) return;
      this.go('up', () => {
        const p = out.msg.at[1];
        const o = other.side ? -1 : 1;
        if (other.on) other.go('down', () => other.wave([null, { x: p[0] * o, y: p[1], z: p[2] * o }]));
      });
    }
    wave(at) {
      const { friend, flow } = this;
      const was = friend.what;
      friend.slip = 0;
      friend.wave(at, flow.match);
      if (friend.pressed && (was || friend.slip)) (friend.slip > 0 ? seen.back : seen.ahead).push(hypot(friend.gap.x, friend.gap.y, friend.gap.z));
    }
    sync() {
      const text = JSON.stringify(referee.view(game, ctx, this.id));
      this.go('down', () => this.state(JSON.parse(text)));
    }
    state(t) {
      const m = this.friend.take(`${t.started}.${t.round}`, this.side ? turnMatch(t.match) : t.match, t.n);
      if (!m) return;
      seen.swaps++;
      this.flow.adopt(m);
      this.friend.open = true;
      this.was = this.got = this.mine = null;
    }
    lose() {
      this.on = false;
      this.line++;
      for (const ack of [...this.acks]) ack({ ok: false, silent: true });
      this.reconnect(HALT);
    }
    reconnect(wait) {
      later(now + wait, () => {
        this.on = true;
        this.sync();
        this.go('down', () => this.friend.resend());
      });
    }

    at(out) {
      const m = this.flow.match;
      ballAt(m, m.t, out);
      out.x += this.friend.off.x;
      out.y += this.friend.off.y;
      out.z += this.friend.off.z;
      return out;
    }
    event(e) {
      const m = this.flow.match;
      if (e.type === 'hit' && e.hit.by === 1 && m.turn === 0) this.got = { real: now, t: e.hit.t, flight: m.flights };
      if (e.type === 'hit' && e.hit.by === 0 && m.turn === 1) {
        const { leg, pace, graze } = m.flight;
        this.mine = { real: now, t: m.t, cross: (graze ? graze.at : passes(leg, 0)) / pace };
      }
      if (e.type === 'land' && e.side === 1 && !this.hearing) seen.wrong++;
    }
    /** 한 장면 */
    frame() {
      const { flow, friend } = this;
      const dt = min(0.1, now - this.lastAt); // 화면이 멈췄다 와도 한 번에 0.1초까지 (game.ts와 같다)
      this.lastAt = now;
      const m = flow.match;
      const before = this.at({ x: 0, y: 0, z: 0 });
      const n = friend.inbox.length;
      const waited = friend.waited;
      const pressed = friend.pressed > 0;
      this.hearing = n > 0;
      const wasT = m.t;
      // 사람: 누르고, 잠깐 뒤에 뗀다
      if (this.hold) {
        if (now >= this.hold.at) {
          if (flow.held) flow.strike(this.hold.touch, 1);
          this.hold = null;
        }
      } else if (flow.open && !flow.held) {
        const touch = this.person.update(m);
        if (touch && flow.hold()) this.press();
        if (touch && flow.held) this.hold = { touch, at: now + press[0] + rng() * (press[1] - press[0]) };
      } else if (m.turn === 0 || m.flights !== this.person.seen) this.person.update(m);
      const news = friend.inbox.map((x) => ({ ...x }));
      const vel = speedAt(m, m.t, { x: 0, y: 0, z: 0 });
      const phase = m.phase;
      flow.update(dt);
      this.hearing = false;
      const after = this.at({ x: 0, y: 0, z: 0 });
      const nat = max(hypot(vel.x, vel.y, vel.z), (() => (speedAt(m, m.t, vel), hypot(vel.x, vel.y, vel.z)))()) * dt;
      if (phase === 'rally' && m.phase === 'rally' && !flow.held && !this.hold && this.was) seen.jump = max(seen.jump, hypot(after.x - before.x, after.y - before.y, after.z - before.z) - nat);
      this.was = after;
      if (news.length) {
        if (waited > 0.02) seen.waits.push(waited);
        // 보이던 쪽이 앞서 있었으면 되감긴 것
        if (phase === 'rally' && news[0].type === 'hit' && !pressed) {
          const { gap } = friend;
          (friend.slip > 0 ? seen.back : seen.ahead).push(hypot(gap.x, gap.y, gap.z));
        }
      }
      if (this.got) {
        if (m.flights - this.got.flight > 1 || m.turn !== 0 || m.phase !== 'rally') this.got = null;
        else {
          seen.received++;
          seen.lost = max(seen.lost, m.t - this.got.t - (now - this.got.real));
        }
      }
      if (this.mine && m.turn === 1 && m.t - this.mine.t >= this.mine.cross) {
        seen.cross = max(seen.cross, now - this.mine.real - this.mine.cross);
        this.mine = null;
      } else if (m.turn === 0) this.mine = null;
      if (m.turn === 1 && phase === 'rally' && !n && !pressed && !friend.pressed && dt < 0.05 && dt > 0 && friend.waited === waited) seen.slowest = min(seen.slowest, (m.t - wasT) / dt);
      const next = 1 / fps[this.side] + (rng() < 0.02 ? 0.02 : 0) + (rng() < freeze ? HALT : 0);
      later(now + next, () => this.frame());
    }
  }
  const screens = [];
  for (const side of [0, 1]) screens.push(new Screen(ids[side], side));

  const over = () => screens.every((s) => s.flow.over && !s.friend.owing) && game.phase === 'result';
  for (let left = 3e6; !over(); left--) {
    if (!left || now > 3000) throw new Error(`끝나지 않는다: ${now.toFixed(1)}초, ${JSON.stringify(screens.map((s) => [s.flow.match.phase, s.flow.match.score, s.friend.n, s.on]))}, 심판 ${game.log.length}`);
    let k = 0;
    for (let i = 1; i < events.length; i++) if (events[i].at < events[k].at || (events[i].at === events[k].at && events[i].k < events[k].k)) k = i;
    const e = events[k];
    events[k] = events[events.length - 1];
    events.pop();
    now = max(now, e.at);
    e.f();
    await null; // 답을 기다리던 것들이 이어지게
    await null;
  }
  return { a: screens[0].flow.match, b: turnMatch(screens[1].flow.match), referee: game.match, n: [screens[0].friend.n, screens[1].friend.n, game.log.length], seen, refused, time: now, far: screens.map((s) => s.friend.far), near: screens.map((s) => s.friend.near) };
}
