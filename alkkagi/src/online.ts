// 친구와: 서버와 이야기하고, 화면에는 상대(Rival)로 보인다. 나 말고 치는 사람은 같은 편이든 상대 편이든 모두 여기서 온다.
// 방과 사람은 놀게더의 대기실이 맡는다: 방장이 알까기를 시작하면 대기실이 이 화면을 열고, 끝나면 대기실로 돌아간다.
// 서버는 언제나 판 전체의 모습을 보낸다. 화면의 판이 그보다 한 수 뒤면 그 수를 굴려 보여 주고, 더 다르면 그대로 옮긴다.
// 판의 자리는 두 편이 마주 앉은 모양이라, 흰 돌 편(side 1)은 반 바퀴 돌려 받는다: 우리 돌이 언제나 내 앞이다.
// 자리가 없는 사람이 이 주소로 오면 구경한다 (table.me가 없다). 검은 돌 쪽에서 본다.
import { ROOMS, tr } from '../../shared/lang.js';
import type { Flow, Rival } from './flow.ts';
import { CLASSIC, createMatch, type Match, type Shot } from './sim/index.js';

interface Socket {
  readonly connected: boolean;
  on(event: string, f: (msg: never) => void): void;
  emit(event: string, msg?: object): void;
  timeout(ms: number): { emit(event: string, msg: object, ack: (err: unknown, res: Answer) => void): void };
  connect(): void;
  disconnect(): void;
}
declare global {
  interface Window {
    io?: (url: string | undefined, o: object) => Socket;
  }
}

interface Answer {
  ok: boolean;
  /** 답이 안 왔다 */
  silent?: boolean;
}

type Side = 0 | 1;
export interface Seat {
  id: string;
  side: Side;
  /** 한 판 더 하자고 했다 */
  again: boolean;
  /** 판에 한 번이라도 왔다 */
  came: boolean;
  /** 자리를 비운 지 몇 ms인지. 있으면 null */
  away: number | null;
}
/** 심판이 보내는 판 (games/alkkagi.js의 view) */
interface Table {
  key: 'alkkagi';
  /** 치는 순서대로. 짝수째는 검은 돌, 홀수째는 흰 돌로 시작한다 */
  seats: Seat[];
  /** 2:2로 시작했다 (나간 사람이 있어도 그대로) */
  team: boolean;
  /** 지금 칠 사람 */
  up: string;
  /** 대기실에서 언제 시작한 게임의 몇째 판인지 */
  started: number;
  round: number;
  match: { first: number; turn: number; shots: number; winner: Match['winner']; stones: [number, number, 0 | 1][] };
  last: (Shot & { n: number; id: string }) | null;
  /** 내 자리. 구경하는 사람은 없다 */
  me?: { id: string; side: Side };
}
/** 놀게더의 방 (server.js의 viewFor)에서 여기서 쓰는 것. 대기실이면 game이 없고, 다른 게임이면 key가 다르다 */
export interface SiteState {
  roster: Record<string, { name: string }>;
  game: Table | null;
}

/** 친구가 겨누는 모습 */
export interface Line extends Shot {
  ready: boolean;
}

/** 판이 끝난 까닭: 방장이 끝냈거나 한쪽이 비었거나 내가 나감, 방이 없어졌거나 내 자리가 없음, 다른 창이 이어받음 */
export type End = 'over' | 'missing' | 'replaced';
/** 그때 보여 줄 글 */
export const END: Record<End, string> = {
  over: tr('게임이 끝났어요', 'The game has ended'),
  missing: tr('방이 사라졌어요', 'This room is gone'),
  replaced: tr('다른 창에서 하고 있어요', 'Open in another window'),
};

const ANSWER_MS = 8000;
/** 겨누는 모습을 보내는 사이, 가만히 있어도 다시 보내는 사이, 이만큼 소식이 없으면 지우기 */
const AIM = { gap: 70, still: 900, gone: 2600 } as const;
/** 누가 나갔다는 말을 보여 주는 시간 */
const NEWS_MS = 4000;

let library: Promise<void> | null = null;
/** 방 서버와 이야기하는 도구는 사이트에 있는 것을 쓴다 (서버의 것과 판이 같다). 컴퓨터와 둘 때는 받지 않는다 */
function load(): Promise<void> {
  return (library ??= new Promise<void>((done, fail) => {
    const s = document.createElement('script');
    s.src = '/socket.io/socket.io.min.js';
    s.onload = () => done();
    s.onerror = () => {
      library = null;
      s.remove();
      fail(new Error('socket.io'));
    };
    document.head.append(s);
  }));
}

