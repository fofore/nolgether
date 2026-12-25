// 신비한 동물의 자세. 자세끼리 섞어서 움직임을 만든다 (scenes/).
import { both, type Pose } from './figure.ts';

// ── 백호와 구미호: 네 다리
/** 받은 모델의 고개가 살짝 돌아가 있어 앞을 보게 한다 */
export const FACE: Record<'tiger' | 'fox' | 'phoenix', Pose> = {
  tiger: { head: [0, -0.2], neck: [0, -0.06] },
  fox: { head: [0, -0.2], neck: [0, -0.06] },
  phoenix: { head: [0, -0.42], neck: [0, -0.2] },
};
/** 웅크림: 엉덩이를 들고 앞을 낮춘다 */
export const CROUCH: Pose = {
  ...both({ arm: [0.62], fore: [-1.25], paw: [0.63], leg: [-0.62], shin: [1.05], hock: [-0.92], toe: [0.49] }),
  neck: [-0.18], head: [-0.05], spine: [0.05], chest: [0.05],
}; // prettier-ignore
export const CROUCH_DOWN = 0.2;
/** 비스듬히 위에서 보는 사람을 올려다본다 */
export const GAZE: Pose = { neck: [-0.24], head: [-0.34], chest: [-0.05] };
/** 하늘에서 한껏 뻗음 */
export const STRETCH: Pose = {
  ...both({ arm: [-1.15, 0, 0.04], fore: [-0.22], paw: [0.5], leg: [0.85], shin: [-0.42], hock: [0.62], toe: [0.72], ear: [-0.3] }),
  spine: [-0.1], chest: [-0.12], neck: [0.1], head: [-0.12],
}; // prettier-ignore
/** 내려앉기 직전: 앞발을 내밀고 뒷발을 모은다 */
export const REACH: Pose = {
  ...both({ arm: [-0.75, 0, 0.05], fore: [0.05], paw: [0.05], leg: [-0.55], shin: [0.7], hock: [-0.5], toe: [0.4] }),
  spine: [0.14], chest: [0.1], neck: [-0.18], head: [-0.05],
}; // prettier-ignore
/** 기쁜 포효: 가슴을 펴고 고개를 쳐든다 */
export const PROUD: Pose = { neck: [-0.34], head: [-0.42], chest: [-0.16], spine: [-0.06], ...both({ arm: [0.18], fore: [-0.06], paw: [0.06], ear: [-0.35] }) };

/** 꼬리: base만큼 들리고 끝으로 갈수록 말리며 좌우로 흔들린다 */
export function tail(p: Pose, name: string, n: number, lift: number, curl: number, sway: number, t: number): Pose {
  const out: Record<string, [number, number, number]> = { ...(p as Record<string, [number, number, number]>) };
  for (let i = 0; i < n; i++) out[`${name}${i}`] = [(i === 0 ? lift : curl * (i / n)) + 0.03 * Math.sin(t * 1.3 - i * 0.7), sway * Math.sin(t - i * 0.6) * (0.35 + i / n), 0];
  return out;
}

// ── 불사조: 날개
/** open 0 접음 ~ 1 활짝, beat -1 내려침 ~ 1 치켜듦 */
export function wings(open: number, beat: number, lag = beat): Pose {
  const shut = 1 - open;
  return both({ wing: [0.25 * shut, -1.05 * shut, 0.62 * beat - 0.35 * shut], fan: [0, -0.75 * shut, 0.4 * lag - 0.25 * shut], tip: [0, -0.5 * shut, 0.34 * lag] });
}

/** 구미호의 꼬리 아홉. open 0 모음 ~ 1 부채처럼 활짝, lift = 들린 정도 */
export function nine(open: number, lift: number, t: number): Pose {
  const out: Record<string, [number, number, number]> = {};
  for (let i = 0; i < 9; i++) {
    const s = (i - 4) / 4;
    for (let j = 0; j < 6; j++) {
      const wave = 0.07 * Math.sin(t * 2.1 - j * 0.7 + i * 1.3);
      out[`t${i}_${j}`] = [
        j === 0 ? lift * (1 - 0.32 * s * s * open) : 0.09 * open + wave,
        j === 0 ? s * (0.35 + 0.95 * open) : s * 0.05 * open + wave * 0.6,
        0,
      ]; // prettier-ignore
    }
  }
  return out;
}

