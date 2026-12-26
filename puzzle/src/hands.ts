// 손가락과 마우스: 밀기, 톡-톡, 특수 동물 누르기. 못 바꾸는 순간의 손놀림은 잠깐 기억했다가 되는 대로 한다.
import { FEEL } from './numbers.js';
import { W, beside, inside, isSpecial, xOf, yOf } from './sim/kinds.js';
import { ready, swap, tap, type Board } from './sim/board.js';

/** 하고 싶은 일: 동물 id를 (dx,dy) 쪽으로 밀기, 다른 동물 to와 바꾸기, 누르기 */
interface Wish {
  id: number;
  dx: number;
  dy: number;
  to: number;
  left: number;
}
interface Press {
  id: number;
  x: number;
  y: number;
  done: boolean;
}

/** 튜토리얼에서 시킨 일인가: 칸이 하나면 그것을 누르기, 둘이면 그 둘을 바꾸기 (어느 쪽에서 밀든) */
function asked(only: readonly number[], at: number, w: Wish, b: Board): boolean {
  if (!w.to && !w.dx && !w.dy) return only.length === 1 && only[0] === at;
  const to = w.to ? b.cells.findIndex((q) => q?.id === w.to) : at + w.dx + w.dy * W;
  return only.length === 2 && at !== to && only.includes(at) && only.includes(to);
}

export class Hands {
  private wishes: Wish[] = [];
  private readonly presses = new Map<number, Press>();
  /** 톡 눌러 고른 동물 */
  chosen = 0;
  /** 끌고 있는 동물과 끌린 만큼 (칸) */
  held: { id: number; dx: number; dy: number } | null = null;
  /** 마지막으로 만진 뒤 흐른 시간 (초) */
  idle = 0;

  onPick: () => void = () => {};
  onGo: (id: number, held: Hands['held']) => void = () => {};
  /** 낙엽을 덮어 못 옮기는 동물이다 (겨루기) */
  onStuck: (id: number) => void = () => {};
  /** 지금 시킨 일이 아니다: 살짝 흔들리기만 (튜토리얼) */
  onBar: (id: number, held: Hands['held']) => void = () => {};
  /** 상자 쪽으로 밀었다: 상자는 꿈쩍 않는다 (단계 깨기) */
  onBox: (at: number, id: number, held: Hands['held']) => void = () => {};

  reset(): void {
    this.wishes = [];
    this.presses.clear();
    this.chosen = 0;
    this.held = null;
    this.idle = 0;
  }

  /** p = 보이는 자리에서 손가락 아래에 있는 동물. 자리는 칸 단위 */
  down(pointer: number, id: number, x: number, y: number): void {
    this.idle = 0;
    if (id) this.presses.set(pointer, { id, x, y, done: false });
    else this.chosen = 0;
  }

  move(pointer: number, x: number, y: number): void {
    const p = this.presses.get(pointer);
    if (!p || p.done) return;
    this.idle = 0;
    const [dx, dy] = [x - p.x, y - p.y];
    const far = Math.max(Math.abs(dx), Math.abs(dy));
    const flat = Math.abs(dx) > Math.abs(dy);
    // 한쪽으로만 따라온다
    this.held = { id: p.id, dx: flat ? dx * 0.7 : 0, dy: flat ? 0 : dy * 0.7 };
    if (far < FEEL.swipe) return;
    p.done = true;
    this.chosen = 0;
    this.want({ id: p.id, dx: flat ? Math.sign(dx) : 0, dy: flat ? 0 : Math.sign(dy), to: 0 });
  }

  up(b: Board, pointer: number): void {
    const p = this.presses.get(pointer);
    this.presses.delete(pointer);
    if (!p || p.done) return;
    this.idle = 0;
    if (this.held?.id === p.id) {
      this.onGo(p.id, this.held);
      this.held = null;
    }
    const at = b.cells.findIndex((q) => q?.id === p.id);
    if (at < 0) return;
    if (b.cells[at]!.leaf) return this.onStuck(p.id);
    // 튜토리얼: 시킨 칸만 고르거나 누를 수 있다. 둘을 바꾸라고 했으면 신비한 동물도 고르기만 한다
    if (b.only && !b.only.includes(at)) return b.only.length ? this.onBar(p.id, null) : undefined;
    const from = this.chosen ? b.cells.findIndex((q) => q?.id === this.chosen) : -1;
    if (from >= 0 && beside(from, at)) {
      this.want({ id: this.chosen, dx: 0, dy: 0, to: p.id });
      this.chosen = 0;
    } else if (isSpecial(b.cells[at]!.k) && b.only?.length !== 2) {
      this.chosen = 0;
      this.want({ id: p.id, dx: 0, dy: 0, to: 0 });
    } else {
      this.chosen = this.chosen === p.id ? 0 : p.id;
      this.onPick();
    }
  }

  cancel(pointer: number): void {
    this.presses.delete(pointer);
    this.held = null;
  }

  private want(w: Omit<Wish, 'left'>): void {
    // 같은 동물에게 다시 시키면 새것만
    this.wishes = this.wishes.filter((o) => o.id !== w.id).slice(-2);
    this.wishes.push({ ...w, left: FEEL.remember });
  }

  /** 1박마다: 할 수 있게 된 일을 한다 */
  tick(b: Board, dt: number): void {
    this.idle = b.still ? this.idle + dt : 0;
    if (!this.wishes.length) return;
    this.wishes = this.wishes.filter((w) => {
      w.left -= dt;
      const at = b.cells.findIndex((p) => p?.id === w.id);
      const p = b.cells[at];
      let done = !p || p.st === 'gone' || !!p.hit;
      // 튜토리얼: 움직이는 동안에는 기다렸다가, 시킨 일이면 한다
      if (!done && b.only?.length && !asked(b.only, at, w, b)) {
        this.onBar(w.id, this.held);
        this.held = null;
        return false;
      }
      if (!done && b.only?.length !== 0) {
        if (!w.to && !w.dx && !w.dy) done = tap(b, at);
        else {
          const to = w.to ? b.cells.findIndex((q) => q?.id === w.to) : inside(xOf(at) + w.dx, yOf(at) + w.dy) ? at + w.dx + w.dy * W : -1;
          const under = p?.leaf ? p : b.cells[to]?.leaf ? b.cells[to]! : null;
          if (to < 0 || !beside(at, to)) done = true;
          else if (under) {
            this.onStuck(under.id);
            done = true;
          } else if (b.box[to]) {
            this.onBox(to, w.id, this.held);
            done = true;
          } else if (ready(p) && ready(b.cells[to])) {
            const held = this.held;
            this.held = null;
            done = swap(b, at, to);
            this.onGo(w.id, held);
          }
        }
      }
      if ((done || w.left <= 0) && this.held?.id === w.id) this.held = null;
      return !done && w.left > 0;
    });
  }
}
