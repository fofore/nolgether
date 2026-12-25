// 하던 바구니 이어 하기. 규칙은 씨앗과 "몇 번째 걸음에 어디에 놓았나"가 같으면 끝자리까지 같은 판이 되므로, 그것만 적어 두었다가 다시 굴린다.
// 이 창에만 적는다(sessionStorage): 새로 고침, 잠긴 전화가 버린 화면에서 돌아올 때 그대로 있다.
import { PHYSICS } from '../numbers.js';
import { Game } from '../sim/game.js';

export interface Log {
  /** 어느 방의 몇째 판, 누구의 바구니 */
  key: string;
  seed: number;
  /** 몇 번째 걸음에, 어디를 겨눠 놓았나 */
  drops: [tick: number, x: number][];
  /** 여기까지 굴러갔다 */
  tick: number;
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;

const PLACE = 'nap-duel';

function fits(v: unknown, key: string, seed: number): v is Log {
  const l = v as Log | null;
  return !!l && l.key === key && l.seed === seed && Number.isFinite(l.tick) && Array.isArray(l.drops) && l.drops.every((d) => Array.isArray(d) && d.length === 2 && d.every(Number.isFinite));
}

/** 이 판을 적는다 */
export class Diary {
  readonly log: Log;
  private readonly store: Store | null;

  /** 적어 둔 것이 있으면 이어서, 없으면 새로 */
  constructor(key: string, seed: number, store: Store | null) {
    this.store = store;
    let old: unknown = null;
    try {
      old = JSON.parse(store?.getItem(PLACE) ?? 'null');
    } catch {
      // 저장이 막힌 브라우저
    }
    this.log = fits(old, key, seed) ? old : { key, seed, drops: [], tick: 0 };
  }

  drop(tick: number, x: number): void {
    this.log.drops.push([tick, x]);
    this.save(tick);
  }
  /** 가만히 있어도 1초에 한 번은 적는다 */
  pass(tick: number): void {
    if (tick - this.log.tick >= PHYSICS.rate) this.save(tick);
  }
  save(tick: number): void {
    this.log.tick = Math.max(this.log.tick, tick);
    try {
      this.store?.setItem(PLACE, JSON.stringify(this.log));
    } catch {
      // 저장이 막힌 브라우저
    }
  }
}

/** 적어 둔 대로 다시 굴린다. 느린 전화가 멈칫하지 않게 조금씩 */
export class Replay {
  readonly game: Game;
  private readonly log: Log;
  private at = 0;

  constructor(log: Log) {
    this.log = log;
    this.game = new Game(log.seed);
  }

  /** ms 동안만 굴린다. 다 굴렸으면 true */
  run(ms = Infinity): boolean {
    const { game: g, log } = this;
    const stop = performance.now() + ms;
    for (let n = 1; ; n++) {
      const next = log.drops[this.at];
      if (next && g.tick >= next[0]) {
        g.drop(next[1]);
        this.at++;
      } else if (g.over || (!next && g.tick >= log.tick)) break;
      else g.step();
      if (n % 60 === 0 && performance.now() > stop) return false;
    }
    // 지나간 일은 다시 보여 주지 않는다. 넘친 바구니만 다시 깬다
    g.events = g.events.filter((e) => e.type === 'end');
    return true;
  }
}
