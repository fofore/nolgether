// 단계 깨기 한 판: 규칙(sim/stage.js)을 굴리고, 화면에 보이는 목표의 숫자를 센다. 숫자는 규칙이 센 것보다 조금 늦다: 빛이 그림에 닿아야 준다.
import { tr } from '../../../shared/lang.js';
import type { Board, Ev } from '../sim/board.js';
import type { Special } from '../sim/kinds.js';
import { createStage, step } from '../sim/stage.js';
import { STAGES, type GoalKind } from '../stages.js';

export const LAST = STAGES.length;
/** 소리 내어 읽을 이름. 도움말과 쪽지에는 그대로 적힌다: 영어도 한 칸에 들어가게 짧게 */
export const NAME: Record<GoalKind, string> = tr(
  { frog: '개구리', penguin: '펭귄', chick: '병아리', rabbit: '토끼', owl: '부엉이', tiger: '백호', dragon: '용', phoenix: '불사조', fox: '구미호', leaf: '낙엽', box: '상자', snow: '눈', egg: '알' },
  { frog: 'Frog', penguin: 'Penguin', chick: 'Chick', rabbit: 'Rabbit', owl: 'Owl', tiger: 'Tiger', dragon: 'Dragon', phoenix: 'Phoenix', fox: 'Fox', leaf: 'Leaves', box: 'Crate', snow: 'Snow', egg: 'Egg' },
);

export interface Goal {
  k: GoalKind;
  /** 화면에 적힌 남은 수 */
  left: number;
  /** 줄어들 때마다 하나씩 */
  beat: number;
}

export class Climb {
  readonly no: number;
  readonly tip: string;
  readonly goals: Goal[];
  private readonly seed: number;
  private readonly stage: ReturnType<typeof createStage>;

  constructor(no: number, seed = Math.floor(Math.random() * 2 ** 32), items: readonly Special[] = []) {
    this.no = no;
    this.seed = seed;
    this.stage = createStage(no, seed, true, items);
    this.tip = STAGES[no - 1]?.tip ?? '';
    this.goals = this.stage.goals.map(({ k, need }) => ({ k, left: need, beat: 0 }));
  }
  /** 고른 아이템이 끼어든 같은 판. 떨어져 들어오던 만큼 따라가 둔다: 보이던 것은 그대로이고 그 칸만 바뀐다. 한 번도 옮기기 전에만 */
  join(items: readonly Special[]): Climb {
    const c = new Climb(this.no, this.seed, items);
    while (c.board.tick < this.board.tick) step(c.stage);
    return c;
  }
  /** 끼워 넣은 동물들이 앉은 칸 */
  get guests(): { k: Special; id: number; at: number }[] {
    return this.stage.items.map(({ k, id }) => ({ k, id, at: this.board.cells.findIndex((p) => p?.id === id) }));
  }
  get board(): Board {
    return this.stage.board;
  }
  /** 남은 횟수 */
  get left(): number {
    return this.board.left;
  }
  set left(n: number) {
    this.board.left = n;
  }
  get over(): 'won' | 'lost' | null {
    return this.stage.over;
  }
  /** 손댈 수 있나 */
  get open(): boolean {
    return !this.over && this.left > 0;
  }
  beat(): Ev[] {
    return step(this.stage);
  }
  need(k: GoalKind): number {
    return this.goals.find((g) => g.k === k)?.left ?? 0;
  }
  private real(k: GoalKind): number {
    const g = this.stage.goals.find((o) => o.k === k);
    return g ? g.need - g.got : 0;
  }
  /** 빛 하나가 그림에 닿았다. 다 찼으면 'full' */
  got(k: GoalKind): 'less' | 'full' | '' {
    const g = this.goals.find((o) => o.k === k);
    if (!g || g.left <= this.real(k)) return '';
    g.beat++;
    return --g.left ? 'less' : 'full';
  }
  /** 날아가는 빛이 없으면 규칙이 센 것과 같게. 이렇게 다 찬 것들을 돌려준다 */
  even(flying: (k: GoalKind) => number): GoalKind[] {
    const full: GoalKind[] = [];
    for (const g of this.goals) {
      const real = this.real(g.k);
      if (g.left <= real || flying(g.k)) continue;
      g.left = real;
      g.beat++;
      if (!real) full.push(g.k);
    }
    return full;
  }
  /** 화면의 숫자가 규칙을 따라잡았나 */
  get shown(): boolean {
    return this.goals.every((g) => g.left <= this.real(g.k));
  }
  /** 시험판: 바로 깬다 */
  win(): void {
    for (const g of this.stage.goals) g.got = g.need;
  }
}
