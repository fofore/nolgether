// 튜토리얼의 진행: 여섯 과를 차례로 굴리고, 무엇을 말하고 어디를 가리킬지 정한다. 규칙은 sim/lesson.js, 판과 할 말은 lessons.js.
import { TOUR } from '../numbers.js';
import { SHAPES, type Shape } from '../help/deeds.ts';
import type { Board, Ev } from '../sim/board.js';
import { tagsOf } from '../sim/board.js';
import type { Animal, Special } from '../sim/kinds.js';
import { LESSONS, createLesson, stepLesson } from '../sim/lesson.js';
import { findGroups } from '../sim/match.js';

/** 과마다 제목 곁에 붙는 그림: 만드는 모양, 나오는(합치는) 동물 */
const PICS: readonly { shapes: readonly Shape[]; kinds: readonly Special[] }[] = [
  { shapes: SHAPES.three, kinds: [] },
  { shapes: SHAPES.tiger, kinds: ['tiger'] },
  { shapes: SHAPES.dragon, kinds: ['dragon'] },
  { shapes: SHAPES.phoenix, kinds: ['phoenix'] },
  { shapes: SHAPES.fox, kinds: ['fox'] },
  { shapes: [], kinds: ['dragon', 'phoenix'] },
];

export class Tour {
  readonly last = LESSONS.length;
  private lesson = createLesson(0, true);
  /** 화면에 적힌 말. done = 방금 한 일을 말하는 중 */
  say = '';
  done = false;
  /** 그 말이 나온 때 */
  private since = -9;
  private clock = 0;
  /** 판이 멎은 때 */
  private ended = -1;
  /** 여섯 과를 다 했다 */
  over = false;

  /** 몇째 과 (1부터) */
  get no(): number {
    return this.lesson.n + 1;
  }
  get board(): Board {
    return this.lesson.board;
  }
  get pics(): (typeof PICS)[number] {
    return PICS[this.lesson.n] ?? PICS[0]!;
  }
  /** 이 과를 다 했다: 곧 다음 과로 */
  get passed(): boolean {
    return this.lesson.over;
  }
  /** 지금 시키는 것. 앞의 말을 읽을 틈이 지나야 가리킨다 */
  get want(): { a: number; b: number } | null {
    return this.done || this.over ? null : this.lesson.want;
  }
  beat(): Ev[] {
    return stepLesson(this.lesson);
  }
  /** 장면마다. 다음 과로 넘어갔으면 참: 판을 새로 놓는다 */
  update(dt: number): boolean {
    this.clock += dt;
    const { lesson: l } = this;
    if (this.over) return false;
    if (l.did) this.tell(l.say, true);
    // 한 일을 읽을 틈을 준 다음에 새로 시킨다
    else if (!this.done || this.clock - this.since > TOUR.read) this.tell(l.say, false);
    if (!l.over) return false;
    if (this.ended < 0) this.ended = this.clock;
    if (this.clock - this.since < TOUR.next || this.clock - this.ended < TOUR.rest) return false;
    this.ended = -1;
    if (this.no >= this.last) {
      this.over = true;
      return false;
    }
    this.lesson = createLesson(l.n + 1, true);
    this.done = false;
    return true;
  }
  private tell(say: string, done: boolean): void {
    if (this.say !== say) this.since = this.clock;
    this.say = say;
    this.done = done;
  }
  /** 지금 시킨 것을 하면 이어지는 칸들과 그 동물. 구미호를 바꿀 때는 데려갈 동물 모두 */
  shape(): { cells: number[]; hue: Animal } | null {
    const w = this.want;
    if (!w || w.b < 0) return null;
    const tags = tagsOf(this.board);
    const other = tags[w.b] ?? tags[w.a];
    if (this.board.cells[w.a]?.k === 'fox' && other) return { hue: other, cells: tags.flatMap((k, c) => (k === other ? [c] : [])) };
    [tags[w.a], tags[w.b]] = [tags[w.b]!, tags[w.a]!];
    const g = findGroups(tags).find((o) => o.cells.includes(w.a) || o.cells.includes(w.b));
    return g ? { hue: g.animal, cells: g.cells } : null;
  }
}
