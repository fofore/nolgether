// 친구와 겨루기: 방(shared/room)의 시계와 내 바구니를 잇는다. 화면을 모른다: 전화·PC(board.ts)와 혼합현실(xr/)이 여기 있는 것을 보여 준다.
// 언제 시작하고 끝나는지는 서버가 정하고, 바구니는 저마다의 기기에서 굴러간다. 보내는 것은 언제나 이 판에서 지금까지의 점수.
import type { RoomLink, Seat, Table } from '../../../shared/room/index.ts';
import { DUEL, PHYSICS } from '../numbers.js';
import { Game } from '../sim/game.js';
import { moment, type Moment } from './clock.ts';
import { Diary, Replay } from './log.ts';
import { rank, type Row } from './rank.ts';

export type Link = Pick<RoomLink, 'table' | 'ended' | 'lost' | 'leaving' | 'name' | 'color' | 'at' | 'ready' | 'again' | 'leave' | 'done' | 'tell'>;

/**
 * wait 친구를 기다림, back 하던 바구니를 다시 굴림, count 3·2·1, play 놓는 중, settle 시간이 끝나 내려앉는 중,
 * out 바구니가 넘침, sent 내 점수를 보내고 기다림, result 결과
 */
export type Phase = 'wait' | 'back' | 'count' | 'play' | 'settle' | 'out' | 'sent' | 'result';

/** 적어 두는 것을 다시 굴릴 때 한 장면에 쓰는 시간 (ms) */
const SLICE = 22;
const IDLE: Moment = { count: null, begun: false, over: false, left: 0, last: false };

export interface DuelHost {
  /** 이 바구니로 새로 시작한다 */
  begin(game: Game): void;
  /** 단계가 바뀌었다 */
  turned(phase: Phase, was: Phase): void;
  now(): number;
  store: Pick<Storage, 'getItem' | 'setItem'> | null;
}

export class Duel {
  phase: Phase = 'wait';
  time: Moment = IDLE;
  /** 이 화면에서 놀 준비가 됐다: 동물이 다 빚어졌고, 안경이면 혼합현실로 할지 여기서 할지도 골랐다 */
  able = false;
  rows: Row[] = [];
  readonly link: Link;
  readonly code: string;

  private readonly host: DuelHost;
  private game: Game | null = null;
  private diary: Diary | null = null;
  private replay: Replay | null = null;
  private round = '';
  private asked = -1e9;
  private told = '';
  private counted = -1e9;
  /** 적어 둔 것이 사라졌을 때(다른 창에서 이어받음): 서버가 아는 점수는 줄어들지 않는다 */
  private floor = 0;
  /** 다른 창에서 이미 넘친 바구니: 다시 하지 못한다 */
  private shut = false;
  /** 마지막으로 내려앉거나 합쳐진 걸음, 그때의 수 */
  private calm = { tick: 0, landed: 0, score: 0 };

  constructor(link: Link, code: string, host: DuelHost) {
    this.link = link;
    this.code = code;
    this.host = host;
  }

  // ── 물어보는 것 ──────────────────────────────────────

  /** 지금 놓을 수 있다 */
  get open(): boolean {
    return this.phase === 'play';
  }
  /** 바구니가 굴러간다 */
  get going(): boolean {
    return this.phase === 'play' || this.phase === 'settle' || this.phase === 'out';
  }
  /** 한창 하는 중: 나가기는 한 번 더 눌러야 */
  get busy(): boolean {
    return this.phase !== 'wait' && this.phase !== 'result';
  }
  get seat(): Seat | null {
    const t = this.link.table;
    return t?.seats.find((s) => s.id === t.me?.id) ?? null;
  }
  get score(): number {
    return Math.max(this.floor, this.game?.score ?? 0);
  }
  /** 아직 하고 있는 다른 사람의 수 */
  get others(): number {
    const t = this.link.table;
    return t?.seats.filter((s) => s.ready && s.here && !s.out && s.id !== t.me?.id).length ?? 0;
  }

  // ── 한 장면마다 ──────────────────────────────────────

  /** 시계를 보고 다음으로 넘어간다. 바구니를 굴리기 전에 부른다 */
  tick(): void {
    const { link, host } = this;
    const t = link.table;
    const now = host.now();
    if (!t?.me || link.ended || link.leaving) return this.turn('wait');
    this.come(now);
    // 서버의 시계를 아직 모르면 잠깐 기다린다
    if (t.phase === 'gather' || !Number.isFinite(link.at(0))) {
      this.time = IDLE;
      return this.turn('wait');
    }
    this.time = moment(now, link.at(t.startAt), link.at(t.endAt));
    if (now - this.counted >= DUEL.rankEvery * 1000) this.count(t);
    const round = [this.code, t.started, t.round, t.me.id].join('.');
    // 아직 고르지 않은 안경은 기다린다
    if (!this.able) return this.turn('wait');
    if (round !== this.round) this.deal(t, round);
    if (this.replay) {
      if (!this.replay.run(SLICE)) return this.turn('back');
      this.start(this.replay.game);
      this.replay = null;
    }
    if (t.phase === 'result') {
      if (this.phase !== 'result') this.count(t);
      return this.turn('result');
    }
    this.step(now);
  }