export class Online implements Rival {
  /** 지금 두는 판. 아직 못 받았으면 null */
  table: Table | null = null;
  ended: End | null = null;
  /** 내 연결이 끊겨 다시 잇는 중 */
  lost = false;
  /** 나가기를 눌렀다 */
  leaving = false;
  /** 기다리는 사람: 자리를 비웠다. 칠 사람이 먼저 */
  absent: Seat | null = null;
  /** 그 사람이 자리를 비운 때 (performance.now) */
  awayAt: number | null = null;
  /** 2:2에서 방금 나간 사람 */
  gone = '';
  readonly code: string;
  onChange: () => void = () => {};
  /** 혼합현실에서는 안경이 보이는지로 자리에 있는지를 안다 */
  session: XRSession | null = null;
  readonly line: Line = { stone: -1, dx: 0, dz: 0, power: 0, ready: false };

  private flow: Flow | null = null;
  private names: SiteState['roster'] = {};
  private socket: Socket | null = null;
  private readonly token: string;
  /** 화면에 있는 판 */
  private game = '';
  /** 보냈지만 답을 못 받은 수 */
  private unsent: (Shot & { n: number }) | null = null;
  private heard: { at: number; n: number; line: Line } | null = null;
  private told = { at: 0, on: false, key: '' };

  constructor(token: string, code: string) {
    this.token = token;
    this.code = code;
    const tell = (): void => this.tell();
    document.addEventListener('visibilitychange', tell);
    addEventListener('pageshow', tell);
  }

  // ── 방 ──────────────────────────────────────

  get team(): boolean {
    return this.table?.team === true;
  }
  get watching(): boolean {
    return !!this.table && !this.table.me;
  }
  name(id: string): string {
    return this.names[id]?.name || tr('친구', 'Friend');
  }
  /** 그쪽에 앉은 사람들의 이름 */
  side(side: number): string[] {
    return this.table?.seats.filter((s) => s.side === side).map((s) => this.name(s.id)) ?? [];
  }
  /** 화면의 판(m)에서 칠 사람. 서버의 판은 화면보다 한 수 앞일 때가 있다 */
  who(m: Match): string {
    const t = this.table;
    return !t ? '' : t.last?.n === m.shots ? t.last.id : t.up;
  }
  /** 기다리는 사람을 빼고도 할 수 있다: 그 편에 다른 사람이 있다 */
  get spare(): boolean {
    const a = this.absent;
    return !!a && this.table!.seats.some((s) => s.side === a.side && s !== a);
  }
  /** 한 판 더 하자고 했는지: 나, 다른 사람들 */
  get again(): { me: boolean; others: Seat[] } {
    const t = this.table;
    const yes = t?.seats.filter((s) => s.again) ?? [];
    return { me: yes.some((s) => s.id === t!.me?.id), others: yes.filter((s) => s.id !== t!.me?.id) };
  }

  /** 방에 잇는다. 그 뒤로는 끊겨도 스스로 다시 잇는다 */
  async enter(): Promise<void> {
    try {
      await load();
    } catch {
      this.lost = true;
      this.onChange();
      setTimeout(() => void this.enter(), 2000);
      return;
    }
    const s = window.io!(ROOMS, { forceNew: true });
    this.socket = s;
    const on = (event: string, f: (msg: never) => void): void => s.on(event, (msg) => s === this.socket && f(msg));
    on('connect', () => void this.back());
    on('disconnect', (why: string) => {
      if (why === 'io server disconnect') s.connect();
      this.lost = true;
      this.heard = null;
      this.onChange();
    });
    on('state', (r: SiteState) => this.take(r));
    on('game:signal', (a: Partial<Line> & { n: number }) => {
      this.heard = a.stone === undefined ? null : { at: performance.now(), n: a.n, line: a as Line };
    });
    on('kicked', () => this.end('missing'));
    on('replaced', () => this.end('replaced'));
  }

  /** 나가기: 우리 편이 남아 있으면 이어서 하고, 비면 모두 대기실로 간다. 끊겨 있으면 이어진 뒤에 말한다 */
  leave(): void {
    if (this.ended) return;
    this.leaving = true;
    if (this.watching) return this.end('over');
    if (this.lost || !this.socket?.connected) return;
    void this.request('game:action', { type: 'quit' }).then((a) => {
      if (a.silent) this.redial();
    });
  }

