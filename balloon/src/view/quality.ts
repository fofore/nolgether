// 전화가 느리면 스스로 점의 촘촘함을 낮춘다. 한 번 내려가면 다시 올리지 않는다 (오르락내리락하지 않게).
const STEPS = [2, 1.6, 1.3, 1] as const;

export class Quality {
  private step = 0;
  private slow = 0;
  private seen = 0;

  get ratio(): number {
    return Math.min(STEPS[this.step]!, devicePixelRatio || 1);
  }
  /** 한 장에 걸린 시간(초). 1.5초쯤 이어서 느리면 한 단계 낮춘다. 바뀌었으면 참 */
  frame(dt: number): boolean {
    if (dt > 0.25 || this.step >= STEPS.length - 1) return false;
    this.seen += dt;
    if (dt > 1 / 45) this.slow += dt;
    if (this.seen < 1.5) return false;
    const bad = this.slow / this.seen > 0.6;
    this.seen = this.slow = 0;
    if (!bad) return false;
    const was = this.ratio;
    this.step++;
    return this.ratio !== was;
  }
}
