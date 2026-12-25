// 두 손으로 잡는 바구니의 모양 (../shared/table에 알려 준다). 길이는 100%일 때의 미터, 바닥의 가운데가 0, 앞이 +z.
// 잡는 곳은 눈에 보이는 밧줄 그대로: 앞에서는 양옆으로 서 있고 위에서는 뒤로 돌아간다.
import { loop, type TableShape } from '../../../shared/table/index.ts';
import { BASKET } from '../numbers.js';
import { outline, ropeLine } from '../view/basket.ts';
import { CELL } from './feel.ts';
import { FOOT } from './reach.ts';

export function gripShape(): TableShape {
  const metre = (p: { x: number; y: number; z: number }): readonly [number, number, number] => [(p.x - BASKET.w / 2) * CELL, (p.y - FOOT) * CELL, p.z * CELL];
  const line = ropeLine().map(metre);
  // 겉의 바닥까지: 뒤로 누일 때 바닥의 뒤 끝을 축으로 삼는다
  const foot = outline().map(metre).flatMap(([x, y, z]) => [x, y, z, x, 0, z]);
  return { rim: loop(line, 120), drop: 0, body: new Float32Array([...line.flat(), ...foot]) };
}
