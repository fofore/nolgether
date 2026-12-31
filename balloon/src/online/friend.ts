// 친구와 한 판: 두 화면의 판을 잇는 셈. 화면도 방도 모른다 (시험은 test/friend.test.ts). 여기서는 언제나 내가 0번이다.
//
// - 놀이의 시계(match.t)는 하나이고, 지금 칠 사람의 화면이 가진다. 두 화면의 시계를 맞추지 않는다.
// - 내 차례: 보통으로 흐른다. 친구의 소식이 온 순간이 그 풍선의 처음이라 받을 시간이 줄지 않는다.
// - 친구 차례: 보이는 시계일 뿐이다. 소식은 늦게 오므로, 풍선이 그물을 넘은 뒤 그만큼 천천히 흘려 소식이 올 때쯤 맞는 자리에 있게 한다.
//   그래도 안 오면 바닥 바로 위에서 기다린다: 친구의 점수는 친구의 소식으로만 정한다.
// - 화면으로 하는 친구는 풍선을 누른 순간 그 풍선의 자리를 손의 자리로 먼저 보낸다: 거기서 멈춰 기다리면 친 것이 올 때 어긋날 것이 없다.
import { advance, ballAt, landing, passes, play, speed, type Event, type Hit, type Match, type Vec } from '../sim/index.js';
import type { Hands } from './turn.ts';

/** 심판이 하나하나 세는 일. n = 그때까지의 수 */
export type News = { type: 'hit'; n: number; hit: Hit } | { type: 'land'; n: number; t: number };
export interface Answer {
  ok: boolean;
  /** 못 보냈거나 답이 없다 */
  silent?: boolean;
}

export const LAG = {
  /** 내가 넘긴 뒤 친구의 첫 소식까지, 친구의 소식에서 다음 소식까지 늦는 시간의 처음 값. 온 소식으로 고쳐 간다 (초) */
  far: 0.25,
  near: 0.05, // 임시값
  /** 늦춰서 보여 주는 것은 남은 길의 이만큼에 걸쳐 */
  over: 0.4, // 임시값
  /** 바닥에서 이만큼 위에서 기다린다 (m). ease = 거기 닿기 이만큼 전부터 느려진다 (초) */
  above: 0.02, // 임시값
  ease: 0.06, // 임시값
  /** 어긋난 자리를 잇는 시간. 멀리 어긋났으면 1m마다 more초 더 */
  blend: 0.15,
  more: 0.6, // 임시값
  /** 소식이 이만큼 늦으면 "친구를 기다려요" */
  late: 1.2, // 임시값
  /** 친구의 손이 풍선의 길에 이만큼 가까우면 누른 것 (m). 진짜 손은 풍선의 겉에 닿으므로 이렇게 가까울 수 없다 */
  on: 0.015,
  /** 누르고 있다고 보는 가장 긴 시간 (초). 규칙의 rest보다 조금 길게 */
  hold: 0.7, // 임시값
} as const;

const { abs, hypot, max, min } = Math;
const smooth = (u: number): number => u * u * (3 - 2 * u);
const V: Vec = { x: 0, y: 0, z: 0 };
const NOBODY: Hands = [null, null];

export class Friend {
  /** 3·2·1이 끝나 놀이의 시계가 가기 시작했다 */
  open = false;
  /** 이 판에서 내가 아는 일의 수 */
  n = 0;
  /** 풍선이 보이는 자리에 보탤 것: 어긋난 것을 부드럽게 잇는다 */
  readonly off: Vec = { x: 0, y: 0, z: 0 };
  /** 지난 소식이 왔을 때 보이던 시계가 앞서 있던 만큼 (초). 0보다 작으면 뒤처져 있었다 */
  slip = 0;
  /** 바닥 위에서 소식을 기다린 시간 (초) */
  waited = 0;
  /** 지금까지 잰 늦는 시간 */
  far: number = LAG.far;
  near: number = LAG.near;
  /** 친구의 손과, 그것을 받은 뒤 지난 시간 */
  hands: Hands = NOBODY;
  handsAge = 9;

