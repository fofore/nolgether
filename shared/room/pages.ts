// 두 놀이가 같은 모양으로 쓰는 화면: 시작, 모이는 중, 3·2·1, 결과. 글과 단추의 모양과 자리는 알까기(alkkagi/index.html)를 따른다.
import { BRAND, tr } from '../lang.js';
import { Cover } from './cover.ts';
import type { End, Key, RoomLink, Table } from './link.ts';

const END: Record<End, string> = {
  over: tr('게임이 끝났어요', 'The game has ended'),
  missing: tr('방이 사라졌어요', 'This room is gone'),
  replaced: tr('다른 창에서 하고 있어요', 'Open in another window'),
};
const FAILED = tr('켜지 못했어요. 다시 눌러 주세요', 'Could not start. Please try again');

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
/** 차례로 깨는 단계들: 이 방식을 골랐을 때 큰 단추가 "7단계 하기"가 되고, 단계 고르기가 붙는다 */
interface Stages {
  /** 어느 방식(modes의 id)인가 */
  mode: string;
  count: number;
  /** 몇 단계까지 깼나 */
  done: () => number;
  /** 튜토리얼의 이름. 있으면 혼자 하기 옆에 작은 단추가 붙고, 고르면 stage가 TOUR로 온다 */
  tour?: string;
}
/** 단계 대신 튜토리얼 */
export const TOUR = -1;
interface Options {
  key: Key;
  title: string;
  /** 제목 아래 한 줄 */
  line: string;
  /** 맨 아래, 어떻게 하는지 한 줄 */
  how: string;
  /** 그 옆의 작은 단추 */
  help?: Press;
  /** 같이하기 옆의 작은 글: '친구와 열까지' */
  many: string;
  /** note = 혼자 하기 옆의 작은 글 (최고 점수), levels는 levelsFor를 골랐을 때만 (없으면 언제나) */
  solo: { note?: () => string; modes?: Choice[]; levels?: Choice[]; levelsFor?: string; stages?: Stages };
  /** 돌려준 약속이 깨지면 "켜지 못했어요"가 보인다 */
  onSolo: (o: { mode: string; level: string; xr: boolean; stage: number }) => void | Promise<unknown>;
  onRoom: (o: { xr: boolean }) => void | Promise<unknown>;
}
interface Result {
  title: string;
  rows: Row[];
  /** off = 눌렀고 다른 사람을 기다리는 중 */
  again: Press & { off?: boolean };
  out: Press;
  /** 줄 대신 작은 그림들: 못 채운 목표 */
  pics?: { src: string; text: string; name: string }[];
  /** 그림들의 이름표("목표"). 있으면 그림마다 이름도 적는다 */
  label?: string;
  /** 그림들 아래의 한 줄: 이름과 값 */
  line?: { label: string; value: string };
  /** 그 아래에 놀이가 스스로 그리는 것 하나 (고르는 아이템, 여는 상자) */
  extra?: HTMLElement;
  /** 제목을 흰 글씨로 (이긴 것이 아니다). 없으면 줄에서 내 자리를 보고 정한다 */
  soft?: boolean;
  /** 넓은 화면에서는 오른쪽으로 비켜 준다 */
  side?: boolean;
}
type Page = 'start' | 'gather' | 'none';

