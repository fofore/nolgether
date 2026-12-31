// 이 기기에 적어 두는 것.
import type { Saved } from '../../shared/table/index.ts';
import { LEVELS, type Level } from './sim/index.js';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // 저장이 막힌 브라우저
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장이 막힌 브라우저
  }
}

export const me = {
  get level(): Level {
    const v = read('balloon.level');
    return v && Object.hasOwn(LEVELS, v) ? (v as Level) : 'easy';
  },
  set level(l: Level) {
    write('balloon.level', l);
  },
  /** 혼합현실에서 맞춘 코트의 크기와 각도 */
  get table(): unknown {
    try {
      return JSON.parse(read('balloon.table') ?? 'null');
    } catch {
      return null;
    }
  },
  set table(v: Saved) {
    write('balloon.table', JSON.stringify(v));
  },
};
