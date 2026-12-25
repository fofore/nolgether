// 방에 떠 있는 판의 자리: 옮기고, 키우고, 기울이고, 돌린다. 화면을 모르는 순수 계산. (방구석 헌터의 input/table.ts에서 옮겨 옴)
// 앞자리(bar) = 판의 앞 끝, 바닥 높이. 눈에는 안 보인다. 스틱으로 키우고 기울이고 돌려도 여기는 그대로고, 글과 안내판도 여기에 기댄다.
// 방의 점과 판의 점(놀이의 길이)을 오가는 셈은 모두 여기 한 곳에 있다.
import { Quaternion, Vector3, type Object3D } from 'three';
import { TABLE } from './numbers.ts';
import type { TableShape } from './shape.ts';

export const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);

/** -π ~ π */
export function wrap(a: number): number {
  const r = a % (Math.PI * 2);
  return r > Math.PI ? r - Math.PI * 2 : r < -Math.PI ? r + Math.PI * 2 : r;
}
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** at 가까이에서는 at에 붙고, 벗어나면 부드럽게 따라잡는다 */
export function snap(v: number, at: number, zone: number): number {
  const d = v - at;
  const far = Math.abs(d);
  if (far <= zone) return at;
  return far >= zone * 3 ? v : at + Math.sign(d) * (far - zone) * 1.5;
}

/** snap을 거꾸로: 다시 잡았을 때 값이 저절로 움직이지 않게 */
export function unsnap(v: number, at: number, zone: number): number {
  const d = v - at;
  const far = Math.abs(d);
  return far < 1e-9 || far >= zone * 3 ? v : at + Math.sign(d) * (zone + far / 1.5);
}

/** 플레이어가 맞춰 놓는 세 가지. 각도는 라디안 */
export interface Pose {
  size: number;
  tilt: number;
  spin: number;
}

export class Table {
  shape: TableShape;
  /** 100%일 때 놀이의 길이 1이 방에서 몇 미터인지 */
  readonly base: number;
  /** 앞자리의 가운데 (방) */
  readonly bar = new Vector3();
  /** 앞자리의 앞(+Z)이 보는 쪽. 언제나 플레이어 쪽 */
  yaw = 0;
  /** 0.5 ~ 2.5 */
  size = 1;
  /** 판의 먼 쪽이 올라온 각도 (라디안). 음수면 뒤로 누운 것: 앞쪽이 올라온다 */
  tilt = 0;
  /** 기울일 수 있는 폭 (라디안). 0은 언제나 들어 있다 */
  readonly range: readonly [number, number];
  /** 기울이면 어느 쪽으로: 1 먼 쪽이 올라온다 (판), -1 뒤로 눕는다 (앞이 트인 바구니) */
  readonly way: 1 | -1;
  /** 앞자리에서 보아 판이 돌아간 각도 (라디안). 앞자리와 글은 돌지 않는다 */
  spin = 0;

  // ── 아래는 update가 셈한다 ──
  /** 판 바닥의 가운데 (방) */
  readonly centre = new Vector3();
  readonly turn = new Quaternion();
  private readonly back = new Quaternion();
  /** 놀이의 길이 1이 방에서 몇 미터인지 */
  scale: number;
  /** 판이 차지하는 자리 (미터, 판 바닥의 가운데에서, 앞자리가 보는 쪽 기준). deep = 앞 끝에서 뒤 끝까지 판의 면을 따라 잰 길이 (기울여도 그대로) */
  readonly side = { left: 0, right: 0, near: 0, far: 0, top: 0, deep: 0 };
  /** 바뀔 때마다 하나씩 늘어난다 */
  version = 0;
  /** 앞자리가 보는 쪽 기준의 가운데 (앞자리에서), 평평할 때 가운데에서 앞 끝까지 (미터) */
  private readonly mid = new Vector3();
  private edge = 0;
  private readonly q = new Quaternion();
  private readonly v = new Vector3();

  /** tilt = 기울일 수 있는 폭 (도) */
  constructor(shape: TableShape, base = 1, tilt: readonly [number, number] = [0, TABLE.tiltMax]) {
    this.shape = shape;
    this.range = [Math.min(0, tilt[0]) * DEG, Math.max(0, tilt[1]) * DEG];
    this.way = this.range[1] >= -this.range[0] ? 1 : -1;
    this.base = this.scale = base;
    this.update();
  }

  /** 모양이 바뀜. 앞자리는 그 자리에 있고, 새 판의 앞 끝이 앞자리로 온다 */
  refit(shape: TableShape): void {
    this.shape = shape;
    this.update();
  }

  /** 판이 방에서 돌아간 각도 (위에서 보아) */
  get heading(): number {
    return this.yaw + this.spin;
  }

  update(): void {
    const s = (this.scale = this.base * this.size);
    // 기울인 뒤 돌린다: 먼 쪽이 플레이어를 보며 올라온다
    this.q.setFromAxisAngle(UP, this.spin);
    this.turn.setFromAxisAngle(RIGHT, this.tilt).multiply(this.q);
    this.back.copy(this.turn).invert();
    const { side } = this;
    side.near = this.reach(0, 0, 1) * s;
    side.left = this.reach(-1, 0, 0) * s;
    side.right = this.reach(1, 0, 0) * s;
    side.far = this.reach(0, 0, -1) * s;
    side.top = this.reach(0, 1, 0) * s;
    // 평평할 때의 앞 가장자리가 앞자리에, 바닥 높이에 오게
    const edge = (this.edge = this.out(-Math.sin(this.spin), 0, Math.cos(this.spin)) * s);
    side.deep = edge + this.out(Math.sin(this.spin), 0, -Math.cos(this.spin)) * s;
    this.mid.set(0, edge * Math.sin(this.tilt), -side.near);
    if (this.tilt < 0) this.recline(s);
    this.centre.copy(this.mid).applyAxisAngle(UP, this.yaw).add(this.bar);
    this.q.setFromAxisAngle(UP, this.yaw);
    this.turn.premultiply(this.q);
    this.back.copy(this.turn).invert();
    this.version++;
  }

