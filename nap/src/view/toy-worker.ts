// 인형 빚기는 품이 들어서 따로 한다: 화면이 멈칫하지 않게.
import { ANIMALS } from '../numbers.js';
import { buildToy } from './animals.ts';

ANIMALS.forEach((_, kind) => {
  const toy = buildToy(kind);
  const send = postMessage as (m: unknown, t: Transferable[]) => void;
  send({ kind, toy }, Object.values(toy.mesh).map((a) => (a as Float32Array).buffer as ArrayBuffer));
});
