// 겨루기 한 판. 상대가 컴퓨터든 친구든 화면은 이 모습만 본다.
import { tr } from '../../../shared/lang.js';
import { RULES, type RoomLink, type Seat, type Table } from '../../../shared/room/index.ts';
import { TICKS } from '../numbers.js';
import { blow, createBoard, finish, tick, type Board, type Ev } from '../sim/board.js';
import { LIMIT, createDuel, enter, step, type Duel, type Winner } from '../sim/duel.js';
import { pictureOf } from '../sim/picture.js';
import type { Level } from '../sim/rival.js';
import { keep, kept } from './saved.ts';

export interface Player {
  name: string;
  color: string;
  /** 지금까지 당긴 힘 */
  sum: number;
  /** 이름 아래의 한마디 (잠시 나갔을 때) */
  note: string;
}
export type Count = 3 | 2 | 1 | 0 | null;
export interface Match {
  readonly board: Board;
  /** 몇째 판인지. 바뀌면 판을 새로 놓는다 */
  readonly round: string;
  readonly me: Player;
  readonly foe: Player;
  /** 상대의 판 (칸 56개를 한 글자씩) */
  readonly picture: string;
  /** 지금 손댈 수 있다 */
  readonly open: boolean;
  /** 남은 시간 (초) */
  readonly left: number;
  /** 3·2·1, 0 = 시작! */
  readonly count: Count;
  readonly winner: Winner | null;
  /** 끝까지 당기는 힘 */
  readonly limit: number;
  /** 한 판 더: 눌렀고 상대를 기다리는 중이면 off */
  readonly again: { label: string; off: boolean };
  /** 1박 */
  beat(): Ev[];
  rematch(): void;
}

const seed = (): number => Math.floor(Math.random() * 2 ** 32);
/** 시작!이 떠 있는 시간 (ms) */
const GO = 700;
/** 시작까지 남은 ms → 큰 숫자 */
const counted = (ms: number): Count => (ms > 3000 || ms < -GO ? null : ms > 0 ? (Math.ceil(ms / 1000) as 1 | 2 | 3) : 0);
/** 내 색: 놀게더의 민트. 컴퓨터는 산호빛 */
const MINT = '#7fddb6';
const CORAL = '#ff8a6b';

export class VsComputer implements Match {
  private d!: Duel;
  /** 시작까지 남은 박. 시작한 뒤로는 음수 */
  private wait = 0;
  private n = 0;
  picture = '';
  readonly me: Player = { name: tr('나', 'You'), color: MINT, sum: 0, note: '' };
  readonly foe: Player = { name: tr('컴퓨터', 'Computer'), color: CORAL, sum: 0, note: '' };
  readonly limit = LIMIT;
  readonly again = { label: tr('한 판 더', 'Play again'), off: false };
  private readonly level: Level;

  constructor(level: Level) {
    this.level = level;
    this.rematch();
  }
  rematch(): void {
    this.d = createDuel(seed(), this.level, true);
    this.wait = Math.round((RULES.countMs / 1000) * TICKS);
    this.n++;
    this.look();
  }
  get board(): Board {
    return this.d.me;
  }
  get round(): string {
    return `cpu.${this.n}`;
  }
  get open(): boolean {
    return this.wait <= 0 && !this.d.winner;
  }
  get left(): number {
    return this.d.left / TICKS;
  }
  get count(): Count {
    return this.d.winner ? null : counted((this.wait / TICKS) * 1000);
  }
  get winner(): Winner | null {
    return this.d.winner;
  }
  private look(): void {
    this.me.sum = this.d.me.sum;
    this.foe.sum = this.d.foe.sum;
    // 친구와 할 때처럼 1초에 다섯 번쯤
    if (this.d.me.tick % (TICKS / 5) === 0) this.picture = pictureOf(this.d.foe);
  }
  beat(): Ev[] {
    this.wait--;
    const ev = (this.wait >= 0 ? enter : step)(this.d).me;
    this.look();
    return ev;
  }
}

/** 이만큼마다(박) 내 판을 적어 둔다 */
const SAVE = 30; // 임시값

export class VsFriend implements Match {
  private readonly link: RoomLink;
  board: Board = createBoard(seed(), true);
  round = '';
  picture = '';
  private since = 0;
  private stale = false;
  /** 끝나기 직전에 남아 있던 시간 (초) */
  private rest = 0;
  readonly me: Player = { name: tr('나', 'You'), color: MINT, sum: 0, note: '' };
  readonly foe: Player = { name: tr('친구', 'Friend'), color: CORAL, sum: 0, note: '' };

