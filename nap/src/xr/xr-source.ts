// (알까기에서 옮겨 옴) WebXR의 손과 컨트롤러 → Pincher 둘 (왼쪽 0, 오른쪽 1).
import type { Vector3 } from 'three';
import { PICK, SMOOTH, type InputKind } from './feel.ts';
import { HandJoints, INDEX_TIP, THUMB_TIP, WRIST } from './hand-joints.ts';
import { OneEuro3 } from './one-euro.ts';
import { Pincher, type PinchSink } from './pincher.ts';

/** 컨트롤러 앞 끝까지 (미터) */
const TIP = 0.03;

class Slot {
  readonly pincher: Pincher;
  source: XRInputSource | null = null;
  readonly filter = new OneEuro3(SMOOTH.hand);
  readonly joints = new HandJoints();
  /** select 이벤트가 왔는지: 제대로 놓은 것과 끊긴 것을 가른다 */
  done = false;
  /** 카메라로 제대로 본 적이 있는지. 늘 어림한 자리만 주는 기기에서는 어림한 자리를 그대로 쓴다 */
  solid = false;

  constructor(hand: number) {
    this.pincher = new Pincher(hand, 'hand');
  }
}

/** 손 추적이 꺼져 있어도 손은 "손 모양 이름"의 입력으로 올 수 있다 */
function kindOf(source: XRInputSource): InputKind {
  if (source.hand) return 'hand';
  for (const p of source.profiles) if (p.includes('hand')) return 'hand';
  return 'controller';
}

export class XrInput {
  private readonly slots = [new Slot(0), new Slot(1)] as const;
  readonly pinchers = [this.slots[0].pincher, this.slots[1].pincher] as const;
  private session: XRSession | null = null;
  private ref: XRReferenceSpace | null = null;
  private readonly sink: PinchSink;
  private readonly now: () => number;
  private readonly head: Vector3;

  constructor(sink: PinchSink, now: () => number, head: Vector3) {
    this.sink = sink;
    this.now = now;
    this.head = head;
  }

  attach(session: XRSession, ref: XRReferenceSpace): void {
    this.session = session;
    this.ref = ref;
    session.addEventListener('inputsourceschange', this.onChange);
    session.addEventListener('selectstart', this.onStart);
    session.addEventListener('select', this.onSelect);
    session.addEventListener('selectend', this.onEnd);
    session.addEventListener('squeezestart', this.onSqueeze);
    session.addEventListener('squeezeend', this.onSqueezeEnd);
    for (const s of session.inputSources) this.connect(s);
  }

  detach(): void {
    const s = this.session;
    if (s) {
      s.removeEventListener('inputsourceschange', this.onChange);
      s.removeEventListener('selectstart', this.onStart);
      s.removeEventListener('select', this.onSelect);
      s.removeEventListener('selectend', this.onEnd);
      s.removeEventListener('squeezestart', this.onSqueeze);
      s.removeEventListener('squeezeend', this.onSqueezeEnd);
    }
    for (const slot of this.slots) this.disconnect(slot);
    this.session = null;
    this.ref = null;
  }

  poll(frame: XRFrame, t: number): void {
    for (const slot of this.slots) this.read(slot, frame, t);
  }

  private connect(source: XRInputSource): Slot | null {
    // 'transient-pointer'는 눈길 + 꼬집기 기기가 쓰는 방식
    if (source.targetRayMode !== 'tracked-pointer' && source.targetRayMode !== 'transient-pointer') return null;
    const slot = this.slots[source.handedness === 'left' ? 0 : 1];
    if (slot.source === source) return slot;
    if (slot.source) this.disconnect(slot);
    const p = slot.pincher;
    slot.source = source;
    slot.done = slot.solid = false;
    p.connected = true;
    p.sample.kind = kindOf(source);
    p.sample.tracked = false;
    p.joints = source.hand ? slot.joints : null;
    slot.joints.valid = false;
    const pad = source.gamepad as (Gamepad & { hapticActuators?: readonly GamepadHapticActuator[] }) | undefined;
    p.actuator = p.kind === 'controller' ? (pad?.hapticActuators?.[0] ?? null) : null;
    p.pad = p.kind === 'controller' ? (pad ?? null) : null;
    slot.filter.rules = p.kind === 'controller' ? SMOOTH.controller : SMOOTH.hand;
    slot.filter.reset();
    return slot;
  }

  private disconnect(slot: Slot): void {
    if (!slot.source) return;
    slot.source = null;
    slot.done = false;
    const p = slot.pincher;
    p.connected = p.pinching = p.sample.tracked = false;
    p.actuator = p.pad = null;
    p.joints = null;
    this.sink.drop(p);
  }

  private find(source: XRInputSource): Slot | null {
    for (const slot of this.slots) if (slot.source === source) return slot;
    return this.connect(source); // 손과 컨트롤러가 함께 있으면 방금 누른 것을 쓴다
  }

