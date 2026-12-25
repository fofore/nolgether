import test from 'node:test';
import assert from 'node:assert/strict';
import { ANIMALS, BASKET, FEEL, RULES } from '../src/numbers.js';
import { buildToy, PARTS } from '../src/view/animals.ts';
import { fit, OUTER, project } from '../src/view/layout.ts';
import { Quality } from '../src/view/quality.ts';
import { Sleeper, type Around } from '../src/view/sleeper.ts';

const STILL: Around = { place: 'bed', spin: 0, vx: 0, vy: 0, restless: 0, lean: 0, over: 0 };
/** 씨앗이 있는 주사위 */
const dice = (n: number) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const pass = (s: Sleeper, sec: number, mood: Partial<Around> = {}, each?: (p: ReturnType<Sleeper['update']>) => void): void => {
  for (let i = 0; i < sec * 60; i++) {
    const p = s.update(1 / 60, { ...STILL, ...mood });
    each?.(p);
  }
};

test('어느 화면에서나 바구니와 들고 있는 동물이 다 들어온다', () => {
  for (const [w, h, top] of [[320, 568, 102], [375, 667, 102], [375, 812, 102], [768, 1024, 102], [812, 375, 0], [1280, 800, 0], [1920, 1080, 0]] as const) {
    const l = fit(w, h, { top, height: h - top }, w > h * 1.05);
    const left = project(l, -OUTER.side, 6, OUTER.front);
    const right = project(l, BASKET.w + OUTER.side, 6, OUTER.front);
    assert.ok(left.x >= -8 && right.x <= w + 8, `${w}x${h} 옆 ${left.x}`);
    const ear = project(l, 5, BASKET.h + RULES.dropFrom + 1.7, 0);
    assert.ok(ear.y >= top - 2, `${w}x${h} 귀 ${ear.y}`);
    assert.ok(project(l, 5, OUTER.bottom, OUTER.front).y <= h + 1, `${w}x${h} 바닥`);
    assert.ok(l.unit > (h < 400 ? 15 : 24), `${w}x${h} 크기 ${l.unit}`);
    // 끝날 때는 앞의 방석까지
    const e = fit(w, h, { top, height: h - top }, w > h * 1.05, true);
    assert.ok(project(e, 3, OUTER.bottom, 8.5).y <= h + 1, `${w}x${h} 방석`);
    assert.ok(project(e, 5, BASKET.h + 1.2, 0).y >= top - 2, `${w}x${h} 끝날 때 위`);
  }
});

test('열 마리가 다 빚어지고, 숫자가 멀쩡하고, 그물이 너무 무겁지 않다', () => {
  let all = 0;
  ANIMALS.forEach((a, kind) => {
    const { mesh, pivots } = buildToy(kind);
    const n = mesh.pos.length / 3;
    assert.ok(n < 65536 && mesh.idx.every((i) => i < n) && mesh.thin.every((i) => i < n), a.id);
    assert.ok(mesh.pos.every(Number.isFinite) && mesh.info.every(Number.isFinite), a.id);
    assert.ok(mesh.idx.length / 3 < 20000, `${a.id} ${mesh.idx.length / 3}`);
    all += mesh.idx.length / 3;
    const parts = new Set(Array.from({ length: n }, (_, i) => mesh.info[i * 4 + 1]!));
    // 머리, 두 눈, 눈꺼풀, 감은 눈, 웃는 눈, 벌린 입은 누구에게나 있다
    for (const p of [kind === 9 ? 1 : 0, 5, 6, 7, 8, 9, 10, 11, 12, 14]) assert.ok(parts.has(p), `${a.id}의 ${p}`);
    assert.ok(Math.max(...parts) < PARTS && pivots.length >= Math.max(...parts), a.id);
  });
  assert.ok(all < 120000);
});

test('하품하고 나면 곧 잠든다', () => {
  const s = new Sleeper(3, 1, dice(1));
  let wide = 0;
  pass(s, 0.4, { place: 'fall' });
  s.yawn();
  pass(s, 4, {}, (p) => (wide = Math.max(wide, p.mouth)));
  assert.ok(wide > 0.5, `하품 ${wide}`);
  assert.ok(s.pose.eyeL < 0.05 && s.pose.eyeR < 0.05);
});

test('느긋하면 눈을 뜨지 않고, 바구니가 차면 한쪽 눈씩 뜬다. 둘 다 크게 뜨는 일은 없다', () => {
  const count = (restless: number): [number, number] => {
    let [one, both] = [0, 0];
    for (let k = 0; k < 10; k++) {
      const s = new Sleeper(k, 1, dice(k * 977 + 1));
      pass(s, 4);
      pass(s, 20, { restless }, (p) => {
        if (Math.max(p.eyeL, p.eyeR) > 0.4) one++;
        if (Math.min(p.eyeL, p.eyeR) > 0.6) both++;
      });
    }
    return [one, both];
  };
  assert.equal(count(0)[0], 0);
  const [one, both] = count(1);
  assert.ok(one > 300, `뜬 장 ${one}`);
  assert.equal(both, 0);
});

test('합쳐지면 웃고, 다시 잠든다', () => {
  const s = new Sleeper(4, 1.3, dice(5));
  pass(s, 3);
  s.smile(FEEL.happyFor);
  pass(s, 0.4);
  assert.ok(s.pose.happy > 0.5);
  pass(s, 6);
  assert.ok(s.pose.eyeL < 0.05);
});

test('느리면 낮추고, 빠르면 그대로, 낮춰도 소용없으면 되돌린다', () => {
  const seen: number[] = [];
  const q = new Quality((ratio) => seen.push(ratio));
  for (let i = 0; i < 600; i++) q.frame(1 / 60);
  assert.equal(q.step, 0);
  // 낮출수록 빨라지는 기기: 견딜 만한 데서 멈춘다
  for (let i = 0; i < 2000; i++) q.frame([1 / 20, 1 / 28, 1 / 38, 1 / 58, 1 / 60][q.step]!);
  assert.equal(q.step, 3);
  assert.ok(seen.every((r, i) => !i || r < seen[i - 1]!));
  // 1초에 30장으로 묶인 전화
  const capped = new Quality(() => {});
  for (let i = 0; i < 2000; i++) capped.frame(1 / 30);
  assert.equal(capped.step, 0);
  // 잠깐 멈춘 것은 세지 않는다
  const paused = new Quality(() => {});
  for (let i = 0; i < 100; i++) paused.frame(0.9);
  assert.equal(paused.step, 0);
});
