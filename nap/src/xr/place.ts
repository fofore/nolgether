// 방 안에서 바구니가 놓인 자리: 자리, 방향(돌리기와 기울기), 크기. **바구니의 자세는 여기 한 곳에만 있다.**
// 두 손으로 옮기고, 돌리고, 기울이고, 키우는 것은 at, turn, size를 바꾼 뒤 changed()를 부르면 된다. 나머지(바구니, 표지판, 그늘, 집기)는 모두 여기서 읽는다.
// 바구니의 자리는 100%일 때의 미터로 센다: 바닥 가운데가 0, 앞이 +z.
import { Quaternion, Vector3, type Object3D } from 'three';
import { PLACE } from './feel.ts';

const UP = new Vector3(0, 1, 0);
const { atan2, hypot, max, min } = Math;

export class Place {
  /** 바구니 바닥의 가운데 (방) */
  readonly at = new Vector3();
  /** 돌리고 기울인 방향 */
  readonly turn = new Quaternion();
  /** 1 = 100% */
  size = 1;
  /** 바뀔 때마다 하나씩 늘어난다 */
  version = 0;
  private readonly back = new Quaternion();

  changed(): void {
    this.back.copy(this.turn).invert();
    this.version++;
  }

  /** 방 → 바구니 (그 자리에서 바꾼다) */
  readonly toLocal = (v: Vector3): Vector3 => v.sub(this.at).applyQuaternion(this.back).divideScalar(this.size);
  /** 방의 방향 → 바구니의 방향 */
  readonly turnLocal = (v: Vector3): Vector3 => v.applyQuaternion(this.back);
  /** 바구니 → 방 */
  readonly toRoom = (v: Vector3): Vector3 => v.multiplyScalar(this.size).applyQuaternion(this.turn).add(this.at);

  apply(o: Object3D): void {
    o.position.copy(this.at);
    o.quaternion.copy(this.turn);
    o.scale.setScalar(this.size);
  }

  /** 눈앞에, 앉은 사람의 책상 높이쯤에 똑바로 놓는다. 크기는 그대로. (gx, gz) = 보는 방향 */
  before(head: Vector3, gx: number, gz: number): void {
    const len = hypot(gx, gz);
    const [x, z] = len > 0.05 ? [gx / len, gz / len] : [0, -1];
    this.at.set(head.x + x * PLACE.ahead, min(PLACE.highest, max(PLACE.lowest, head.y - PLACE.below)), head.z + z * PLACE.ahead);
    this.turn.setFromAxisAngle(UP, atan2(-x, -z));
    this.changed();
  }
}
