// 두 놀이가 같은 모양으로 쓰는 화면: 시작, 모이는 중, 3·2·1, 결과. 글과 단추의 모양과 자리는 알까기(alkkagi/index.html)를 따른다.
import type { End, Key, RoomLink, Table } from './link.ts';

const END: Record<End, string> = {
  over: '게임이 끝났어요',
  missing: '방이 사라졌어요',
  replaced: '다른 창에서 하고 있어요',
};
const FAILED = '켜지 못했어요. 다시 눌러 주세요';

interface Choice {
  id: string;
  label: string;
}
export interface Row {
  id: string;
  place: number;
  name: string;
  color: string;
  value: string;
  me: boolean;
}
interface Press {
  label: string;
  on: () => void;
}
interface Options {
  key: Key;
  title: string;
  /** 제목 아래 한 줄 */
  line: string;
  /** 맨 아래, 어떻게 하는지 한 줄 */
  how: string;
  /** 같이하기 옆의 작은 글: '친구와 열까지' */
  many: string;
  /** note = 혼자 하기 옆의 작은 글 (최고 점수), levels는 levelsFor를 골랐을 때만 (없으면 언제나) */
  solo: { note?: () => string; modes?: Choice[]; levels?: Choice[]; levelsFor?: string };
  /** 돌려준 약속이 깨지면 "켜지 못했어요"가 보인다 */
  onSolo: (o: { mode: string; level: string; xr: boolean }) => void | Promise<unknown>;
  onRoom: (o: { xr: boolean }) => void | Promise<unknown>;
}
interface Result {
  title: string;
  rows: Row[];
  /** off = 눌렀고 다른 사람을 기다리는 중 */
  again: Press & { off?: boolean };
  out: Press;
  /** 넓은 화면에서는 오른쪽으로 비켜 준다 */
  side?: boolean;
}
type Page = 'start' | 'gather' | 'none';

const HTML = `
<div class="rp-page" data-at="start" hidden><main class="rp-in">
  <header class="rp-top"><b class="rp-logo">놀게더</b><a class="rp-exit" href="/">나가기</a></header>
  <div class="rp-cover"><img alt="" /><h1 data-at="title"></h1><p data-at="line"></p></div>
  <section class="rp-card">
    <h2>혼자 하기<small data-at="note"></small></h2>
    <div class="rp-pick" data-at="modes" hidden></div>
    <div class="rp-pick" data-at="levels" hidden></div>
    <button type="button" class="rp-btn big light" data-at="soloXr" hidden></button>
    <button type="button" class="rp-btn big" data-at="solo">여기서 하기</button>
    <p class="rp-why" data-at="soloWhy" role="status"></p>
  </section>
  <section class="rp-card">
    <h2>같이하기<small data-at="many"></small></h2>
    <a class="rp-btn big primary" data-at="make">방 만들기</a>
    <form class="rp-row" data-at="form">
      <input data-at="code" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="방 코드" aria-label="방 코드" autocomplete="off" enterkeyhint="go" />
      <button type="submit" class="rp-btn">입장</button>
    </form>
    <p class="rp-say" data-at="wrong" role="alert"></p>
  </section>
  <p class="rp-how" data-at="how"></p>
</main></div>
<div class="rp-page" data-at="gather" hidden><main class="rp-in">
  <header class="rp-top"><h1 data-at="name"></h1><button type="button" class="rp-exit" data-at="exit">나가기</button></header>
  <section class="rp-card mid">
    <p class="rp-big" data-at="state" role="status"></p>
    <ul class="rp-who" data-at="who"></ul>
    <button type="button" class="rp-btn big primary" data-at="roomXr" hidden></button>
    <button type="button" class="rp-btn big" data-at="room" hidden></button>
    <p class="rp-why" data-at="roomWhy" role="status"></p>
  </section>
</main></div>
<p class="rp-count" data-at="count" role="status" hidden></p>
<div class="rp-result" data-at="result" hidden><section class="rp-card" role="dialog" aria-labelledby="rp-won">
  <p class="rp-won" id="rp-won" data-at="won"></p>
  <ol class="rp-rows" data-at="rows"></ol>
  <div class="rp-end">
    <button type="button" class="rp-btn big primary" data-at="again"></button>
    <button type="button" class="rp-btn big plain" data-at="out"></button>
  </div>
</section></div>`;