  /** 오래 안 오는 사람을 빼고 한다 */
  skip(): void {
    if (this.absent) this.socket?.emit('game:action', { type: 'skip', id: this.absent.id });
  }

  private end(why: End): void {
    this.table = this.unsent = this.heard = this.awayAt = this.absent = null;
    this.gone = '';
    this.game = '';
    this.ended = why;
    // 게임만 끝났으면 아직 방에 있다: 안경을 쓴 채로 새 판이 시작되면 그대로 이어 한다
    if (why !== 'over') {
      this.socket?.disconnect();
      this.socket = null;
    }
    this.onChange();
  }

  /** 연결이 이어질 때마다 내 자리로 */
  private async back(): Promise<void> {
    const s = this.socket;
    const a = await this.request('room:resume', { code: this.code, token: this.token });
    if (s !== this.socket) return;
    if (a.silent) return this.redial();
    if (!a.ok) return this.end('missing');
    this.lost = false;
    if (this.leaving) this.leave();
    this.tell();
    if (this.table) this.sync(this.table); // 끊긴 사이에 친 수를 보낸다
    this.onChange();
  }

  private request(event: string, msg: object): Promise<Answer> {
    const s = this.socket;
    if (!s) return Promise.resolve({ ok: false, silent: true });
    return new Promise((done) => s.timeout(ANSWER_MS).emit(event, msg, (err, res) => done(err ? { ok: false, silent: true } : res)));
  }

  /** 답이 없는 연결은 끊고 새로 잇는다: 전화가 잠들었다 깨면 끊긴 줄 모를 때가 있다 */
  private redial(): void {
    this.socket?.disconnect();
    this.socket?.connect();
  }

  /** 내가 자리에 있는지 서버에 */
  tell(): void {
    const s = this.socket;
    if (!this.table?.me || !s?.connected || this.lost) return;
    const on = this.session ? this.session.visibilityState !== 'hidden' : !document.hidden;
    s.timeout(4000).emit('game:action', { type: 'here', on }, (err) => {
      if (err && on && s === this.socket) this.redial();
    });
  }

  // ── 판 맞추기 ──────────────────────────────────────

  /** 보여 줄 판을 넘겨받는다 */
  show(f: Flow): void {
    this.flow = f;
    this.game = '';
    if (this.table) this.sync(this.table);
  }

  private take(r: SiteState): void {
    const t = r.game?.key === 'alkkagi' ? r.game : null;
    // 나가기를 눌렀고 자리가 빠졌다: 남은 사람들은 이어서 한다
    if (!t || (this.leaving && !t.me)) {
      if (this.ended !== 'over') this.end('over');
      return;
    }
    const was = this.table;
    this.table = t;
    this.ended = null;
    this.names = r.roster;
    if (was?.started === t.started) this.missed(was, t);
    const out = t.seats.filter((s) => s.away !== null && s.id !== t.me?.id);
    this.absent = out.find((s) => s.id === t.up) ?? out[0] ?? null;
    this.awayAt = this.absent ? performance.now() - this.absent.away! : null;
    if (this.absent?.id === t.up || (was && was.up !== t.up)) this.heard = null;
    this.sync(t);
    if (!was) this.tell();
    this.onChange();
  }

  /** 자리가 빠진 사람이 있으면 잠깐 알려 준다 */
  private missed(was: Table, t: Table): void {
    const id = was.seats.find((s) => s.id !== was.me?.id && !t.seats.some((x) => x.id === s.id))?.id;
    if (!id) return;
    const name = (this.gone = this.name(id));
    setTimeout(() => {
      if (this.gone !== name) return;
      this.gone = '';
      this.onChange();
    }, NEWS_MS);
  }

  private sync(t: Table): void {
    const f = this.flow;
    if (!f) return;
    f.me = t.me ? t.me.side : -1;
    // 자리를 잃으면 구경하는 모습으로 새로 놓는다
    const game = [t.started, t.round, f.me].join();
    if (game !== this.game) {
      this.game = game;
      this.unsent = null;
      f.adopt(this.official(t));
      return;
    }
    const behind = t.match.shots - f.match.shots;
    if (this.unsent) {
      if (t.match.shots > this.unsent.n) this.unsent = null;
      else if (t.match.shots === this.unsent.n) return this.send();
    }
    if (f.phase === 'roll' && behind >= 0 && behind <= 2) return;
    // 같은 판이면 둔다. 다만 같은 편이 나가서 칠 사람이 바뀌었으면 새로
    if (behind === 0 && (f.phase === 'aim') === f.up(f.match)) return;
    // 남이 친 수는 think가 돌려준다
    if (behind === 1 && t.last?.id !== t.me?.id && (f.phase === 'think' || f.phase === 'show')) return;
    f.adopt(this.official(t));
  }

