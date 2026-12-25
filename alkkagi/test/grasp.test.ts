// 두 손으로 테두리를 쥐는 순간과, 바구니를 눕힐 때의 크기 (shared/table). basket.json은 동물 낮잠의 진짜 바구니 (nap/src/xr/grip-shape.ts가 내놓은 값).
import './three-here.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { OneEuro3 } from '../src/input/one-euro.ts';
import { SMOOTH } from '../src/numbers.ts';

const { DEG, Table } = await import('../../shared/table/table.ts');
const { TwoHands } = await import('../../shared/table/two-hands.ts');
const { board } = await import('../../shared/table/shape.ts');

type P = readonly [number, number, number];
type Ways = readonly [P, P];
const near = (a: number, b: number, e: number, what = ''): void => assert.ok(Math.abs(a - b) <= e, `${what} ${a} ≠ ${b}`);
const head = new Vector3(0, 1.15, 0);
const FRAME = 1 / 72;
const { rim, body } = JSON.parse(readFileSync(new URL('basket.json', import.meta.url), 'utf8')) as { rim: number[]; body: number[] };
const basket = { rim: new Float32Array(rim), drop: 0, body: new Float32Array(body) };
const flat = board(0.5, 0.5, 0.055);
/** 밧줄에서 p에 가장 가까운 점 */
const rope = (p: P): P => {
  let best = 0;
  const far = (i: number): number => Math.hypot(rim[i]! - p[0], rim[i + 1]! - p[1], rim[i + 2]! - p[2]);
  for (let i = 3; i < rim.length; i += 3) if (far(i) < far(best)) best = i;
  return [rim[best]!, rim[best + 1]!, rim[best + 2]!];
};
const SIDES = [rope([-0.17, 0.2, 0.06]), rope([0.17, 0.2, 0.06])] as const;

const make = (what: 'board' | 'basket') => {
  const table = new Table(what === 'board' ? flat : basket, 1, what === 'board' ? [0, 45] : [-45, 0]);
  const hands = new TwoHands(table, { notch() {}, clapped() {}, settled() {} });
  hands.place(head, 0, -1, { ahead: 0.56, below: 0.46, lowest: 0.25 });
  return { table, hands };
};
type Made = ReturnType<typeof make>;
const values = ({ table }: Made): number[] => [table.size, table.tilt, table.spin, table.yaw, ...table.bar.toArray()];
/** 놀이의 자리 둘을 방에서 */
const spots = ({ table }: Made, at: Ways): Vector3[] => at.map((p) => table.toRoom(new Vector3(...p)));
/** 장면마다 두 손을 from에서 go(k)만큼. 한 장면에 기울기와 방향이 가장 크게 바뀐 각도(도)를 돌려준다 */
const drag = ({ table, hands }: Made, from: Vector3[], go: (k: number) => Ways, frames = 90): number => {
  let jump = 0;
  for (let i = 1; i <= frames; i++) {
    const was = [table.tilt, table.heading] as const;
    go(i / frames).forEach((d, h) => hands.move(h, from[h]!.x + d[0], from[h]!.y + d[1], from[h]!.z + d[2]));
    hands.tick(FRAME, head);
    jump = Math.max(jump, Math.abs(table.tilt - was[0]), Math.abs(Math.sin(table.heading - was[1])));
  }
  return jump / DEG;
};

test('손가락이 오므라들며 꼬집은 점이 흘러도, 두 손으로 잡는 동안 판도 바구니도 가만히 있는다', () => {
  for (const what of ['board', 'basket'] as const)
    for (const size of [0.6, 1, 2])
      for (const gap of [0, 3, 14]) // 둘째 손이 몇 장면 뒤에 잡는지
        for (const way of [[8, -5, 3], [-8, 5, -4], [2, 9, 6]] as const) {
          const m = make(what);
          m.table.setSize(size);
          m.table.setTilt((what === 'board' ? 20 : -20) * DEG);
          m.table.update();
          const was = values(m);
          const at = spots(m, what === 'board' ? [[-0.25, 0.055, 0], [0.25, 0.055, 0]] : SIDES);
          const filters = [new OneEuro3(SMOOTH.hand), new OneEuro3(SMOOTH.hand)] as const;
          for (let i = 0; i < 60; i++) {
            for (const h of [0, 1] as const) {
              const n = i - h * gap;
              if (n < 0) continue;
              // 1cm쯤, 0.06초에 걸쳐 (흉내 퀘스트에서 잰 것만큼). 두 손은 거울처럼 반대로 흐른다. 손 떨림도 조금
              const k = Math.min(1, n / 4.3) / 1000;
              const shake = Math.sin(i * 1.7 + h * 2) * 0.0004;
              filters[h].push(i * FRAME, at[h]!.x + way[0] * k * (h ? 1 : -1) + shake, at[h]!.y + way[1] * k - shake, at[h]!.z + way[2] * k + shake);
              const { x, y, z } = filters[h];
              if (n) m.hands.move(h, x, y, z);
              else m.hands.grab(h, 'hand', i * FRAME, new Vector3(x, y, z), new Vector3(x, y, z), true);
            }
            m.hands.tick(FRAME, head);
          }
          const now = values(m);
          const name = `${what} ${size} ${gap} ${way.join()}`;
          near(now[0]!, was[0]!, 0.003 * size, `크기 ${name}`);
          near(now[1]! / DEG, was[1]! / DEG, 0.3, `기울기 ${name}`);
          near((now[2]! + now[3]!) / DEG, (was[2]! + was[3]!) / DEG, 0.3, `방향 ${name}`);
          for (const i of [4, 5, 6]) near(now[i]!, was[i]!, 0.002, `자리 ${name}`);
        }
});

