// 방에서 겨루는 동안 서버와 이야기하는 쪽. 끊겼다 돌아오고 새로 잇는 법은 알까기(alkkagi/src/online.ts)에서 가져왔다.
// 서버는 언제나 판 전체의 모습(Table)을 보내고, 그 사이의 점수는 signal로 온다. 둘 다 table에 넣어 두므로 화면은 table만 보면 된다.
import { ROOMS, tr } from '../lang.js';

interface Socket {
  readonly connected: boolean;
  on(event: string, f: (msg: never) => void): void;
  emit(event: string, msg?: object): void;
  /** 지금 못 보내면 버린다 */
  readonly volatile: { emit(event: string, msg: object): void };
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
  /** clock의 답: 서버의 시각 */
  now?: number;
}

export type Key = 'nap' | 'puzzle' | 'balloon';
export interface Seat {
  id: string;
  /** 놀 준비가 됐다 */
  ready: boolean;
  /** 지금 화면을 보고 있다 */
  here: boolean;
  /** 한 판 더 하자고 했다 */
  again: boolean;
  /** 동물 쌓기: 점수, 가장 큰 동물의 번호, 바구니가 넘쳤다 */
  score?: number;
  big?: number;
  out?: boolean;
  /** 동물 퍼즐 깨기: 이 판에서 지금까지 당긴 힘의 합, 보낸 낙엽의 합, 지금 판의 모습 */
  sum?: number;
  leaves?: number;
  board?: string;
  /** 풍선 배구: 어느 편인지 */
  side?: 0 | 1;
}
/** 심판이 보내는 판 (games/versus.js의 view) */
export interface Table {
  key: Key;
  phase: 'gather' | 'play' | 'result';
  /** 대기실에서 시작한 때 (게임 하나를 가리키는 번호) */
  started: number;
  /** 몇째 판 (1부터) */
  round: number;
  /** 이 판의 씨앗. 모두 같다 */
  seed: number;
  /** 서버의 시각(ms). at()으로 바꿔 쓴다. gather면 0 */
  startAt: number;
  endAt: number;
  seats: Seat[];
  me?: { id: string };
  /** 비기면 둘 다 place 1 */
  result: null | { places: { id: string; place: number }[]; how: 'time' | 'pull' | 'score' };
  /** 동물 퍼즐 깨기: 끝까지 당기는 힘 (RULES.puzzle.limit) */
  limit?: number;
  /** 풍선 배구: 규칙(balloon/src/sim)의 판 그대로와, 이 판에서 지금까지 받아들인 일의 수 */
  match?: object | null;
  n?: number;
}
/** 심판이 그대로 전해 준 다른 사람의 소식 */
export type News = { from: string; round: number } & Record<string, unknown>;
/** 놀게더의 방 (server.js의 viewFor)에서 여기서 쓰는 것 */
interface SiteState {
  now: number;
  roster: Record<string, { name: string; color: string }>;
  game: Table | null;
}

/** 방에서 빠진 까닭: 게임이 끝났거나 내가 나감, 방이 없어졌거나 내 자리가 없음, 다른 창이 이어받음 */
export type End = 'over' | 'missing' | 'replaced';

const ANSWER_MS = 8000;
/** 놓치면 안 되는 소식(send)의 답은 이만큼만 기다리고 새로 잇는다: 상대의 놀이가 멈춰 있다 */
const SEND_MS = 4000; // 임시값
/** 합을 보내는 사이(tell): 동물 쌓기는 1초에 4번, 동물 퍼즐 깨기는 5번까지. 풍선 배구는 tell을 안 쓴다 */
const GAP: Record<Key, number> = { nap: 250, puzzle: 200, balloon: 200 };
/** 시계 맞추기: 이어지면 잇달아 몇 번, 그 뒤로는 가끔 */
const CLOCK = { first: 6, gap: 160, later: 5000 } as const;

// ?p=2 처럼 붙이면 같은 브라우저에서 다른 사람으로 해 볼 수 있다 (놀게더와 같다)
const p = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('p');
function token(): string {
  try {
    return localStorage.getItem(`nolgether.token${p ? `.${p}` : ''}`) ?? '';
  } catch {
    return ''; // 저장이 막힌 브라우저
  }
}

/** 주소가 /<게임>/r/1234 이면 '1234' */
export function roomCode(): string | null {
  return /\/r\/(\d{4})\/?$/.exec(location.pathname)?.[1] ?? null;
}