  /** 서버의 판을 내 쪽에서 본 모습으로 */
  private official(t: Table): Match {
    const m = t.match;
    const k = t.me?.side ? -1 : 1;
    const base = createMatch(CLASSIC, m.first);
    return { ...base, turn: m.turn, shots: m.shots, winner: m.winner, stones: base.stones.map((s, i) => ({ ...s, x: m.stones[i]![0] * k, z: m.stones[i]![1] * k, on: m.stones[i]![2] === 1 })) };
  }

  /** 다시 하자고 한다 */
  rematch(): void {
    this.socket?.emit('game:action', { type: 'again' });
  }

  // ── 상대 노릇 (Rival) ──────────────────────────────────────

  shown = false;

  mine(m: Match): boolean {
    return this.who(m) === this.table?.me?.id;
  }
  ask(): void {
    this.line.stone = -1;
  }
  drop(): void {
    this.line.stone = -1;
  }

  /** 친구가 겨누는 모습을 부드럽게 따라 그리다가, 친 수가 오면 돌려준다 */
  think(dt: number): Shot | null {
    const { table: t, flow: f, line } = this;
    if (!t || !f) return null;
    const { last } = t;
    if (last && last.id !== t.me?.id && t.match.shots === f.match.shots + 1) {
      this.shown = line.stone === last.stone && line.ready;
      this.heard = null;
      line.stone = -1;
      return this.turn(last);
    }
    const h = this.heard;
    if (!h || h.n !== f.match.shots || performance.now() - h.at > AIM.gone) {
      line.stone = -1;
      return null;
    }
    const to = this.turn(h.line);
    if (line.stone !== to.stone) Object.assign(line, to, { power: 0 });
    const k = 1 - Math.exp(-dt * 16);
    const [x, z] = [line.dx + (to.dx - line.dx) * k, line.dz + (to.dz - line.dz) * k];
    const len = Math.hypot(x, z);
    [line.dx, line.dz] = len > 0.05 ? [x / len, z / len] : [to.dx, to.dz];
    line.power += (to.power - line.power) * k;
    line.ready = h.line.ready;
    return null;
  }

  played(m: Match, s: Shot): void {
    this.told.on = false;
    this.unsent = { ...this.turn(s), n: m.shots };
    this.send();
  }

  judge(mine: Match): Match | null {
    const t = this.table;
    if (!t) return null;
    const behind = t.match.shots - mine.shots;
    if (behind < 0) return null; // 서버가 아직 답하지 않았다
    return behind === 1 ? mine : this.official(t); // 친구가 벌써 또 쳤으면 그 수도 굴려 보여 준다
  }

  /** 내가 겨누는 모습. 멈췄으면 null */
  aim(a: Line | null): void {
    const { socket: s, flow: f, told } = this;
    if (!s?.connected || this.lost || !this.table || !f) return;
    const n = f.match.shots;
    if (!a) {
      if (told.on) s.emit('game:signal', { n });
      told.on = false;
      return;
    }
    const t = performance.now();
    const key = [a.stone, Math.round(a.dx * 300), Math.round(a.dz * 300), Math.round(a.power * 150), a.ready].join();
    if (told.on && t - told.at < (key === told.key ? AIM.still : AIM.gap)) return;
    this.told = { at: t, on: true, key };
    const { stone, dx, dz, power } = this.turn(a);
    s.emit('game:signal', { n, stone, dx, dz, power, ready: a.ready });
  }

  private send(): void {
    const u = this.unsent;
    if (!u || this.lost || !this.socket?.connected) return; // 다시 이어지면 보낸다
    void this.request('game:action', { type: 'shot', ...u }).then((a) => {
      if (this.unsent !== u || a.ok) return;
      if (a.silent) return this.redial();
      this.unsent = null;
      if (this.table) this.flow!.adopt(this.official(this.table));
    });
  }

  /** 서버의 방향 ↔ 내 쪽에서 본 방향 */
  private turn(s: Shot): Shot {
    const k = this.table?.me?.side ? -1 : 1;
    return { stone: s.stone, dx: s.dx * k, dz: s.dz * k, power: s.power };
  }
}
