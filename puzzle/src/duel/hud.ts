// 겨루기의 글: 두 이름과 당긴 힘, 남은 시간, 상대의 작은 판. 자리는 layout.ts가 정한다.
import { tr } from '../../../shared/lang.js';
import type { Layout } from '../layout.ts';
import type { Match, Player } from './match.ts';
import { Mini, type Sheet } from './mini.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
export const clock = (left: number): string => {
  const s = Math.ceil(left);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** 이만큼 남으면 시간이 붉어진다 (초) */
export const HURRY = 10;

export class Hud {
  private readonly root = $('duel');
  private readonly mini: Mini;
  private readonly time = $('clock');
  private readonly said = $('state');
  private readonly parts = (['me', 'foe'] as const).map((k) => {
    const e = $(k);
    return { dot: e.querySelector('i')!, name: e.querySelector('b')!, sum: e.querySelector('span')! };
  });

  constructor(sheet: Sheet) {
    this.mini = new Mini(sheet, 14);
    this.mini.canvas.id = 'mini';
    this.mini.canvas.setAttribute('aria-label', tr('상대의 판', "Opponent's board"));
    $('foe').append(this.mini.canvas);
  }
  show(on: boolean): void {
    this.root.hidden = !on;
  }
  place(s: Layout): void {
    const d = s.duel;
    if (!d) return;
    this.root.className = d.tall ? 'tall' : 'side';
    const { style } = this.root;
    for (const [k, v] of [['left', d.x], ['top', d.y], ['width', d.w], ['height', d.h]] as const) style.setProperty(k, `${v}px`);
    style.setProperty('--big', String(d.big));
    this.mini.size(d.cell * Math.min(3, devicePixelRatio || 1));
    Object.assign(this.mini.canvas.style, { width: `${d.cell * 7}px`, height: `${d.cell * 8}px` });
  }
  /** 작은 판의 가운데 (화면의 점) */
  get gate(): [number, number] {
    const r = this.mini.canvas.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }
  update(m: Match, state: string): void {
    set(this.time, clock(m.left));
    this.time.classList.toggle('hurry', m.left > 0 && m.left <= HURRY);
    set(this.said, state);
    [m.me, m.foe].forEach((p: Player, i) => {
      const { dot, name, sum } = this.parts[i]!;
      if (dot.style.color !== p.color) dot.style.color = p.color;
      set(name, p.name);
      set(sum, p.note || String(p.sum));
      sum.classList.toggle('note', p.note !== '');
    });
    this.mini.paint(m.picture);
  }
}
function set(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}