  constructor(link: RoomLink) {
    this.link = link;
    // 새로 고치거나 화면이 꺼지기 전에 마지막 모습을
    for (const name of ['pagehide', 'visibilitychange']) addEventListener(name, () => this.save());
  }
  private get table(): Table | null {
    return this.link.table;
  }
  private get rival(): Seat | null {
    return this.table?.seats.find((s) => s.id !== this.table!.me?.id) ?? null;
  }
  /** 방의 모습이 바뀌었다 */
  sync(): void {
    const { link, table: t, rival } = this;
    const { mine } = link;
    if (!t || !mine) return;
    this.me.name = link.name(mine.id);
    this.me.color = link.color(mine.id);
    if (rival) {
      this.foe.name = link.name(rival.id);
      this.foe.color = link.color(rival.id);
      this.foe.note = rival.here ? '' : tr('잠시 나갔어요', 'Away');
    }
    const id = `${link.code}.${t.started}.${t.round}`;
    if (t.phase !== 'gather' && id !== this.round) {
      this.round = id;
      // 하던 판이면 이어서. 적어 둔 것이 없으면 처음의 판에서, 합만 이어 간다
      const b = (this.board = kept(id) ?? createBoard(t.seed, true));
      b.sum = Math.max(b.sum, mine.sum ?? 0);
      b.sent = Math.max(b.sent, mine.leaves ?? 0);
      if (b.tick === 0) b.got = rival?.leaves ?? 0;
    }
    if (t.phase === 'result') finish(this.board);
    this.look();
  }
  private look(): void {
    const { table: t, rival } = this;
    if (!t) return; // 게임이 끝났다: 마지막 모습 그대로
    this.picture = rival?.board ?? '';
    // 끝난 뒤에는 심판이 적은 합을
    this.me.sum = t.phase === 'result' ? (this.link.mine?.sum ?? 0) : this.board.sum;
    this.foe.sum = rival?.sum ?? 0;
  }
  get limit(): number {
    return this.table?.limit ?? LIMIT;
  }
  private get times(): [number, number] {
    const t = this.table;
    return t && t.phase === 'play' ? [this.link.at(t.startAt), this.link.at(t.endAt)] : [Infinity, Infinity];
  }
  get open(): boolean {
    const now = performance.now();
    const [start, end] = this.times;
    return now >= start && now < end && !this.link.leaving;
  }
  get left(): number {
    const t = this.table;
    // 끝까지 당겨 끝났으면 그때 남은 시간
    if (t?.phase === 'result') return t.result?.how === 'pull' ? this.rest : 0;
    const [start, end] = this.times;
    return (this.rest = end === Infinity ? RULES.puzzle.seconds : Math.max(0, end - Math.max(start, performance.now())) / 1000);
  }
  get count(): Count {
    const [start] = this.times;
    return start === Infinity ? null : counted(start - performance.now());
  }
  get winner(): Winner | null {
    const t = this.table;
    if (t?.phase !== 'result' || !t.result) return null;
    const first = t.result.places.filter((p) => p.place === 1);
    return first.length > 1 ? 'even' : first[0]?.id === t.me?.id ? 'me' : 'foe';
  }
  get again(): { label: string; off: boolean } {
    return this.link.mine?.again ? { label: tr('친구를 기다리는 중', 'Waiting'), off: true } : { label: this.rival?.again ? tr('같이 한 판 더', 'Join rematch') : tr('한 판 더', 'Play again'), off: false };
  }
  rematch(): void {
    this.link.again();
  }

  beat(): Ev[] {
    const { board: b, table: t, rival } = this;
    if (t?.phase === 'play') {
      if (performance.now() >= this.times[1]) finish(b);
      else blow(b, rival?.leaves ?? 0);
    }
    const ev = tick(b);
    if (t?.phase === 'play') this.link.tell({ sum: b.sum, leaves: b.sent, board: pictureOf(b) });
    this.look();
    this.stale ||= !b.still || ev.length > 0;
    if (++this.since >= SAVE && this.stale) this.save();
    return ev;
  }
  private save(): void {
    if (!this.round) return;
    this.since = 0;
    this.stale = false;
    keep(this.round, this.board);
  }
}