  private readonly post: (m: News) => Promise<Answer>;
  private readonly ask: () => void;
  private key = '';
  private astray = false;
  private readonly inbox: News[] = [];
  /** 심판의 답을 아직 못 받은 것 */
  private pending: News[] = [];
  /** 이 때(놀이의 시계)부터 long 동안 owe만큼 늦어진다 */
  private readonly slow = { from: 0, long: 1, owe: 0 };
  /** 두 시계가 맞았던 때(놀이의 시계)와 그 뒤로 흐른 진짜 시간. what = 무엇을 재는 중인지 */
  private base = 0;
  private run = 0;
  private what: 'far' | 'near' | null = null;
  private readonly gap: Vec = { x: 0, y: 0, z: 0 };
  private healing = 1;
  /** 친구가 누르고 있다고 볼 남은 시간 */
  private pressed = 0;
  private long: number = LAG.blend;

  /** post = 심판에게 보내고 답을 받는다, ask = 심판의 판을 다시 달라고 한다 */
  constructor(post: (m: News) => Promise<Answer>, ask: () => void) {
    this.post = post;
    this.ask = ask;
  }

  /** 서버까지 갔다 오는 데 trip초: 친구도 비슷할 것이다. 처음 값을 고쳐 둔다 */
  expect(trip: number): void {
    this.far = min(0.6, trip * 2 + 0.03);
  }
  /** 소식이 너무 늦다 */
  get late(): boolean {
    return this.waited > LAG.late;
  }
  /** 심판이 아직 모르는 일이 있다 */
  get owing(): boolean {
    return this.pending.length > 0;
  }

  // ── 심판의 판 ──────────────────────────────────────

  /** 심판의 판이 왔다 (key = 어느 게임의 몇째 판, m은 내가 0번이 되게 돌린 것). 내가 모르는 것이 있을 때만 그 판으로 바꾼다: 바꿔야 하면 그 판을 돌려준다 */
  take(key: string, m: Match, n: number): Match | null {
    const anew = key !== this.key;
    if (anew) {
      this.key = key;
      this.open = false;
      this.pending = [];
      this.healing = 1;
      this.off.x = this.off.y = this.off.z = 0;
      this.hands = NOBODY;
    }
    this.pending = this.pending.filter((p) => p.n >= n); // 나머지는 벌써 받아들여졌다
    if (!anew && !this.astray && n <= this.n) return null;
    this.astray = false;
    this.pending = [];
    this.inbox.length = 0;
    this.n = n;
    this.wait(null, m);
    return structuredClone(m);
  }
  /** 끊겼다 이어졌다: 답을 못 받은 것을 다시 */
  resend(): void {
    for (const p of this.pending) void this.send(p);
  }
  private async send(p: News): Promise<void> {
    const a = await this.post(p);
    const i = this.pending.indexOf(p);
    if (i < 0) return;
    if (a.ok) this.pending.splice(i, 1);
    else if (!a.silent) this.lose();
  }
  /** 심판의 판과 어긋났다 */
  private lose(): void {
    this.astray = true;
    this.pending = [];
    this.inbox.length = 0;
    this.ask();
  }

  // ── 주고받기 ──────────────────────────────────────

  /** 친구의 소식이 왔다. 다음 장면에서 넣는다 */
  hear(m: News): void {
    if (this.astray || m.n < this.n) return;
    if (m.n > this.n) return this.lose();
    this.n++;
    this.inbox.push(m);
  }
  /** 친구의 손. 풍선을 누른 손이면 풍선도 거기서 멈춘다 */
  wave(at: Hands, m: Match): void {
    this.hands = at;
    this.handsAge = 0;
    if (this.pressed || this.inbox.length || m.turn !== 1 || m.phase !== 'rally' || m.flight.hover) return;
    for (const p of at) {
      if (!p) continue;
      const t = when(m, p, landing(m).t);
      if (hypot(V.x - p.x, V.y - p.y, V.z - p.z) > LAG.on) continue;
      this.slip = m.t - t;
      this.learn(this.run - (t - this.base));
      this.what = null; // 친 것이 오는 때에는 누르고 있던 시간이 섞인다
      this.mark(m);
      m.t = t;
      this.mend(m);
      this.pressed = LAG.hold;
      return;
    }
  }
  /** 규칙이 알려 주는 일 가운데 내 것을 보낸다 */
  mind(e: Event, m: Match): void {
    if ((e.type === 'hit' || e.type === 'drop') && e.hit.by === 0) {
      this.tell({ type: 'hit', n: this.n, hit: e.hit });
      if (m.turn === 1) this.wait('far', m);
    } else if (e.type === 'land' && e.side === 0) this.tell({ type: 'land', n: this.n, t: m.t });
  }
  private tell(p: News): void {
    if (this.astray) return;
    this.n++;
    this.pending.push(p);
    void this.send(p);
  }

