// 겨루기의 시계: 서버가 정한 시작과 끝을 보고 지금 무엇을 할 때인지 안다. 시각은 모두 화면 시계(performance.now)의 ms.
import { DUEL } from '../numbers.js';

export interface Moment {
  /** 가운데 큰 숫자. 0은 "시작!" */
  count: 3 | 2 | 1 | 0 | null;
  /** 시작했다 */
  begun: boolean;
  /** 시간이 다 됐다: 이제 놓을 수 없다 */
  over: boolean;
  /** 남은 초 (올림) */
  left: number;
  /** 얼마 안 남았다 */
  last: boolean;
}

export function moment(now: number, startAt: number, endAt: number): Moment {
  const to = startAt - now;
  const begun = to <= 0;
  const over = now >= endAt;
  const left = Math.max(0, Math.ceil((endAt - Math.max(now, startAt)) / 1000));
  const count = to > 3000 ? null : to > 0 ? (Math.ceil(to / 1000) as 1 | 2 | 3) : to > -DUEL.startFor * 1000 ? 0 : null;
  return { count, begun, over, left, last: begun && !over && left <= DUEL.lastFor };
}

/** 161 → 2:41 */
export const clockText = (sec: number): string => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
