// 놀게더의 방과 놀이 사이: 심판의 판(Table)을 내 눈으로 돌려 friend.ts에 넣고, 내가 친 것을 내보낸다. 3·2·1과 안내 한 줄도 여기서 정한다.
import { tr } from '../../../shared/lang.js';
import type { News as Raw, RoomLink, Seat, Table } from '../../../shared/room/link.ts';
import type { Hit, Match, Vec } from '../sim/index.js';
import { Friend, type News } from './friend.ts';
import { turnHands, turnHit, turnMatch, type Hands } from './turn.ts';

/** 시작까지 남은 큰 숫자. 0 = 시작!, null이면 안 보인다 */
export type Count = 3 | 2 | 1 | 0 | null;
/** "시작!"이 떠 있는 시간 (ms) */
const GO = 700;
/** 손의 자리는 1초에 10번까지 */
const WAVE = 0.1;

type Point = [number, number, number] | null;
const point = (p: Vec | null): Point => p && [p.x, p.y, p.z];
const vec = (p: unknown): Vec | null => (Array.isArray(p) && p.length === 3 && p.every((v) => typeof v === 'number') ? { x: p[0], y: p[1], z: p[2] } : null);

export class Online {
  readonly link: RoomLink;
  readonly friend: Friend;
  count: Count = null;
  /** 친구나 연결에 생긴 일 한 줄 (없으면 '') */
  note = '';
  private readonly now: () => number;
  /** 손의 자리를 마지막으로 보낸 때(초)와, 그때 손이 있었는지 */
  private waved = -9;
  private shown = false;
  /** 서버까지 걸리는 시간으로 처음의 늦음을 짐작해 두었다 */
  private met = false;
  /** 지금 화면의 판. 놀이(game.ts)가 넣는다 */
  match: () => Match | null = () => null;

  /** now = 화면의 시계 (ms) */
  constructor(link: RoomLink, now = (): number => performance.now()) {
    this.link = link;
    this.now = now;
    this.friend = new Friend(
      (m) => link.send(this.side && m.type === 'hit' ? { ...m, hit: turnHit(m.hit) } : m),
      () => link.refresh(),
    );
    link.onNews = (m) => this.hear(m);
    link.onBack = () => this.friend.resend();
  }

  get table(): Table | null {
    return this.link.table;
  }
  private get side(): 0 | 1 {
    return this.link.mine?.side ?? 0;
  }
  get rival(): Seat | null {
    const t = this.table;
    return t?.seats.find((s) => s.id !== t.me?.id) ?? null;
  }
  /** 나, 친구의 이름과 색: 방의 것 */
  get names(): [string, string] {
    const { link, rival } = this;
    return [link.mine ? link.name(link.mine.id) : tr('나', 'You'), rival ? link.name(rival.id) : tr('친구', 'Friend')];
  }
  get colors(): [string, string] {
    const { link, rival } = this;
    return [link.color(link.mine?.id ?? ''), link.color(rival?.id ?? '')];
  }
  /** 한 판 더: 눌렀고 친구를 기다리는 중이면 off */
  get again(): { label: string; off: boolean } {
    return this.link.mine?.again ? { label: tr('친구를 기다리는 중', 'Waiting'), off: true } : { label: this.rival?.again ? tr('같이 한 판 더', 'Join rematch') : tr('한 판 더', 'Play again'), off: false };
  }

  /** 방의 모습이 바뀌었다. 내 판을 바꿔야 하면 그 판을 돌려준다 */
  sync(): Match | null {
    const { table: t, link, friend } = this;
    if (!t?.match || !link.mine) return null;
    const m = t.match as Match;
    const key = `${t.started}.${t.round}`;
    if (link.ping !== null && !this.met) {
      this.met = true;
      friend.expect(link.ping / 1000);
    }
    return friend.take(key, this.side ? turnMatch(m) : m, t.n ?? 0);
  }

  /** 매 장면. 3·2·1이나 안내가 바뀌었으면 참 */
  tick(): boolean {
    const { table: t, friend, link, rival } = this;
    const left = t && t.phase !== 'gather' && t.match ? link.at(t.startAt) - this.now() : Infinity;
    if (left <= 0) friend.open = true;
    const count: Count = t?.phase !== 'play' || left > 3000 || left < -GO ? null : left > 0 ? (Math.ceil(left / 1000) as 1 | 2 | 3) : 0;
    const note = link.ended
      ? ''
      : link.lost
        ? tr('다시 연결하는 중', 'Reconnecting')
        : !t
          ? ''
          : t.phase === 'gather'
            ? tr('친구를 기다리는 중', 'Waiting for friends')
            : t.phase === 'play' && (rival?.here === false || friend.late)
              ? tr('친구를 기다려요', 'Waiting for your friend')
              : '';
    if (count === this.count && note === this.note) return false;
    this.count = count;
    this.note = note;
    return true;
  }

  // ── 주고받기 ──────────────────────────────────────

  private hear(m: Raw): void {
    const { table: t, friend } = this;
    if (m.round !== t?.round || m.from !== this.rival?.id) return;
    if (m.type === 'hands') {
      const at = m.at as unknown[];
      const hands: Hands = [vec(at?.[0]), vec(at?.[1])];
      const match = this.match();
      return match ? friend.wave(this.side ? turnHands(hands) : hands, match) : undefined;
    }
    const n = m.n as number;
    if (m.type === 'hit') friend.hear({ type: 'hit', n, hit: this.side ? turnHit(m.hit as Hit) : (m.hit as Hit) } satisfies News);
    else if (m.type === 'land') friend.hear({ type: 'land', n, t: m.t as number });
  }

  /** 풍선에 손이 닿은 순간: 그 풍선의 자리를 그 손의 자리로. 친구의 화면에서도 거기서 멈칫한다 */
  press(ball: Vec, hand: 0 | 1): void {
    this.toss(hand ? [null, ball] : [ball, null]);
  }
  /** 진짜 손의 자리를 보낼 때가 됐는지. t = 초 */
  due(t: number): boolean {
    return t - this.waved >= WAVE;
  }
  /** 진짜 손의 자리 (코트의 좌표). 손이 없으면 한 번만 간다 */
  wave(at: Hands, t: number): void {
    const some = !!(at[0] ?? at[1]);
    if (!some && !this.shown) return;
    this.waved = t;
    this.toss(at);
    this.shown = some;
  }
  private toss(at: Hands): void {
    if (this.table?.phase !== 'play') return;
    const [a, b] = this.side ? turnHands(at) : at;
    this.link.toss({ type: 'hands', at: [point(a), point(b)] });
  }
}