let library: Promise<void> | null = null;
/** 방 서버와 이야기하는 도구는 사이트에 있는 것을 쓴다 (서버의 것과 판이 같다). 혼자 할 때는 받지 않는다 */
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

export class RoomLink {
  readonly key: Key;
  readonly code: string;
  /** 지금 판. 아직 못 받았거나 끝났으면 null */
  table: Table | null = null;
  ended: End | null = null;
  /** 내 연결이 끊겨 다시 잇는 중 */
  lost = false;
  /** 나가기를 눌렀다 */
  leaving = false;
  onChange: () => void = () => {};
  onSignal: (from: string, seat: Seat) => void = () => {};
  /** 넣어 두면 signal을 자리에 넣지 않고 온 그대로 넘긴다 (합이 아니라 일 하나하나를 주고받는 놀이) */
  onNews: ((m: News) => void) | null = null;
  /** 끊겼다가 다시 이어졌다: 답을 못 받은 것을 다시 보낼 때 */
  onBack: () => void = () => {};
  /** 바뀔 때 함께 불러 주는 것 (RoomPages) */
  readonly also = new Set<() => void>();

  private names: SiteState['roster'] = {};
  private socket: Socket | null = null;
  private seen: XRSession | null = null;
  /** 아직 서버에 전해지지 않은 말 */
  private want = { ready: false, again: '' };
  private final: { game: string; m: object } | null = null;
  private asking = new Set<string>();
  /** 이 판에서 마지막으로 보낸(보낼) 합 */
  private told: { game: string; text: string; m: object; sent: boolean } | null = null;
  private toldAt = -Infinity;
  private later = 0;
  /** 서버의 시각 - performance.now(). best = 이 값을 얻은 때 묻고 답하는 데 걸린 시간 */
  private offset = NaN;
  private best = Infinity;
  private ticking = 0;
  /** 하던 판이 갑자기 끝났다 */
  private cut = false;

  constructor(o: { key: Key; code: string }) {
    this.key = o.key;
    this.code = o.code;
    const back = (): void => {
      if (!document.hidden) this.measure();
      this.report();
    };
    document.addEventListener('visibilitychange', back);
    addEventListener('pageshow', back);
  }

  // ── 방 ──────────────────────────────────────

  name(id: string): string {
    return this.names[id]?.name || tr('친구', 'Friend');
  }
  color(id: string): string {
    return this.names[id]?.color || '#a9b2b0';
  }
  /** 내 자리 */
  get mine(): Seat | null {
    const t = this.table;
    return t?.seats.find((s) => s.id === t.me?.id) ?? null;
  }
  /** 서버의 시각을 화면의 시계(performance.now)로. 더 좋은 표본이 오면 조금 고쳐지니 쓸 때마다 묻는다 */
  at(serverMs: number): number {
    return Number.isNaN(this.offset) ? Infinity : serverMs - this.offset;
  }
  /** 서버까지 갔다 오는 데 걸리는 시간(ms). 아직 모르면 null */
  get ping(): number | null {
    return this.best === Infinity ? null : this.best;
  }

  /** 혼합현실에서는 안경이 보이는지로 자리에 있는지를 안다. 들어가면 넣고 나오면 null */
  get session(): XRSession | null {
    return this.seen;
  }
  set session(s: XRSession | null) {
    if (s === this.seen) return;
    this.seen?.removeEventListener('visibilitychange', this.report);
    this.seen = s;
    s?.addEventListener('visibilitychange', this.report);
    this.report();
    this.changed();
  }

  /** 방에 잇는다. 그 뒤로는 끊겨도 스스로 다시 잇는다. 판은 onChange로 온다 */
  async enter(): Promise<void> {
    try {
      await load();
    } catch {
      this.lost = true;
      this.changed();
      setTimeout(() => void this.enter(), 2000);
      return;
    }
    const s = window.io!(ROOMS, { forceNew: true, reconnectionDelay: 400, reconnectionDelayMax: 3000 });
    this.socket = s;
    const on = (event: string, f: (msg: never) => void): void => s.on(event, (msg) => s === this.socket && f(msg));
    on('connect', () => void this.back());
    on('disconnect', (why: string) => {
      if (why === 'io server disconnect') s.connect();
      this.lost = true;
      this.changed();
    });
    on('state', (r: SiteState) => this.take(r));
    on('game:signal', (m: Partial<Seat> & News) => (this.onNews ? this.onNews(m) : this.hear(m)));
    on('kicked', () => this.end('missing'));
    on('replaced', () => this.end('replaced'));
  }