  private step(now: number): void {
    const g = this.game!;
    const { time: m } = this;
    if (this.phase === 'sent') return;
    if (!m.begun) return this.turn('count');
    if (g.over || this.shut) {
      if (this.phase !== 'out') this.send();
      return this.turn('out');
    }
    if (!m.over) return this.turn('play');
    this.turn('settle');
    const t = this.link.table!;
    if (this.settled(g) || now - this.link.at(t.endAt) >= DUEL.settleFor * 1000) this.finish();
  }

  /** 떨어지던 것이 내려앉고, 이어지던 합치기도 끝났다 */
  private settled(g: Game): boolean {
    return g.pieces.every((p) => p.landed >= 0) && g.tick - this.calm.tick >= DUEL.quiet * PHYSICS.rate;
  }

  private finish(): void {
    this.send();
    this.turn('sent');
  }

  /** 바구니를 굴린 다음: 점수가 바뀌었으면 알리고 적는다 */
  after(): void {
    const { game: g, diary, calm } = this;
    if (!g || !diary || this.replay || !this.going) return;
    const landed = g.pieces.reduce((n, p) => n + (p.landed >= 0 ? 1 : 0), 0);
    if (landed !== calm.landed || g.score !== calm.score) this.calm = { tick: g.tick, landed, score: g.score };
    const now = `${g.score} ${g.over}`;
    if (now !== this.told) {
      this.told = now;
      diary.save(g.tick);
      this.link.tell(this.sum());
    } else diary.pass(g.tick);
  }

  /** 놓았다: tick번째 걸음에 x를 겨눠서 */
  dropped(tick: number, x: number): void {
    this.diary?.drop(tick, x);
  }

  /** 화면이 가려져 장면이 멈춘 동안에도 끝은 난다: 남은 것을 한꺼번에 굴려 마지막 점수를 보낸다 */
  nudge(): void {
    this.tick();
    if (this.phase !== 'settle') return;
    const g = this.game!;
    for (let i = 0; i < DUEL.settleFor * PHYSICS.rate && !g.over && !this.settled(g); i++) {
      g.step();
      this.after();
    }
    this.finish();
  }

  /** 화면이 가려지기 직전 */
  save(): void {
    if (this.game && !this.replay && this.going) this.diary?.save(this.game.tick);
  }

  // ── 안에서 ──────────────────────────────────────

  private turn(to: Phase): void {
    const was = this.phase;
    if (to === was) return;
    this.phase = to;
    this.host.turned(to, was);
  }

  /** 준비됐다고 알린다. 끊겨서 못 갔을 수 있으니 자리에 적힐 때까지 */
  private come(now: number): void {
    if (!this.able || this.seat?.ready || now - this.asked < 2000) return;
    this.asked = now;
    this.link.ready();
  }

  private deal(t: Table, round: string): void {
    this.round = round;
    this.told = '';
    this.phase = 'wait';
    const seat = this.seat!;
    this.diary = new Diary(round, t.seed, this.host.store);
    const { log } = this.diary;
    this.floor = seat.score ?? 0;
    this.shut = log.tick === 0 && seat.out === true;
    this.game = null;
    this.replay = log.tick > 0 ? new Replay(log) : null;
    if (!this.replay) this.start(new Game(t.seed));
  }

  private start(g: Game): void {
    this.game = g;
    this.calm = { tick: g.tick, landed: 0, score: g.score };
    this.host.begin(g);
  }

  private sum(): { score: number; big: number; out: boolean } {
    const seat = this.seat;
    return { score: this.score, big: Math.max(this.game?.biggest ?? 0, seat?.big ?? 0), out: this.game?.over === true || seat?.out === true };
  }
  private send(): void {
    this.told = `${this.game!.score} ${this.game!.over}`;
    this.save();
    this.link.done(this.sum());
  }

  private count(t: Table): void {
    this.counted = this.host.now();
    const mine = t.me!.id;
    const live = t.phase === 'play' && this.game !== null;
    this.rows = rank(
      t.seats
        .filter((s) => s.ready || (s.score ?? 0) > 0)
        .map((s) => ({ id: s.id, name: this.link.name(s.id), color: this.link.color(s.id), me: s.id === mine, score: s.id === mine && live ? this.score : (s.score ?? 0) })),
    );
  }
}
