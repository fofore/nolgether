// 한 판의 차례: 내가 치기 → 구르기 → 상대가 생각하고 겨누고 치기 → 구르기 → … → 결과.
// 화면은 여기서 나온 것을 보여 주기만 한다. 상대는 Rival: 컴퓨터(Computer)나 친구(online.ts의 Online).
import { TIME } from './numbers.ts';
import { CLASSIC, Thinker, createMatch, left, makeRng, shoot, type BoardMap, type Level, type Match, type Roll, type RollEvent, type Shot } from './sim/index.js';

/** wait = 친구가 아직 안 와서 돌만 놓여 있음 */
export type Phase = 'wait' | 'aim' | 'think' | 'show' | 'roll' | 'over';

/** 내가 아닌 쪽 */
export interface Rival {
  /** 차례가 왔다 */
  ask(m: Match): void;
  /** 장면마다 불린다. 칠 수를 정했으면 돌려준다 */
  think(dt: number): Shot | null;
  /** 판이 새로 시작되는 등 하던 생각을 버린다 */
  drop(): void;
  /** 겨누는 모습을 이미 보여 줬으면 참: 당기는 흉내 없이 바로 친다 */
  readonly shown?: boolean;
  /** 내가 m에서 s를 쳤다 */
  played?(m: Match, s: Shot): void;
  /** 다 굴렀다. 심판이 정한 판을 돌려준다 (내 화면의 답은 m). 아직 모르면 null */
  judge?(m: Match): Match | null;
}

/** 컴퓨터. 장면마다 몇 밀리초씩만 생각한다 */
export class Computer implements Rival {
  level: Level = 'normal';
  private readonly rng = makeRng((Date.now() ^ (Math.random() * 2 ** 31)) >>> 0);
  private brain: Thinker | null = null;
  private wait = 0;

  ask(m: Match): void {
    this.brain = new Thinker(m, this.level, this.rng);
    this.wait = TIME.think + this.rng() * TIME.thinkMore;
  }
  think(dt: number): Shot | null {
    const b = this.brain;
    if (!b) return null;
    this.wait -= dt;
    const end = performance.now() + TIME.brain;
    while (!b.step()) if (performance.now() > end) return null;
    if (this.wait > 0) return null;
    this.brain = null;
    return b.choose();
  }
  drop(): void {
    this.brain = null;
  }
}

export interface FlowSink {
  /** 새 판. 돌을 모두 제자리로 */
  fresh(m: Match): void;
  /** 돌이 튕겨 나감 */
  shot(s: Shot): void;
  /** 구르는 동안 생긴 일 */
  event(e: RollEvent): void;
  /** 떨어진 돌이 아직 구르는지 */
  falling(): boolean;
  changed(): void;
}

export class Flow {
  match: Match;
  phase: Phase = 'aim';
  /** 나 */
  me = 0;
  /** 화면에 보이는 남은 돌 (떨어지는 순간 줄어든다) */
  readonly left: number[] = [];
  /** 상대가 겨누는 수와, 당긴 정도 0~1 */
  plan: Shot | null = null;
  drawn = 0;
  roll: Roll | null = null;
  private next: Match | null = null;
  private clock = 0;
  private seen = 0;
  private readonly map: BoardMap;
  private readonly rival: Rival;
  private readonly sink: FlowSink;

  constructor(rival: Rival, sink: FlowSink, map: BoardMap = CLASSIC) {
    this.rival = rival;
    this.sink = sink;
    this.map = map;
    this.match = createMatch(map, 0);
  }

  /** 새 판. 먼저 할 사람을 안 적으면 지난번과 바꾼다 */
  begin(first = (this.match.first + 1) % this.match.players): void {
    this.adopt(createMatch(this.map, first));
  }

  /** 하던 것을 버리고 이 판에서 이어 한다 */
  adopt(m: Match): void {
    this.lay(m);
    this.pass();
  }

  /** 돌만 놓고 기다린다 */
  wait(): void {
    this.lay(createMatch(this.map, 0));
    this.phase = 'wait';
    this.sink.changed();
  }

  private lay(m: Match): void {
    this.rival.drop();
    this.match = m;
    this.roll = this.next = this.plan = null;
    this.count();
    this.sink.fresh(m);
  }
  private count(): void {
    this.left.length = 0;
    for (let i = 0; i < this.match.players; i++) this.left.push(left(this.match, i));
  }