/** 판 위에 앉은 작은 모습 (뼈대 p는 쉬는 자세에서 시작한다) */
export function mini(p: { pose(q: Pose, k?: number): void; turn(n: string, x: number, y?: number, z?: number): void; bones: Record<string, { scale: { setScalar(v: number): void }; position: { y: number; z: number } }>; at: { scale: { setScalar(v: number): void }; position: { set(x: number, y: number, z: number): void }; rotation: { x: number } } }, k: 'tiger' | 'phoenix' | 'fox', t: number): void {
  p.pose(FACE[k]);
  const look = Math.sin(t * 0.8) * 0.16;
  const breath = Math.sin(t * 2.4) * 0.02;
  if (k === 'phoenix') {
    p.at.scale.setScalar(0.047);
    p.at.position.set(0, 0.001, 0.014);
    p.at.rotation.x = -0.75;
    p.pose(wings(0.42, 0.12 + 0.12 * Math.sin(t * 2.6), 0.1 * Math.sin(t * 2.6 - 0.6)));
    p.turn('neck', -0.05);
    p.turn('head', 0.05, look);
    p.bones['head']!.scale.setScalar(1.5);
    p.bones['rump']!.scale.setScalar(0.5);
    return;
  }
  // 앉은 자세: 앞다리로 버티고 가슴을 세운다. 얼굴이 사람을 올려다보고, 멀리서도 보이게 머리가 크다
  p.at.scale.setScalar(k === 'tiger' ? 0.038 : 0.032);
  p.at.position.set(0, 0.001, k === 'tiger' ? 0.0185 : 0.016);
  p.at.rotation.x = -0.98;
  p.pose(both({ arm: [0.62], fore: [-0.1], paw: [0.42], leg: [-0.75], shin: [0.9], hock: [-0.3], toe: [0.5] }));
  p.turn('spine', 0.05 + breath);
  p.turn('neck', 0.12 - breath, look * 0.4);
  p.turn('head', 0.1, look * 0.6);
  p.bones['head']!.scale.setScalar(k === 'tiger' ? 1.62 : 1.42);
  if (k === 'tiger') {
    for (let i = 0; i < 10; i++) p.turn(`tail${i}`, i < 2 ? 0.5 : 0.1, i ? 0.3 + 0.08 * Math.sin(t * 1.7 - i * 0.6) : 0.5, 0);
  } else p.pose(nine(0.62, 1.15, t));
}
/** 불사조의 긴 꽁지깃: 부채처럼 펴져 물결친다. drag = 뒤로 끌림 */
export function plumes(open: number, t: number, drag: number): Pose {
  const out: Record<string, [number, number, number]> = {};
  for (let i = 0; i < 7; i++) {
    const s = (i - 3) / 3;
    for (let j = 0; j < 6; j++) out[`p${i}_${j}`] = [(j ? 0.1 * drag : 0.15 * drag - 0.2 * open) + 0.09 * Math.sin(t - j * 0.8 + i), 0, (j ? 0.05 : 0.38) * s * open + 0.06 * Math.sin(t * 0.8 - j * 0.7 + i * 1.7)];
  }
  return out;
}
/** 구미호가 둥실 떠 있을 때: 앞발을 가지런히 모으고 뒷다리를 늘어뜨린다 */
export const FLOAT: Pose = {
  ...both({ arm: [-0.35, 0, 0.1], fore: [0.75], paw: [0.5], leg: [0.35], shin: [0.2], hock: [0.35], toe: [0.7] }),
  spine: [-0.08], chest: [-0.12],
}; // prettier-ignore
