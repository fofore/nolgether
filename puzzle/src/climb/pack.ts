// 아이템 고르기와 상자 열기: 화면과 안경 안의 쪽지가 함께 읽는 것. 어떻게 보이는지는 모른다.
import { tr } from '../../../shared/lang.js';
import { ITEMS, MOST } from '../gifts.js';
import type { Special } from '../sim/kinds.js';
import { items, open, spend, type Gift, type Items } from './saved.ts';

/** 쪽지에 놓인 동물 하나: 가진 수, 골랐나, 더는 못 고르나 */
export interface Chip {
  k: Special;
  n: number;
  on: boolean;
  off: boolean;
}
/** 쪽지의 아이템 줄: 할 말, 곁에 작게 붙는 말, 동물들. use = 고를 수 있다 */
export interface Bag {
  say: string;
  plus?: string;
  chips: Chip[];
  use: boolean;
}
const chips = (have: Readonly<Items>, on: readonly Special[]): Chip[] => ITEMS.filter((k) => have[k] > 0).map((k) => ({ k, n: have[k], on: on.includes(k), off: !on.includes(k) && on.length >= MOST }));
/** 고르는 것이 아니라 보여 주기만 할 때 */
export const shelf = (have: Readonly<Items>): Chip[] => chips(have, []);

/** 시작하기 전에 고른 아이템 */
export class Pack {
  private picked: Special[] = [];

  /** 가진 것들. 없는 것은 안 보인다 */
  get chips(): Chip[] {
    return chips(items(), this.picked);
  }
  get any(): boolean {
    return ITEMS.some((k) => items()[k] > 0);
  }
  /** 고르거나 푼다. 바뀌었으면 참 */
  toggle(k: Special): boolean {
    const c = this.chips.find((o) => o.k === k);
    if (!c || c.off) return false;
    this.picked = c.on ? this.picked.filter((o) => o !== k) : [...this.picked, k];
    return true;
  }
  clear(): void {
    this.picked = [];
  }
  /** 고른 것을 쓴다. 그 자리에서 줄고 적힌다 */
  use(): Special[] {
    const used = spend(this.picked);
    this.clear();
    return used;
  }
}

/** 받침이 있으면 '을' */
const GOT: Record<Special, string> = tr(
  { tiger: '백호를 얻었어요!', dragon: '용을 얻었어요!', phoenix: '불사조를 얻었어요!', fox: '구미호를 얻었어요!' },
  { tiger: 'You got a Tiger!', dragon: 'You got a Dragon!', phoenix: 'You got a Phoenix!', fox: 'You got a Fox!' },
);

/** 상자 셋 가운데 하나 */
export class Prize {
  gift: Gift | null = null;
  /** 연 상자. -1 = 아직 */
  picked = -1;
  /** 나온 것 */
  k: Special | null = null;
  /** 연 지 (초) */
  t = 0;

  show(g: Gift | null): void {
    this.gift = g;
    this.picked = -1;
    this.k = null;
    this.t = 0;
  }
  /** 이 상자를 연다. 나온 것. 이미 열었으면 null */
  pick(i: number): Special | null {
    if (!this.gift || this.picked >= 0) return null;
    this.k = open(i);
    if (this.k) this.picked = i;
    return this.k;
  }
  /** 안 고르고 넘어간다: 첫째 상자의 것을 받는다 */
  leave(): void {
    this.pick(0);
    this.show(null);
  }
  step(dt: number): void {
    if (this.picked >= 0) this.t += dt;
  }
  get say(): string {
    return this.k ? GOT[this.k] : tr('아이템 상자를 골라요', 'Pick a chest');
  }
}
