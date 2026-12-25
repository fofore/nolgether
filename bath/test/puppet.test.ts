import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANIMALS, FEEL } from '../src/numbers.js';
import { ART, FACES } from '../src/view/animals.ts';
import { fit } from '../src/view/layout.ts';
import { Puppet } from '../src/view/puppet.ts';

const idle = { w: 0, vx: 0, vy: 0, fall: false, toX: 0, toY: -3, afraid: false, deep: 0.5 };
const run = (p: Puppet, sec: number, m = {}) => { for (let t = 0; t < sec; t += 1 / 60) p.update(1 / 60, { ...idle, ...m }); };

test('동물 열 마리의 그림이 모두 있다', () => {
  assert.equal(ART.length, 10);
  ART.forEach((a, i) => assert.ok(a && a.eyes.length === 2, ANIMALS[i]!.name));
  assert.equal(FACES.length, 6);
});

test('표정: 세게 부딪히면 질끈, 합쳐지면 활짝, 거의 차면 겁, 다시 비면 평소', () => {
  const p = new Puppet(() => 0.5);
  assert.equal(p.face(true), 'fall');
  p.hurt();
  assert.equal(p.face(false), 'ouch');
  run(p, FEEL.ouchFor + 0.05);
  assert.ok(['calm', 'blink'].includes(p.face(false)));
  p.hurt();
  p.cheer(1);
  assert.equal(p.face(false), 'happy');
  p.hurt();
  assert.equal(p.face(false), 'happy', '갓 합쳐졌을 때는 부딪혀도 웃는다');
  run(p, 1.5, { afraid: true });
  assert.equal(p.face(false), 'scared');
  run(p, 1.5);
  assert.notEqual(p.face(false), 'scared');
});

test('겁은 위에 있는 동물부터 번진다', () => {
  const time = (deep: number) => {
    const p = new Puppet(() => 0.5);
    let t = 0;
    while (p.face(false) !== 'scared') { p.update(1 / 60, { ...idle, afraid: true, deep }); t++; }
    return t;
  };
  assert.ok(time(0) < time(0.5) && time(0.5) < time(1));
  assert.ok(time(1) < 60);
});

test('떨어지는 쪽을 쳐다보고, 눌린 몸과 돌아간 고개는 제자리로 돌아온다', () => {
  const p = new Puppet(() => 0.5);
  run(p, 1, { toX: 4, toY: 0 });
  assert.ok(p.lx > 0.9 && Math.abs(p.ly) < 0.1);
  p.squash(0, -1, 1);
  p.turn = 2.5;
  let most = 0;
  for (let i = 0; i < 30; i++) { p.update(1 / 60, idle); most = Math.max(most, p.a); }
  assert.ok(most > 0.1 && most <= FEEL.squashMost, `${most}`);
  run(p, 1.5);
  assert.ok(Math.abs(p.a) < 0.005 && Math.abs(p.b) < 0.005 && Math.abs(p.turn) < 0.15);
});

test('욕조는 어느 화면에서나 다 보인다', () => {
  for (const [w, h, wide] of [[320, 472, false], [375, 716, false], [375, 560, false], [812, 375, true], [667, 331, true], [1280, 800, true], [768, 928, false]] as const) {
    const l = fit(w, h, wide);
    assert.ok(l.y - 3 * l.unit >= 0 && l.y + 13.2 * l.unit <= h + 0.5, `${w}x${h}`);
    assert.ok(l.left + l.x - 0.8 * l.unit >= -0.5 && l.left + l.x + 10.8 * l.unit <= w + 0.5, `${w}x${h}`);
  }
});
