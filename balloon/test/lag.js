// 늦음마다 두 화면이 얼마나 어긋나 보이는지 잰다: node --import ./test/three-here.mjs test/lag.js 14 (판의 수, 그 뒤에 한 줄만 고를 이름)
import { meet } from './friends.js';

const games = Number(process.argv[2]) || 20;
const only = process.argv[3];
const WAYS = {
  'VR 240±60': { lag: 0.24, shake: 0.06, press: [0, 0], hint: false },
  '0': { lag: 0 },
  '120±60': { lag: 0.12, shake: 0.06 },
  '240': { lag: 0.24 },
  '240±60': { lag: 0.24, shake: 0.06 },
  '400±60': { lag: 0.4, shake: 0.06 },
  '240±60 가끔 1초': { lag: 0.24, shake: 0.06, stall: 0.02, freeze: 0.0003 },
  '240±60 끊김': { lag: 0.24, shake: 0.06, cut: 0.04 },
};
const at = (list, k) => (list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))] : 0);
const cm = (v) => (v * 100).toFixed(1).padStart(5);
console.log('늦음            같은가  되감김 절반/90%/끝(cm)    건너뜀 절반/90%/끝    한 장면에 튐  잃은 시간  넘어가기까지  가장 느릴 때  기다림 90%  잰 늦음');
for (const [name, way] of Object.entries(WAYS)) {
  if (only && name !== only) continue;
  let same = 0;
  let refused = 0;
  const all = { back: [], ahead: [], waits: [], jump: 0, lost: 0, cross: 0, slowest: 1, swaps: 0, wrong: 0, far: [], near: [] };
  for (let i = 0; i < games; i++) {
    const r = await meet(1 + i * 977, way, i % 2);
    const [a, b, c] = [r.a, r.b, r.referee].map((m) => JSON.stringify([m.score, m.winner, m.crossings, m.flights, m.flight.leg]));
    if (a === b && b === c && r.n[0] === r.n[2] && r.n[1] === r.n[2]) same++;
    refused += r.refused.length;
    for (const k of ['back', 'ahead', 'waits']) all[k].push(...r.seen[k]);
    for (const k of ['jump', 'lost', 'cross']) all[k] = Math.max(all[k], r.seen[k]);
    all.slowest = Math.min(all.slowest, r.seen.slowest);
    all.swaps += r.seen.swaps - 2;
    all.wrong += r.seen.wrong;
    all.far.push(...r.far);
    all.near.push(...r.near);
  }
  console.log(name.padEnd(14), `${same}/${games}`, ' ', [0.5, 0.9, 1].map((k) => cm(at(all.back, k))).join(' /'), '   ', [0.5, 0.9, 1].map((k) => cm(at(all.ahead, k))).join(' /'), '   ', cm(all.jump), '    ', all.lost.toFixed(4), '    +', all.cross.toFixed(3), '   ', all.slowest.toFixed(2), '   ', at(all.waits, 0.9).toFixed(2), '   ', at(all.far, 0.5).toFixed(3), at(all.near, 0.5).toFixed(3), `되감김 ${all.back.length} 건너뜀 ${all.ahead.length} 거절 ${refused} 다시 맞춤 ${all.swaps} 먼저 정함 ${all.wrong}`);
}
