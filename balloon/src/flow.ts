// 규칙(sim)과 화면 사이: 시계를 돌리고, 두 편의 손짓을 넣고, 생긴 일을 화면에 알린다.
// 상대는 컴퓨터(Rival: sim의 Cpu)이거나 친구(online/friend.ts)다. 친구와 할 때는 시계를 친구 쪽이 맡고, 내가 친 것을 알려 준다.
import type { Friend } from './online/friend.ts';
import { advance, canHit, carry, createMatch, hold, landing, letGo, strike, type Event, type Hit, type Match, type Side, type Touch, type Vec } from './sim/index.js';

/** 떠 있는 장갑 두 짝을 가진 상대 */
export interface Rival {
  /** 장갑의 자리 (제 눈으로 본 것: 제 쪽이 +z) */
  readonly hands: readonly Vec[];
  /** 언제 어느 장갑으로 어떻게 칠지. 화면은 이것으로 미리 몸짓을 보여 준다 */
  readonly plan: { t: number; hand: 0 | 1; touch: Touch; hard: boolean } | null;
  update(m: Match, dt: number): Touch | null;
  reset(): void;
}

export interface FlowSink {
  /** 새 판이거나, 다른 판으로 바뀌었다 */
  fresh(): void;
  event(e: Event): void;
}

/** 한 번에 이만큼씩만 나아간다: 느린 기기에서도 컴퓨터의 솜씨가 같게 */
const STEP = 1 / 60;

export class Flow {
  match: Match = createMatch(0);
  /** 방금 친 장갑 (0 왼쪽, 1 오른쪽) */
  hand: 0 | 1 = 1;
  /** 편마다: 컴퓨터, 또는 사람(null) */
  readonly sides: readonly [Rival | null, Rival | null];
  /** 1번 편이 친구면 */
  readonly friend: Friend | null;
  private readonly sink: FlowSink;

  constructor(sides: readonly [Rival | null, Rival | null], sink: FlowSink, friend: Friend | null = null) {
    this.sides = sides;
    this.sink = sink;
    this.friend = friend;
  }

  begin(first: Side = 0): void {
    this.match = createMatch(first);
    for (const s of this.sides) s?.reset();
    this.sink.fresh();
  }
  /** 심판이 준 판으로 바꾼다 (친구와) */
  adopt(m: Match): void {
    this.match = m;
    this.sink.fresh();
  }

  /** 한 번이라도 쳤고 아직 안 끝났다 */
  get going(): boolean {
    const { score, flight, phase } = this.match;
    return phase !== 'over' && (this.friend !== null || score[0] + score[1] > 0 || flight.hover === 0);
  }
  get over(): boolean {
    return this.match.phase === 'over';
  }
  /** 내가 칠 차례 */
  get mine(): boolean {
    return this.match.phase === 'rally' && this.match.turn === 0;
  }
  /** 첫 풍선이 떠서 기다리는 중 */
  get waiting(): boolean {
    return this.match.phase === 'rally' && this.match.flight.hover > 0;
  }
  /** 내가 지금 칠 수 있는지 */
  get open(): boolean {
    return this.friend?.open !== false && canHit(this.match, 0);
  }

  private readonly emit = (e: Event): void => {
    const { friend } = this;
    if (friend && e.type === 'hit' && e.hit.by === 1) this.hand = friend.which(e.hit);
    this.sink.event(e);
    friend?.mind(e, this.match);
  };

  /** 내가 친다 */
  strike(touch: Touch, hand: 0 | 1): Hit | null {
    if (!this.open) return null;
    this.hand = hand;
    return strike(this.match, 0, touch, this.emit);
  }
  hold(): boolean {
    return this.open && hold(this.match, 0);
  }
  carry(x: number, y: number, z: number): void {
    carry(this.match, x, y, z);
  }
  letGo(): void {
    letGo(this.match, this.emit);
  }
  get held(): boolean {
    return this.match.held?.by === 0;
  }

  /** 떨어질 때까지 남은 시간 (놀이의 시계로) */
  get left(): number {
    return landing(this.match).t - this.match.t;
  }

  update(dt: number): void {
    const m = this.match;
    if (this.friend) return this.friend.update(m, dt, this.emit);
    const n = Math.max(1, Math.ceil(dt / STEP - 0.01));
    for (let i = 0; i < n && dt > 0; i++) {
      for (const side of [0, 1] as const) {
        const s = this.sides[side];
        const hand = s?.plan?.hand;
        const touch = s?.update(m, dt / n);
        if (!touch) continue;
        this.hand = hand ?? 0;
        strike(m, side, touch, this.emit);
      }
      advance(m, m.t + dt / n, this.emit);
    }
  }
}
