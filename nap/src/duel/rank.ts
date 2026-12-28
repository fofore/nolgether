// 등수와 그 글. 화면(board.ts)과 혼합현실의 표지판(xr/signs.ts)이 같은 것을 보여 준다.
import { LOCALE, tr } from '../../../shared/lang.js';

export interface Row {
  id: string;
  name: string;
  color: string;
  score: number;
  /** 1부터. 같은 점수는 같은 등수 */
  place: number;
  me: boolean;
}

/** 점수가 높은 사람부터. 같으면 앉은 차례대로 (자리가 자꾸 바뀌지 않게) */
export function rank(list: readonly Omit<Row, 'place'>[]): Row[] {
  const rows = [...list].sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, place: rows.findIndex((o) => o.score === r.score) + 1 }));
}

/** 다 보일 자리가 없으면 앞의 몇 명과 나 */
export function brief(rows: readonly Row[], most: number): Row[] {
  if (rows.length <= most) return [...rows];
  const at = rows.findIndex((r) => r.me);
  return at < most ? rows.slice(0, most) : [...rows.slice(0, most - 1), rows[at]!];
}

export const points = (n: number): string => n.toLocaleString(LOCALE);

/** 영어의 등수: 1st, 2nd, 3rd, 4th. 열까지만 */
const nth = (n: number): string => `${n}${['st', 'nd', 'rd'][n - 1] ?? 'th'}`;

/** 결과의 한마디 */
export function verdict(rows: readonly Row[]): string {
  const first = rows.filter((r) => r.place === 1);
  const me = rows.find((r) => r.me);
  if (me) return me.place > 1 ? tr(`${me.place}등이에요`, `${nth(me.place)} place`) : first.length > 1 ? tr('함께 1등이에요!', 'Tied for 1st!') : tr('1등이에요!', '1st place!');
  if (!first.length) return tr('끝났어요', 'Game over');
  return first.length > 1 ? tr(`${first.length}명이 함께 1등이에요!`, `${first.length} tied for 1st!`) : tr(`${first[0]!.name}님이 1등이에요!`, `${first[0]!.name} wins!`);
}
