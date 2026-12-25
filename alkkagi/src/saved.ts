// 이 기기에 적어 두는 것. 닉네임과 표(token)는 놀게더의 다른 게임과 같은 것을 쓴다 (public/app.js).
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
function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 저장이 막힌 브라우저
  }
}

function token(): string {
  const key = `nolgether.token${tail}`;
  const old = read(key);
  if (old) return old;
  const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  write(key, made);
  return made;
}

export const me = {
  token: token(),
  get level(): Level {
    const v = read('alkkagi.level');
    return v && Object.hasOwn(LEVELS, v) ? (v as Level) : 'normal';
  },
  set level(l: Level) {
    write('alkkagi.level', l);
  },
  get name(): string {
    return read(`nolgether.name${tail}`) ?? '';
  },
  /** 비워 두면 놀게더에 적어 둔 이름은 그대로 */
  set name(n: string) {
    if (n) write(`nolgether.name${tail}`, n);
  },
  /** 들어가 있는 방 */
  get room(): string | null {
    const v = read(`alkkagi.room${tail}`);
    return v && /^\d{4}$/.test(v) ? v : null;
  },
  set room(code: string | null) {
    write(`alkkagi.room${tail}`, code);
  },
};
