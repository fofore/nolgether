// 새총처럼 당겨 놓기. 화면도 three도 모르는 순수 계산: 시각이 붙은 손 자리만 받아 방향과 세기를 낸다.
// 자리는 판 위의 (가로, 앞뒤) 미터. 치는 방향은 당긴 쪽의 반대.
import { PULL, type InputKind, type PullRules } from '../numbers.ts';

/** (dx, dz) = 돌이 나아갈 방향(길이 1), power = 0~1, ready가 거짓이면 지금 놓으면 취소 */
export interface Aim {
  dx: number;
  dz: number;
  power: number;
  ready: boolean;
  /** 당긴 길이 (가장 센 길이까지만) */
  len: number;
}

const KEEP = 48;

export class Pull {
  private readonly rules: PullRules;
  private readonly t0: number;
  /** 꼬집은 자리와, 거기서 당긴 길이를 재는 시작점 */
  private readonly px: number;
  private readonly pz: number;
  private sx: number;
  private sz: number;
  private seen: number;
  private readonly past: { t: number; x: number; z: number }[] = [];
  readonly aim: Aim = { dx: 0, dz: -1, power: 0, ready: false, len: 0 };

  constructor(kind: InputKind, t: number, x: number, z: number) {
    this.rules = PULL[kind];
    this.t0 = this.seen = t;
    this.px = this.sx = x;
    this.pz = this.sz = z;
    this.past.push({ t, x, z });
  }

  move(t: number, x: number, z: number): Aim {
    const r = this.rules;
    this.seen = t;
    this.past.push({ t, x, z });
    if (this.past.length > KEEP) this.past.shift();
    if (t - this.t0 <= r.settleTime) {
      const far = Math.hypot(x - this.px, z - this.pz);
      const k = far > r.settleMax ? r.settleMax / far : 1;
      this.sx = this.px + (x - this.px) * k;
      this.sz = this.pz + (z - this.pz) * k;
    }
    return this.read(x, z, this.aim);
  }

  /** 손이 안 보임. 너무 길어졌으면 참 (취소할 것) */
  unseen(t: number): boolean {
    return t - this.seen > this.rules.lost;
  }

  /** 시각 t에 놓았다고 알게 됐을 때, 정말로 놓은 시각 */
  moment(t: number): number {
    return t - this.rules.lookback;
  }

  /** 놓음. 취소면 null */
  release(t: number): Aim | null {
    const { least } = this.rules;
    const last = this.past[this.past.length - 1]!;
    const now = Math.hypot(last.x - this.sx, last.z - this.sz);
    const at = this.at(this.moment(t));
    const was = this.read(at.x, at.z, { ...this.aim });
    // 시작점으로 되돌아와서 놓았으면 취소. 손가락이 펴지며 튄 것보다 크게 돌아왔을 때만
    const back = now <= least && was.len - now > 0.02;
    return was.ready && !back ? was : null;
  }

  private read(x: number, z: number, out: Aim): Aim {
    const r = this.rules;
    const dx = x - this.sx;
    const dz = z - this.sz;
    const len = Math.hypot(dx, dz);
    if (len > 1e-5) {
      out.dx = -dx / len;
      out.dz = -dz / len;
    }
    out.ready = len >= r.least;
    out.len = Math.min(len, r.most);
    out.power = Math.min(1, Math.max(0, (len - r.least) / (r.most - r.least)));
    return out;
  }

  /** 시각 t의 자리 (사이는 이어서 계산) */
  private at(t: number): { x: number; z: number } {
    const p = this.past;
    for (let i = p.length - 1; i >= 0; i--) {
      const a = p[i]!;
      if (a.t > t) continue;
      const b = p[i + 1];
      if (!b || b.t - a.t < 1e-6) return a;
      const k = (t - a.t) / (b.t - a.t);
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    }
    return p[0]!;
  }
}
