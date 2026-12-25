// 손이 어느 칸을 가리키고 얼마나 밀었나. 화면을 모르는 순수 계산이다. 손의 길이는 방의 미터로 잰다: 판을 키우고 줄여도 손놀림은 그대로다.
import { Vector3 } from 'three';
import type { HandSample, Table } from '../../../../shared/table/index.ts';
import { BOARD, CELL, COLS, HALF_D, HALF_W, ROWS } from '../../dragon/numbers.ts';

export const REACH = {
  /** 손끝이 판 위 이 높이 안에 있으면 바로 밑의 칸, 아래로는 이만큼 파고들어도 */
  high: 0.1, // 임시값
  low: 0.05, // 임시값
  /** 바로 앞에도 손끝으로 고르고 있었으면 조금 더 높아도 */
  stay: 0.02, // 임시값
  /** 손이 움직인 길이를 칸으로 바꾸는 단위: 방에서 보이는 칸의 크기, 그러나 이 사이에서만 (미터) */
  least: 0.045, // 임시값
  most: 0.07, // 임시값
  /** 광선 끝이 움직인 것은 이만큼만 친다: 꼬집을 때의 떨림에 바뀌지 않게 */
  beam: 0.5, // 임시값
} as const;

/** 동물 몸의 가운데 높이 (화면에서 짚는 높이와 같다) */
const BODY = BOARD.top + 0.02;
const col = (x: number): number => x / CELL + (COLS - 1) / 2;
const row = (z: number): number => z / CELL + (ROWS - 1) / 2;

/** 칸 단위의 자리. near = 손끝으로 짚었다 */
export interface At {
  x: number;
  y: number;
  near: boolean;
}

const p = new Vector3();
const d = new Vector3();
const inside = (v: Vector3, wide = 0): boolean => Math.abs(v.x) < HALF_W + wide && Math.abs(v.z) < HALF_D + wide;

/** 손끝 바로 밑의 칸 */
export function under(table: Table, s: HandSample, was = false): At | null {
  table.toField(p.set(s.px, s.py, s.pz));
  const high = (p.y - BOARD.top) * table.scale;
  if (!inside(p) || high < -REACH.low || high > REACH.high + (was ? REACH.stay : 0)) return null;
  return { x: col(p.x), y: row(p.z), near: true };
}
/** 광선이 닿는 자리 (판의 면을 한없이 넓힌 것) */
function beam(table: Table, s: HandSample): Vector3 | null {
  if (!s.aims) return null;
  table.toField(p.set(s.ox, s.oy, s.oz));
  table.fromRoomTurn(d.set(s.dx, s.dy, s.dz));
  if (d.y > -0.03 || p.y < BODY) return null;
  return p.addScaledVector(d, (BODY - p.y) / d.y);
}
/** 광선이 가리키는 칸 */
export function pointed(table: Table, s: HandSample): At | null {
  const v = beam(table, s);
  return v && inside(v) ? { x: col(v.x), y: row(v.z), near: false } : null;
}

/** 꼬집은 채 움직인 손: 처음 짚은 자리에서 몇 칸 밀었나 */
export class Drag {
  private readonly table: Table;
  private readonly from: At;
  private readonly m = new Vector3();
  /** 광선으로 집었을 때 광선이 닿던 자리 */
  private lit: [number, number] | null = null;

  constructor(table: Table, s: HandSample, from: At) {
    this.table = table;
    this.from = from;
    this.settle(s);
  }
  /** 여기서부터 잰다. 손가락이 오므라드는 동안에는 꼬집은 점이 저절로 흘러서, 그만큼을 민 것으로 치지 않는다 */
  settle(s: HandSample): void {
    this.m.set(s.mx, s.my, s.mz);
    const v = this.from.near ? null : beam(this.table, s);
    this.lit = v && [col(v.x), row(v.z)];
  }
  at(s: HandSample): [number, number] {
    const { table, from, m, lit } = this;
    const unit = Math.min(REACH.most, Math.max(REACH.least, CELL * table.scale));
    table.fromRoomTurn(d.set(s.mx, s.my, s.mz).sub(m));
    // 멀리서 가리킬 때는 손을 드는 것도 먼 쪽으로 미는 것
    let [x, y] = [d.x / unit, (d.z - (from.near ? 0 : d.y)) / unit];
    const v = lit && beam(table, s);
    if (v) {
      const [bx, by] = [(col(v.x) - lit[0]) * REACH.beam, (row(v.z) - lit[1]) * REACH.beam];
      if (Math.max(Math.abs(bx), Math.abs(by)) > Math.max(Math.abs(x), Math.abs(y))) [x, y] = [bx, by];
    }
    return [from.x + x, from.y + y];
  }
}
