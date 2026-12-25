// (알까기에서 옮겨 옴) "꼬집는 것" 하나: 왼손, 오른손, 컨트롤러, 마우스와 손가락이 모두 이 모양으로 바뀐다.
import type { Buzz, InputKind } from './feel.ts';
import type { HandJoints } from './hand-joints.ts';

/** 지금 모습. 자리는 방의 미터 */
export interface HandSample {
  kind: InputKind;
  tracked: boolean;
  /** 고르는 점: 엄지와 검지 사이, 컨트롤러 앞 끝, 마우스가 가리키는 판 위의 점 */
  px: number;
  py: number;
  pz: number;
  /** 당긴 길이를 재는 점: 컨트롤러는 손잡이 (손목을 돌려도 거의 안 움직인다) */
  mx: number;
  my: number;
  mz: number;
  /** 광선. aims가 거짓이면 지금은 어디를 가리키는지 모른다 */
  aims: boolean;
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

export class Pincher {
  /** 0 왼손, 1 오른손과 마우스 */
  readonly hand: number;
  readonly sample: HandSample;
  connected = false;
  pinching = false;
  /** 손 추적의 뼈마디 (손이 아니면 null) */
  joints: HandJoints | null = null;
  /** 컨트롤러 손잡이의 자리와 방향 (4x4) */
  readonly grip = new Float32Array(16);
  actuator: GamepadHapticActuator | null = null;
  /** 스틱을 읽는 컨트롤러 (손이면 null) */
  pad: Gamepad | null = null;

  constructor(hand: number, kind: InputKind) {
    this.hand = hand;
    this.sample = { kind, tracked: false, px: 0, py: 0, pz: 0, mx: 0, my: 0, mz: 0, aims: true, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1 };
  }

  get kind(): InputKind {
    return this.sample.kind;
  }

  get tracked(): boolean {
    return this.connected && this.sample.tracked;
  }

  /** 떨림. 손이나 떨림 장치가 없는 기기에서는 아무 일도 없다 */
  pulse(b: Buzz): void {
    const a = this.actuator as (GamepadHapticActuator & { pulse?: (v: number, ms: number) => Promise<unknown> }) | null;
    if (!a || typeof a.pulse !== 'function') return;
    try {
      a.pulse(b[0], b[1])?.catch?.(() => {});
    } catch {
      // 떨림이 안 되는 기기
    }
  }
}

/** 꼬집기가 시작되고 끝난 것을 받는 쪽. 시각은 초 */
export interface PinchSink {
  start(p: Pincher, t: number): void;
  /** done이 거짓이면 제대로 놓은 것이 아니라 끊긴 것 */
  end(p: Pincher, t: number, done: boolean): void;
  /** 컨트롤러 옆 단추 (판 잡기) */
  squeeze(p: Pincher, on: boolean): void;
  /** 사라졌거나 손 ↔ 컨트롤러로 바뀜 */
  drop(p: Pincher): void;
}