  /** 놀 준비가 됐다. 이어지기 전에 불러도 된다 */
  ready(): void {
    this.want.ready = true;
    this.push();
  }
  /** 한 판 더 하자고 한다 */
  again(): void {
    if (this.table?.phase !== 'result') return;
    this.want.again = this.game;
    this.push();
  }
  /** 나가기: 자리가 빠지면 ended가 'over'가 된다. 끊겨 있으면 이어진 뒤에 말한다 */
  leave(): void {
    if (this.ended) return;
    this.leaving = true;
    this.push();
    this.changed();
  }
  /** 까닭 한 줄을 남기고 대기실로. 다른 창이 이어받았으면 그 창을 건드리지 않게 시작 화면으로 */
  toLobby(): void {
    this.onChange = () => {};
    this.also.clear();
    if (this.cut) {
      try {
        sessionStorage.setItem('nolgether.note', tr('게임이 끝나서 대기실로 왔어요', 'The game ended. Back in the lobby')); // public/app.js가 읽고 지운다
      } catch {
        // 저장이 막힌 브라우저
      }
    }
    location.replace((this.ended === 'replaced' ? `/${this.key}/` : `/r/${this.code}`) + location.search);
  }

  private changed(): void {
    for (const f of this.also) f();
    this.onChange();
  }

  private end(why: End): void {
    this.cut = why === 'over' && !this.leaving && this.table !== null && this.table.phase !== 'result';
    this.table = this.final = this.told = null;
    this.want = { ready: false, again: '' };
    this.ended = why;
    // 게임만 끝났으면 아직 방에 있다: 안경을 쓴 채로 새 판이 시작되면 그대로 이어 한다
    if (why !== 'over') {
      clearInterval(this.ticking);
      this.socket?.disconnect();
      this.socket = null;
    }
    this.changed();
  }

  /** 연결이 이어질 때마다 내 자리로 */
  private async back(): Promise<void> {
    const s = this.socket;
    const a = await this.request('room:resume', { code: this.code, token: token() });
    if (s !== this.socket) return;
    if (a.silent) return this.redial();
    if (!a.ok) return this.end('missing');
    this.lost = false;
    this.asking.clear();
    if (this.told) this.told.sent = false; // 끊긴 사이의 것까지 다시
    this.report();
    this.push();
    this.flush();
    this.measure();
    this.onBack();
    this.changed();
  }

  private request(event: string, msg: object, ms = ANSWER_MS): Promise<Answer> {
    const s = this.socket;
    if (!s) return Promise.resolve({ ok: false, silent: true });
    return new Promise((done) => s.timeout(ms).emit(event, msg, (err, res) => done(err ? { ok: false, silent: true } : res)));
  }

  /** 답이 없는 연결은 끊고 새로 잇는다: 전화가 잠들었다 깨면 끊긴 줄 모를 때가 있다 */
  private redial(): void {
    this.socket?.disconnect();
    this.socket?.connect();
  }

  /** 내가 자리에 있는지 서버에 */
  private report = (): void => {
    const s = this.socket;
    if (!this.table?.me || !s?.connected || this.lost) return;
    const on = this.seen ? this.seen.visibilityState !== 'hidden' : !document.hidden;
    s.timeout(4000).emit('game:action', { type: 'here', on }, (err) => {
      if (err && on && s === this.socket) this.redial();
    });
  };

  /** 전할 말 가운데 아직 안 된 것을 보낸다. 답이 없으면 다시 이은 뒤에 또 */
  private push(): void {
    const { table: t, mine } = this;
    if (!t || !mine || this.lost || !this.socket?.connected) return;
    if (this.leaving) return this.ask('quit', {});
    if (this.want.ready && !mine.ready) this.ask('ready', {});
    if (this.want.again === this.game && t.phase === 'result' && !mine.again) this.ask('again', {});
    const { final } = this;
    if (final?.game === this.game && t.phase === 'play') this.ask('done', { round: t.round, ...final.m }, () => (this.final = null));
  }
  private ask(type: string, msg: object, then?: () => void): void {
    if (this.asking.has(type)) return;
    this.asking.add(type);
    const s = this.socket;
    void this.request('game:action', { ...msg, type }).then((a) => {
      if (s !== this.socket) return;
      if (a.silent) return this.redial();
      this.asking.delete(type);
      then?.();
    });
  }

  // ── 판 ──────────────────────────────────────

  /** 어느 게임의 몇째 판 */
  private get game(): string {
    return this.table ? `${this.table.started}.${this.table.round}` : '';
  }

