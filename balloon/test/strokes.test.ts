// 화면의 손가락: 톡과 밀기 가르기
import test from 'node:test';
import assert from 'node:assert/strict';
import './three-here.mjs';
const { Strokes } = await import('../src/input/strokes.ts');
const { FINGER } = await import('../src/numbers.ts');
const { makeRng } = await import('../src/sim/index.js');

type Say = [string, ...number[]];
function make(open = true) {
  const says: Say[] = [];
  const disc = { x: 200, y: 400, r: 42 };
  const state = { open, disc, says };
  const strokes = new Strokes({
    disc: () => (state.open ? disc : null),
    grab: (x, y) => (says.push(['grab', x, y]), true),
    tap: (side) => says.push(['tap', side]),
    push: (vx, vy, side, top) => says.push(['push', vx, vy, side, top]),
  });
  return { ...state, state, strokes };
}
/** (x, y)에서 (dx, dy) 쪽으로 speed px/초로 len px, 한 장면은 1/fps초 */
function flick(s: InstanceType<typeof Strokes>, x: number, y: number, dx: number, dy: number, speed: number, len: number, fps = 60, id = 1, t0 = 1) {
  s.down(id, t0, x, y);
  let t = t0;
  for (let far = 0; far < len; ) {
    t += 1 / fps;
    far = Math.min(len, far + speed / fps);
    s.move(id, t, x + dx * far, y + dy * far);
    s.tick(t);
  }
  s.up(id, t + 0.004, x + dx * len, y + dy * len);
  return t;
}

test('닿는 바로 그 순간에 풍선이 안다', () => {
  const { strokes, says } = make();
  strokes.down(1, 1, 205, 410);
  assert.deepEqual(says, [['grab', 205, 410]]);
});

test('짧게 누르면 톡. 한 번만, 누른 쪽도 함께', () => {
  const { strokes, says } = make();
  strokes.down(1, 1, 221, 400);
  strokes.move(1, 1.03, 223, 402); // 손떨림
  strokes.up(1, 1.06, 223, 402);
  strokes.tick(1.2);
  assert.deepEqual(says.map((s) => s[0]), ['grab', 'tap']);
  assert.ok(Math.abs(says[1]![1]! - 0.5) < 0.01);
});

test('가만히 누르고 있으면 떼지 않아도 곧 톡, 그 손가락은 다시 치지 않는다', () => {
  const { strokes, says } = make();
  strokes.down(1, 1, 200, 400);
  for (let t = 1; t < 2; t += 1 / 60) strokes.tick(t);
  strokes.up(1, 2, 200, 400);
  assert.deepEqual(says.map((s) => s[0]), ['grab', 'tap']);
});

test('민 쪽과 빠르기를 안다: 화면이 60, 90, 120장이어도, 천천히도 빨리도', () => {
  for (const fps of [60, 90, 120])
    for (const speed of [300, 700, 1200, 2000])
      for (const [dx, dy] of [[0, -1], [0.6, -0.8], [-0.8, -0.6], [1, 0], [0, 1]] as const) {
        const { strokes, says } = make();
        flick(strokes, 200, 410, dx, dy, speed, 90, fps);
        const what = `${fps}장 ${speed}px/s (${dx}, ${dy})`;
        assert.deepEqual(says.map((s) => s[0]), ['grab', 'push'], what);
        const [, vx, vy] = says[1] as [string, number, number];
        const v = Math.hypot(vx, vy);
        assert.ok(Math.abs(v / speed - 1) < 0.12, `${what}: ${v}`);
        assert.ok((vx * dx + vy * dy) / v > 0.999, what);
      }
});

test('누르고 잠깐 멈췄다가 튕겨도 세기가 줄지 않는다', () => {
  const { strokes, says } = make();
  strokes.down(1, 1, 200, 400);
  strokes.move(1, 1.06, 200, 400);
  for (let i = 1; i <= 4; i++) strokes.move(1, 1.06 + i / 60, 200, 400 - i * 25);
  const [, , vy] = says.at(-1) as [string, number, number];
  assert.equal(says.at(-1)![0], 'push');
  assert.ok(vy < -1350, `${vy}`);
});

test('밖에서 쓸고 들어온 빠른 손가락은 한 장면에 지나가도 친다', () => {
  const { strokes, says } = make();
  strokes.down(1, 1, 200, 560);
  strokes.move(1, 1 + 1 / 60, 200, 500);
  strokes.move(1, 1 + 2 / 60, 200, 300);
  assert.deepEqual(says.map((s) => s[0]), ['grab', 'push']);
  assert.ok((says[1] as number[])[2]! < -3000);
});

test('멈춰 있는 손가락으로 풍선이 내려와도 톡', () => {
  const { strokes, says, disc } = make();
  disc.y = 200;
  strokes.down(1, 1, 200, 400);
  for (let t = 1; t < 2.2; t += 1 / 60) {
    disc.y = Math.min(400, disc.y + 4);
    strokes.tick(t);
  }
  assert.deepEqual(says.map((s) => s[0]), ['grab', 'tap']);
});

test('풍선 밖이나 칠 수 없을 때는 아무 일도 없다. 열리면 새로 누른 것부터', () => {
  const { strokes, says, state } = make(false);
  strokes.down(1, 1, 200, 400);
  strokes.up(1, 1.05, 200, 400);
  state.open = true;
  strokes.down(2, 2, 200, 400 + 42 + FINGER.slack + 5);
  strokes.up(2, 2.05, 200, 400 + 42 + FINGER.slack + 5);
  assert.deepEqual(says, []);
});

