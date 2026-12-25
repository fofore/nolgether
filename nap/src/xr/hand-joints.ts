// (알까기에서 옮겨 옴) 손 하나의 뼈마디 25개를 한 번에 읽는다. 같은 배열을 계속 다시 쓰므로 장면마다 새로 만드는 것이 없다.
// 순서: 손목, 엄지 넷, 검지 다섯, 가운데 다섯, 약지 다섯, 새끼 다섯
export const JOINTS = 25;
export const WRIST = 0;
export const THUMB_TIP = 4;
export const INDEX_TIP = 9;

const NAMES = [
  'wrist',
  ...['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'].map((n) => `thumb-${n}`),
  ...['index', 'middle', 'ring', 'pinky'].flatMap((f) =>
    ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((n) => `${f}-finger-${n}`),
  ),
] as XRHandJoint[];

/** 여러 마디를 한 번에 읽는 기능 (퀘스트 브라우저에 있다. 형 정의에는 아직 없음) */
type FastFrame = XRFrame & {
  fillPoses?: (spaces: readonly XRSpace[], base: XRSpace, out: Float32Array) => boolean;
  fillJointRadii?: (joints: readonly XRJointSpace[], out: Float32Array) => boolean;
};

export class HandJoints {
  /** 마디마다 4x4 (세로줄 먼저): 4~6 = 손등 쪽, 12~14 = 자리 (미터) */
  readonly mats = new Float32Array(JOINTS * 16);
  readonly radii = new Float32Array(JOINTS);
  /** 25개가 모두 보임 */
  valid = false;
  private hand: XRHand | null = null;
  private readonly spaces: XRJointSpace[] = [];

  /** 손을 읽는다. 엄지 끝과 검지 끝이 보이면 참 */
  read(frame: XRFrame, hand: XRHand, ref: XRReferenceSpace): boolean {
    if (hand !== this.hand) {
      this.hand = hand;
      this.spaces.length = 0;
      for (const n of NAMES) {
        const s = hand.get(n);
        if (s) this.spaces.push(s);
      }
    }
    this.valid = this.spaces.length === JOINTS && this.fill(frame, ref);
    const m = this.mats;
    // 안 보이는 마디는 NaN
    return this.spaces.length === JOINTS && (this.valid || (m[THUMB_TIP * 16 + 12]! + m[INDEX_TIP * 16 + 12]!) * 0 === 0);
  }

  private fill(frame: FastFrame, ref: XRReferenceSpace): boolean {
    if (frame.fillPoses && frame.fillJointRadii) {
      const all = frame.fillPoses(this.spaces, ref, this.mats);
      frame.fillJointRadii(this.spaces, this.radii);
      return all;
    }
    let all = true;
    for (let i = 0; i < JOINTS; i++) {
      const pose = frame.getJointPose?.(this.spaces[i]!, ref);
      if (pose) {
        this.mats.set(pose.transform.matrix, i * 16);
        this.radii[i] = pose.radius ?? 0;
      } else {
        this.mats.fill(NaN, i * 16, i * 16 + 16);
        all = false;
      }
    }
    return all;
  }
}