  private take(r: SiteState): void {
    const t = r.game?.key === this.key ? r.game : null;
    // 자리가 빠졌거나 애초에 없었다: 점수는 대기실에서 본다
    if (!t?.me) {
      if (this.ended !== 'over') this.end('over');
      return;
    }
    if (this.best === Infinity) this.offset = Math.max(Number.isNaN(this.offset) ? -Infinity : this.offset, r.now - performance.now());
    const was = this.table;
    if (was && was.started !== t.started) this.want.ready = false;
    this.table = t;
    this.ended = null;
    this.names = r.roster;
    if (this.told && this.told.game !== this.game) this.told = null;
    if (this.told && t.phase === 'play') Object.assign(this.mine!, this.told.m); // 내 것은 내가 더 잘 안다
    if (!was) this.report();
    this.push();
    this.changed();
  }

  private hear(m: Partial<Seat> & { from: string; round: number }): void {
    const { from, round, ...now } = m;
    const seat = this.table?.round === round ? this.table.seats.find((s) => s.id === from) : null;
    if (!seat) return;
    this.onSignal(from, Object.assign(seat, now));
  }

  /** 이 판의 지금까지의 합. 매 장면 불러도 된다: 바뀐 것만, 정한 횟수까지만 간다 */
  tell(m: object): void {
    if (this.table?.phase !== 'play') return;
    const text = JSON.stringify(m);
    if (this.told?.text === text) return;
    this.told = { game: this.game, text, m, sent: false };
    if (this.mine) Object.assign(this.mine, m);
    this.flush();
  }
  private flush(): void {
    const { told: t, table } = this;
    if (!t || t.sent || t.game !== this.game || table?.phase !== 'play' || this.lost || !this.socket?.connected) return;
    const wait = this.toldAt + GAP[this.key] - performance.now();
    if (wait > 0) {
      this.later ||= setTimeout(() => {
        this.later = 0;
        this.flush();
      }, wait) as unknown as number;
      return;
    }
    t.sent = true;
    this.toldAt = performance.now();
    this.socket.emit('game:signal', { round: table.round, ...t.m });
  }

  /** 놓치면 안 되는 소식 하나를 바로 보내고 심판의 답을 받는다. silent = 못 보냈거나 답이 없다: onBack 때 다시 보낸다 */
  async send(m: object): Promise<Answer> {
    const s = this.socket;
    if (!this.table || this.lost || !s?.connected) return { ok: false, silent: true };
    const a = await this.request('game:signal', { round: this.table.round, ...m }, SEND_MS);
    if (a.silent && s === this.socket && s.connected && !this.lost) this.redial();
    return a;
  }
  /** 늦으면 버려도 되는 소식. 답이 없다 */
  toss(m: object): void {
    if (this.table && !this.lost && this.socket?.connected) this.socket.volatile.emit('game:signal', { round: this.table.round, ...m });
  }
  /** 심판의 판을 다시 달라고 한다. onChange로 온다 */
  refresh(): void {
    if (this.socket?.connected && !this.lost) void this.back();
  }

  /** 동물 쌓기: 내 마지막 점수. 답이 올 때까지 다시 보낸다 */
  done(m: { score: number; big: number; out: boolean }): void {
    if (this.table?.phase !== 'play') return;
    this.tell(m);
    this.final = { game: this.game, m };
    this.push();
  }

  // ── 시계 ──────────────────────────────────────

  /** 서버의 시계와 맞춘다. 묻고 답하는 데 가장 짧게 걸린 표본이 가장 맞다 */
  private measure(): void {
    if (!this.table && this.ended) return;
    this.best = Infinity; // 잠들었다 깨면 화면의 시계가 멈춰 있었을 수 있다
    clearInterval(this.ticking);
    let n = 0;
    const ask = async (): Promise<void> => {
      const s = this.socket;
      if (!s?.connected || this.lost) return;
      const from = performance.now();
      const a = await this.request('clock', {});
      const to = performance.now();
      // 이어진 줄 알지만 답이 없다: 서버가 끊어 주기를 기다리면 45초까지 걸린다
      if (a.silent && s === this.socket && s.connected && !this.lost) return this.redial();
      if (a.now === undefined || s !== this.socket || to - from >= this.best) return;
      this.best = to - from;
      this.offset = a.now - (from + to) / 2;
    };
    const step = (): void => {
      void ask();
      if (++n !== CLOCK.first) return;
      clearInterval(this.ticking);
      this.ticking = setInterval(() => void ask(), CLOCK.later) as unknown as number;
    };
    this.ticking = setInterval(step, CLOCK.gap) as unknown as number;
    step();
  }
}
