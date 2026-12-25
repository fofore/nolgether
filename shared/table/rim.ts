// 손으로 잡는 테두리: 어디에 가장 가까운지, 그리고 테두리가 아니라 판 위를 짚은 것인지. 화면을 모르는 순수 계산이고 길이는 방의 미터다.
// (방구석 헌터의 input/rim.ts에서 옮겨 옴. 두꺼운 판의 옆면과 네모가 아닌 안쪽을 더했다)
import { Vector3 } from 'three';
import type { Table } from './table.ts';

/** 광선 */
export interface Beam {
  readonly ox: number;
  readonly oy: number;
  readonly oz: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
}

/** 테두리의 한 곳 */
export class RimSpot {
  readonly at = new Vector3();
  /** 몇 째 점인지 (소수는 다음 점까지의 사이) */
  t = 0;
  /** 손이나 광선에서 벗어난 길이 (미터) */
  off = Infinity;
  /** 광선을 따라 얼마나 앞인지 (손으로 짚었으면 0) */
  far = 0;
}

export class Rim {
  /** 방에서의 점들 */
  private at = new Float32Array(0);
  private n = 0;
  private table!: Table;
  /** 판의 위쪽 (방), 옆면의 길이 (미터) */
  private readonly up = new Vector3();
  private drop = 0;
  /** 테두리의 높이 (놀이의 길이) */
  private high = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly p = new Vector3();
  private readonly d = new Vector3();

  /** 지금 판에 맞춘다 */
  lay(table: Table): void {
    this.table = table;
    const { rim, drop } = table.shape;
    this.n = rim.length / 3;
    if (this.at.length !== rim.length) this.at = new Float32Array(rim.length);
    this.high = 0;
    for (let i = 0; i < this.n; i++) {
      this.high += rim[i * 3 + 1]! / this.n;
      table.toRoom(this.a.fromArray(rim, i * 3)).toArray(this.at, i * 3);
    }
    this.up.set(0, 1, 0).applyQuaternion(table.turn);
    this.drop = drop * table.scale;
  }

  /** t번째 점 (소수도 된다) */
  point(t: number, out: Vector3): Vector3 {
    const n = ((t % this.n) + this.n) % this.n;
    const i = Math.floor(n) % this.n;
    return out.fromArray(this.at, i * 3).lerp(this.b.fromArray(this.at, ((i + 1) % this.n) * 3), n - i);
  }

  /** (x, y, z)에서 가장 가까운 곳을 out에. 돌려주는 수는 거리 */
  near(x: number, y: number, z: number, out: RimSpot): number {
    const { at, n, up, drop } = this;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const p = i * 3;
      const q = ((i + 1) % n) * 3;
      const ux = at[q]! - at[p]!;
      const uy = at[q + 1]! - at[p + 1]!;
      const uz = at[q + 2]! - at[p + 2]!;
      let [vx, vy, vz] = [x - at[p]!, y - at[p + 1]!, z - at[p + 2]!];
      if (drop > 0) {
        // 옆면을 짚었으면 그만큼 끌어 올려서 잰다
        const low = Math.min(drop, Math.max(0, -(vx * up.x + vy * up.y + vz * up.z)));
        vx += up.x * low;
        vy += up.y * low;
        vz += up.z * low;
      }
      const len = ux * ux + uy * uy + uz * uz;
      const k = len > 1e-12 ? Math.min(1, Math.max(0, (vx * ux + vy * uy + vz * uz) / len)) : 0;
      const d = Math.hypot(vx - ux * k, vy - uy * k, vz - uz * k);
      if (d >= best) continue;
      best = d;
      out.t = i + k;
    }
    out.off = best;
    out.far = 0;
    this.point(out.t, out.at);
    return best;
  }

  /**
   * 광선에 가장 가까운 곳을 out에. 돌려주는 수는 벗어난 길이를 봐줄 만큼(가까워도 least, 멀면 deg도)으로 나눈 값.
   * 광선이 앞뒤의 두 가장자리를 다 스치면 앞의 것
   */
  ray(s: Beam, deg: number, least: number, out: RimSpot): number {
    const { at, n, a, b, up, drop } = this;
    const slope = Math.tan((deg * Math.PI) / 180);
    const levels = drop > 0 ? 3 : 1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      // 조각을 셋으로, 옆면은 위아래로 셋으로 나눈 점만 본다
      a.fromArray(at, i * 3);
      b.fromArray(at, ((i + 1) % n) * 3).sub(a);
      for (let m = 0; m < 3 * levels; m++) {
        const k = (m % 3) / 3;
        const low = levels > 1 ? (Math.floor(m / 3) / 2) * drop : 0;
        const x = a.x + b.x * k - up.x * low - s.ox;
        const y = a.y + b.y * k - up.y * low - s.oy;
        const z = a.z + b.z * k - up.z * low - s.oz;
        const far = x * s.dx + y * s.dy + z * s.dz;
        if (far < 0.02) continue;
        const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - far * far));
        const score = off / Math.max(least, far * slope) + far * 0.15;
        if (score >= best) continue;
        best = score;
        out.t = i + k;
        out.off = off;
        out.far = far;
      }
    }
    if (best === Infinity) return Infinity;
    this.point(out.t, out.at);
    return best - out.far * 0.15;
  }

  /** t번째 점에서 테두리를 따라 len 미터 (뒤로는 음수) 간 곳이 몇 째 점인지 */
  along(t: number, len: number): number {
    const step = len < 0 ? -1 : 1;
    let left = Math.abs(len);
    let now = t;
    for (let i = 0; i < this.n; i++) {
      const next = step > 0 ? Math.floor(now + 1e-6) + 1 : Math.ceil(now - 1e-6) - 1;
      const d = this.point(now, this.a).distanceTo(this.point(next, this.c));
      if (d >= left) return now + (d > 1e-9 ? ((next - now) * left) / d : 0);
      left -= d;
      now = next;
    }
    return now;
  }

  // ── 안쪽 ──

  /** (x, y, z)가 끝에서 lip 미터보다 안쪽이고, 테두리의 높이에서 low~high 미터 사이에 있는지 */
  over(x: number, y: number, z: number, lip: number, low: number, high: number): boolean {
    const p = this.table.toField(this.p.set(x, y, z));
    const up = (p.y - this.high) * this.table.scale;
    return up > low && up < high && this.inside(p.x, p.z, lip);
  }
  /** 광선이 테두리를 덮은 면의, 끝에서 lip 미터보다 안쪽에 닿는지 */
  hit(s: Beam, lip: number): boolean {
    const o = this.table.toField(this.p.set(s.ox, s.oy, s.oz));
    const d = this.table.fromRoomTurn(this.d.set(s.dx, s.dy, s.dz));
    if (Math.abs(d.y) < 1e-3) return false;
    const k = (this.high - o.y) / d.y;
    return k > 0 && this.inside(o.x + d.x * k, o.z + d.z * k, lip);
  }
  private inside(x: number, z: number, lip: number): boolean {
    const { rim } = this.table.shape;
    const least = (lip / this.table.scale) ** 2;
    let odd = false;
    for (let i = 0, j = this.n - 1; i < this.n; j = i++) {
      const [ax, az, bx, bz] = [rim[i * 3]!, rim[i * 3 + 2]!, rim[j * 3]!, rim[j * 3 + 2]!];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
      const [ux, uz] = [bx - ax, bz - az];
      const len = ux * ux + uz * uz;
      const k = len > 1e-12 ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / len)) : 0;
      if ((x - ax - ux * k) ** 2 + (z - az - uz * k) ** 2 < least) return false;
    }
    return odd;
  }
}
