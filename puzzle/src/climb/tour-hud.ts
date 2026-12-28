// 튜토리얼의 글: 몇째인지와 그 과의 그림, 할 말 한 줄, 건너뛰기. 자리는 layout.ts가 정한다.
import { tr } from '../../../shared/lang.js';
import type { Layout } from '../layout.ts';
import { sheet, shapesIn } from '../help/art.ts';
import type { Icons } from './icons.ts';
import type { Tour } from './tour.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;

export class TourHud {
  private readonly root = $('tour');
  private readonly no = $('part');
  private readonly pics = $('pics');
  private readonly say = $('say');
  private readonly pass = $('pass');
  private readonly icons: Icons;
  private drawn = '';
  /** 움직임을 줄인 화면 */
  calm: () => boolean = () => false;

  constructor(icons: Icons) {
    this.icons = icons;
  }
  show(on: boolean): void {
    this.root.hidden = this.say.hidden = !on;
  }
  place(s: Layout): void {
    const t = s.tour;
    if (!t) return;
    this.root.className = t.form;
    Object.assign(this.root.style, { left: `${t.x}px`, top: `${t.y}px`, width: `${t.w}px` });
    Object.assign(this.say.style, { left: `${t.say.x}px`, top: `${t.say.y}px`, width: `${t.say.w}px`, height: `${t.say.h}px` });
  }
  update(t: Tour): void {
    const key = `${t.no}.${this.icons.version}`;
    if (key !== this.drawn) {
      this.drawn = key;
      this.no.textContent = `${tr('튜토리얼', 'Tutorial')} ${t.no} / ${t.last}`;
      const { shapes, kinds } = t.pics;
      const [h, w] = [34, shapes.length > 1 ? 74 : t.no === 2 ? 36 : 62];
      this.pics.replaceChildren(
        ...(shapes.length ? [sheet(w, h, (g) => shapesIn(g, this.icons, shapes, 0, 0, w, h, 17))] : []),
        ...kinds.map((k) => Object.assign(document.createElement('img'), { src: this.icons.url(k), alt: '' })),
      );
    }
    if (this.say.textContent !== t.say) {
      this.say.textContent = t.say;
      if (!this.calm()) this.say.animate([{ transform: 'scale(0.9)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 1.4, 0.4, 1)' });
    }
    this.say.classList.toggle('done', t.done);
    this.pass.hidden = t.over;
  }
}