/** 전화의 화면 속 혼합현실은 손이 화면에 닿아야만 해서 맞지 않는다: 안경에서만 (알까기와 같다) */
const PHONE = /Android.*Mobile/.test(navigator.userAgent) && !/Quest|Oculus|VR|XR/.test(navigator.userAgent);
async function headset(): Promise<boolean> {
  return !PHONE && ((await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) ?? false);
}

export class RoomPages {
  private readonly o: Options;
  private readonly root = document.createElement('div');
  private readonly at: Record<string, HTMLElement> = {};
  private page: Page = 'none';
  private now: RoomLink | null = null;
  /** 혼합현실이 되는 기기인지 (아직 모르면 null), 놀이도 준비가 됐는지 */
  private able: boolean | null = null;
  private ok = false;
  private why = '';
  private failed = '';
  /** 고른 것 (이 기기에 적어 둔다) */
  private picked = { mode: '', level: '' };
  /** 이 게임에서 화면으로 하기로 했다 */
  private flat = false;
  private busy = false;
  private asked = 0;
  private counted: number | null = null;
  private shown = '';

  constructor(o: Options) {
    this.o = o;
    const { root, at } = this;
    root.className = 'rp';
    root.innerHTML = HTML;
    for (const e of root.querySelectorAll<HTMLElement>('[data-at]')) at[e.dataset.at!] = e;
    const img = root.querySelector('img')!;
    img.onerror = () => {
      img.parentElement!.classList.add('bare'); // 표지 그림을 못 받으면 글만 남는다
      img.remove();
    };
    img.src = `/covers/${o.key}.webp`;
    at.title!.textContent = at.name!.textContent = o.title;
    at.line!.textContent = o.line;
    at.how!.textContent = o.how;
    at.many!.textContent = o.many;
    // 같이하기는 놀게더의 대기실에서: 이 게임이 골라진 방을 만들러 간다. 주소 끝의 #이름은 홈에서 보던 탭 (만들 방의 종류)
    (at.make as HTMLAnchorElement).href = `/${location.search}#make/${o.key}${location.hash.replace('#', '/')}`;
    this.recall();
    this.choices('modes', o.solo.modes, 'mode');
    this.choices('levels', o.solo.levels, 'level');

    at.soloXr!.addEventListener('click', () => this.go('solo', true));
    at.solo!.addEventListener('click', () => this.go('solo', false));
    at.roomXr!.addEventListener('click', () => this.go('room', true));
    at.room!.addEventListener('click', () => this.go('room', false));
    at.form!.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = (at.code as HTMLInputElement).value.trim();
      if (/^\d{4}$/.test(code)) location.assign(`/r/${code}${location.search}`);
      else at.wrong!.textContent = '숫자 네 자리를 넣어 주세요';
    });
    at.code!.addEventListener('input', () => (at.wrong!.textContent = ''));
    at.exit!.addEventListener('click', () => {
      const l = this.now;
      if (!l) location.assign(`/${location.search}`);
      else if (l.ended) l.toLobby();
      else l.leave();
    });
    // 방 코드를 쓰는 동안 놀이의 글쇠가 함께 눌리지 않게
    root.addEventListener('keydown', (e) => e.stopPropagation());
    navigator.xr?.addEventListener('devicechange', () => void this.look());
    document.body.append(root);
    void this.look();
    this.show(/\/r\/\d{4}\/?$/.test(location.pathname) ? 'gather' : 'start');
  }

  get link(): RoomLink | null {
    return this.now;
  }
  set link(l: RoomLink | null) {
    this.now?.also.delete(this.paint);
    this.now = l;
    l?.also.add(this.paint);
    this.paint();
  }

  /** 혼합현실이 되고 놀이도 준비됐는지. 아직이면 단추가 "준비하는 중"으로 기다린다. why = 안 되는 까닭 한 줄 */
  xrOk(ok: boolean, why = ''): void {
    this.ok = ok;
    this.why = why;
    this.paint();
  }

  show(page: Page): void {
    if (page !== this.page && page !== 'none') this.failed = '';
    if (page === 'start' && this.page !== 'start') this.at.note!.textContent = this.o.solo.note?.() ?? '';
    this.page = page;
    this.at.start!.hidden = page !== 'start';
    this.at.gather!.hidden = page !== 'gather';
    this.paint();
  }

  /** 가운데 큰 숫자. 0은 "시작!", null이면 지운다. 매 장면 불러도 된다 */
  count(n: 3 | 2 | 1 | 0 | null): void {
    if (n === this.counted) return;
    this.counted = n;
    const e = this.at.count!;
    e.hidden = n === null;
    e.textContent = n === null ? '' : n === 0 ? '시작!' : String(n);
    e.classList.toggle('go', n === 0);
    e.style.animation = 'none';
    void e.offsetWidth; // 숫자마다 처음부터 다시 튀어나오게
    e.style.animation = '';
  }

  /** 결과 쪽지. 같은 것을 또 불러도 된다: 바뀐 것만 고친다 */
  result(o: Result | null): void {
    const { at } = this;
    const card = at.result!;
    if (!o) {
      card.hidden = true;
      this.shown = '';
      return;
    }
    (at.again as HTMLButtonElement).onclick = () => o.again.on();
    (at.out as HTMLButtonElement).onclick = () => o.out.on();
    const text = JSON.stringify(o);
    if (text === this.shown) return;
    this.shown = text;
    card.classList.toggle('side', o.side === true);
    at.won!.textContent = o.title;
    at.won!.classList.toggle('sad', o.rows.some((r) => r.me && r.place !== 1));
    at.rows!.replaceChildren(
      ...o.rows.map((r) => {
        const li = line(r.color, r.name, r.value);
        li.prepend(part('b', String(r.place), 'place'));
        li.classList.toggle('first', r.place === 1);
        li.classList.toggle('me', r.me);
        return li;
      }),
    );
    at.again!.textContent = o.again.label;
    (at.again as HTMLButtonElement).disabled = o.again.off === true;
    at.out!.textContent = o.out.label;
    if (!card.hidden) return;
    card.hidden = false;
    at.rows!.querySelector('.me')?.scrollIntoView({ block: 'nearest' });
  }

  // ── 고르기 ──────────────────────────────────────

  private choices(box: 'modes' | 'levels', list: Choice[] | undefined, what: 'mode' | 'level'): void {
    if (!list?.length) return;
    if (!list.some((c) => c.id === this.picked[what])) this.picked[what] = list[what === 'mode' ? 0 : (list.length - 1) >> 1]!.id;
    const e = this.at[box]!;
    e.style.setProperty('--n', String(list.length));
    for (const c of list) {
      const b = part('button', c.label) as HTMLButtonElement;
      b.type = 'button';
      b.dataset.id = c.id;
      b.addEventListener('click', () => {
        this.picked[what] = c.id;
        this.remember();
        this.paint();
      });
      e.append(b);
    }
  }
  private recall(): void {
    try {
      Object.assign(this.picked, JSON.parse(localStorage.getItem(`${this.o.key}.solo`) ?? '{}'));
    } catch {
      // 저장이 막힌 브라우저
    }
  }
  private remember(): void {
    try {
      localStorage.setItem(`${this.o.key}.solo`, JSON.stringify(this.picked));
    } catch {
      // 저장이 막힌 브라우저
    }
  }
  /** 솜씨를 고를 때인지 */
  private get leveled(): boolean {
    const { levels, levelsFor, modes } = this.o.solo;
    return !!levels?.length && (!levelsFor || !modes || this.picked.mode === levelsFor);
  }

  // ── 들어가기 ──────────────────────────────────────

  private go(where: 'solo' | 'room', xr: boolean): void {
    if (this.busy) return;
    this.busy = true;
    this.failed = '';
    if (where === 'room') this.flat = !xr;
    const { mode, level } = this.picked;
    const failed = (e: unknown): void => {
      console.warn('켜지 못함', e);
      this.flat = false;
      this.failed = FAILED;
    };
    // 혼합현실은 단추를 누른 그 자리에서만 켤 수 있다: 기다리지 않고 바로 부른다
    let out: void | Promise<unknown>;
    try {
      out = where === 'solo' ? this.o.onSolo({ mode, level: this.leveled ? level : '', xr }) : this.o.onRoom({ xr });
    } catch (e) {
      out = Promise.reject(e);
    }
    this.paint();
    Promise.resolve(out).catch(failed).finally(() => {
      this.busy = false;
      this.paint();
    });
  }

  private async look(): Promise<void> {
    this.able = await headset();
    this.paint();
  }

  /** 전화와 PC에서는 바로 판으로. 혼합현실은 단추를 눌러야만 켤 수 있다 */
  private async walkIn(t: Table): Promise<void> {
    if (this.asked === t.started) return;
    this.asked = t.started;
    this.flat = false;
    await this.look();
    if (!this.able && !this.ok && !this.flat && this.now?.table) this.go('room', false);
  }

  // ── 그리기 ──────────────────────────────────────

  private paint = (): void => {
    if (this.page === 'start') this.paintStart();
    if (this.now?.table) void this.walkIn(this.now.table);
    if (this.page === 'gather') this.paintGather();
  };

  /** 혼합현실 단추. 되는 기기인데 놀이가 아직이면 기다리는 모습으로 */
  private xrButton(b: HTMLElement, label: string): boolean {
    const wait = this.able === true && !this.ok && !this.why;
    b.hidden = !this.ok && !wait;
    b.textContent = wait ? '혼합현실 준비하는 중' : label;
    (b as HTMLButtonElement).disabled = wait || this.busy;
    return !b.hidden;
  }

  private paintStart(): void {
    const { at, picked } = this;
    at.modes!.hidden = !this.o.solo.modes?.length;
    at.levels!.hidden = !this.leveled;
    for (const [box, id] of [[at.modes!, picked.mode], [at.levels!, picked.level]] as const) for (const b of box.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === id));
    const xr = this.xrButton(at.soloXr!, '혼합현실로 시작');
    at.solo!.classList.toggle('light', !xr);
    at.soloWhy!.textContent = this.failed || this.why;
  }

  private paintGather(): void {
    const { at, now: l } = this;
    const t = l?.table ?? null;
    const all = t?.seats.every((s) => s.here) === true;
    at.state!.textContent = l?.ended
      ? END[l.ended]
      : l?.leaving
        ? '대기실로 가는 중'
        : l?.lost
          ? '다시 연결하는 중'
          : !t
            ? '연결하는 중'
            : t.phase === 'play'
              ? '하는 중이에요'
              : t.phase === 'result'
                ? '한 판이 끝났어요'
                : all
                  ? '다 모였어요!'
                  : '친구를 기다리는 중';
    const open = t !== null && !l!.leaving && !l!.lost;
    const who = at.who!;
    who.hidden = !t || l!.leaving;
    if (t)
      who.replaceChildren(
        ...t.seats.map((s) => {
          const [text, done] = t.phase !== 'gather' ? ['', false] : s.ready && s.here ? ['준비됐어요', true] : s.ready ? ['잠시 나갔어요', false] : s.here ? ['준비하는 중', false] : ['오고 있어요', false];
          const li = line(l!.color(s.id), l!.name(s.id), text);
          li.classList.toggle('done', done);
          li.classList.toggle('me', s.id === t.me?.id);
          return li;
        }),
      );
    // 안경: 어떻게 할지 고르기. 전화와 PC는 저절로 들어간다
    const choose = open && (this.able === true || this.ok) && !this.flat && !l!.session;
    const more = l?.mine?.ready ? '이어 ' : '';
    at.room!.hidden = !choose;
    at.room!.textContent = `여기서 ${more}하기`;
    (at.room as HTMLButtonElement).disabled = this.busy;
    const xr = this.xrButton(at.roomXr!, `혼합현실로 ${more}하기`);
    if (!choose) at.roomXr!.hidden = true;
    at.room!.classList.toggle('primary', !xr);
    at.roomWhy!.textContent = this.failed || (choose ? this.why : '');
  }
}

function part(tag: string, text: string, cls = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
/** 색 점, 이름, 오른쪽에 한마디 */
function line(color: string, name: string, text: string): HTMLLIElement {
  const li = document.createElement('li');
  const dot = part('i', '');
  dot.style.background = color;
  li.append(dot, part('span', name, 'name'), part('span', text, 'text'));
  return li;
}
