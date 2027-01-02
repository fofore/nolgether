// 화면 시험의 연장: 그리는 장치(WebGL) 없이 화면의 셈만 돌리며 규칙의 판과 견준다. 시험 여럿이 함께 쓴다.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { moves, swap, tap, tick } from '../src/sim/board.js';

// 모양과 그림 파일은 화면에서만 받는다
registerHooks({ load: (url, ctx, next) => (/\.(glb|bin|webp)(\?|$)/.test(url) ? { format: 'module', source: 'export default ""', shortCircuit: true } : next(url, ctx)) });
export const { View } = await import('../src/game/view.ts');
export const { Crates } = await import('../src/game/crate.ts');
export const { Climb, LAST } = await import('../src/climb/climb.ts');
const { Vector3 } = await import('three');

export const dt = 1 / 60;
/** @param {number} seed */
export function dice(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}
/** @param {InstanceType<typeof View>} view @param {import('../src/sim/board.js').Board} b */
export function step(view, b) {
  view.hear(b, tick(b));
  view.step(b, 0, dt);
  const shown = view.flock.shown();
  assert.equal(shown.length, b.cells.filter((p) => p && p.st !== 'gone').length, '판에 있는 동물은 모두, 한 번씩만 보인다');
  for (const s of shown) assert.ok(Number.isFinite(s.x + s.y), '자리가 숫자다');
}
/** 다 멈추고 장면도 끝날 때까지 @param {InstanceType<typeof View>} view @param {import('../src/sim/board.js').Board} b */
export function settle(view, b) {
  let n = 0;
  while (!b.still || view.acts || view.flock.souls.length) {
    step(view, b);
    assert.ok(++n < 60 * 40, '언젠가는 멈춘다');
  }
  for (let i = 0; i < 3; i++) step(view, b);
  assert.deepEqual(view.differs(b), []);
  return n;
}

/** 단계 하나를 화면과 함께 @param {InstanceType<typeof View>} view @param {number} no @param {number} seed */
export function lay(view, no, seed) {
  const c = new Climb(no, seed);
  /** 그림에 닿은 빛의 수 */
  const lights = { n: 0 };
  view.flock.goals = {
    at: new Map(c.goals.map(({ k }, i) => [k, new Vector3(0.06 * i - 0.06, 0.05, -0.26)])),
    need: (k) => c.need(k),
    got: (k) => void (c.got(k) && lights.n++),
  };
  view.reset(true);
  return { c, lights };
}
/** @param {InstanceType<typeof View>} view @param {InstanceType<typeof Climb>} c */
export function climb(view, c) {
  const b = c.board;
  view.hear(b, c.beat());
  view.step(b, 0, dt);
  c.even((k) => view.flock.flying(k));
  const shown = view.flock.shown();
  assert.equal(shown.length, b.cells.filter((p) => p && p.st !== 'gone').length, '판에 있는 동물은 모두, 한 번씩만 보인다');
  assert.deepEqual(view.crates.shown().map((q) => [q.at, q.left]).sort((p, q) => (p[0] ?? 0) - (q[0] ?? 0)), b.box.flatMap((n, at) => (n ? [[at, n]] : [])), '상자는 맞은 그 박에 규칙과 같다');
  for (const s of shown) {
    assert.ok(Number.isFinite(s.x + s.y + s.up), '자리가 숫자다');
    // 상자에 묻히거나 뚫고 지나가지 않는다: 걸친 동안은 언제나 그 위에
    for (const q of view.crates.standing()) if (Math.max(Math.abs(q.x - s.x), Math.abs(q.y - s.y)) < 0.6) assert.ok(s.up > Crates.high - 0.004, `${c.no}단계 상자 ${q.at}에 ${s.k} ${s.x.toFixed(2)},${s.y.toFixed(2)} 높이 ${s.up.toFixed(4)}`);
  }
}
/** @param {InstanceType<typeof View>} view @param {InstanceType<typeof Climb>} c */
export function calm(view, c) {
  let n = 0;
  while (!c.board.still || view.acts || view.flock.souls.length || view.leaves.busy) {
    climb(view, c);
    assert.ok(++n < 60 * 40, '언젠가는 멈춘다');
  }
  for (let i = 0; i < 3; i++) climb(view, c);
  assert.deepEqual(view.differs(c.board), []);
  assert.ok(c.shown, '빛이 다 닿으면 화면의 숫자가 규칙과 같다');
}

/** from단계부터 to단계까지: 상자와 바위와 눈과 알과 낙엽과 목표의 숫자까지, 보이는 판이 규칙의 판과 같다 @param {number} from @param {number} to */
export function stages(from, to) {
  const rnd = dice(17);
  const view = new View();
  const over = { won: 0, lost: 0 };
  let [lights, opened, bared, thawed, hatched] = [0, 0, 0, 0, 0];
  for (let no = from; no <= Math.min(to, LAST); no++) {
    const { c, lights: l } = lay(view, no, no * 31);
    const b = c.board;
    assert.deepEqual(c.goals.map((g) => g.left > 0), c.goals.map(() => true));
    const count = () => [b.box.filter(Boolean).length, b.cells.filter((p) => p?.leaf).length, b.snow.filter(Boolean).length, b.cells.filter((p) => p?.k === 'egg').length];
    const was = count();
    // 둘에 하나는 횟수를 넉넉히: 끝까지 깨 보게
    if (no % 2) b.left = 60;
    for (let i = Math.floor(rnd() * 90); i > 0; i--) climb(view, c);
    let n = 0;
    while (!c.over && n++ < 400) {
      const { swaps, taps } = moves(b);
      if (c.open && taps.length && rnd() < 0.5) tap(b, taps[Math.floor(rnd() * taps.length)] ?? 0);
      else if (c.open && swaps.length) {
        const [from, to] = swaps[Math.floor(rnd() * swaps.length)] ?? [0, 1];
        swap(b, from, to);
      }
      if (rnd() < 0.4) calm(view, c);
      else for (let i = Math.floor(rnd() * 40); i > 0; i--) climb(view, c);
    }
    assert.ok(c.over, `${no}단계가 끝났다`);
    if (c.over === 'lost') view.flock.wonder();
    calm(view, c);
    over[c.over]++;
    lights += l.n;
    const [box = 0, leaf = 0, snow = 0, egg = 0] = count().map((n, i) => (was[i] ?? 0) - n);
    opened += box;
    bared += leaf;
    thawed += snow;
    hatched += egg;
    if (c.over === 'won') assert.ok(c.goals.every((g) => g.left === 0));
  }
  console.log(`  ${from}~${to}단계: 이긴 판 ${over.won}, 진 판 ${over.lost}, 닿은 빛 ${lights}, 열린 상자 ${opened}, 날아간 낙엽 ${bared}, 녹은 눈 ${thawed}, 부화한 알 ${hatched}`);
  return { ...over, lights, opened, bared, thawed, hatched };
}
