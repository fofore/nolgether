// 느리면 스스로 낮춘다: 점의 촘촘함과 털의 겹. 한 번 내려가면 그 판에서는 다시 올리지 않는다 (오르락내리락하지 않게).
type Steps = readonly (readonly [ratio: number, layers: number])[];
const STEPS: Steps = [[2, 5], [1.75, 3], [1.5, 2], [1.25, 1], [1, 0]];

export class Quality {
  step = 0;
  private slow = 0;
  private seen = 0;
  private count = 0;
  /** 낮추기 전에 한 장에 걸리던 시간과 그때의 단계 */
  private was = 0;
  private from = 0;
  private settled = false;
  private readonly apply: (ratio: number, layers: number) => void;

  private readonly steps: Steps;
  private readonly limit: number;
  /** limit = 한 장이 이보다 오래 걸리면 느린 것 */
  constructor(apply: (ratio: number, layers: number) => void, steps: Steps = STEPS, limit = 1 / 45) {
    this.apply = apply;
    this.steps = steps;
    this.limit = limit;
    apply(...steps[0]!);
  }
  set(step: number): void {
    this.step = Math.max(0, Math.min(this.steps.length - 1, step));
    this.slow = this.seen = this.count = 0;
    this.apply(...this.steps[this.step]!);
  }
  /** 한 장에 걸린 시간(초). 잠깐 끊긴 것은 세지 않고, 1.5초쯤 이어서 느리면 한 단계 낮춘다. 바뀌었으면 true */
  frame(dt: number): boolean {
    if (dt > 0.25 || this.settled) return false;
    this.count++;
    this.seen += dt;
    this.slow += dt > this.limit ? dt : 0;
    if (this.seen < 1.5) return false;
    const bad = this.slow / this.seen > 0.6;
    const mean = this.seen / this.count;
    this.slow = this.seen = this.count = 0;
    if (!bad) return false;
    if (!this.was) [this.was, this.from] = [mean, this.step];
    else if (this.step >= this.from + 2) {
      // 두 단계를 낮춰도 그대로면 그림 탓이 아니다 (전화의 절전 모드는 1초에 30장으로 묶는다): 되돌리고 그만둔다
      if (mean > this.was * 0.88) {
        this.settled = true;
        this.set(this.from);
        return true;
      }
      [this.was, this.from] = [mean, this.step];
    }
    if (this.step >= this.steps.length - 1) return false;
    this.set(this.step + 1);
    return true;
  }
}