const HTML = `
<div class="rp-page" data-at="start" hidden><main class="rp-in">
  <header class="rp-top"><b class="rp-logo">${BRAND}</b><a class="rp-exit" href="/">${tr('나가기', 'Exit')}</a></header>
  <div class="rp-cover"><img alt="" /><h1 data-at="title"></h1><p data-at="line"></p></div>
  <section class="rp-card">
    <h2>${tr('혼자 하기', 'Solo')}<small data-at="note"></small></h2>
    <div class="rp-pick" data-at="modes" hidden></div>
    <div class="rp-pick" data-at="levels" hidden></div>
    <button type="button" class="rp-btn big light" data-at="soloXr" hidden></button>
    <button type="button" class="rp-btn big" data-at="solo">${tr('여기서 하기', 'Play here')}</button>
    <div class="rp-row" data-at="climb" hidden>
      <button type="button" class="rp-btn big" data-at="next"></button>
      <button type="button" class="rp-btn big" data-at="choose">${tr('단계 고르기', 'Pick a level')}</button>
    </div>
    <p class="rp-why" data-at="soloWhy" role="status"></p>
  </section>
  <section class="rp-card">
    <h2>${tr('같이하기', 'With friends')}<small data-at="many"></small></h2>
    <a class="rp-btn big primary" data-at="make">${tr('방 만들기', 'Create room')}</a>
    <form class="rp-row" data-at="form">
      <input data-at="code" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="${tr('방 코드', 'Room code')}" aria-label="${tr('방 코드', 'Room code')}" autocomplete="off" enterkeyhint="go" />
      <button type="submit" class="rp-btn">${tr('입장', 'Join')}</button>
    </form>
    <p class="rp-say" data-at="wrong" role="alert"></p>
  </section>
  <p class="rp-how" data-at="how"></p>
</main></div>
<div class="rp-page" data-at="pick" hidden><main class="rp-in rp-steps">
  <header class="rp-top"><h1>${tr('단계 고르기', 'Pick a level')}</h1><button type="button" class="rp-exit" data-at="back">${tr('닫기', 'Close')}</button></header>
  <ol class="rp-grid" data-at="grid"></ol>
</main></div>
<div class="rp-page" data-at="gather" hidden><main class="rp-in">
  <header class="rp-top"><h1 data-at="name"></h1><button type="button" class="rp-exit" data-at="exit">${tr('나가기', 'Exit')}</button></header>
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
  <div class="rp-mid" data-at="mid" hidden>
    <p class="rp-label" data-at="label" hidden></p>
    <ul class="rp-pics" data-at="pics"></ul>
    <p class="rp-line" data-at="told" hidden><span></span><b></b></p>
  </div>
  <div class="rp-extra" data-at="extra" hidden></div>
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
  /** 시작할 단계 (0 = 아직 안 깬 첫 단계, TOUR = 튜토리얼), 단계를 고르는 중인지 */
  private stage = 0;
  private picking = false;
  private readonly cover = new Cover(() => this.unpick());
  private readonly tour: HTMLElement | null = null;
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
    if (o.help) {
      const b = pill(o.help.label, o.help.on);
      at.how!.append(' ', b);
    }
    if (o.solo.stages?.tour) {
      this.tour = pill(o.solo.stages.tour, () => {
        this.stage = this.stage === TOUR ? 0 : TOUR;
        this.paint();
        // 안경을 쓸 수 있는 기기에서는 어떻게 할지 고른다 (단계 고르기와 같다)
        if (this.stage && !this.ok && !this.able) this.go('solo', false);
      });
      at.note!.after(this.tour);
    }
    this.recall();
    this.choices('modes', o.solo.modes, 'mode');
    this.choices('levels', o.solo.levels, 'level');

    at.soloXr!.addEventListener('click', () => this.go('solo', true));
    at.solo!.addEventListener('click', () => this.go('solo', false));
    at.next!.addEventListener('click', () => this.go('solo', false));
    at.choose!.addEventListener('click', () => this.pick());
    at.back!.addEventListener('click', () => void this.cover.close());
    at.roomXr!.addEventListener('click', () => this.go('room', true));
    at.room!.addEventListener('click', () => this.go('room', false));
    at.form!.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = (at.code as HTMLInputElement).value.trim();
      if (/^\d{4}$/.test(code)) location.assign(`/r/${code}${location.search}`);
      else at.wrong!.textContent = tr('숫자 네 자리를 넣어 주세요', 'Enter the 4-digit code');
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
    if (page === 'start' && this.page !== 'start') {
      this.at.note!.textContent = this.o.solo.note?.() ?? '';
      this.stage = 0;
    }
    if (page !== 'start' && this.picking) void this.cover.close();
    this.page = page;
    this.at.start!.hidden = page !== 'start' || this.picking;
    this.at.pick!.hidden = !this.picking;
    this.at.gather!.hidden = page !== 'gather';
    this.paint();
  }

  /** 가운데 큰 숫자. 0은 "시작!", null이면 지운다. 매 장면 불러도 된다 */
  count(n: 3 | 2 | 1 | 0 | null): void {
    if (n === this.counted) return;
    this.counted = n;
    const e = this.at.count!;
    e.hidden = n === null;
    e.textContent = n === null ? '' : n === 0 ? tr('시작!', 'Go!') : String(n);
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
    const { extra = null } = o;
    if (at.extra!.firstChild !== extra) at.extra!.replaceChildren(...(extra ? [extra] : []));
    const text = JSON.stringify({ ...o, extra: !!extra });
    if (text === this.shown) return;
    this.shown = text;
    card.classList.toggle('side', o.side === true);
    card.classList.toggle('bare', !o.rows.length && !o.pics?.length && !extra);
    card.classList.toggle('more', !!extra);
    at.extra!.hidden = !extra;
    at.won!.textContent = o.title;
    at.won!.classList.toggle('sad', o.soft ?? o.rows.some((r) => r.me && r.place !== 1));
    at.rows!.hidden = !o.rows.length;
    at.mid!.hidden = !o.pics?.length;
    at.label!.hidden = !o.label;
    at.label!.textContent = o.label ?? '';
    at.told!.hidden = !o.line;
    at.told!.firstChild!.textContent = o.line?.label ?? '';
    at.told!.lastChild!.textContent = o.line?.value ?? '';
    at.pics!.replaceChildren(
      ...(o.pics ?? []).map((p) => {
        const li = document.createElement('li');
        const img = document.createElement('img');
        img.src = p.src;
        img.alt = p.name;
        li.append(img, part('b', p.text));
        if (o.label) {
          img.alt = '';
          li.prepend(part('small', p.name));
        }
        return li;
      }),
    );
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

  // ── 단계 ──────────────────────────────────────

  /** 단계를 고르는 방식을 골랐으면 그 단계들 */
  private get stages(): Stages | null {
    const { stages } = this.o.solo;
    return stages && this.picked.mode === stages.mode ? stages : null;
  }
  /** 아직 안 깬 첫 단계. 다 깼으면 0 */
  private static next(s: Stages): number {
    return s.done() < s.count ? s.done() + 1 : 0;
  }
  private unpick(): void {
    this.picking = false;
    this.at.start!.hidden = this.page !== 'start';
    this.at.pick!.hidden = true;
    this.at.choose!.focus({ preventScroll: true });
  }
  private pick(): void {
    const s = this.stages;
    if (!s) return;
    this.cover.open();
    this.picking = true;
    this.at.start!.hidden = true;
    this.at.pick!.hidden = false;
    const next = RoomPages.next(s);
    this.at.grid!.replaceChildren(
      ...Array.from({ length: s.count }, (_, i) => {
        const n = i + 1;
        const li = document.createElement('li');
        const b = part('button', String(n)) as HTMLButtonElement;
        b.type = 'button';
        b.className = n <= s.done() ? 'done' : n === next ? 'now' : 'shut';
        b.disabled = n > s.done() && n !== next;
        b.setAttribute('aria-label', tr(`${n}단계${n <= s.done() ? ' 완료' : b.disabled ? ' 잠김' : ''}`, `Level ${n}${n <= s.done() ? ' done' : b.disabled ? ' locked' : ''}`));
        b.addEventListener('click', () => {
          this.stage = n;
          void this.cover.close();
          this.paint();
          // 안경을 쓸 수 있는 기기에서는 어떻게 할지 시작 화면에서 고른다
          if (!this.ok && !this.able) this.go('solo', false);
        });
        li.append(b);
        return li;
      }),
    );
    // 단계가 많으면 이번 단계가 한가운데에 보이게 내려 둔다
    const now = this.at.grid!.querySelector<HTMLElement>('.now');
    now?.focus({ preventScroll: true });
    now?.scrollIntoView({ block: 'center' });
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
      const s = this.stages;
      out = where === 'solo' ? this.o.onSolo({ mode, level: this.leveled ? level : '', xr, stage: s ? this.stage || RoomPages.next(s) || 1 : 0 }) : this.o.onRoom({ xr });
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
    b.textContent = wait ? tr('혼합현실 준비하는 중', 'Getting MR ready') : label;
    (b as HTMLButtonElement).disabled = wait || this.busy;
    return !b.hidden;
  }

  private paintStart(): void {
    const { at, picked } = this;
    at.modes!.hidden = !this.o.solo.modes?.length;
    at.levels!.hidden = !this.leveled;
    for (const [box, id] of [[at.modes!, picked.mode], [at.levels!, picked.level]] as const) for (const b of box.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === id));
    const s = this.stages;
    const no = s ? this.stage || RoomPages.next(s) : 0;
    const xr = this.xrButton(at.soloXr!, tr('혼합현실로 시작', 'Play in MR'));
    if (s && !no) at.soloXr!.hidden = true; // 다 깼다: 단계부터 고른다
    at.solo!.classList.toggle('light', !xr);
    at.solo!.hidden = !!s;
    at.climb!.hidden = !s;
    if (this.o.solo.stages) at.note!.textContent = s && s.done() ? (s.done() < s.count ? `${s.done()} / ${s.count} ${tr('완료', 'done')}` : tr('모두 깼어요!', 'All cleared!')) : '';
    at.next!.hidden = !no;
    at.next!.textContent = no === TOUR ? tr(`${s!.tour} 하기`, 'Start tutorial') : tr(`${no}단계 하기`, `Play level ${no}`);
    if (this.tour) {
      this.tour.hidden = !s;
      this.tour.setAttribute('aria-pressed', String(no === TOUR));
    }
    at.next!.classList.toggle('light', !xr);
    at.choose!.classList.toggle('light', !no);
    at.soloWhy!.textContent = this.failed || this.why;
  }

  private paintGather(): void {
    const { at, now: l } = this;
    const t = l?.table ?? null;
    const all = t?.seats.every((s) => s.here) === true;
    at.state!.textContent = l?.ended
      ? END[l.ended]
      : l?.leaving
        ? tr('대기실로 가는 중', 'Going to the lobby')
        : l?.lost
          ? tr('다시 연결하는 중', 'Reconnecting')
          : !t
            ? tr('연결하는 중', 'Connecting')
            : t.phase === 'play'
              ? tr('하는 중이에요', 'Game in progress')
              : t.phase === 'result'
                ? tr('한 판이 끝났어요', 'Round over')
                : all
                  ? tr('다 모였어요!', 'Everyone\'s here!')
                  : tr('친구를 기다리는 중', 'Waiting for friends');
    const open = t !== null && !l!.leaving && !l!.lost;
    const who = at.who!;
    who.hidden = !t || l!.leaving;
    if (t)
      who.replaceChildren(
        ...t.seats.map((s) => {
          const [text, done] = t.phase !== 'gather' ? ['', false] : s.ready && s.here ? [tr('준비됐어요', 'Ready'), true] : s.ready ? [tr('잠시 나갔어요', 'Away'), false] : s.here ? [tr('준비하는 중', 'Getting ready'), false] : [tr('오고 있어요', 'On the way'), false];
          const li = line(l!.color(s.id), l!.name(s.id), text);
          li.classList.toggle('done', done);
          li.classList.toggle('me', s.id === t.me?.id);
          return li;
        }),
      );
    // 안경: 어떻게 할지 고르기. 전화와 PC는 저절로 들어간다
    const choose = open && (this.able === true || this.ok) && !this.flat && !l!.session;
    const more = l?.mine?.ready === true;
    at.room!.hidden = !choose;
    at.room!.textContent = more ? tr('여기서 이어 하기', 'Continue here') : tr('여기서 하기', 'Play here');
    (at.room as HTMLButtonElement).disabled = this.busy;
    const xr = this.xrButton(at.roomXr!, more ? tr('혼합현실로 이어 하기', 'Continue in MR') : tr('혼합현실로 하기', 'Play in MR'));
    if (!choose) at.roomXr!.hidden = true;
    at.room!.classList.toggle('primary', !xr);
    at.roomWhy!.textContent = this.failed || (choose ? this.why : '');
  }
}

/** 글 곁의 작은 단추 */
function pill(label: string, on: () => void): HTMLElement {
  const b = part('button', label, 'rp-pill') as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', on);
  return b;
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
