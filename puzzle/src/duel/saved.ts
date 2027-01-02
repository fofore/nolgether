// 겨루던 판을 이 창에 적어 둔다: 새로 고치거나 전화가 창을 닫았다 열어도 이어 한다. 한 판만 적는다.
import type { Board } from '../sim/board.js';

const KEY = 'forest-duel';

export function keep(id: string, board: Board): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ id, board }));
  } catch {
    // 저장이 막힌 브라우저: 합은 서버가 안다
  }
}
/** 이 판을 하던 것이 있으면. 옛 버전이 적어 둔 판(상자와 남은 횟수가 없다)은 이어 할 수 없다: 버린다 */
export function kept(id: string): Board | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { id: string; board: Board } | null;
    const b = s?.id === id ? s.board : null;
    return b?.cells?.length === 56 && b.box?.length === 56 && b.snow?.length === 56 && typeof b.left === 'number' ? b : null;
  } catch {
    return null;
  }
}
