// 나는 길과 때. 줄의 방향을 u, 높이를 h, 옆을 v로 적어 두고 가로·세로에 똑같이 쓴다.
//   칸에서 솟아 → 줄의 시작 쪽으로 넘어가며 사람을 보고 으르렁 → 고개를 들고 줄 위를 훑고 → 끝에서 감아 오른다.
import * as THREE from 'three';
import { BEAT, BOARD, CELL, COLS, ROWS, cellX, cellZ, type Way } from './numbers.ts';
import { Path, type Knot } from './spine.ts';

/** [u, h, v], 등이 향하는 쪽 [u, h, v]. u는 가로줄(반 길이 0.15) 기준 */
const ROUTE: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[] = [
  [[-0.1, -0.2, 0], [0.9, 0, -0.35]],
  [[-0.1, 0.025, 0], [0.9, 0.05, -0.4]],
  [[-0.108, 0.11, -0.024], [0.8, 0.3, -0.5]],
  [[-0.13, 0.172, -0.026], [0.35, 1, -0.5]],
  [[-0.162, 0.188, 0.012], [0.1, 1, -0.2]],
  [[-0.148, 0.155, 0.052], [0.4, 1, -0.15]],
  [[-0.1, 0.124, 0.046], [0.15, 1, -0.3]],
  [[-0.03, 0.104, 0.018], [0, 1, -0.05]],
  [[0.05, 0.098, -0.002], [0, 1, 0]],
  [[0.125, 0.108, -0.008], [-0.1, 1, 0]],
  [[0.168, 0.146, -0.008], [-0.55, 0.7, -0.45]],
  [[0.16, 0.205, 0.006], [0.05, 0.4, -1]],
  [[0.105, 0.254, 0.044], [0.25, 1, -0.5]],
  [[0.02, 0.3, 0.075], [0.05, 1, -0.25]],
  [[-0.075, 0.355, 0.085], [0, 1, -0.2]],
];

/** [때, 매듭(소수면 그 사이)] 머리가 그때 있는 자리 */
const TIMES: readonly (readonly [number, number])[] = [
  [BEAT.burst - 0.05, 0.62],
  [0.62, 2.7],
  [0.8, 3.75],
  [0.93, 4.4],
  [1.1, 5.75],
  [1.27, 7.2],
  [1.48, 8.9],
  [1.66, 10.4],
  [1.84, 11.8],
  [2.08, 13.1],
  [2.4, 14.2],
]; // 임시값

/** 매듭을 부드럽게 지나는 값 (넘치지 않게) */
class Ease {
  private readonly x: number[];
  private readonly y: number[];
  private readonly m: number[];
  constructor(p: readonly (readonly [number, number])[]) {
    this.x = p.map((q) => q[0]);
    this.y = p.map((q) => q[1]);
    const n = p.length;
    const d = p.slice(1).map((q, i) => (q[1] - p[i]![1]) / (q[0] - p[i]![0]));
    this.m = p.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (2 * d[i - 1]! * d[i]!) / (d[i - 1]! + d[i]!)));
  }
  at(t: number): number {
    const { x, y, m } = this;
    const n = x.length;
    if (t <= x[0]!) return y[0]! + (t - x[0]!) * m[0]!;
    if (t >= x[n - 1]!) return y[n - 1]! + (t - x[n - 1]!) * m[n - 1]!;
    let i = 0;
    while (x[i + 1]! < t) i++;
    const h = x[i + 1]! - x[i]!;
    const k = (t - x[i]!) / h;
    const [a, b] = [k * k, k * k * k];
    return y[i]! * (2 * b - 3 * a + 1) + m[i]! * h * (b - 2 * a + k) + y[i + 1]! * (3 * a - 2 * b) + m[i + 1]! * h * (b - a);
  }
}

export interface Line {
  way: Way;
  /** 용이 앉은 칸 */
  col: number;
  row: number;
  /** 빛이 되는 칸들, 빛이 닿는 차례대로 */
  cells: readonly number[];
}

