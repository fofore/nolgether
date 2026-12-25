// 인형 빚기는 품이 들어서 따로 한다: 화면이 멈칫하지 않게. 받는 말 = 그물의 성김 (1이면 화면용)
import { ANIMALS } from '../numbers.js';
import { buildToy } from './animals.ts';

addEventListener('message', (e: MessageEvent<number>) => {
  ANIMALS.forEach((_, kind) => {
    const toy = buildToy(kind, e.data);
    const send = postMessage as (m: unknown, t: Transferable[]) => void;
    send({ kind, toy }, Object.values(toy.mesh).map((a) => (a as Float32Array).buffer as ArrayBuffer));
  });
});