  private readonly onChange = (e: XRInputSourcesChangeEvent): void => {
    for (const s of e.removed) for (const slot of this.slots) if (slot.source === s) this.disconnect(slot);
    for (const s of e.added) this.connect(s);
  };

  private readonly onStart = (e: XRInputSourceEvent): void => {
    const slot = this.find(e.inputSource);
    if (!slot) return;
    const t = this.now();
    slot.filter.reset(); // 꼬집은 바로 그 자리에서 시작
    this.read(slot, e.frame, t);
    slot.done = false;
    if (this.palmAtFace(slot, e.frame)) return; // 메타 메뉴 손짓
    slot.pincher.pinching = true;
    this.sink.start(slot.pincher, t);
  };

  private readonly onSelect = (e: XRInputSourceEvent): void => {
    const slot = this.find(e.inputSource);
    if (slot) slot.done = true;
  };

  private readonly onEnd = (e: XRInputSourceEvent): void => {
    const slot = this.slots.find((s) => s.source === e.inputSource);
    if (!slot || !slot.pincher.pinching) return;
    const t = this.now();
    this.read(slot, e.frame, t);
    slot.pincher.pinching = false;
    this.sink.end(slot.pincher, t, slot.done);
  };

  private readonly onSqueeze = (e: XRInputSourceEvent): void => {
    const slot = this.find(e.inputSource);
    if (!slot || slot.pincher.kind !== 'controller') return;
    this.read(slot, e.frame, this.now());
    this.sink.squeeze(slot.pincher, true);
  };

  private readonly onSqueezeEnd = (e: XRInputSourceEvent): void => {
    for (const slot of this.slots) if (slot.source === e.inputSource) this.sink.squeeze(slot.pincher, false);
  };

  /** 지금 자리 읽기 */
  private read(slot: Slot, frame: XRFrame, t: number): void {
    const src = slot.source;
    const ref = this.ref;
    if (!src || !ref) return;
    const p = slot.pincher;
    const s = p.sample;
    const ray = frame.getPose(src.targetRaySpace, ref);
    s.aims = !!ray;
    if (ray) {
      const m = ray.transform.matrix;
      s.ox = m[12]!;
      s.oy = m[13]!;
      s.oz = m[14]!;
      s.dx = -m[8]!;
      s.dy = -m[9]!;
      s.dz = -m[10]!;
    }
    if (src.hand) {
      if (!slot.joints.read(frame, src.hand, ref)) {
        s.tracked = false;
        return;
      }
      const m = slot.joints.mats;
      const a = THUMB_TIP * 16 + 12;
      const b = INDEX_TIP * 16 + 12;
      slot.filter.push(t, (m[a]! + m[b]!) / 2, (m[a + 1]! + m[b + 1]!) / 2, (m[a + 2]! + m[b + 2]!) / 2);
      s.px = s.mx = slot.filter.x;
      s.py = s.my = slot.filter.y;
      s.pz = s.mz = slot.filter.z;
      s.tracked = true;
      return;
    }
    const grip = src.gripSpace ? frame.getPose(src.gripSpace, ref) : null;
    const at = grip ?? ray;
    // 카메라에 안 보이는 컨트롤러는 자리를 어림잡을 뿐이라, 당기는 중이면 안 보이는 것으로 친다
    if (at && !at.emulatedPosition) slot.solid = true;
    if (!at || !ray || (p.pinching && at.emulatedPosition && slot.solid)) {
      s.tracked = false;
      return;
    }
    const g = at.transform.position;
    slot.filter.push(t, g.x, g.y, g.z);
    s.mx = slot.filter.x;
    s.my = slot.filter.y;
    s.mz = slot.filter.z;
    if (p.kind === 'controller') {
      s.px = s.ox + s.dx * TIP;
      s.py = s.oy + s.dy * TIP;
      s.pz = s.oz + s.dz * TIP;
    } else {
      s.px = s.mx;
      s.py = s.my;
      s.pz = s.mz;
    }
    p.grip.set(at.transform.matrix);
    s.tracked = true;
  }

  private palmAtFace(slot: Slot, frame: XRFrame): boolean {
    const hand = slot.source?.hand;
    if (!hand || !this.ref) return false;
    slot.joints.read(frame, hand, this.ref);
    const m = slot.joints.mats; // 손목의 -Y가 손바닥 쪽
    const o = WRIST * 16;
    const x = this.head.x - m[o + 12]!;
    const y = this.head.y - m[o + 13]!;
    const z = this.head.z - m[o + 14]!;
    const len = Math.hypot(x, y, z) || 1;
    // 손목이 안 보이면 NaN이라 거짓이 된다
    return -(m[o + 4]! * x + m[o + 5]! * y + m[o + 6]! * z) / len > PICK.palmToFace;
  }
}
