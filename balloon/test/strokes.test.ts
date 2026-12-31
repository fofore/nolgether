// 화면의 손가락: 톡과 밀기 가르기
import test from 'node:test';
import assert from 'node:assert/strict';
import './three-here.mjs';
const { Strokes } = await import('../src/input/strokes.ts');
const { FINGER } = await import('../src/numbers.ts');

type Say = [string, ...number[]];
function make(open = true) {
  const says: Say[] = [];
  const disc = { x: 200, y: 400, r: 42 };
  const state = { open, disc, says };
  const strokes = new Strokes({
    disc: () => (state.open ? disc : null),
    grab: (x, y) => (says.push(['grab', x, y]), true),
    tap: (side) => says.push(['tap', side]),
    push: (vx, vy) => says.push(['push', vx, vy]),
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
