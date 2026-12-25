// 친구와 둘이: 서버와 이야기하고, 화면에는 상대(Rival)로 보인다.
// 서버는 언제나 방 전체의 모습을 보낸다. 화면의 판이 그보다 한 수 뒤면 그 수를 굴려 보여 주고, 더 다르면 그대로 옮긴다.
// 판의 자리는 두 사람이 마주 앉은 모양이라, 둘째 사람(seat 1)은 반 바퀴 돌려 받는다: 내 돌이 언제나 내 앞이다.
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
    io?: (o: object) => Socket;
  }
}

interface Answer {
  ok: boolean;
  /** 답이 안 왔다 */
  silent?: boolean;
  error?: string;
  /** 놀게더의 다른 방 번호였다 */
  site?: boolean;
  /** 자리를 비운 동안 친구가 나갔다 */
  left?: boolean;
  state?: RoomState;
}

/** 서버가 보내는 방 (server/rooms.cjs의 view) */
export interface RoomState {
  code: string;
  url: string;
  seat: number;
  players: { name: string; away: number | null }[];
  game: number;
  again: boolean[];
  match: { first: number; turn: number; shots: number; winner: Match['winner']; stones: [number, number, 0 | 1][] } | null;
  last: (Shot & { n: number; by: number }) | null;
}

/** 친구가 겨누는 모습 */
export interface Line extends Shot {
  ready: boolean;
}

/** 방이 끝난 까닭 */
export type End = 'left' | 'missing' | 'replaced';
/** 그때 보여 줄 글 */
export const END: Record<End, readonly [title: string, line: string]> = {
  left: ['친구가 나갔어요', ''],
  missing: ['방이 사라졌어요', '새 방을 만들어 주세요'],
  replaced: ['다른 창에서 하고 있어요', ''],
};

const ANSWER_MS = 8000;
/** 겨누는 모습을 보내는 사이, 가만히 있어도 다시 보내는 사이, 이만큼 소식이 없으면 지우기 */
const AIM = { gap: 70, still: 900, gone: 2600 } as const;

