// 손가락(마우스)이 풍선에 닿은 것을 톡과 밀기로 가른다. 화면을 모르는 셈만 있어서 시험하기 쉽다. 길이는 화면의 px, 시각은 초.
// 닿으면 풍선이 멈칫하고(grab), 많이 움직이면 그 빠르기로 밀고(push), 가만히 있거나 떼면 톡(tap).
// 밖에서 쓸고 들어와 지나가도 민 것이다. 한 번 친 손가락은 풍선에서 떨어진 다음에야 다시 친다.
import { FINGER } from '../numbers.ts';

/** 화면에서 본 풍선 */
export interface Disc {
  x: number;
  y: number;
  r: number;
}

export interface StrokeSink {
  /** 지금 풍선이 보이는 자리. 칠 수 없으면 null */
  disc(): Disc | null;
  /** 손가락이 닿았다. 칠 수 없으면 거짓 */
  grab(x: number, y: number): boolean;
  /** 톡. side = 누른 곳이 가운데에서 옆으로 벗어난 정도 (-1~1) */
  tap(side: number): void;
  /** (vx, vy) = 민 빠르기 (px/초). side = 민 쪽을 보고 오른쪽(+)이나 왼쪽(-) 옆을 친 정도 -1~1, top = 앞쪽을 친 정도 0~1 */
  push(vx: number, vy: number, side: number, top: number): void;
}

const KEEP = 12;
/** 빠르기를 재는 토막 (초). 화면 한 장쯤 */
const SPAN = 0.012;

class Stroke {
  /** 지난 자리들: 새것이 뒤에 */
  readonly t = new Float64Array(KEEP);
  readonly x = new Float64Array(KEEP);
  readonly y = new Float64Array(KEEP);
  n = 0;
  on = false;
  /** 풍선에서 떨어진 적이 있어 다시 칠 수 있다 */
  free = true;
  /** 닿은 때와 자리 */
  at = 0;
  ax = 0;
  ay = 0;
  /** 닿은 곳이 가운데에서 벗어난 정도 (반지름의 몇 배) */
  ox = 0;
  oy = 0;
  /** 이미 움직이며 들어왔다 */
  swept = false;
  /** 쓸고 지나가며 민 것이다 */
  through = false;

  add(t: number, x: number, y: number): void {
    if (this.n === KEEP) {
      this.t.copyWithin(0, 1);
      this.x.copyWithin(0, 1);
      this.y.copyWithin(0, 1);
      this.n--;
    }
    this.t[this.n] = t;
    this.x[this.n] = x;
    this.y[this.n++] = y;
  }
  /** 마지막에서 back번째 */
  get lastX(): number {
    return this.x[this.n - 1]!;
  }
  get lastY(): number {
    return this.y[this.n - 1]!;
  }
}

const { abs, hypot, max, min, sign } = Math;

