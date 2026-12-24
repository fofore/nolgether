// 무엇을 꼬집었는지 고르기. 자리는 모두 판 기준 (table.toLocal을 거친 것).
// 차례: 손끝에 닿는 돌·단추·손잡이 → 판의 모서리 → 광선이 가리키는 것. 판 옮기기가 돌 치기를 가로채지 않게 돌이 언제나 먼저다.
import type { Vector3 } from 'three';
import { PICK } from '../numbers.ts';

export type Pick = { what: 'none' } | { what: 'stone'; id: number } | { what: 'button'; id: string } | { what: 'grip' } | { what: 'rim' };
export const NONE: Pick = { what: 'none' };
export const same = (a: Pick, b: Pick): boolean => a.what === b.what && (a as { id?: unknown }).id === (b as { id?: unknown }).id;

/** 네모난 단추나 손잡이: 가운데, 가로 방향, 세로 방향 (길이 1), 절반 크기 */
export interface Plate {
  id: string;
  center: Vector3;
  right: Vector3;
  up: Vector3;
  w: number;
  h: number;
}

export interface Scene {
  /** 집을 수 있는 돌들 */
  stones: readonly { id: number; x: number; z: number }[];
  /** 돌의 가운데 높이 */
  stoneY: number;
  plates: readonly Plate[];
  grip: Plate | null;
  /** 판을 감싸는 상자의 절반과 두께. null이면 모서리를 잡을 수 없다 */
  box: { x: number; z: number; w: number; d: number; h: number } | null;
}

/** 손 하나를 판 기준으로 */
export interface Reach {
  p: Vector3;
  o: Vector3;
  d: Vector3;
  aims: boolean;
  /** 돌을 집을 수 있는 거리 */
  near: number;
}

const { abs, acos, atan, hypot, max, min, PI } = Math;

/** 점에서 네모까지의 거리 */
function toPlate(t: Plate, x: number, y: number, z: number): number {
  const [ax, ay, az] = [x - t.center.x, y - t.center.y, z - t.center.z];
  const u = ax * t.right.x + ay * t.right.y + az * t.right.z;
  const v = ax * t.up.x + ay * t.up.y + az * t.up.z;
  const [cu, cv] = [min(t.w, max(-t.w, u)), min(t.h, max(-t.h, v))];
  return hypot(ax - t.right.x * cu - t.up.x * cv, ay - t.right.y * cu - t.up.y * cv, az - t.right.z * cu - t.up.z * cv);
}

/** 광선이 네모에서 벗어난 각도 (도). 뒤에 있으면 아주 크다. far에 거리를 담는다 */
let far = 0;
function rayPlate(t: Plate, o: Vector3, d: Vector3): number {
  const nx = t.right.y * t.up.z - t.right.z * t.up.y;
  const ny = t.right.z * t.up.x - t.right.x * t.up.z;
  const nz = t.right.x * t.up.y - t.right.y * t.up.x;
  const down = nx * d.x + ny * d.y + nz * d.z;
  if (abs(down) < 1e-4) return 999;
  const k = ((t.center.x - o.x) * nx + (t.center.y - o.y) * ny + (t.center.z - o.z) * nz) / down;
  if (k <= 0) return 999;
  far = k;
  return (atan(toPlate(t, o.x + d.x * k, o.y + d.y * k, o.z + d.z * k) / k) * 180) / PI;
}

function rayBall(o: Vector3, d: Vector3, x: number, y: number, z: number, r: number): number {
  const [ax, ay, az] = [x - o.x, y - o.y, z - o.z];
  const len = hypot(ax, ay, az) || 1e-6;
  far = len;
  const c = (ax * d.x + ay * d.y + az * d.z) / len;
  return max(0, ((acos(min(1, max(-1, c))) - atan(r / len)) * 180) / PI);
}

export function pick(r: Reach, s: Scene, now: Pick, stoneR: number): Pick {
  const { p, o, d } = r;
  let best: Pick = NONE;
  let score = 1;
  const offer = (to: Pick, value: number): void => {
    const v = same(to, now) ? value * PICK.stick : value;
    if (v >= score) return;
    score = v;
    best = to;
  };
  for (const t of s.stones) offer({ what: 'stone', id: t.id }, hypot(p.x - t.x, p.y - s.stoneY, p.z - t.z) / r.near);
  for (const t of s.plates) offer({ what: 'button', id: t.id }, toPlate(t, p.x, p.y, p.z) / PICK.buttonNear);
  if (s.grip) offer({ what: 'grip' }, toPlate(s.grip, p.x, p.y, p.z) / PICK.gripNear);
  if (score < 1) return best;

  const b = s.box;
  if (b) {
    // 판의 옆면에 손이 닿았는지. 판 위쪽 안에 든 손은 모서리가 아니다
    const [x, z] = [abs(p.x - b.x) - b.w, abs(p.z - b.z) - b.d];
    const side = max(x, z);
    const off = hypot(max(0, x), max(0, z), max(0, p.y - b.h, -p.y));
    if (side > -0.012 && off < PICK.rimNear) return { what: 'rim' };
    // 손이 판 바로 위에 있으면 멀리 있는 것을 광선으로 집지 않는다
    if (side < 0.05 && p.y > -0.05 && p.y < b.h + PICK.over) return NONE;
  }
  if (!r.aims) return NONE;
  let depth = Infinity;
  const beam = (to: Pick, off: number, most: number): void => {
    const v = (off / most) * (same(to, now) ? PICK.stick : 1);
    if (v >= 1 || v > score + 1e-9 || (v === score && far >= depth)) return;
    score = v;
    depth = far;
    best = to;
  };
  for (const t of s.stones) beam({ what: 'stone', id: t.id }, rayBall(o, d, t.x, s.stoneY, t.z, stoneR), PICK.stoneRay);
  for (const t of s.plates) beam({ what: 'button', id: t.id }, rayPlate(t, o, d), PICK.buttonRay);
  if (s.grip) beam({ what: 'grip' }, rayPlate(s.grip, o, d), PICK.gripRay);
  return best;
}
