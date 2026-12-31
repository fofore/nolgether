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
  /** 도움말의 다섯 가지 가운데 해 본 것 (game.ts의 HOW): '11010'. 친구와 할 때는 해 본 것을 다시 안 알려 준다 */
  get known(): boolean[] {
    const v = read('balloon.known') ?? '';
    return [0, 1, 2, 3, 4].map((i) => v[i] === '1');
  },
  set known(v: readonly boolean[]) {
    write('balloon.known', v.map((x) => (x ? '1' : '0')).join(''));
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
