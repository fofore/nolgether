// 신비한 동물 하나가 나오는 짧은 장면의 틀. 때는 규칙이 정한 박을 그대로 따른다.
import type * as THREE from 'three';
import { TICKS } from '../../numbers.js';
import type { Flock, Soul } from '../flock.ts';
import type { Fx } from '../fx.ts';
import type { Ground } from '../ground.ts';
import type { Zoo } from '../zoo.ts';

/** 소리 */
export type Cue = (name: string, x: number, n?: number) => void;
export interface World {
  fx: Fx;
  ground: Ground;
  zoo: Zoo;
  flock: Flock;
  cue: Cue;
}

/** 이미 나와 있는 같은 동물이 kin마리일 때의 크기: 떼로 나올수록 조금씩 작게, 그래야 판이 보인다 */
export const among = (kin: number, least = 0.55): number => Math.max(least, 1 - 0.13 * Math.max(0, kin - 1)); // 임시값

export abstract class Scene {
  protected readonly w: World;
  /** 시작한 박, 흐른 시간 (초) */
  readonly from: number;
  t = 0;
  protected was = -1;
  done = false;

  constructor(w: World, from: number) {
    this.w = w;
    this.from = from;
  }
  step(now: number, dt: number): void {
    this.t = (now - this.from) / TICKS;
    this.update(dt);
    this.was = this.t;
  }
  /** 이번 장면에 이 때를 지났나 */
  protected pass(at: number): boolean {
    return this.was < at && this.t >= at;
  }
  protected abstract update(dt: number): void;
  /** 이 칸의 동물을 언제 데려가나 (박). 아니면 -1 */
  abstract claims(id: number, at: number): number;
  /** 이 자리의 동물이 얼마나 신나나 0~1. out = 바라볼 쪽 */
  abstract cheer(x: number, z: number, out: THREE.Vector2): number;
  /** 데려가는 동물의 자리. 거짓이면 놓아준다 */
  abstract guide(o: Soul, a: number, out: THREE.Vector3): boolean;
  /** 빌린 몸을 돌려준다 */
  abstract end(): void;
}
/** 여기서 저기로의 방향을 out에 적고 거리를 돌려준다 */
export function toward(x: number, z: number, tx: number, tz: number, out: THREE.Vector2): number {
  const [dx, dz] = [tx - x, tz - z];
  const d = Math.hypot(dx, dz);
  out.set(dx / (d + 0.02), dz / (d + 0.02));
  return d;
}