test('손가락이 끊기면 눌렸던 풍선을 톡 놓아준다', () => {
  const { strokes, says } = make();
  strokes.down(1, 1, 200, 400);
  strokes.cancel(1);
  strokes.tick(3);
  assert.deepEqual(says.map((s) => s[0]), ['grab', 'tap']);
});

// ── 회전: 뜻하지 않은 것은 언제나 곧게, 일부러 친 것은 언제나 ──
/** 누른 자리 (ox, oy)는 가운데에서 반지름의 몇 배, turn은 앞에서 옆으로 돈 각도(라디안), arc는 가면서 더 도는 각도 → [side, top] */
function spin(ox: number, oy: number, turn: number, speed: number, fps: number, arc = 0): [number, number] {
  const { strokes, says, disc } = make();
  let [t, x, y] = [1, disc.x + ox * disc.r, disc.y + oy * disc.r];
  strokes.down(1, t, x, y);
  for (let far = 0; far < 90; ) {
    t += 1 / fps;
    far += speed / fps;
    const a = turn + (arc * far) / 90;
    x += (Math.sin(a) * speed) / fps;
    y -= (Math.cos(a) * speed) / fps;
    strokes.move(1, t, x, y);
    strokes.tick(t);
  }
  strokes.up(1, t + 0.004, x, y);
  const push = says.find((w) => w[0] === 'push');
  assert.ok(push, `밀지 못했다 ${ox} ${oy} ${speed}`);
  return [push[3]!, push[4]!];
}

test('가운데를 엄지로 대충 민 것은 언제나 곧다: 반지름의 절반까지 빗나가도, 비스듬히 휘어 그어도', () => {
  const rng = makeRng(12);
  for (let i = 0; i < 4000; i++) {
    const [a, d] = [rng() * 7, Math.sqrt(rng()) * 0.52];
    const at = [Math.cos(a) * d, Math.sin(a) * d] as const;
    const got = spin(at[0], at[1], (rng() - 0.5) * 1.4, 400 + rng() * 2000, [60, 90, 120][i % 3]!, (rng() - 0.5) * 0.8);
    assert.deepEqual(got.map(Math.abs), [0, 0], `(${at.map((v) => v.toFixed(2))})`);
  }
});

test('풍선의 아래쪽을 눌러 올려 민 것도 곧다 (손가락에 풍선이 가리지 않게 누르는 자리)', () => {
  const rng = makeRng(13);
  for (let i = 0; i < 2000; i++) {
    const got = spin((rng() - 0.5) * 1.04, 0.3 + rng() * 0.75, (rng() - 0.5) * 1.4, 400 + rng() * 2000, [60, 90, 120][i % 3]!, (rng() - 0.5) * 0.6);
    assert.deepEqual(got.map(Math.abs), [0, 0]);
  }
});

test('일부러 옆을 누르고 밀면 언제나 돈다: 오른쪽은 +, 왼쪽은 -, 가장자리일수록 세게', () => {
  const rng = makeRng(14);
  for (let i = 0; i < 3000; i++) {
    const s = i % 2 ? 1 : -1;
    const [side, top] = spin(s * (0.8 + rng() * 0.3), -0.15 + rng() * 0.45, (rng() - 0.5) * 0.44, 500 + rng() * 1900, [60, 90, 120][i % 3]!, (rng() - 0.5) * 0.3);
    assert.ok(side * s > 0.35 && side * s <= 1, `${side}`);
    assert.equal(top, 0);
  }
  const more = [0.5, 0.6, 0.7, 0.8, 0.9].map((o) => spin(o, 0, 0, 1200, 60)[0]);
  for (let i = 1; i < more.length; i++) assert.ok(more[i]! > more[i - 1]!, `${more}`);
  assert.deepEqual([more[0], more[4]], [0, 1]);
});

test('일부러 위쪽을 누르고 밀면 언제나 윗 회전', () => {
  const rng = makeRng(15);
  for (let i = 0; i < 2000; i++) {
    const [side, top] = spin((rng() - 0.5) * 0.6, -0.8 - rng() * 0.3, (rng() - 0.5) * 0.44, 500 + rng() * 1900, [60, 90, 120][i % 3]!);
    assert.ok(top > 0.4, `${top}`);
    assert.equal(Math.abs(side), 0);
  }
});

test('쓸고 지나간 손가락: 가운데를 지나면 곧고, 가장자리를 지나면 그쪽이 맞은 것', () => {
  for (const speed of [900, 1800, 3000])
    for (const off of [-0.95, -0.4, 0, 0.4, 0.95]) {
      const { strokes, says, disc } = make();
      const x = disc.x + off * disc.r;
      strokes.down(1, 1, x, disc.y + 160);
      for (let i = 1; i < 30; i++) strokes.move(1, 1 + i / 60, x, disc.y + 160 - (speed / 60) * i);
      const push = says.find((w) => w[0] === 'push')!;
      assert.deepEqual([Math.sign(push[3]!) + 0, push[4]], [Math.abs(off) > 0.5 ? Math.sign(off) : 0, 0], `${speed} ${off}`);
    }
});