  // ── 시계 ──────────────────────────────────────

  /** dt초를 돌리고, 그사이 온 소식을 넣는다 */
  update(m: Match, dt: number, emit: (e: Event) => void): void {
    this.handsAge += dt;
    if (this.healing < 1) this.heal(dt);
    if (this.open && dt > 0) {
      if (m.turn === 0 || m.phase === 'over') advance(m, m.t + dt, emit);
      else this.watch(m, dt, emit);
    }
    // 다 돌린 다음에: 받은 풍선은 이 장면에서 맨 처음 모습으로 보인다
    while (this.inbox.length) this.apply(m, this.inbox.shift()!, emit);
  }

  /** 친구 차례를 지켜본다. 떨어지게 두지는 않는다 */
  private watch(m: Match, dt: number, emit: (e: Event) => void): void {
    this.run += dt;
    if (this.pressed) return void (this.pressed = max(0, this.pressed - dt));
    const step = dt / 4;
    for (let i = 0; i < 4; i++) {
      if (m.phase !== 'rally') {
        advance(m, m.t + step, emit);
        if (m.phase as Match['phase'] === 'rally') this.lag(m, m.t, this.near);
        continue;
      }
      const { from, long, owe } = this.slow;
      const u = (m.t - from) / long;
      const end = brink(m);
      const k = max(0, min(1, (end - m.t) / LAG.ease));
      this.waited += step * (1 - k);
      if (k > 0) advance(m, min(end, m.t + (step * k) / (1 + (u > 0 && u < 1 ? (owe / long) * 6 * u * (1 - u) : 0))), emit);
    }
  }
  /** 때 from부터 떨어질 때까지의 앞부분에 걸쳐 owe만큼 늦어진다 */
  private lag(m: Match, from: number, owe: number): void {
    const { slow } = this;
    slow.from = from;
    slow.long = (landing(m).t - from) * LAG.over;
    slow.owe = m.flight.hover ? 0 : owe;
  }
  /** 이제부터 친구의 소식을 기다린다. m.t에서 두 시계가 맞는다 */
  private wait(what: 'far' | 'near' | null, m: Match): void {
    this.what = m.flight.hover ? null : what;
    this.base = m.t;
    this.run = this.waited = this.pressed = 0;
    this.slow.owe = 0;
    if (m.phase !== 'rally') return;
    const { leg, start, pace, graze, kind } = m.flight;
    // 내가 넘긴 것은 그물을 넘을 때까지 제 빠르기로 간다
    const cross = kind === 'over' || kind === 'smash' ? start + (graze ? graze.at : max(0, passes(leg, 0))) / pace : m.t;
    if (what) this.lag(m, max(m.t, cross), this[what]);
  }
  private learn(sample: number): void {
    if (!this.what) return;
    const was = this[this.what];
    const d = min(0.3, max(0, sample) - was); // 한 번 크게 멈춘 것에 휘둘리지 않게
    this[this.what] = was + d * (d > 0 ? 0.4 : 0.25); // 임시값
  }

