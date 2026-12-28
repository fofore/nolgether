// 혼자 할 때의 최고 점수. 이 기기에만 적어 둔다.
import { tr } from '../../shared/lang.js';
import { points } from './duel/rank.ts';

export const NEW = tr('새 기록!', 'New record!');
const KEY = 'nap-best';

export class Best {
  score = 0;
  /** 이 판을 시작할 때의 최고 점수 */
  private before = 0;

  constructor() {
    try {
      const n = Number(localStorage.getItem(KEY));
      if (Number.isSafeInteger(n) && n > 0) this.score = n;
    } catch {
      // 저장이 막힌 브라우저
    }
  }

  /** 새 판 */
  begin(): void {
    this.before = this.score;
  }
  /** 넘는 순간 바로 적는다: 끝까지 하지 않고 나가도 남는다 */
  see(score: number): void {
    if (score <= this.score) return;
    this.score = score;
    try {
      localStorage.setItem(KEY, String(score));
    } catch {
      // 저장이 막힌 브라우저
    }
  }

  get beaten(): boolean {
    return this.before > 0 && this.score > this.before;
  }
  /** 시작 화면의 글. 아직 없으면 '' */
  get note(): string {
    return this.score ? tr(`최고 점수 ${points(this.score)}`, `Best score ${points(this.score)}`) : '';
  }
  /** 결과의 글 */
  get word(): string {
    return this.beaten ? NEW : this.note;
  }
}
