// 신비한 동물 도움말: 부르는 모양 → 나오는 동물 → 하는 일, 그 아래에 둘을 합치면. 시작 화면과 놀이 위를 다 덮는다. 모양과 닫는 길은 단계 고르기와 같다.
import { tr } from '../../../shared/lang.js';
import { Cover } from '../../../shared/room/index.ts';
import { NAME } from '../climb/climb.ts';
import type { Icons } from '../climb/icons.ts';
import type { Special } from '../sim/kinds.js';
import { sceneIn, shapesIn, sheet } from './art.ts';
import { DEEDS, PAIRS, SHAPES } from './deeds.ts';

const HTML = `
<div class="rp-page"><main class="rp-in" role="dialog" aria-labelledby="help-title">
  <header class="rp-top"><h1 id="help-title">${tr('신비한 동물', 'Magic animals')}</h1><button type="button" class="rp-exit">${tr('닫기', 'Close')}</button></header>
  <ul class="deeds"></ul>
  <p class="use">${tr('누르거나 밀면 나와요', 'Tap or slide one to use it')}</p>
  <h2>${tr('둘을 합치면 더 세요', 'Two together are stronger')}</h2>
  <ul class="pairs"></ul>
</main></div>`;
/** 작은 판 그림의 크기 (화면에는 page.css가 정한 크기로) */
const BOARD = { w: 112, h: 128 } as const;

function put(tag: string, cls: string, ...inside: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.append(...inside);
  return e;
}

export class Help {
  private readonly root = put('div', 'rp help');
  private readonly icons: Icons;
  private readonly cover: Cover;
  private readonly changed: () => void;
  private drawn = -1;
  /** 연 단추: 닫으면 그리로 돌아간다 */
  private from: Element | null = null;

  /** changed = 열렸거나 닫혔다 */
  constructor(icons: Icons, changed: () => void) {
    this.icons = icons;
    this.changed = changed;
    this.cover = new Cover(() => {
      this.root.hidden = true;
      (this.from as HTMLElement | null)?.focus({ preventScroll: true });
      changed();
    });
    this.root.innerHTML = HTML;
    this.root.hidden = true;
    this.root.querySelector('.rp-exit')!.addEventListener('click', () => void this.close());
    // 놀이의 글쇠가 함께 눌리지 않게
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
  }
  get on(): boolean {
    return this.cover.on;
  }
  open(): void {
    if (this.on) return;
    this.from = document.activeElement;
    if (!this.root.isConnected) document.body.append(this.root);
    this.cover.open();
    this.root.hidden = false;
    this.paint();
    this.root.firstElementChild!.scrollTop = 0;
    this.root.querySelector<HTMLElement>('.rp-exit')!.focus({ preventScroll: true });
    this.changed();
  }
  close(): Promise<void> {
    return this.cover.close();
  }

  /** 동물 그림을 새로 찍었으면 다시 그린다 */
  paint(): void {
    const { icons } = this;
    if (!this.on || this.drawn === icons.version) return;
    this.drawn = icons.version;
    const pic = (k: Special): HTMLElement => Object.assign(document.createElement('img'), { src: icons.url(k), alt: NAME[k] });
    const small = (a: Special, b?: Special): HTMLElement => put('span', 'map', sheet(BOARD.w, BOARD.h, (g) => void sceneIn(g, icons, a, b, 0, 0, BOARD.h)));
    this.root.querySelector('.deeds')!.replaceChildren(
      ...DEEDS.map(({ k, make, does }) =>
        put(
          'li',
          '',
          put('div', 'make', put('span', 'shape', sheet(120, 84, (g) => shapesIn(g, icons, SHAPES[k], 0, 0, 120, 84, 30))), put('p', '', make)),
          put('div', 'who', pic(k), put('b', '', NAME[k])),
          put('div', 'does', small(k), put('p', '', does)),
        ),
      ),
    );
    this.root.querySelector('.pairs')!.replaceChildren(...PAIRS.map(({ a, b, does }) => put('li', '', put('div', `two n${b.length}`, pic(a), put('i', '', '+'), ...b.map(pic)), put('p', '', does), small(a, b[0]))));
  }
}