/** 점 (x, y)에서 선분까지 가장 가까운 거리 */
function near(x: number, y: number, x0: number, y0: number, x1: number, y1: number): number {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const k = max(0, min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
  return hypot(x0 + dx * k - x, y0 + dy * k - y);
}

/** 벗어난 정도(반지름의 몇 배) → 회전의 세기 0~1 */
const strength = (off: number): number => max(0, min(1, (off - FINGER.spin[0]) / (FINGER.spin[1] - FINGER.spin[0])));

export class Strokes {
  private readonly list = new Map<number, Stroke>();
  private readonly sink: StrokeSink;
  private readonly v = { x: 0, y: 0 };

  constructor(sink: StrokeSink) {
    this.sink = sink;
  }

  /** 풍선을 누르고 있는 손가락이 있는지 */
  get pressing(): boolean {
    for (const s of this.list.values()) if (s.on) return true;
    return false;
  }

  down(id: number, t: number, x: number, y: number): void {
    const s = new Stroke();
    s.add(t, x, y);
    this.list.set(id, s);
    const d = this.sink.disc();
    if (d && hypot(x - d.x, y - d.y) <= d.r + FINGER.slack) this.touch(s, d, t, x, y);
  }

  move(id: number, t: number, x: number, y: number): void {
    const s = this.list.get(id);
    if (!s) return;
    const [x0, y0] = [s.lastX, s.lastY];
    s.add(t, x, y);
    if (s.on) return this.judge(s, t);
    const d = this.sink.disc();
    if (!d) return;
    if (!s.free) {
      if (hypot(x - d.x, y - d.y) > d.r + FINGER.slack) s.free = true;
      return;
    }
    if (near(d.x, d.y, x0, y0, x, y) > d.r + FINGER.slack * 0.5) return;
    s.swept = true;
    this.touch(s, d, t, x, y);
    if (s.on) this.judge(s, t);
  }

  up(id: number, t: number, x: number, y: number): void {
    const s = this.list.get(id);
    if (!s) return;
    if (x !== s.lastX || y !== s.lastY) this.move(id, t, x, y);
    this.list.delete(id);
    if (!s.on) return;
    if (hypot(s.lastX - s.ax, s.lastY - s.ay) >= FINGER.move) this.push(s, t);
    else this.tap(s);
  }

  /** 끊김: 누르고 있던 풍선은 톡으로 놓아준다 */
  cancel(id: number): void {
    const s = this.list.get(id);
    this.list.delete(id);
    if (s?.on) this.tap(s);
  }
  clear(): void {
    this.list.clear();
  }

  /** 장면마다: 가만히 누르고 있으면 톡, 가만히 있는 손가락으로 풍선이 날아와도 닿은 것 */
  tick(t: number): void {
    for (const s of this.list.values()) {
      if (s.on) {
        this.judge(s, t);
        if (s.on && t - s.at >= FINGER.tap) this.tap(s);
        continue;
      }
      const d = this.sink.disc();
      if (!d) continue;
      const far = hypot(s.lastX - d.x, s.lastY - d.y);
      if (!s.free) s.free = far > d.r + FINGER.slack;
      else if (far <= d.r) this.touch(s, d, t, s.lastX, s.lastY);
    }
  }

  private touch(s: Stroke, d: Disc, t: number, x: number, y: number): void {
    if (!this.sink.grab(x, y)) return;
    s.on = true;
    s.free = false;
    s.at = t;
    s.ax = x;
    s.ay = y;
    s.ox = (x - d.x) / d.r;
    s.oy = (y - d.y) / d.r;
  }

  private judge(s: Stroke, t: number): void {
    const far = hypot(s.lastX - s.ax, s.lastY - s.ay);
    if (s.swept) {
      // 쓸고 들어온 손가락은 이미 빠르기를 안다: 닿은 그 순간에 민다
      if (this.speed(s, t) >= FINGER.slow * 0.6 || far >= FINGER.move) this.push(s, t);
      return;
    }
    if (far >= FINGER.far || (far >= FINGER.move && t - s.at >= FINGER.wind)) this.push(s, t);
  }

  /**
   * 마지막 window초의 빠르기를 v에 담고 그 크기를 돌려준다.
   * 방향은 그동안 간 길 전체에서, 크기는 그 가운데 가장 빨랐던 토막에서: 누르고 멈칫한 시간이 섞이면 세게 튕긴 것도 약해진다
   */
  private speed(s: Stroke, t: number): number {
    const { v } = this;
    const n = s.n - 1;
    v.x = v.y = 0;
    let i = n;
    while (i > 0 && t - s.t[i - 1]! <= FINGER.window + 1e-6) i--;
    // 창이 너무 짧으면 하나 더 앞까지
    if (i === n && i > 0) i--;
    if (i === n) return 0;
    let best = 0;
    // 토막은 적어도 SPAN초: 짧은 토막은 손떨림과 시각의 흔들림이 크게 보인다
    for (let from = i, to = i + 1; to <= n; to++) {
      while (from < to - 1 && s.t[to]! - s.t[from + 1]! >= SPAN) from++;
      const far = hypot(s.x[to]! - s.x[from]!, s.y[to]! - s.y[from]!);
      best = max(best, far / max(SPAN, s.t[to]! - s.t[from]!));
    }
    const [dx, dy] = [s.x[n]! - s.x[i]!, s.y[n]! - s.y[i]!];
    const long = hypot(dx, dy);
    if (long < 1) return 0;
    v.x = (dx / long) * best;
    v.y = (dy / long) * best;
    return best;
  }

  private push(s: Stroke, t: number): void {
    s.through = s.swept;
    s.on = s.swept = false;
    if (this.speed(s, t) < 1) {
      this.v.x = (s.lastX - s.ax) / max(0.05, t - s.at);
      this.v.y = (s.lastY - s.ay) / max(0.05, t - s.at);
    }
    const { x, y } = this.v;
    const fast = hypot(x, y) || 1;
    this.sink.push(x, y, this.beside(s, x / fast, y / fast), s.through ? 0 : strength(min(s.ox * (x / fast) + s.oy * (y / fast), -s.oy)));
  }

  /**
   * (dx, dy) 쪽으로 밀었을 때 옆을 친 정도.
   * 민 줄이 가운데에서 비켜 간 길이와, 누른 자리가 화면에서 옆으로 벗어난 길이 가운데 작은 것: 아래쪽을 눌러 비스듬히 민 것이나,
   * 오른쪽 아래에서 왼쪽 위로 가운데를 지나가는 엄지는 돌리려던 것이 아니다
   */
  private beside(s: Stroke, dx: number, dy: number): number {
    const line = s.oy * dx - s.ox * dy;
    if (s.through) return sign(line) * strength(abs(line));
    return line * s.ox > 0 ? sign(line) * strength(min(abs(line), abs(s.ox))) : 0;
  }
  private tap(s: Stroke): void {
    s.on = s.swept = false;
    this.sink.tap(max(-1, min(1, s.ox)));
  }
}
