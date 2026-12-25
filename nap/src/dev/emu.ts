// 만드는 중에만 쓰는 흉내 퀘스트 3 (iwer). 주소 끝에 ?emu 를 붙이고, 콘솔에서  await emuTest(), 겨루기는 ?emu&fake=4&sec=70 으로 열고  await duelTest()
// 화면이 가려져 있어도 시험할 수 있게, 시계와 장면을 손으로 넘긴다: emu.run(초)
import { metaQuest3, XRDevice } from 'iwer';
import { Quaternion, Vector3 } from 'three';
import type { Game } from '../sim/game.js';
import type { Stage } from '../view/stage.ts';
import type { Duel } from '../duel/duel.ts';
import type { Mixed } from '../xr/mixed.ts';
import { duelTest } from './duel.ts';
import { emuTest } from './e2e.ts';
import { Camera } from './shot.ts';

/** 시험할 때 만지는 것 */
export interface Bench {
  readonly game: Game;
  readonly mixed: Mixed | null;
  /** ?fake로 연 가짜 방의 겨루기 */
  readonly duel: Duel | null;
  readonly aim: number;
  readonly stage: Stage;
  start(seed?: number): void;
}
export type Side = 'left' | 'right';
export type Spot = readonly number[];

/** 꼬집기 직전의 손 */
export const NEARLY = 0.7;

export class Emu {
  readonly device: XRDevice;
  readonly camera = new Camera();
  private readonly queue = new Map<number, FrameRequestCallback>();
  private ids = 1;
  /** 평소 손목 방향 */
  private readonly rest: Partial<Record<Side, ReturnType<NonNullable<XRDevice['hands']['left']>['wristRotation']>>> = {};
  private skew = 0;
  private fixed: number | null = null;
  private readonly realNow = performance.now.bind(performance);
  private readonly realFrame = window.requestAnimationFrame.bind(window);

  constructor() {
    performance.now = () => this.fixed ?? this.realNow() + this.skew;
    window.requestAnimationFrame = (cb) => {
      const id = this.ids++;
      this.queue.set(id, cb);
      this.realFrame(() => this.call(id));
      return id;
    };
    window.cancelAnimationFrame = (id) => void this.queue.delete(id);
    this.device = new XRDevice(metaQuest3);
    this.device.installRuntime({ forceInstall: true });
    this.device.primaryInputMode = 'hand';
    this.device.position.set(0, 1.15, 0);
    this.device.hands.left!.position.set(-0.4, 0.6, 0.1);
    this.device.controllers.left!.position.set(-0.4, 0.6, 0.1);
  }

  private call(id: number): void {
    const cb = this.queue.get(id);
    this.queue.delete(id);
    cb?.(performance.now());
  }

  /** 시계를 한 장면씩 넘기며 seconds만큼 돌린다. each는 장면마다 (지난 비율 0~1) */
  run(seconds: number, each?: (k: number) => void, fps = 72): void {
    const n = Math.max(1, Math.round(seconds * fps));
    let now = performance.now();
    for (let i = 1; i <= n; i++) {
      now += 1000 / fps;
      this.fixed = now;
      each?.(i / n);
      for (const id of [...this.queue.keys()]) this.call(id);
    }
    this.fixed = null;
    // 다음에 재는 시각이 바로 여기서 이어지게
    this.skew = now - this.realNow();
  }

  /** 꼬집는 점(엄지와 검지가 만나는 곳)을 at에 두고, to가 있으면 손의 광선으로 가리킨다 */
  hand(side: Side, at: Spot, to?: Spot): void {
    const h = this.device.hands[side]!;
    const rest = (this.rest[side] ??= h.wristRotation());
    let wristRotation = rest;
    if (to) {
      const dir = new Vector3(to[0]! - at[0]!, to[1]! - at[1]!, to[2]! - at[2]!).normalize();
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), dir).multiply(new Quaternion(rest[0], rest[1], rest[2], rest[3]));
      wristRotation = [q.x, q.y, q.z, q.w];
    }
    h.setPin({ anchor: 'grasp', target: [at[0]!, at[1]!, at[2]!], wristRotation });
  }

  /** 0 = 쫙 폄, 1 = 꼬집음 */
  pinch(side: Side, k: number): void {
    this.device.hands[side]!.updatePinchValue(k);
  }

  /** 컨트롤러를 at에 두고 to를 가리킨다 */
  pad(side: Side, at: Spot, to?: Spot): void {
    const c = this.device.controllers[side]!;
    c.position.set(at[0]!, at[1]!, at[2]!);
    if (!to) return;
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), new Vector3(to[0]! - at[0]!, to[1]! - at[1]!, to[2]! - at[2]!).normalize());
    c.quaternion.set(q.x, q.y, q.z, q.w);
  }

  /** 스틱: x 오른쪽, y 아래가 + */
  stick(side: Side, x: number, y: number): void {
    this.device.controllers[side]!.updateAxes('thumbstick', x, y);
  }

  press(side: Side, id: 'trigger' | 'squeeze', on: boolean): void {
    this.device.controllers[side]!.updateButtonValue(id, on ? 1 : 0);
  }
}

export function installEmulator(bench: Bench, button: HTMLButtonElement): void {
  const emu = new Emu();
  Object.assign(window, { emu, bench, emuTest: () => emuTest(emu, bench, button), duelTest: () => duelTest(emu, bench) });
}
