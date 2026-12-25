// 만드는 중에만 쓰는 가짜 방: 서버 없이 겨루기를 해 본다. 주소 끝에 ?fake=4 (나까지 넷), &sec=30 (한 판 30초), &skill=0.1 (친구들의 솜씨).
// 흉내 퀘스트의 손으로 넘기는 시계에서도 돌아가게, 시간은 table을 볼 때마다 performance.now로 안다.
import { RULES, type End, type Seat, type Table } from '../../../shared/room/index.ts';

const NAMES = ['나', '가온', '햇살가득한오후의고양이', '나래', '봄', '다온이네', '라온', '하늘바라기', '마루', '솔'];
const COLORS = ['#F0875F', '#6AAAF2', '#5FB04E', '#F3D46E', '#B07BE8', '#DC5A94', '#2B98A6', '#AD7F5A', '#6A6FDD', '#F2BFDA'];

export class FakeRoom {
  readonly key = 'nap';
  readonly code = '0000';
  readonly also = new Set<() => void>();
  ended: End | null = null;
  lost = false;
  leaving = false;
  session: XRSession | null = null;
  onChange: () => void = () => {};
  onSignal: (from: string, seat: Seat) => void = () => {};
  /** 시험할 때 보는 것: 보낸 점수들과 마지막 점수 */
  readonly told: { score: number; big: number; out: boolean }[] = [];
  final: { score: number; big: number; out: boolean } | null = null;

  private readonly t: Table;
  private readonly sec: number;
  private readonly skill: number;
  private busy = false;
  private agreeAt = Infinity;
  private seeds = 7;

  constructor(n: number, sec: number, skill = 1) {
    this.sec = sec;
    this.skill = skill;
    const seats: Seat[] = NAMES.slice(0, n).map((_, i) => ({ id: `p${i}`, ready: false, here: i > 0, again: false, score: 0, big: 0, out: false }));
    this.t = { key: 'nap', phase: 'gather', started: 1, round: 0, seed: 0, startAt: 0, endAt: 0, seats, me: { id: 'p0' }, result: null };
  }

  get table(): Table | null {
    if (this.ended) return null;
    if (!this.busy) {
      this.busy = true;
      if (this.pass(performance.now())) this.changed();
      this.busy = false;
    }
    return this.t;
  }
  get mine(): Seat {
    return this.t.seats[0]!;
  }
  name(id: string): string {
    return NAMES[Number(id.slice(1))]!;
  }
  color(id: string): string {
    return COLORS[Number(id.slice(1))]!;
  }
  at(ms: number): number {
    return ms;
  }
  async enter(): Promise<void> {
    this.mine.here = true;
    this.changed();
  }
  ready(): void {
    this.mine.ready = true;
  }
  again(): void {
    this.mine.again = true;
    this.agreeAt = performance.now() + 900;
    this.changed();
  }
  leave(): void {
    this.leaving = true;
    this.finish();
  }
  /** 방장이 게임을 끝냈다 */
  finish(): void {
    this.ended = 'over';
    this.changed();
  }
  toLobby(): void {
    document.title = '대기실';
  }
  tell(m: { score: number; big: number; out: boolean }): void {
    if (m.score < this.mine.score!) throw new Error(`점수가 줄었다: ${this.mine.score} → ${m.score}`);
    this.told.push(m);
    Object.assign(this.mine, m);
  }
  done(m: { score: number; big: number; out: boolean }): void {
    this.tell(m);
    this.final = m;
  }

  private changed(): void {
    for (const f of this.also) f();
    this.onChange();
  }
  private deal(now: number): void {
    const { t } = this;
    Object.assign(t, { phase: 'play', round: t.round + 1, seed: this.seeds++, startAt: now + RULES.countMs, endAt: now + RULES.countMs + this.sec * 1000, result: null });
    for (const s of t.seats) Object.assign(s, { again: false, score: 0, big: 0, out: false });
    this.final = null;
    this.agreeAt = Infinity;
  }
  /** 시간이 흐른 만큼. 바뀌었으면 true */
  private pass(now: number): boolean {
    const { t } = this;
    const [, ...friends] = t.seats;
    if (t.phase === 'gather') {
      for (const s of friends) s.ready = true;
      if (!this.mine.ready) return false;
      this.deal(now);
      return true;
    }
    if (t.phase === 'play') {
      const k = Math.min(1, Math.max(0, (now - t.startAt) / (t.endAt - t.startAt)));
      friends.forEach((s, i) => {
        // 둘째 친구는 셋에 하나쯤에서 넘친다
        const until = i === 1 ? Math.min(k, 0.35) : k;
        s.score = Math.floor((until * (2600 + ((i * 1777) % 5200)) * this.sec * this.skill) / 180 / 10) * 10;
        s.out = i === 1 && k > 0.35;
      });
      if (now < t.endAt || (!this.final && now < t.endAt + 4000)) return false;
      const by = [...t.seats].sort((a, b) => b.score! - a.score!);
      t.result = { places: by.map((s) => ({ id: s.id, place: by.findIndex((o) => o.score === s.score) + 1 })), how: 'time' };
      t.phase = 'result';
      return true;
    }
    if (now < this.agreeAt) return false;
    this.deal(now);
    return true;
  }
}
