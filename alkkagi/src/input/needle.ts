// 당기는 동안 좌우로 흔들리는 바늘. 화면도 three도 모르는 순수 계산이고, 친 사람의 기기에서만 돈다 (서버는 휘고 난 수만 받는다).
// 바늘의 자리: -1 = 왼쪽 끝, 0 = 가운데, 1 = 오른쪽 끝. 왼쪽과 오른쪽은 돌이 나아갈 쪽을 보고 선 사람의 것.
import { NEEDLE } from '../numbers.ts';

const { PI, abs, cos, hypot, max, min, sin } = Math;
const KEEP = 48;

/** 세기 0~1일 때 1초에 몇 번 오가는지 */
export const beats = (power: number): number => NEEDLE.slow + (NEEDLE.fast - NEEDLE.slow) * power;

/** 가운데 칸에서 벗어난 정도: 칸 안이면 0, 끝이면 1 */
export const stray = (at: number): number => min(1, max(0, (abs(at) - NEEDLE.zone) / (1 - NEEDLE.zone)));

export interface Push {
  dx: number;
  dz: number;
  power: number;
}

/** 바늘이 at에 있을 때 놓으면 실제로 나가는 방향과 세기. (dx, dz)는 길이 1 */
export function bend(a: Push, at: number): Push {
  const off = stray(at);
  if (off === 0) return { dx: a.dx, dz: a.dz, power: a.power };
  const turn = NEEDLE.bend * off * (at < 0 ? -1 : 1);
  const [c, s] = [cos(turn), sin(turn)];
  // 나아갈 쪽의 오른쪽은 (-dz, dx)
  const [x, z] = [a.dx * c - a.dz * s, a.dz * c + a.dx * s];
  const len = hypot(x, z);
  return { dx: x / len, dz: z / len, power: a.power * (1 - NEEDLE.loss * off) };
}

export class Needle {
  /** 흔들림이 어디까지 왔는지 (라디안). 빠르기가 바뀌어도 이어진다 */
  private phase: number;
  private power = 0;
  private readonly past: { t: number; phase: number }[] = [];

  /** start = 어디서부터 흔들리기 시작할지 0~1 (외운 박자로는 못 맞히게 칠 때마다 다르다) */
  constructor(t: number, start: number) {
    this.phase = start * PI * 2;
    this.past.push({ t, phase: this.phase });
  }

  /** 지금 세기로 시각 t까지 흔든다. 돌려주는 것은 지금 바늘의 자리 */
  move(t: number, power: number): number {
    const last = this.past[this.past.length - 1]!;
    if (t > last.t) {
      this.phase += beats((this.power + power) / 2) * PI * 2 * (t - last.t);
      this.past.push({ t, phase: this.phase });
      if (this.past.length > KEEP) this.past.shift();
    }
    this.power = power;
    return sin(this.phase);
  }

  /** 시각 t에 보이던 자리 (사이는 이어서 계산) */
  at(t: number): number {
    const p = this.past;
    for (let i = p.length - 1; i >= 0; i--) {
      const a = p[i]!;
      if (a.t > t) continue;
      const b = p[i + 1];
      return sin(b ? a.phase + ((b.phase - a.phase) * (t - a.t)) / (b.t - a.t) : a.phase);
    }
    return sin(p[0]!.phase);
  }
}
