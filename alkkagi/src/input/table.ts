// 방 안에서 판이 놓인 자리. 판 안의 자리(가운데가 0, 바닥이 0)와 방의 자리를 서로 바꾼다.
// 판은 언제나 수평이다: 옮기고(높이까지) 돌리기만 한다.
import type { Group, Vector3 } from 'three';
import { PLACE } from '../numbers.ts';

const { atan2, cos, hypot, max, min, sin } = Math;

interface Hold {
  x: number;
  y: number;
  z: number;
}

export class Table {
  x = 0;
  y = 0;
  z = 0;
  /** 0이면 사람이 +z 쪽에 앉는다 */
  yaw = 0;
  private readonly holds: (Hold | null)[] = [null, null];

  /** 방 → 판 */
  toLocal(v: Vector3): Vector3 {
    const [x, z, c, s] = [v.x - this.x, v.z - this.z, cos(this.yaw), sin(this.yaw)];
    return v.set(x * c - z * s, v.y - this.y, x * s + z * c);
  }
  /** 방 → 판, 방향만 */
  turnLocal(v: Vector3): Vector3 {
    const [x, z, c, s] = [v.x, v.z, cos(this.yaw), sin(this.yaw)];
    return v.set(x * c - z * s, v.y, x * s + z * c);
  }
  /** 판 → 방 */
  toRoom(v: Vector3): Vector3 {
    const [x, z, c, s] = [v.x, v.z, cos(this.yaw), sin(this.yaw)];
    return v.set(this.x + x * c + z * s, this.y + v.y, this.z - x * s + z * c);
  }

  apply(g: Group): void {
    g.position.set(this.x, this.y, this.z);
    g.rotation.set(0, this.yaw, 0);
  }

  /** 눈앞에, 앉은 사람의 책상 높이쯤에 놓는다. (gx, gz) = 보는 방향 */
  before(head: Vector3, gx: number, gz: number): void {
    const len = hypot(gx, gz);
    const [x, z] = len > 0.05 ? [gx / len, gz / len] : [0, -1];
    this.x = head.x + x * PLACE.ahead;
    this.z = head.z + z * PLACE.ahead;
    this.y = this.fit(head.y - PLACE.below);
    this.yaw = atan2(-x, -z);
  }

  private fit(y: number): number {
    return min(PLACE.highest, max(PLACE.lowest, y));
  }

  // ── 잡고 옮기기 ──

  get held(): number {
    return (this.holds[0] ? 1 : 0) + (this.holds[1] ? 1 : 0);
  }
  holding(hand: number): boolean {
    return this.holds[hand] !== null;
  }
  grab(hand: number, x: number, y: number, z: number): void {
    this.holds[hand] = { x, y, z };
  }
  letGo(hand: number): void {
    this.holds[hand] = null;
  }

  /** 잡은 손이 움직인 만큼 옮긴다. 두 손이면 두 손을 잇는 줄이 돌아간 만큼 돌린다 */
  drag(hand: number, x: number, y: number, z: number): void {
    const h = this.holds[hand];
    if (!h) return;
    const o = this.holds[1 - hand];
    const part = o ? 0.5 : 1;
    if (o) {
      const was = atan2(h.x - o.x, h.z - o.z);
      const now = atan2(x - o.x, z - o.z);
      // 두 손이 거의 붙어 있으면 조금만 움직여도 휙 돌아가므로 돌리지 않는다
      if (hypot(x - o.x, z - o.z) > 0.08) {
        const turn = atan2(sin(now - was), cos(now - was));
        const [cx, cz] = [(h.x + o.x) / 2, (h.z + o.z) / 2];
        const [dx, dz, c, s] = [this.x - cx, this.z - cz, cos(turn), sin(turn)];
        this.x = cx + dx * c + dz * s;
        this.z = cz - dx * s + dz * c;
        this.yaw += turn;
      }
    }
    this.x += (x - h.x) * part;
    this.y = this.fit(this.y + (y - h.y) * part);
    this.z += (z - h.z) * part;
    h.x = x;
    h.y = y;
    h.z = z;
  }
}