  private apply(m: Match, news: News, emit: (e: Event) => void): void {
    if (m.turn !== 1 || m.phase === 'over') return this.lose();
    this.mark(m);
    const pressed = this.pressed > 0;
    const t = news.type === 'hit' ? news.hit.t : news.t;
    const seen = m.t;
    if (m.phase === 'point') advance(m, min(t, m.until), emit);
    // 손에 얹혀 있던 풍선은 떨어질 때가 지나서도 친다
    const down = landing(m).t;
    advance(m, min(t, down - 1e-6), emit);
    if (news.type === 'hit') {
      const at = when(m, news.hit, min(news.hit.t, landing(m).t));
      if (!pressed) this.slip = seen - at;
      this.learn(this.run - (at - this.base));
      m.t = news.hit.t;
      play(m, news.hit, emit);
      if (m.turn === 1) this.wait('near', m);
      else this.waited = this.pressed = 0;
    } else {
      this.slip = seen - down;
      this.learn(this.run - (down - this.base));
      advance(m, down + 1e-6, emit);
      this.wait('near', m);
    }
    this.open = true;
    if (pressed) this.hands = NOBODY; // 눌렀던 손은 제자리로
    this.mend(m);
  }
  /** 지금 보이는 자리를 적어 두고 */
  private mark(m: Match): void {
    const { gap, off } = this;
    ballAt(m, m.t, gap);
    gap.x += off.x;
    gap.y += off.y;
    gap.z += off.z;
  }
  /** 바뀐 판에서 거기까지의 차이를 서서히 없앤다 */
  private mend(m: Match): void {
    const { gap } = this;
    ballAt(m, m.t, V);
    gap.x -= V.x;
    gap.y -= V.y;
    gap.z -= V.z;
    this.healing = 0;
    this.long = LAG.blend + LAG.more * max(0, hypot(gap.x, gap.y, gap.z) - 0.05);
    this.heal(0);
  }
  /** 어긋난 자리를 잇는다 */
  private heal(dt: number): void {
    this.healing = min(1, this.healing + dt / this.long);
    const k = 1 - smooth(this.healing);
    this.off.x = this.gap.x * k;
    this.off.y = this.gap.y * k;
    this.off.z = this.gap.z * k;
  }

  /** 친구가 누르고 있는 풍선의 자리와, 어느 손인지 */
  get pressing(): Vec | null {
    return this.pressed ? (this.hands[0] ?? this.hands[1]) : null;
  }
  get finger(): 0 | 1 {
    return this.hands[0] ? 0 : 1;
  }
  /** 친구의 진짜 손 (방금까지 온 것만) */
  get real(): Hands | null {
    return this.handsAge < 0.5 ? this.hands : null;
  }

  /** 친구가 어느 장갑으로 쳤는지: 가까운 손. 모르면 가까운 쪽 */
  which(hit: Hit): 0 | 1 {
    const [a, b] = this.real ?? NOBODY;
    const far = (p: Vec | null): number => (p ? hypot(p.x - hit.x, p.y - hit.y, p.z - hit.z) : 9);
    return a || b ? (far(a) < far(b) ? 0 : 1) : hit.x > 0 ? 0 : 1;
  }
}

/** 친구의 풍선이 기다리는 높이에 닿는 때 */
function brink(m: Match): number {
  const { leg, pace, graze, hover } = m.flight;
  if (hover) return Infinity;
  const l = graze ? graze.next : leg;
  return landing(m).t - LAG.above / (abs(speed(l, l.time, V).y) * pace);
}

/** 풍선이 end까지 가는 동안 자리 p를 지나던 때 (V는 그때의 자리). 친 자리는 손가락으로 누르고 있던 만큼 친 때보다 먼저 지났다 */
function when(m: Match, p: Vec, end: number): number {
  const far = (t: number): number => {
    ballAt(m, t, V);
    return hypot(V.x - p.x, V.y - p.y, V.z - p.z);
  };
  if (far(end) < 1e-4) return end;
  let [best, step] = [end, (end - m.flight.start) / 40];
  let least = 9;
  for (let i = 0, t = m.flight.start; i <= 40; i++, t += step) {
    const d = far(t);
    if (d < least) [best, least] = [t, d];
  }
  for (; step > 1e-4; step /= 2) {
    for (const t of [best - step / 2, best + step / 2]) {
      const d = t <= end ? far(t) : 9;
      if (d < least) [best, least] = [t, d];
    }
  }
  far(best);
  return best;
}
