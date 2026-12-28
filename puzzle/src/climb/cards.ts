// 전화와 PC의 쪽지에 끼워 넣는 두 줄: 가진 아이템(고르거나 보여 주기만)과 상자 셋. 쪽지는 shared/room의 것, 무엇이 되고 안 되는지는 pack.ts가 안다.
import { tr } from '../../../shared/lang.js';
import type { Special } from '../sim/kinds.js';
import { NAME } from './climb.ts';
import { DONE, drawGift } from './gift.ts';
import type { Icons } from './icons.ts';
import type { Bag, Prize } from './pack.ts';

function put<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  e.append(...inside);
  return e;
}

/** 가진 아이템: 그림과 가진 수. 누르면 골라지고 다시 누르면 풀린다 */
export class PackRow {
  private readonly say = put('b', '');
  private readonly plus = put('small', '');
  private readonly list = put('ul', 'chips');
  readonly root = put('div', 'pack', put('p', 'rp-label', this.say, this.plus), this.list);
  private readonly icons: Icons;
  private readonly pick: (k: Special) => void;
  private parts: { k: Special; root: HTMLElement; img: HTMLImageElement; n: HTMLElement }[] = [];
  private last = '';

  constructor(icons: Icons, pick: (k: Special) => void) {
    this.icons = icons;
    this.pick = pick;
  }
  update({ say, plus = '', chips, use }: Bag): void {
    const { icons } = this;
    const key = JSON.stringify([say, plus, chips, use, icons.version]);
    if (key === this.last) return;
    this.last = key;
    this.say.textContent = say;
    this.plus.textContent = plus;
    this.plus.hidden = !plus;
    if (this.parts.map((p) => p.k).join() !== chips.map((c) => c.k).join() || this.list.classList.contains('use') !== use) this.lay(chips, use);
    chips.forEach(({ k, n, on, off }, i) => {
      const p = this.parts[i]!;
      p.img.src = icons.url(k);
      p.n.textContent = tr(`${n}개`, `×${n}`);
      if (!use) return;
      p.root.setAttribute('aria-pressed', String(on));
      (p.root as HTMLButtonElement).disabled = off;
    });
  }
  private lay(chips: Bag['chips'], use: boolean): void {
    this.list.classList.toggle('use', use);
    this.parts = chips.map(({ k }) => {
      const img = put('img', '');
      const n = put('b', '');
      img.alt = NAME[k];
      const root = put(use ? 'button' : 'span', 'chip', img, n);
      if (use) {
        (root as HTMLButtonElement).type = 'button';
        root.addEventListener('click', () => this.pick(k));
      }
      return { k, root, img, n };
    });
    this.list.replaceChildren(...this.parts.map((p) => put('li', '', p.root)));
  }
}

/** 뚜껑이 날아가고 동물이 뛰어오를 자리: 종이는 단추보다 사방으로 이만큼 넓다 (page.css의 .gift canvas와 같게) */
const ROOM = 0.2;

/** 상자 셋: 하나를 누르면 열리고 나머지는 흐려진다 */
export class PrizeRow {
  private readonly say = put('p', 'rp-label');
  private readonly boxes: { root: HTMLButtonElement; paper: HTMLCanvasElement; last: string }[];
  readonly root: HTMLElement;
  private readonly icons: Icons;
  private told = '';
  /** 움직임을 줄인 화면 */
  calm: () => boolean = () => false;

  constructor(icons: Icons, pick: (i: number) => void) {
    this.icons = icons;
    this.say.setAttribute('role', 'status');
    this.boxes = [0, 1, 2].map((i) => {
      const paper = put('canvas', '');
      const root = put('button', 'gift', paper);
      root.type = 'button';
      root.setAttribute('aria-label', tr(`${i + 1}번째 상자`, `Chest ${i + 1}`));
      root.addEventListener('click', () => pick(i));
      return { root, paper, last: '' };
    });
    this.root = put('div', 'prize', this.say, put('div', 'gifts', ...this.boxes.map((b) => b.root)));
  }
  update(p: Prize): void {
    const open = p.picked >= 0;
    if (p.say !== this.told) this.say.textContent = this.told = p.say;
    this.root.classList.toggle('open', open);
    this.boxes.forEach((b, i) => {
      const mine = i === p.picked;
      b.root.classList.toggle('mine', mine);
      b.root.disabled = open;
      const size = b.root.clientWidth;
      const t = mine ? Math.min(p.t, DONE) : -1;
      const key = `${size} ${t} ${this.icons.version}`;
      if (!size || key === b.last) return;
      b.last = key;
      const c = b.paper;
      const k = Math.min(3, Math.max(2, devicePixelRatio || 1));
      const px = size * k;
      c.width = c.height = Math.round(px * (1 + 2 * ROOM));
      drawGift(c.getContext('2d')!, this.icons, px * ROOM, px * ROOM, px, t, mine ? p.k : null, this.calm());
    });
  }
}
