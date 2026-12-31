// 무엇을 꼬집었는지 고르기: 단추, 그리고 남는 자리면 코트의 테두리. 풍선은 꼬집지 않고 친다 (paddles.ts).
// 차례: 손끝에 닿는 단추 → 손끝이 바짝 붙은 테두리 → 광선이 가리키는 단추 → 테두리. 자리와 길이는 모두 방의 미터.
import type { Vector3 } from 'three';
import { PICK } from '../numbers.ts';

export type Pick = { what: 'none' } | { what: 'button'; id: string } | { what: 'rim' };
export const NONE: Pick = { what: 'none' };
export const same = (a: Pick, b: Pick): boolean => a.what === b.what && (a as { id?: unknown }).id === (b as { id?: unknown }).id;

/** 네모난 단추: 가운데, 가로 방향, 세로 방향 (길이 1), 절반 크기 */
export interface Plate {
  id: string;
  center: Vector3;
  right: Vector3;
  up: Vector3;
  w: number;
  h: number;
}

/** 손 하나 */
export interface Reach {
  p: Vector3;
  o: Vector3;
  d: Vector3;
  aims: boolean;
}
export interface Rim {
  touches(held: boolean): boolean;
  reaches(held: boolean): boolean;
}

const { abs, atan, hypot, max, min, PI } = Math;

/** 점에서 네모까지의 거리 */
export function toPlate(t: Plate, x: number, y: number, z: number): number {
  const [ax, ay, az] = [x - t.center.x, y - t.center.y, z - t.center.z];
  const u = ax * t.right.x + ay * t.right.y + az * t.right.z;
  const v = ax * t.up.x + ay * t.up.y + az * t.up.z;
  const [cu, cv] = [min(t.w, max(-t.w, u)), min(t.h, max(-t.h, v))];
  return hypot(ax - t.right.x * cu - t.up.x * cv, ay - t.right.y * cu - t.up.y * cv, az - t.right.z * cu - t.up.z * cv);
}

/** 광선이 네모에서 벗어난 각도 (도). 뒤에 있으면 아주 크다 */
function rayPlate(t: Plate, o: Vector3, d: Vector3): number {
  const nx = t.right.y * t.up.z - t.right.z * t.up.y;
  const ny = t.right.z * t.up.x - t.right.x * t.up.z;
  const nz = t.right.x * t.up.y - t.right.y * t.up.x;
  const down = nx * d.x + ny * d.y + nz * d.z;
  if (abs(down) < 1e-4) return 999;
  const k = ((t.center.x - o.x) * nx + (t.center.y - o.y) * ny + (t.center.z - o.z) * nz) / down;
  return k <= 0 ? 999 : (atan(toPlate(t, o.x + d.x * k, o.y + d.y * k, o.z + d.z * k) / k) * 180) / PI;
}

/** now = 바로 앞에 고르고 있던 것. rim이 null이면 테두리는 잡을 수 없다 */
export function pick({ p, o, d, aims }: Reach, plates: readonly Plate[], rim: Rim | null, now: Pick): Pick {
  const stick = (id: string): number => (now.what === 'button' && now.id === id ? PICK.stick : 1);
  let best: Plate | null = null;
  let score = 1;
  const offer = (t: Plate, v: number): void => {
    if (v * stick(t.id) >= score) return;
    score = v * stick(t.id);
    best = t;
  };
  for (const t of plates) offer(t, toPlate(t, p.x, p.y, p.z) / PICK.buttonNear);
  const held = now.what === 'rim';
  if (!best) {
    if (rim?.touches(held)) return { what: 'rim' };
    if (aims) for (const t of plates) offer(t, rayPlate(t, o, d) / PICK.buttonRay);
  }
  const hit = best as Plate | null;
  if (hit) return { what: 'button', id: hit.id };
  return rim?.reaches(held) ? { what: 'rim' } : NONE;
}
