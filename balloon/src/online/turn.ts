// 1번 편의 화면은 온 것과 보낼 것을 반 바퀴 돌린다: 화면 안에서는 언제나 내가 0번이고 +z에 있다.
// 규칙이 반 바퀴 돌려도 똑같으므로(부호만 바뀐다) 두 화면의 셈은 끝자리까지 같다.
import type { Hit, Leg, Match, Side, Vec } from '../sim/index.js';

const flip = (s: Side): Side => (s ? 0 : 1);
/** -0이 남지 않게 */
const neg = (v: number): number => (v ? -v : 0);

function leg(l: Leg): Leg {
  const out: Leg = { ...l, x: neg(l.x), z: neg(l.z), vx: neg(l.vx), vz: neg(l.vz) };
  if (l.w) out.w = -l.w;
  return out;
}

export function turnHit(h: Hit): Hit {
  const out: Hit = { ...h, by: flip(h.by), x: neg(h.x), z: neg(h.z), lx: neg(h.lx), lz: neg(h.lz) };
  if (h.bend) out.bend = -h.bend;
  return out;
}

export function turnMatch(m: Match): Match {
  const { flight: f, held } = m;
  return {
    ...m,
    score: [m.score[1], m.score[0]],
    first: flip(m.first),
    winner: m.winner === null ? null : flip(m.winner),
    turn: flip(m.turn),
    flight: { ...f, leg: leg(f.leg), by: flip(f.by), graze: f.graze && { at: f.graze.at, next: leg(f.graze.next) }, bend: f.bend && -f.bend },
    held: held && { ...held, by: flip(held.by), x: neg(held.x), z: neg(held.z) },
  };
}

/** 손 두 짝의 자리. 왼손은 왼손 그대로 (돌아서 있으면 저절로 오른쪽에 온다) */
export type Hands = readonly [Vec | null, Vec | null];
export const turnHands = (at: Hands): Hands => [at[0] && turnVec(at[0]), at[1] && turnVec(at[1])];
const turnVec = (p: Vec): Vec => ({ x: neg(p.x), y: p.y, z: neg(p.z) });