  /** 뒤로 눕힐 때: 바닥의 뒤 끝을 축으로. 배가 나온 모양이어도 가장 낮은 곳이 앞자리의 높이 아래로 내려가지 않는다 */
  private recline(s: number): void {
    const foot = this.out(0, -1, 0);
    const heel = this.heel(foot);
    this.mid.y = (this.reach(0, -1, 0) - foot) * s;
    this.mid.z = -this.edge + (heel * (Math.cos(this.tilt) - 1) + foot * Math.sin(this.tilt)) * s;
  }

  /** 가운데에서 바닥의 뒤 끝까지 (놀이의 길이). foot = 가운데에서 바닥까지 아래로 */
  private heel(foot: number): number {
    const p = this.shape.body;
    const [sin, cos] = [Math.sin(this.spin), Math.cos(this.spin)];
    const low = -foot + 0.02 * (foot + this.out(0, 1, 0));
    let best = -Infinity;
    for (let i = 0; i < p.length; i += 3) if (p[i + 1]! <= low) best = Math.max(best, p[i]! * sin - p[i + 2]! * cos);
    return best;
  }

  /** (x, y, z) 쪽으로 가장 멀리 튀어나온 길이 (놀이의 길이) */
  private out(x: number, y: number, z: number): number {
    const p = this.shape.body;
    let best = -Infinity;
    for (let i = 0; i < p.length; i += 3) best = Math.max(best, p[i]! * x + p[i + 1]! * y + p[i + 2]! * z);
    return best;
  }
  /** 앞자리가 보는 쪽 기준의 방향으로 */
  private reach(x: number, y: number, z: number): number {
    this.v.set(x, y, z).applyQuaternion(this.back);
    return this.out(this.v.x, this.v.y, this.v.z);
  }

  /** 기울이느라 바닥의 가운데가 앞자리에서 올라온 높이 (놀이의 길이) */
  get lifted(): number {
    return (this.centre.y - this.bar.y) / this.scale;
  }

  /** 100%, 0도일 때 앞자리에서 판 가운데까지 (미터) */
  get arm(): number {
    return this.out(0, 0, 1) * this.base;
  }

  /** 화면의 것을 이 자리로 */
  apply(o: Object3D): void {
    o.position.copy(this.centre);
    o.quaternion.copy(this.turn);
    o.scale.setScalar(this.scale);
  }

  /** 판의 점 → 방 (그 자리에서 바꾼다) */
  readonly toRoom = (v: Vector3): Vector3 => v.multiplyScalar(this.scale).applyQuaternion(this.turn).add(this.centre);

  /** 방의 점 → 판 (그 자리에서 바꾼다) */
  readonly toField = (v: Vector3): Vector3 => v.sub(this.centre).applyQuaternion(this.back).divideScalar(this.scale);

  /** 방의 방향 → 판에서의 방향 (길이는 그대로) */
  fromRoomTurn(v: Vector3): Vector3 {
    return v.applyQuaternion(this.back);
  }

  /** 앞자리가 보는 쪽 기준의 점(앞자리에서, 미터) → 방 */
  fromBar(v: Vector3): Vector3 {
    return v.applyAxisAngle(UP, this.yaw).add(this.bar);
  }
  /** 앞자리에서 옆으로 x, 판의 면을 따라 뒤로 deep, 면에서 위로 up (미터) → 방. 판이 기울면 함께 기운다: 판 둘레에 글과 단추를 놓을 때 */
  around(v: Vector3, x: number, up: number, deep: number): Vector3 {
    const [c, s] = [Math.cos(this.tilt), Math.sin(this.tilt)];
    if (this.tilt < 0) {
      const z = this.edge - deep;
      return this.fromBar(v.set(x, this.mid.y + up * c - z * s, this.mid.z + up * s + z * c));
    }
    return this.fromBar(v.set(x, up * c + deep * s, up * s - deep * c));
  }
  /** 방 → 앞자리가 보는 쪽 기준 */
  toBar(v: Vector3): Vector3 {
    return v.sub(this.bar).applyAxisAngle(UP, -this.yaw);
  }

  /**
   * 기울인 판에서 당기는 손의 높이를 앞뒤 길이로 바꾸는 비율 (앞자리 기준: z에서 "올라간 길이 × slope"를 뺀다).
   * 곧장 몸 쪽으로 당겨도, 비탈을 따라 당겨도 손이 움직인 길이가 그대로 당긴 길이가 된다.
   */
  get slope(): number {
    return Math.tan(this.tilt / 2);
  }

  setSize(v: number): void {
    this.size = clamp(v, TABLE.sizeMin, TABLE.sizeMax);
  }
  setTilt(v: number): void {
    this.tilt = clamp(v, ...this.range);
  }
  setSpin(v: number): void {
    this.spin = wrap(v);
  }
}