export const lineOf = (way: Way): Line =>
  way === 'row'
    ? { way, col: 1, row: 4, cells: Array.from({ length: COLS }, (_, c) => 4 * COLS + c) }
    : { way, col: 3, row: 1, cells: Array.from({ length: ROWS }, (_, r) => r * COLS + 3) };

export class Flight {
  readonly line: Line;
  readonly path: Path;
  /** 줄의 가운데 */
  private readonly cx: number;
  private readonly cz: number;
  private readonly time: Ease;
  readonly half: number;

  constructor(line: Line) {
    this.line = line;
    const row = line.way === 'row';
    this.cx = row ? 0 : cellX(line.col);
    this.cz = row ? cellZ(line.row) : 0;
    this.half = ((row ? COLS : ROWS) - 1) * CELL * 0.5;
    const k = this.half / 0.15;
    const knots: Knot[] = ROUTE.map(([[u, h, v], b], i) => ({ at: this.place(u * k, h * (row || i > 6 ? 1 : 0.93), v), back: this.turn(...b) }));
    this.path = new Path(knots);
    const marks = this.path.marks;
    const far = (i: number): number => {
      const j = Math.min(marks.length - 2, Math.floor(i));
      return marks[j]! + (marks[j + 1]! - marks[j]!) * (i - j);
    };
    this.time = new Ease(TIMES.map(([t, i]) => [t, far(i)]));
  }

  /** 줄 기준의 자리 → 판의 자리 */
  place(u: number, h: number, v: number): [number, number, number] {
    return this.line.way === 'row' ? [this.cx + u, h, this.cz + v] : [this.cx - v, h, this.cz + u];
  }
  turn(u: number, h: number, v: number): [number, number, number] {
    return this.line.way === 'row' ? [u, h, v] : [-v, h, u];
  }
  /** 판의 자리에서 줄을 따라 잰 값 */
  along(p: THREE.Vector3): number {
    return this.line.way === 'row' ? p.x - this.cx : p.z - this.cz;
  }
  /** 머리가 지나온 길이 */
  head(t: number): number {
    return this.time.at(t);
  }
  /** 빛이 닿는 자리 (줄을 따라) */
  contact(t: number, mouth: number): number {
    const sweep = -this.half - 0.045 + (t - BEAT.shine + 0.06) * 2.6;
    return Math.min(mouth + 0.034, sweep, this.half + 0.03);
  }
}

const TAU = Math.PI * 2;
/** 판 위에 똬리를 튼 작은 용. stir = 꿈틀 0~1 */
export function coil(x: number, z: number, scale: number, stir: number, t: number): (d: number, out: THREE.Vector3, back: THREE.Vector3) => void {
  const k = scale / 0.0165;
  return (d, out, back) => {
    const q = d / k;
    // 머리는 가운데에서 앞을 보고, 몸은 바깥으로 풀려 나간다
    const r = (0.0015 + 0.0165 * Math.min(1, q / 0.05) + 0.0035 * Math.min(1, Math.max(0, (q - 0.1) / 0.1))) * k * (1 - stir * 0.12);
    const a = -(q / 0.0185) + 0.35 + Math.sin(t * 2.2) * 0.05 + stir * Math.sin(t * 34) * 0.05;
    const rise = 0.0195 * Math.max(0, 1 - q / 0.045) ** 1.5 * (1 + stir * 0.5);
    out.set(x + Math.cos(a) * r, BOARD.top + (0.0062 + rise) * k + Math.sin(a * 2 + t * 3) * 0.0004, z - 0.002 + Math.sin(a) * r * 0.92 - 0.004 * k * Math.max(0, 1 - q / 0.04));
    back.set(-Math.cos(a) * 0.25, 1, -Math.sin(a) * 0.25).normalize();
    if (a > TAU) back.y = 1;
  };
}