test('잡자마자 휙 끌면 바로 따라오고, 천천히 끌면 0.08초 뒤부터. 어느 쪽도 툭 튀지 않는다', () => {
  for (const what of ['board', 'basket'] as const)
    for (const speed of [0.1, 0.8]) {
      const m = make(what);
      const at = spots(m, what === 'board' ? [[-0.25, 0.055, 0], [0.25, 0.055, 0]] : SIDES);
      at.forEach((p, h) => m.hands.grab(h, 'hand', 0, p, p, true));
      const { y } = m.table.bar;
      let [late, most] = [-1, 0];
      for (let i = 1; i <= 40; i++) {
        const was = m.table.bar.y;
        const up = speed * FRAME * i;
        at.forEach((p, h) => m.hands.move(h, p.x, p.y + up, p.z));
        m.hands.tick(FRAME, head);
        if (late < 0 && m.table.bar.y > y) late = i;
        most = Math.max(most, m.table.bar.y - was);
      }
      assert.ok(late <= (speed > 0.5 ? 3 : 7), `${what} ${speed}: ${late}장면 늦음`);
      assert.ok(most < speed * FRAME * 1.01, `${what} ${speed}: 한 장면에 ${most}`);
      assert.ok(speed * FRAME * 40 - (m.table.bar.y - y) < 0.025);
      // 놓을 때도 그대로
      const before = m.table.bar.y;
      m.hands.drop(0, 1, true);
      m.hands.drop(1, 1, true);
      assert.ok(Math.abs(m.table.bar.y - before) < 0.025);
    }
});

test('컨트롤러는 봐주는 시간 없이 바로', () => {
  const m = make('board');
  const at = spots(m, [[-0.25, 0.055, 0], [0.25, 0.055, 0]]);
  at.forEach((p, h) => m.hands.grab(h, 'controller', 0, p, p, true));
  const { y } = m.table.bar;
  at.forEach((p, h) => m.hands.move(h, p.x, p.y + 0.003, p.z));
  near(m.table.bar.y, y + 0.003, 1e-9);
});

test('바구니: 한 손을 들어 눕혀도 크기는 그대로고, 내리면 잡기 전으로 돌아온다. 테두리든 허공이든', () => {
  for (const air of [false, true])
    for (const apart of air ? [0.04, 0.08, 0.3] : [0])
      for (const hand of [0, 1]) {
        const m = make('basket');
        m.table.setSize(1.3);
        m.table.update();
        const c = m.table.toRoom(new Vector3(0, 0.2, 0.1));
        const at = air ? [-1, 1].map((d) => c.clone().add(new Vector3((d * apart) / 2, 0, 0))) : spots(m, SIDES);
        const was = values(m);
        at.forEach((p, h) => m.hands.grab(h, 'controller', 0, p, air ? null : p, true));
        const up = (y: number): Ways => (hand ? [[0, 0, 0], [0, y, 0]] : [[0, y, 0], [0, 0, 0]]);
        const name = `${air} ${apart} ${hand}`;
        let jump = drag(m, at, (k) => up(0.14 * k));
        assert.ok(m.table.tilt / DEG < -20 && m.table.tilt / DEG > -35, `${name}: ${m.table.tilt / DEG}`);
        near(m.table.size, 1.3, 1e-9, name);
        jump = Math.max(jump, drag(m, at, (k) => up(0.14 * (1 - k))));
        drag(m, at, () => up(0), 60);
        assert.ok(jump < 2, `${name}: 한 장면에 ${jump}도`);
        values(m).forEach((v, i) => near(v, was[i]!, 0.004, `${name} [${i}]`));
        // 비스듬히라도 두 손을 벌리면 커진다
        const s = 0.08;
        drag(m, at, (k) => [[-s * k, -s * k, 0], [s * k, s * k, 0]]);
        assert.ok(m.table.size > 1.5, `${name}: ${m.table.size}`);
      }
});

test('바구니: 앞의 낮은 밧줄을 가까이 나란히 잡아도 튀지 않는다', () => {
  for (const apart of [0.05, 0.07, 0.09, 0.12])
    for (const hand of [0, 1]) {
      const m = make('basket');
      const at = spots(m, [rope([-apart / 2, 0.05, 0.075]), rope([apart / 2, 0.05, 0.075])]);
      at.forEach((p, h) => m.hands.grab(h, 'controller', 0, p, p, true));
      // 한 손을 들며 손이 조금씩 떨린다. 5cm 사이에서 3mm씩 떨면 방향은 그것만으로 몇 도씩 흔들린다
      let n = 0;
      const shake = (h: number): number => Math.sin(++n * 0.9 + h) * 0.003;
      const jump = drag(m, at, (k) => [0, 1].map((h): P => [shake(h), shake(h) + (h === hand ? 0.12 * k : 0), shake(h)]) as unknown as Ways);
      assert.ok(jump < 0.4 / apart, `${apart} ${hand}: 한 장면에 ${jump}도`);
      assert.ok(m.table.tilt / DEG < -15, `${m.table.tilt / DEG}`);
    }
});
