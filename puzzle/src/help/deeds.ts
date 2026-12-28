// 신비한 동물이 하는 일: 어떤 모양으로 부르고, 무엇을 데려가나. 데려가는 칸은 손으로 적지 않고 규칙으로 진짜 한 번 해 보고 얻는다: 규칙이 바뀌면 그림도 따라 바뀐다.
import { tr } from '../../../shared/lang.js';
import { BURST, pathOf } from '../sim/effects.js';
import { H, N, W, at, far2, xOf, yOf, type Animal, type Kind, type Special } from '../sim/kinds.js';
import { createBoard, piece, swap, tap, tick, type Board, type Ev } from '../sim/board.js';

type Fire = Extract<Ev, { e: 'fire' }>;
/** 모양: 칸들 [x, y]. 왼쪽 위가 [0, 0] */
export type Shape = readonly (readonly [number, number])[];

export const SHAPES: Record<'three' | Special, readonly Shape[]> = {
  three: [[[0, 0], [1, 0], [2, 0]]],
  tiger: [[[0, 0], [1, 0], [0, 1], [1, 1]]],
  dragon: [[[0, 0], [1, 0], [2, 0], [3, 0]]],
  phoenix: [
    [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
    [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
  ],
  fox: [[[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]],
};
/** make = 부르는 모양, does = 하는 일. 한 줄에서 안 꺾이게 짧게 */
export const DEEDS: readonly { k: Special; make: string; does: string }[] = [
  { k: 'tiger', make: tr('네모로 넷', '2×2 square'), does: tr('쓸모 있는 곳으로', 'Leaps to help') },
  { k: 'dragon', make: tr('한 줄로 넷', '4 in a row'), does: tr('한 줄 모두', 'A whole line') },
  { k: 'phoenix', make: tr('ㄱ이나 ㅜ로 다섯', 'L or T of 5'), does: tr('둘레를 넓게', 'All around it') },
  { k: 'fox', make: tr('한 줄로 다섯', '5 in a row'), does: tr('같은 동물 모두', 'All of a kind') },
];
/** 둘을 합치면. b가 여럿이면 그 가운데 아무나: 그림에는 첫째로 해 본다 */
export const PAIRS: readonly { a: Special; b: readonly Special[]; does: string }[] = [
  { a: 'dragon', b: ['dragon'], does: tr('가로세로 한 줄씩', '1 line each way') },
  { a: 'dragon', b: ['phoenix'], does: tr('가로세로 세 줄씩', '3 lines each way') },
  { a: 'phoenix', b: ['phoenix'], does: tr('둘레를 훨씬 넓게', 'Much wider') },
  { a: 'tiger', b: ['tiger'], does: tr('네 곳으로', 'Four leaps') },
  { a: 'tiger', b: ['phoenix', 'dragon'], does: tr('데리고 뛰어가요', 'Leaps with it') },
  { a: 'fox', b: ['dragon', 'phoenix', 'tiger'], does: tr('같은 동물이 변신', 'Many at once') },
  { a: 'fox', b: ['fox'], does: tr('판 전체', 'Whole board') },
];

/** 작은 판 한 장 */
export interface Scene {
  cells: readonly Kind[];
  /** 신비한 동물이 앉은 칸 */
  seat: number;
  /** 데려가는 칸들 */
  lit: ReadonlySet<number>;
  /** 백호가 뛰어가 내려앉는 칸들 */
  leaps: readonly number[];
}
const LETTER: Record<string, Animal> = { f: 'frog', p: 'penguin', c: 'chick', r: 'rabbit', o: 'owl' };
const MAP = ['fpcrofp', 'crofpcr', 'ofpcrof', 'pcrofpc', 'rofpcro', 'fpcrofp', 'crofpcr', 'ofpcrof'].join('');
const SEAT = at(3, 4);
/** 백호가 고르는 곳의 씨앗: 멀리, 네 마리면 네 귀퉁이로 뛰는 것이 그림으로 잘 보인다 */
const SEED = 54;
const ALL = Array.from({ length: N }, (_, c) => c);
const round = (c: number, r2: number): number[] => ALL.filter((q) => far2(q, c) <= r2);

/** 터진 것이 데려가는 칸들 */
export function taken(e: Fire): number[] {
  if (e.act === 'fly') return e.flights.flatMap((f) => pathOf(f).flat());
  if (e.act === 'burst') return round(e.at, e.r2);
  if (e.act === 'spirit') return e.marks.map((m) => m.at);
  if (e.act === 'wipe') return ALL;
  return e.to.flatMap(({ at: c }) => (!e.carry ? [c] : e.carry === 'dragon' ? pathOf({ dir: e.d, line: e.d === 'h' ? yOf(c) : xOf(c), wide: 1, back: false }).flat() : round(c, BURST)));
}

/** 한 마리를 누르거나(b 없음), 둘을 합치기 직전의 판 */
export function ready(a: Special, b?: Special): { board: Board; go: () => void } {
  const board = createBoard(SEED);
  ALL.forEach((c) => (board.cells[c] = piece(board, LETTER[MAP[c]!]!)));
  board.cells[SEAT] = piece(board, a);
  if (b) board.cells[SEAT - 1] = piece(board, b);
  return { board, go: () => void (b ? swap(board, SEAT - 1, SEAT) : tap(board, SEAT)) };
}
const made = new Map<string, Scene>();
export function scene(a: Special, b?: Special): Scene {
  const key = `${a}${b ?? ''}`;
  const old = made.get(key);
  if (old) return old;
  const { board, go } = ready(a, b);
  const cells = board.cells.map((p) => p!.k);
  // 합치면 한 마리는 사라진다: 그 칸은 본디 동물로 둔다
  if (b) cells[SEAT - 1] = LETTER[MAP[SEAT - 1]!]!;
  go();
  let fire: Fire | undefined;
  for (let i = 0; i < 60 && !fire; i++) fire = tick(board).find((e): e is Fire => e.e === 'fire');
  if (!fire) throw new Error(`안 터졌다: ${key}`);
  const lit = new Set(taken(fire));
  if (fire.act === 'spirit' && fire.turn) for (const c of lit) cells[c] = fire.turn;
  const s: Scene = { cells, seat: SEAT, lit, leaps: fire.act === 'leap' ? fire.to.map((t) => t.at) : [] };
  made.set(key, s);
  return s;
}
export { H, W };
