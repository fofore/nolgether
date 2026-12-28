// 단계 깨기의 글: 몇 단계인지, 목표의 그림과 남은 수, 남은 횟수, 다시. 자리는 layout.ts가 정한다.
import { tr } from '../../../shared/lang.js';
import type { Layout } from '../layout.ts';
import { CLIMB } from '../numbers.js';
import type { GoalKind } from '../stages.js';
import { NAME, type Climb } from './climb.ts';
import type { Icons } from './icons.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
interface Part {
  k: GoalKind;
  root: HTMLElement;
  img: HTMLImageElement;
  num: HTMLElement;
  left: number;
  beat: number;
}

export class ClimbHud {
  private readonly root = $('climb');
  private readonly no = $('no');
  private readonly list = $('goals');
  private readonly moves = $('moves');
  private readonly tip = $('tip');
  private readonly icons: Icons;
  private parts: Part[] = [];
  private climb: Climb | null = null;
  private drawn = -1;
  private left = -1;
  /** 움직임을 줄인 화면 */
  calm: () => boolean = () => false;

  constructor(icons: Icons) {
    this.icons = icons;
  }
  show(on: boolean): void {
    this.root.hidden = !on;
    if (!on) this.tip.hidden = true;
  }
  place(s: Layout): void {
    const c = s.climb;
    if (!c) return;
    this.root.className = c.form;
    const { style } = this.root;
    for (const [k, v] of [['left', c.x], ['top', c.y], ['width', c.w]] as const) style.setProperty(k, `${v}px`);
    style.setProperty('height', c.form === 'side' ? 'auto' : `${c.h}px`);
    style.setProperty('--pic', `${c.pic}px`);
    this.tip.style.left = `${s.cx}px`;
    this.tip.style.top = `${c.tip}px`;
  }
  /** 이 목표의 그림의 가운데 (화면의 점) */
  spot(k: GoalKind): [number, number] | null {
    const r = this.parts.find((p) => p.k === k)?.img.getBoundingClientRect();
    return r ? [r.x + r.width / 2, r.y + r.height / 2] : null;
  }
  private lay(c: Climb): void {
    this.climb = c;
    this.tip.hidden = true; // 앞 단계의 도움말
    this.left = -1;
    this.no.textContent = tr(`${c.no}단계`, `Level ${c.no}`);
    this.root.dataset.goals = String(c.goals.length);
    this.parts = c.goals.map(({ k, left, beat }) => {
      const root = document.createElement('li');
      const img = document.createElement('img');
      const num = document.createElement('b');
      img.alt = NAME[k];
      root.append(img, num);
      return { k, root, img, num, left: -1, beat: beat - (left < 0 ? 1 : 0) };
    });
    this.list.replaceChildren(...this.parts.map((p) => p.root));
    this.drawn = -1;
  }
  /** tip = 도움말이 떠 있나 */
  update(c: Climb, tip: boolean): void {
    if (c !== this.climb) this.lay(c);
    if (this.drawn !== this.icons.version) {
      this.drawn = this.icons.version;
      for (const p of this.parts) p.img.src = this.icons.url(p.k);
    }
    c.goals.forEach((g, i) => {
      const p = this.parts[i]!;
      if (p.left !== g.left) {
        p.left = g.left;
        p.num.textContent = g.left ? String(g.left) : '';
        p.root.classList.toggle('full', !g.left);
        p.num.setAttribute('aria-label', g.left ? '' : tr('다 모았어요', 'Done'));
      }
      if (p.beat === g.beat) return;
      p.beat = g.beat;
      this.pop(p.img, 1.2, 200);
      if (!g.left) this.pop(p.num, 1.7, 320);
    });
    if (this.left !== c.left) {
      const had = this.left >= 0;
      this.left = c.left;
      this.moves.textContent = String(c.left);
      this.moves.classList.toggle('few', c.left <= CLIMB.few);
      if (had) this.pop(this.moves, c.left <= CLIMB.few ? 1.4 : 1.15, c.left <= CLIMB.few ? 300 : 180);
    }
    const on = tip && c.tip !== '';
    if (this.tip.hidden !== !on) {
      this.tip.textContent = c.tip;
      this.tip.hidden = !on;
    }
  }
  private pop(e: HTMLElement, size: number, duration: number): void {
    if (!this.calm()) e.animate([{ transform: `scale(${size})` }, { transform: 'scale(0.96)', offset: 0.7 }, { transform: 'none' }], { duration, easing: 'ease-out' });
  }
}
