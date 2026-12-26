// 단계 깨기에서 몇 단계까지 깼는지, 튜토리얼을 보았는지, 가진 아이템과 아직 안 연 상자를 이 기기에 적어 둔다. 저장이 막힌 브라우저에서는 창을 닫을 때까지만 기억한다.
import { ITEMS, draw } from '../gifts.js';
import type { Special } from '../sim/kinds.js';
import { STAGES } from '../stages.js';

const KEY = 'puzzle.stages';
/** 이보다 많이 가질 수는 없다: 넘으면 망가진 값 */
const LOTS = 99;
export type Items = Record<Special, number>;
/** no단계를 처음 깨고 받은 상자 셋. 하나만 연다 */
export interface Gift {
  no: number;
  in: Special[];
}
const none = (): Items => ({ tiger: 0, dragon: 0, phoenix: 0, fox: 0 });
/** gifted = 몇 단계의 몫까지 받았나 */
const kept = { done: 0, taught: false, items: none(), gifted: 0, gift: null as Gift | null };
/** 적어 두지 못했다: 이제부터는 여기 있는 것이 맞다 */
let loose = false;
/** 아이템이 생기기 전에 깬 단계의 몫으로 한꺼번에 받은 것. 알려 줄 때까지 */
let late: Items | null = null;

const fit = (n: unknown): number => (Number.isInteger(n) ? Math.max(0, Math.min(STAGES.length, n as number)) : 0);
const count = (n: unknown): number => (Number.isInteger(n) && (n as number) > 0 && (n as number) <= LOTS ? (n as number) : 0);
const known = (k: unknown): k is Special => ITEMS.includes(k as Special);
function box(v: unknown): Gift | null {
  const g = v as { no?: unknown; in?: unknown } | null | undefined;
  return g && fit(g.no) > 0 && Array.isArray(g.in) && g.in.length === 3 && g.in.every(known) ? { no: fit(g.no), in: [...(g.in as Special[])] } : null;
}

function read(): typeof kept {
  if (!loose)
    try {
      const text = localStorage.getItem(KEY);
      const was = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
      if (was && typeof was === 'object') {
        kept.done = Math.max(kept.done, fit(was.done));
        kept.taught ||= was.taught === true;
        const mine = was.items as Record<string, unknown> | null | undefined;
        kept.items = Object.fromEntries(ITEMS.map((k) => [k, count(mine?.[k])])) as Items;
        kept.gifted = Math.max(kept.gifted, fit(was.gifted));
        kept.gift = box(was.gift);
      }
    } catch {
      // 저장이 막혔거나 못 읽을 글이다
    }
  if (kept.gifted < kept.done) catchUp();
  return kept;
}
function write(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    loose = true; // 비공개 창
  }
}
/** 아이템이 생기기 전에 깬 단계들: 단계마다 하나씩 그 자리에서 뽑아 준다 */
function catchUp(): void {
  for (let no = kept.gifted + 1; no <= kept.done; no++) {
    const k = draw(no, Math.random());
    if (!k) continue;
    kept.items[k]++;
    (late ??= none())[k]++;
  }
  kept.gifted = kept.done;
  write();
}

/** 몇 단계까지 깼나 (0 = 아직) */
export const done = (): number => read().done;
/** no단계를 깼다. 처음 깼고 아이템이 있는 단계면 상자 셋이 생긴다. 앞에서 깬 것을 다시 깨면 아무 일도 없다. 장면마다 불러도 된다 */
export function finish(no: number): void {
  read();
  no = fit(no);
  if (no <= kept.done) return;
  open(0); // 아직 안 연 것이 있었으면 잃지 않게
  const three = [0, 1, 2].map(() => draw(no, Math.random()));
  kept.gift = three.every(known) ? { no, in: three } : null;
  kept.done = kept.gifted = no;
  write();
}
/** 튜토리얼을 끝냈거나 건너뛰었나. 한 단계라도 깬 사람은 본 것으로 친다 */
export const taught = (): boolean => read().taught || kept.done > 0;
export function teach(): void {
  read().taught = true;
  write();
}

/** 가진 아이템 */
export const items = (): Readonly<Items> => read().items;
/** 열기를 기다리는 상자 */
export const gift = (): Gift | null => read().gift;
/** i번째 상자를 연다. 나온 것을 돌려준다 */
export function open(i: number): Special | null {
  const k = read().gift?.in[i];
  if (!k) return null;
  kept.items[k]++;
  kept.gift = null;
  write();
  return k;
}
/** 쓴다: 가진 것만. 정말로 쓴 것을 돌려준다 */
export function spend(list: readonly Special[]): Special[] {
  read();
  const used = list.filter((k) => kept.items[k] > 0 && kept.items[k]--);
  if (used.length) write();
  return used;
}
/** 한꺼번에 받은 것: 한 번 알려 주면 잊는다 */
export const caught = (): Readonly<Items> | null => (read(), late);
export function told(): void {
  late = null;
}
