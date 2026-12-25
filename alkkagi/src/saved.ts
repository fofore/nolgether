// 이 기기에 적어 두는 것. 표(token)는 놀게더의 대기실에서 만든 것을 쓴다 (public/app.js).
import type { Saved } from '../../shared/table/index.ts';
import { LEVELS, type Level } from './sim/index.js';

// ?p=2 처럼 붙이면 같은 브라우저에서 다른 사람으로 해 볼 수 있다 (놀게더와 같다)
const p = new URLSearchParams(location.search).get('p');
const tail = p ? `.${p}` : '';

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

/** 대기실로 돌아가서 보여 줄 한 줄 (public/app.js가 읽고 지운다) */
export function tellLobby(line: string): void {
  try {
    sessionStorage.setItem('nolgether.note', line);
  } catch {
    // 저장이 막힌 브라우저
  }
}

export const me = {
  token: read(`nolgether.token${tail}`) ?? '',
  get level(): Level {
    const v = read('alkkagi.level');
    return v && Object.hasOwn(LEVELS, v) ? (v as Level) : 'normal';
  },
  set level(l: Level) {
    write('alkkagi.level', l);
  },
  /** 혼합현실에서 맞춘 판의 크기와 각도. 이 사람의 눈에만 그렇고, 친구에게는 알리지 않는다 */
  get table(): unknown {
    try {
      return JSON.parse(read('alkkagi.table') ?? 'null');
    } catch {
      return null;
    }
  },
  set table(v: Saved) {
    write('alkkagi.table', JSON.stringify(v));
  },
};