  /** 구르는 중이면 다 구른 것으로 한다 (컴퓨터와 둘 때만) */
  hurry(): void {
    if (this.next) this.adopt(this.next);
  }

  /** 한창 두는 중인지 (컴퓨터와는 한 수라도 뒀고 안 끝남) */
  get going(): boolean {
    return this.phase !== 'over' && this.phase !== 'wait' && (this.match.shots > 0 || this.phase !== 'aim' || !!this.rival.judge);
  }

  get mine(): boolean {
    return this.phase === 'aim';
  }

  /** 내가 친다 */
  play(s: Shot): boolean {
    const m = this.match;
    if (this.phase !== 'aim' || !this.fire(s, this.me)) return false;
    this.rival.played?.(m, s);
    return true;
  }

  private fire(s: Shot, by: number): boolean {
    const r = shoot(this.match, s.stone, s.dx, s.dz, s.power, by);
    if (!r.ok) return false;
    this.roll = r.roll;
    this.next = r.state;
    this.clock = this.seen = 0;
    this.plan = null;
    this.phase = 'roll';
    this.sink.shot(s);
    this.sink.changed();
    return true;
  }

  private pass(): void {
    if (this.match.winner !== null) this.phase = 'over';
    else if (this.match.turn === this.me) this.phase = 'aim';
    else {
      this.phase = 'think';
      this.rival.ask(this.match);
    }
    this.sink.changed();
  }

  update(dt: number): void {
    if (dt <= 0) return;
    if (this.phase === 'think') {
      this.plan = this.rival.think(dt);
      if (this.plan && this.rival.shown) this.fire(this.plan, this.match.turn);
      else if (this.plan) {
        this.phase = 'show';
        this.clock = this.drawn = 0;
      }
    } else if (this.phase === 'show') {
      this.clock += dt;
      const k = Math.min(1, this.clock / TIME.show);
      this.drawn = k * k * (3 - 2 * k);
      if (this.clock >= TIME.show + TIME.hold) this.fire(this.plan!, this.match.turn);
    } else if (this.phase === 'roll') {
      this.clock += dt;
      const { events, time } = this.roll!;
      while (this.seen < events.length && events[this.seen]!.t <= this.clock) {
        const e = events[this.seen++]!;
        if (e.type === 'fall') this.left[this.match.stones[e.id]!.owner]!--;
        this.sink.event(e);
        if (e.type === 'fall') this.sink.changed();
      }
      if (this.clock < time + TIME.rest || this.sink.falling()) return;
      const mine = this.next!;
      const m = this.rival.judge ? this.rival.judge(mine) : mine;
      if (!m) return;
      this.match = m;
      this.roll = this.next = null;
      // 계산은 어느 기기에서나 같지만, 혹시 다르면 심판을 따른다
      if (m.stones.some((s, i) => s.on !== mine.stones[i]!.on)) {
        this.count();
        this.sink.fresh(m);
      }
      this.pass();
    }
  }

  /** 돌 i가 지금 보일 자리 */
  spot(i: number, out: { x: number; z: number; vx: number; vz: number }): void {
    const r = this.roll;
    const s = this.match.stones[i]!;
    out.vx = out.vz = 0;
    if (!r) {
      out.x = s.x;
      out.z = s.z;
      return;
    }
    const f = Math.min(r.frames.length - 1, this.clock * r.hz);
    const n = Math.min(r.frames.length - 2, Math.floor(f));
    const [a, b] = [r.frames[Math.max(0, n)]!, r.frames[Math.max(0, n) + 1] ?? r.frames[Math.max(0, n)]!];
    const k = Math.min(1, f - Math.max(0, n));
    const [x0, z0, x1, z1] = [a[i * 2]!, a[i * 2 + 1]!, b[i * 2]!, b[i * 2 + 1]!];
    out.x = x0 + (x1 - x0) * k;
    out.z = z0 + (z1 - z0) * k;
    if (f < r.frames.length - 1) {
      out.vx = (x1 - x0) * r.hz;
      out.vz = (z1 - z0) * r.hz;
    }
  }
}