let library: Promise<void> | null = null;
/** 서버와 이야기하는 도구는 서버가 내주는 것을 그대로 쓴다 (판이 언제나 맞는다). 컴퓨터와 둘 때는 받지 않는다 */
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
  room: RoomState | null = null;
  ended: End | null = null;
  /** 내 연결이 끊겨 다시 잇는 중 */
  lost = false;
  /** 친구가 자리를 비운 때 (performance.now) */
  awayAt: number | null = null;
  onChange: () => void = () => {};
  /** 혼합현실에서는 안경이 보이는지로 자리에 있는지를 안다 */
  session: XRSession | null = null;
  readonly line: Line = { stone: -1, dx: 0, dz: 0, power: 0, ready: false };

  private flow: Flow | null = null;
  private socket: Socket | null = null;
  private readonly token: string;
  /** 화면에 있는 판 */
  private game = '';
  /** 보냈지만 답을 못 받은 수 */
  private unsent: (Shot & { n: number }) | null = null;
  private heard: { at: number; n: number; line: Line } | null = null;
  private told = { at: 0, on: false, key: '' };

  constructor(token: string) {
    this.token = token;
    const tell = (): void => this.tell();
    document.addEventListener('visibilitychange', tell);
    addEventListener('pageshow', tell);
  }

  // ── 방 ──────────────────────────────────────

  /** 방에 있거나, 방이 끝난 것을 아직 보고 있다 */
  get active(): boolean {
    return this.room !== null || this.ended !== null;
  }
  get playing(): boolean {
    return this.room?.match != null;
  }
  get friend(): RoomState['players'][number] | null {
    const r = this.room;
    return (r && r.players[1 - r.seat]) || null;
  }
  get friendName(): string {
    return this.friend?.name || '친구';
  }

  create(name: string): Promise<Answer> {
    return this.enter('alk:create', { name });
  }
  join(code: string, name: string): Promise<Answer> {
    return this.enter('alk:join', { code, name });
  }
  /** 두던 방으로 돌아가기 */
  resume(code: string): Promise<Answer> {
    return this.enter('alk:resume', { code });
  }

  private async enter(event: string, msg: object): Promise<Answer> {
    this.ended = null;
    this.game = '';
    try {
      await load();
    } catch {
      return { ok: false, error: '서버에 연결하지 못했어요' };
    }
    this.open();
    const a = await this.request(event, { ...msg, token: this.token });
    if (a.ok && a.state) {
      this.take(a.state);
      this.tell();
    } else if (!this.room) this.close();
    return a;
  }

  leave(): void {
    const s = this.socket;
    if (this.room && s?.connected) s.emit('alk:leave');
    this.room = this.ended = null;
    this.close();
  }

  private open(): void {
    if (this.socket) return;
    const s = window.io!({ forceNew: true });
    this.socket = s;
    const on = (event: string, f: (msg: never) => void): void => s.on(event, (msg) => s === this.socket && f(msg));
    on('connect', () => void this.back());
    on('disconnect', (why: string) => {
      if (why === 'io server disconnect') s.connect();
      this.lost = this.room !== null;
      this.heard = null;
      this.onChange();
    });
    on('alk:state', (r: RoomState) => this.take(r));
    on('alk:aim', (a: Partial<Line> & { n: number }) => {
      this.heard = a.stone === undefined ? null : { at: performance.now(), n: a.n, line: a as Line };
    });
    on('alk:left', () => this.end('left'));
    on('alk:gone', () => this.end('missing'));
    on('alk:replaced', () => this.end('replaced'));
  }

  private close(): void {
    const s = this.socket;
    this.socket = null;
    this.lost = false;
    this.unsent = this.heard = this.awayAt = null;
    // 나간다는 말이 먼저 가게 조금 뒤에 끊는다
    if (s) setTimeout(() => s.disconnect(), 300);
  }

  end(why: End): void {
    this.room = null;
    this.ended = why;
    this.close();
    this.onChange();
  }

  /** 끊겼던 연결이 이어짐 */
  private async back(): Promise<void> {
    const code = this.room?.code;
    if (!code) return;
    const s = this.socket;
    const a = await this.request('alk:resume', { code, token: this.token });
    if (s !== this.socket || !this.room) return;
    if (a.ok && a.state) {
      this.lost = false;
      this.take(a.state);
      this.tell();
    } else if (!a.silent) this.end(a.left ? 'left' : 'missing');
    else this.redial();
  }

  private request(event: string, msg: object): Promise<Answer> {
    const s = this.socket;
    if (!s) return Promise.resolve({ ok: false, error: '연결이 끊겼어요' });
    return new Promise((done) => s.timeout(ANSWER_MS).emit(event, msg, (err, res) => done(err ? { ok: false, silent: true, error: '서버 응답이 없어요' } : res)));
  }

  /** 답이 없는 연결은 끊고 새로 잇는다: 전화가 잠들었다 깨면 끊긴 줄 모를 때가 있다 */
  private redial(): void {
    this.socket?.disconnect();
    this.socket?.connect();
  }

  /** 내가 자리에 있는지 서버에 */
  tell(): void {
    const s = this.socket;
    if (!this.room || !s?.connected || this.lost) return;
    const on = this.session ? this.session.visibilityState !== 'hidden' : !document.hidden;
    s.timeout(4000).emit('alk:here', { on }, (err) => {
      if (err && on && s === this.socket) this.redial();
    });
  }

  // ── 판 맞추기 ──────────────────────────────────────

  /** 보여 줄 판을 넘겨받는다. 판을 치우면 null */
  show(f: Flow | null): void {
    this.flow = f;
    this.game = '';
    if (!f) return;
    if (this.room) this.sync(this.room);
    else f.wait();
  }

  private take(r: RoomState): void {
    this.room = r;
    const away = this.friend?.away ?? null;
    if (away !== null) {
      this.awayAt = performance.now() - away;
      this.heard = null;
    } else this.awayAt = null;
    this.sync(r);
    this.onChange();
  }

  private sync(r: RoomState): void {
    const f = this.flow;
    if (!f) return;
    f.me = r.seat;
    const game = `${r.code}/${r.game}`;
    if (!r.match || game !== this.game) {
      this.game = game;
      this.unsent = null;
      if (r.match) f.adopt(this.official(r));
      else f.wait();
      return;
    }
    const behind = r.match.shots - f.match.shots;
    if (this.unsent) {
      if (r.match.shots > this.unsent.n) this.unsent = null;
      else if (r.match.shots === this.unsent.n) return this.send();
    }
    if (f.phase === 'roll' ? behind >= 0 && behind <= 2 : behind === 0) return;
    // 친구가 친 수는 think가 돌려준다
    if (behind === 1 && r.last?.by !== f.me && (f.phase === 'think' || f.phase === 'show')) return;
    f.adopt(this.official(r));
  }

  /** 서버의 판을 내 쪽에서 본 모습으로 */
  private official(r: RoomState): Match {
    const m = r.match!;
    const k = r.seat ? -1 : 1;
    const base = createMatch(CLASSIC, m.first);
    return { ...base, turn: m.turn, shots: m.shots, winner: m.winner, stones: base.stones.map((s, i) => ({ ...s, x: m.stones[i]![0] * k, z: m.stones[i]![1] * k, on: m.stones[i]![2] === 1 })) };
  }

  /** 다시 하자고 한다 */
  rematch(): void {
    this.socket?.emit('alk:again');
  }

  // ── 상대 노릇 (Rival) ──────────────────────────────────────

  shown = false;

  ask(): void {
    this.line.stone = -1;
  }
  drop(): void {
    this.line.stone = -1;
  }

  /** 친구가 겨누는 모습을 부드럽게 따라 그리다가, 친 수가 오면 돌려준다 */
  think(dt: number): Shot | null {
    const { room: r, flow: f, line } = this;
    if (!r?.match || !f) return null;
    const { last } = r;
    if (last && last.by !== f.me && r.match.shots === f.match.shots + 1) {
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
    const r = this.room;
    if (!r?.match) return null;
    const behind = r.match.shots - mine.shots;
    if (behind < 0) return null; // 서버가 아직 답하지 않았다
    return behind === 1 ? mine : this.official(r); // 친구가 벌써 또 쳤으면 그 수도 굴려 보여 준다
  }

  /** 내가 겨누는 모습. 멈췄으면 null */
  aim(a: Line | null): void {
    const { socket: s, flow: f, told } = this;
    if (!s?.connected || this.lost || !this.playing || !f) return;
    const n = f.match.shots;
    if (!a) {
      if (told.on) s.emit('alk:aim', { n });
      told.on = false;
      return;
    }
    const t = performance.now();
    const key = [a.stone, Math.round(a.dx * 300), Math.round(a.dz * 300), Math.round(a.power * 150), a.ready].join();
    if (told.on && t - told.at < (key === told.key ? AIM.still : AIM.gap)) return;
    this.told = { at: t, on: true, key };
    const { stone, dx, dz, power } = this.turn(a);
    s.emit('alk:aim', { n, stone, dx, dz, power, ready: a.ready });
  }

  private send(): void {
    const u = this.unsent;
    if (!u || this.lost || !this.socket?.connected) return; // 다시 이어지면 보낸다
    void this.request('alk:shot', u).then((a) => {
      if (this.unsent !== u || a.ok) return;
      if (a.silent) return this.redial();
      this.unsent = null;
      if (this.playing) this.flow!.adopt(this.official(this.room!));
    });
  }

  /** 서버의 방향 ↔ 내 쪽에서 본 방향 */
  private turn(s: Shot): Shot {
    const k = this.room?.seat ? -1 : 1;
    return { stone: s.stone, dx: s.dx * k, dz: s.dz * k, power: s.power };
  }
}
