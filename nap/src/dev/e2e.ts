// 흉내 퀘스트로 처음부터 끝까지: 켜기, 두 손으로 집어 놓기, 떨리는 손, 멀리서 집기, 취소, 메뉴, 크기와 기울기마다, 단추, 두 손으로 바구니 잡기, 컨트롤러, 한 판 끝까지, 다시 하기, 나갔다가 다시 들어오기.
import { Vector3 } from 'three';
import { DEG } from '../../../shared/table/index.ts';
import { ANIMALS, BASKET } from '../numbers.js';
import { CELL } from '../xr/feel.ts';
import { FOOT, HOME } from '../xr/reach.ts';
import type { SignId } from '../xr/signs.ts';
import { NEARLY, type Bench, type Emu, type Side, type Spot } from './emu.ts';

type V = [number, number, number];
const plus = (a: Spot, b: Spot, k = 1): V => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];

export async function emuTest(emu: Emu, bench: Bench, button: HTMLButtonElement): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  let bad = 0;
  const ok = (name: string, pass: boolean, note: unknown = ''): void => {
    if (!pass) bad++;
    out[name] = `${pass ? '통과' : '실패'} ${typeof note === 'string' ? note : JSON.stringify(note)}`.trim();
  };
  const { error } = console;
  const errors: string[] = [];
  console.error = (...a: unknown[]) => {
    errors.push(a.map(String).join(' ').slice(0, 300));
    error(...a);
  };
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const until = async (yes: () => boolean): Promise<void> => {
    for (let i = 0; i < 100 && !yes(); i++) await wait(50);
  };
  const { stage } = bench;
  const { xr } = stage.renderer;
  let pads = false;
  const aside = (): void => {
    for (const [side, x] of [['left', -0.5], ['right', 0.5]] as const) {
      if (pads) {
        emu.press(side, 'trigger', false);
        emu.pad(side, [x, 0.7, 0.25], [x, 0.7, 5]);
      } else {
        emu.pinch(side, 0);
        emu.hand(side, [x, 0.7, 0.25], [x, 0.7, 5]);
      }
    }
    emu.run(0.05);
  };
  const enter = async (): Promise<void> => {
    button.click();
    await until(() => xr.isPresenting && bench.mixed!.on);
    await wait(200);
    aside();
    emu.run(0.5);
  };
  try {
    // ── 켜기 ──
    await enter();
    const m = bench.mixed!;
    const { table } = m.grip;
    const plain = (): void => {
      m.grip.restore(null);
      m.recentre();
      emu.run(0.4);
    };
    plain();
    const eye = emu.device.position;
    ok('혼합현실 켜기', m.on && xr.isPresenting);

    // ── 도구 ──
    const room = (x: number, y: number, z: number): V => table.toRoom(new Vector3((x - BASKET.w / 2) * CELL, (y - FOOT) * CELL, z * CELL)).toArray();
    const over = (x: number): V => room(x, HOME.y, HOME.z);
    ok('바구니가 앞에, 동물이 눈보다 조금 아래에', Math.abs(eye.z - table.centre.z - 0.56) < 0.03 && over(5)[1] < eye.y + 0.05 && over(5)[1] > eye.y - 0.2, { 앞: +(eye.z - table.centre.z).toFixed(2), 책상: +table.centre.y.toFixed(2), 동물: +over(5)[1].toFixed(2), 눈: eye.y });
    const grab = (side: Side, on: boolean): void => {
      if (pads) {
        emu.press(side, 'trigger', on);
        emu.run(0.05);
      } else emu.run(0.1, (k) => emu.pinch(side, on ? NEARLY + (1 - NEARLY) * k : 1 - k * 0.6));
    };
    const put = (side: Side, at: Spot, to?: Spot): void => {
      if (pads) emu.pad(side, at, to ?? plus(at, [0, -0.3, -1]));
      else emu.hand(side, at, to);
    };
    /** 손끝이 닿기 직전까지 오므린다. 흉내 손은 오므리면 손끝이 몇 cm 밀리므로, 손끝이 at에 오게 맞추고 맞춘 자리를 돌려준다 */
    const near = (side: Side, at?: Spot): V => {
      if (!pads) emu.pinch(side, NEARLY);
      emu.run(0.08);
      if (!at || pads) return [...(at ?? [0, 0, 0])] as unknown as V;
      const s = m.input.pinchers[side === 'left' ? 0 : 1].sample;
      const to = plus(at, plus(at, [s.px, s.py, s.pz], -1));
      put(side, to);
      emu.run(0.08);
      return to;
    };
    /** 다음 동물이 준비될 때까지 */
    const ready = (): void => {
      for (let i = 0; i < 100 && bench.game.wait > 0; i++) emu.run(0.03);
    };
    /** 마지막으로 놓은 동물의 가로 자리 */
    let landed = NaN;
    const fresh = (seed = 7): void => {
      aside();
      bench.start(seed);
      emu.run(0.1);
      const g = bench.game;
      const real = g.drop.bind(g);
      g.drop = (x) => {
        const p = real(x);
        if (p) landed = p.x;
        return p;
      };
    };
    /** 집어서 x칸까지 옮겨 놓는다 */
    const carry = (side: Side, x: number, sec = 0.4, shake = 0): void => {
      ready();
      landed = NaN;
      const from = bench.aim;
      put(side, over(from));
      near(side);
      grab(side, true);
      emu.run(sec, (k) => put(side, plus(over(from + (x - from) * k), [Math.sin(k * 97) * shake, Math.cos(k * 71) * shake, 0])));
      emu.run(0.3);
      // 사람처럼 동물을 보며 맞춘다
      const to = x + (x - bench.aim);
      emu.run(0.5, (k) => put(side, plus(over(to), [Math.sin(k * 80) * shake, Math.cos(k * 61) * shake, 0])));
      grab(side, false);
      aside();
    };
    const lap: V = [0.15, 0.85, 0.02];
    /** 멀리서 가리켜 집고 x칸을 가리켜 놓는다 */
    const point = (side: Side, x: number, from: V = lap): boolean => {
      ready();
      landed = NaN;
      const was = bench.aim;
      // 낮은 데를 가리킨다: 누운 바구니의 위쪽은 뒤의 밧줄이 비쳐 보여 밧줄을 가리킨 것이 된다
      put(side, from, room(was, 4, HOME.z));
      near(side);
      grab(side, true);
      const far = m.held?.carry.far === true;
      emu.run(0.6, (k) => put(side, from, room(was + (x - was) * k, 4, HOME.z)));
      emu.run(0.3);
      const to = x + (x - bench.aim);
      emu.run(0.5, () => put(side, from, room(to, 4, HOME.z)));
      grab(side, false);
      aside();
      return far;
    };
    const close = (x: number, by: number): boolean => Math.abs(landed - x) < by;
    const spot = (): object => ({ 놓인칸: +landed.toFixed(2) });

    // ── 두 손 ──
    fresh();
    carry('right', 7.5);
    ok('오른손으로 집어 놓기 (7.5)', close(7.5, 0.15), spot());
    emu.run(0.8);
    carry('left', 2.2);
    ok('왼손으로 집어 놓기 (2.2)', close(2.2, 0.15), spot());
    emu.run(0.8);
    carry('right', 6.4, 0.7, 0.003);
    ok('3mm씩 떨리는 손으로도 바란 칸에 (6.4)', close(6.4, 0.2), spot());

    // 동물이 아니라 놓을 자리 위의 허공을 꼬집으면 동물이 손으로 온다
    ready();
    landed = NaN;
    put('right', over(3));
    near('right');
    grab('right', true);
    emu.run(0.6);
    grab('right', false);
    aside();
    ok('놓을 자리 위를 바로 꼬집기 (3)', close(3, 0.25), spot());

    // ── 멀리서 ──
    emu.run(0.6);
    const far = point('right', 8);
    ok('멀리서 가리켜 집고 놓기 (8)', far && close(8, 0.45), spot());
    emu.run(0.6);

    // ── 끊김 ──
    const drops = (): number => bench.game.drops;
    ready();
    let d0 = drops();
    const cancels = m.counts.cancel;
    put('right', over(bench.aim));
    near('right');
    grab('right', true);
    emu.run(0.2);
    const had = m.held !== null;
    emu.device.hands.right!.connected = false;
    emu.run(0.6);
    ok('집은 손이 사라지면 떨어뜨리지 않고 구름 위로', had && m.held === null && drops() === d0 && m.counts.cancel === cancels + 1);
    emu.device.hands.right!.connected = true;
    aside();
    put('right', over(bench.aim));
    near('right');
    grab('right', true);
    emu.run(0.1);
    const { tick } = bench.game;
    emu.device.updateVisibilityState('visible-blurred');
    emu.run(0.3);
    const stopped = m.held === null && m.paused && bench.game.tick <= tick + 24;
    const then = bench.game.tick;
    emu.device.updateVisibilityState('hidden');
    emu.run(0.3);
    const still = bench.game.tick === then;
    emu.device.updateVisibilityState('visible');
    emu.run(0.1);
    grab('right', false);
    aside();
    ok('메타 메뉴나 벗은 안경에는 멈췄다가 이어짐', stopped && still && !m.paused && drops() === d0 && bench.game.tick > then, { stopped, still, 놓음: drops() - d0, tick, then });

    // ── 크기, 기울기, 방향 ──
    const pose = (size: number, tilt: number, yaw: number): void => {
      m.recentre();
      emu.run(0.4);
      m.grip.restore({ size, tilt, turn: yaw });
      // 커지면 사람이 물러나 앉은 만큼 멀리
      if (size > 1) {
        table.bar.z -= (size - 1) * 0.2;
        table.bar.y -= (size - 1) * 0.4;
      }
      table.update();
      emu.run(0.2);
    };
    const poke = (id: SignId, side: Side = 'right', away = false): void => {
      const to = m.signs.group.localToWorld(m.signs.centre(id, new Vector3())).toArray();
      const face = new Vector3(0, 0, 1).applyQuaternion(m.signs.group.quaternion);
      put(side, away || pads ? plus(plus(to, face.toArray(), 0.25), [0, 0.12, 0]) : to, away || pads ? to : undefined);
      near(side, away ? undefined : to);
      grab(side, true);
      grab(side, false);
      aside();
    };
    for (const [size, tilt, yaw] of [[0.5, 0, 0], [0.5, -45, 20], [1, -15, 0], [1, -25, -30], [1, -45, 0], [1.6, 0, 40], [2.5, 0, 0], [2.5, -45, 0]] as const) {
      fresh();
      pose(size, tilt, yaw);
      const name = `${size * 100}%, 뒤로 ${-tilt}도, 돌리기 ${yaw}도`;
      carry('right', 7.2);
      const [hand, a] = [close(7.2, 0.25), landed];
      const ray = point('left', 2.5, [-0.1, 0.9, 0.05]) && close(2.5, 0.3);
      const b = landed;
      d0 = drops();
      poke('again');
      const once = drops() === d0;
      poke('again', 'left', true);
      ok(name, hand && ray && once && drops() === 0, { 손: +a.toFixed(2), 멀리서: +b.toFixed(2), 단추: once && drops() === 0 });
    }
    plain();
    ok('정면을 다시 맞추면 앞에 똑바로', Math.abs(table.centre.x) < 0.02 && Math.abs(table.turn.x) + Math.abs(table.turn.y) < 0.03);

    // 크기마다 여러 마리를 이어서: 돌리고 기울인 채로
    for (const [size, tilt, yaw] of [[0.5, -30, -40], [1, -40, 35], [2.5, -20, -25]] as const) {
      fresh(3);
      pose(size, tilt, yaw);
      let worst = 0;
      const n = 14;
      for (let i = 0; i < n; i++) {
        const x = 3 + ((i * 2.3) % 4);
        carry(i % 2 ? 'left' : 'right', x, 0.15);
        worst = Math.max(worst, Number.isNaN(landed) ? 9 : Math.abs(landed - x));
      }
      ok(`${size * 100}%, 뒤로 ${-tilt}도, 돌리기 ${yaw}도로 ${n}마리 이어서`, worst < 0.3 && drops() === n && table.size === size, { 가장어긋남: +worst.toFixed(2), 놓은수: drops() });
    }
    plain();

    // ── 두 손으로 밧줄 잡기 ──
    const f = (v: number): number => +v.toFixed(3);
    const pose3 = (): object => ({ 크기: f(table.size), 기울기: f(table.tilt / DEG), 방향: f(table.heading / DEG), 자리: table.centre.toArray().map(f) });
    /** 앞에 서 있는 밧줄의 한 곳. k = -1 왼쪽, 1 오른쪽, up = 바닥에서 (100%일 때의 미터) */
    const rope = (k: number, up = 0.24): V => table.toRoom(new Vector3(k * (BASKET.w / 2 + 0.33) * CELL, up, 1.9 * CELL)).toArray();
    const both = (move: (from: Vector3, k: number, side: number) => Vector3, sec = 0.6, up = 0.24): { l: number; r: number } => {
      const from = [rope(-1, up), rope(1, up)] as const;
      put('left', from[0]);
      put('right', from[1]);
      const base = [near('left', from[0]), near('right', from[1])].map((v) => new Vector3(...v));
      grab('left', true);
      grab('right', true);
      emu.run(sec, (k) => {
        put('left', move(base[0]!.clone(), k, -1).toArray());
        put('right', move(base[1]!.clone(), k, 1).toArray());
      });
      emu.run(0.35);
      // 잡은 밧줄이 손에 붙어 있는지
      const off = [0, 1].map((i) => {
        const s = m.input.pinchers[i as 0 | 1].sample;
        return m.grip.hands.has(i) ? m.grip.hands.spot(i, new Vector3()).distanceTo(new Vector3(s.px, s.py, s.pz)) : 9;
      });
      grab('left', false);
      grab('right', false);
      aside();
      emu.run(0.3);
      return { l: f(off[0]!), r: f(off[1]!) };
    };
    /** 바닥의 뒤 끝: 누울 때 축이 되어 책상에 그대로 있다 */
    const heel = (): Vector3 => table.toRoom(new Vector3(0, 0, -0.103));
    /**
     * 두 손을 방의 두 자리에 두고(쥐고) 움직인다. 한 장면마다 가장 크게 바뀐 각도와 크기, 돌아간 폭을 잰다.
     * air = 허공에서 옆 단추로, shake = 손떨림 (미터)
     */
    const steer = (at: readonly [V, V], move: (from: Vector3, k: number, side: number) => Vector3, o: { sec?: number; air?: boolean; shake?: number } = {}): { 툭: number; 돌아감: number; 떨림: number; 어긋남: number; 글: string } => {
      const { sec = 0.8, air = false } = o;
      // 컨트롤러는 손보다 훨씬 덜 떨리고, 그만큼 덜 걸러서 읽는다
      const shake = (o.shake ?? 0) * (pads ? 0.25 : 1);
      const hold = (on: boolean): void => {
        if (!air) (['left', 'right'] as const).forEach((s) => grab(s, on));
        else {
          for (const s of ['left', 'right'] as const) emu.press(s, 'squeeze', on);
          emu.run(0.1);
        }
      };
      put('left', at[0]);
      put('right', at[1]);
      const base = (['left', 'right'] as const).map((s, i) => new Vector3(...near(s, air ? undefined : at[i as 0 | 1])));
      if (air) base.forEach((b, i) => b.fromArray(at[i as 0 | 1]));
      hold(true);
      const h0 = table.heading;
      let [툭, 돌아감, 떨림] = [0, 0, 0];
      let [t0, y0, s0] = [table.tilt, table.heading, table.size];
      let n = 0;
      const step = (k: number, still: boolean): void => {
        n++;
        const j = (i: number, f1: number): number => Math.sin(n * f1 + i * 2) * shake;
        (['left', 'right'] as const).forEach((s, i) => put(s, move(base[i]!.clone(), k, i ? 1 : -1).add(new Vector3(j(i, 1.9), j(i, 2.7), j(i, 2.3))).toArray()));
        const d = Math.max(Math.abs(table.tilt - t0), Math.abs(table.heading - y0)) / DEG;
        const g = Math.abs(table.size - s0) * 100;
        if (still) 떨림 = Math.max(떨림, d, g);
        else 툭 = Math.max(툭, d);
        돌아감 = Math.max(돌아감, Math.abs(table.heading - h0) / DEG);
        [t0, y0, s0] = [table.tilt, table.heading, table.size];
      };
      emu.run(sec, (k) => step(k, false));
      emu.run(0.3, () => step(1, false));
      const 글 = m.grip.view.words.join('');
      emu.run(0.4, () => step(1, true));
      const off = [0, 1].map((i) => {
        const s = m.input.pinchers[i as 0 | 1].sample;
        return air || !m.grip.hands.has(i) ? 0 : m.grip.hands.spot(i, new Vector3()).distanceTo(new Vector3(s.px, s.py, s.pz));
      });
      hold(false);
      aside();
      emu.run(0.3);
      return { 툭: f(툭), 돌아감: f(돌아감), 떨림: f(떨림), 어긋남: f(Math.max(...off)), 글 };
    };
    const ropes = (up = 0.24): [V, V] => [rope(-1, up), rope(1, up)];
    const mid = (): Vector3 => new Vector3(...rope(-1)).add(new Vector3(...rope(1))).multiplyScalar(0.5);
    const gestures = (who: string): void => {
      fresh();
      plain();
      const c0 = table.centre.clone();
      // 한 손만
      put('right', rope(1));
      const from = near('right', rope(1));
      const lit = m.grip.view.lights[1]! > 0.3;
      grab('right', true);
      emu.run(0.5, (k) => put('right', plus(from, [0.15 * k, 0.1 * k, 0])));
      const word = m.grip.view.words.join('');
      grab('right', false);
      aside();
      ok(`${who}: 한 손으로는 안 움직이고, 두 손으로 잡으라고 알려 준다`, lit && c0.distanceTo(table.centre) < 1e-6 && table.size === 1 && drops() === 0 && word.length > 0, { lit, word, ...pose3() });
      // 옮기기
      let o = both((v, k) => v.add(new Vector3(0.12 * k, 0.06 * k, -0.08 * k)));
      const d = table.centre.clone().sub(c0);
      ok(`${who}: 두 손으로 옮기기`, d.distanceTo(new Vector3(0.12, 0.06, -0.08)) < 0.04 && Math.abs(table.size - 1) < 0.02 && o.l < 0.03 && o.r < 0.03, { 옮김: d.toArray().map(f), ...o, ...pose3() });
      // 벌리기, 모으기
      plain();
      o = both((v, k, side) => v.add(new Vector3(side * 0.13 * k, 0, 0)));
      const big = table.size;
      ok(`${who}: 벌리면 커진다`, big > 1.5 && big < 2.1 && table.tilt === 0 && o.l < 0.04 && o.r < 0.04, { ...o, ...pose3() });
      carry('right', 7.2);
      ok(`${who}: 키운 채로 집어 놓기 (7.2)`, close(7.2, 0.4), spot());
      plain();
      o = both((v, k, side) => v.add(new Vector3(side * -0.06 * k, 0, 0)));
      ok(`${who}: 모으면 작아진다`, table.size < 0.75 && table.size >= 0.5 && o.l < 0.04 && o.r < 0.04, { ...o, ...pose3() });
      // 돌리기
      plain();
      const h0 = table.heading;
      const c = mid();
      o = both((v, k) => v.sub(c).applyAxisAngle(new Vector3(0, 1, 0), 40 * DEG * k).add(c));
      const by = (table.heading - h0) / DEG;
      ok(`${who}: 두 손으로 돌리기 (40도)`, Math.abs(by - 40) < 9 && Math.abs(table.size - 1) < 0.06 && o.l < 0.04 && o.r < 0.04, { 돈: f(by), ...o, ...pose3() });
      // 기울이기
      plain();
      for (const hand of [-1, 1]) {
        plain();
        const h = heel();
        const r = steer(ropes(), (v, k, side) => (side === hand ? v.add(new Vector3(0, 0.14 * k, 0)) : v), { shake: 0.002 });
        const lean = table.tilt / DEG;
        ok(`${who}: ${hand < 0 ? '왼손' : '오른손'}을 들면 뒤로 눕는다`, lean < -12 && lean >= -45 && r.돌아감 < 4 && r.툭 < 3 && r.떨림 < 1 && /기울기 \d+도/.test(r.글) && !r.글.includes('-'), { ...r, 축이간거리: f(heel().distanceTo(h)), ...pose3() });
        const back = steer(ropes(), (v, k, side) => (side === hand ? v.add(new Vector3(0, -0.16 * k, 0)) : v), { shake: 0.002 });
        ok(`${who}: 내리면 다시 선다`, table.tilt === 0 && back.돌아감 < 4 && back.툭 < 3, { ...back, ...pose3() });
      }
      // 두 손이 앞뒤로 벌어졌을 때: 앞에 선 밧줄과 뒤쪽 위의 밧줄. 잡은 곳이 손을 따라온다
      plain();
      const behind = table.toRoom(new Vector3(0.12, 0.422, -0.094)).toArray();
      const deep = steer([rope(-1, 0.2), behind], (v, k, side) => (side > 0 ? v.add(new Vector3(0, -0.05 * k, -0.09 * k)) : v.add(new Vector3(0, 0.05 * k, 0))), { shake: 0.001 });
      ok(`${who}: 앞뒤로 벌려 잡아도 밧줄이 손을 따라온다`, table.tilt / DEG < -5 && deep.툭 < 4 && deep.떨림 < 1.5 && deep.어긋남 < 0.04, { ...deep, ...pose3() });
      // 두 손이 가까울 때: 같은 옆의 위와 아래, 앞의 낮은 밧줄에 나란히
      plain();
      const stacked = steer([rope(1, 0.18), rope(1, 0.3)], (v, k, side) => (side > 0 ? v.add(new Vector3(0, 0, -0.06 * k)) : v), { shake: 0.002 });
      ok(`${who}: 한쪽 옆을 위아래로 포개어 잡아도 휙 돌지 않는다`, stacked.돌아감 < 6 && stacked.툭 < 4 && stacked.떨림 < 2, { ...stacked, ...pose3() });
      plain();
      const low = (x: number): V => table.toRoom(new Vector3(x, 0.047, 0.0725)).toArray();
      const close2 = steer([low(-0.05), low(0.05)], (v, k, side) => (side > 0 ? v.add(new Vector3(0, 0.05 * k, 0)) : v), { shake: 0.002 });
      ok(`${who}: 앞의 낮은 밧줄을 가까이 나란히 잡아도 얌전하다`, close2.돌아감 < 12 && close2.툭 < 4 && close2.떨림 < 2, { ...close2, ...pose3() });
      plain();
      steer(ropes(), (v, k, side) => (side > 0 ? v.add(new Vector3(0, 0.13 * k, 0)) : v));
      carry('left', 3.1);
      ok(`${who}: 누운 채로 집어 놓기 (3.1)`, close(3.1, 0.4), spot());
      // 함께 톡톡
      const tap = (): void => {
        for (const on of [true, false]) {
          if (pads) for (const s of ['left', 'right'] as const) emu.press(s, 'trigger', on);
          else emu.run(0.06, (k) => (['left', 'right'] as const).forEach((s) => emu.pinch(s, on ? NEARLY + (1 - NEARLY) * k : 1 - 0.6 * k)));
          emu.run(0.06);
        }
      };
      for (const [s, k] of [['left', -1], ['right', 1]] as const) {
        put(s, rope(k));
        near(s, rope(k));
      }
      tap();
      tap();
      aside();
      emu.run(1);
      ok(`${who}: 두 손으로 톡톡 하면 처음으로`, table.size === 1 && table.tilt === 0 && table.spin === 0, pose3());
      // 멀리서 가리켜 두 손으로
      plain();
      const c2 = table.centre.clone();
      const lapL: V = [-0.2, 0.85, 0.05];
      const lapR: V = [0.2, 0.85, 0.05];
      const [tl, tr] = [rope(-1, 0.2), rope(1, 0.2)];
      put('left', lapL, tl);
      put('right', lapR, tr);
      near('left');
      near('right');
      const aimed = m.pointing(0) + m.pointing(1);
      grab('left', true);
      grab('right', true);
      emu.run(0.5, (k) => {
        put('left', plus(lapL, [0, 0.08 * k, 0]), plus(tl, [0, 0.08 * k, 0]));
        put('right', plus(lapR, [0, 0.08 * k, 0]), plus(tr, [0, 0.08 * k, 0]));
      });
      emu.run(0.3);
      grab('left', false);
      grab('right', false);
      aside();
      const lifted = table.centre.clone().sub(c2);
      ok(`${who}: 멀리서 밧줄을 가리켜 두 손으로 옮기기`, aimed === 'rimrim' && lifted.distanceTo(new Vector3(0, 0.08, 0)) < 0.04 && Math.abs(table.size - 1) < 0.12, { aimed, 옮김: lifted.toArray().map(f), ...pose3() });
      // 동물이 먼저
      plain();
      ready();
      put('right', over(bench.aim));
      near('right');
      grab('right', true);
      const own = m.held?.hand === 1;
      put('left', rope(-1));
      near('left', rope(-1));
      grab('left', true);
      const { version } = table;
      emu.run(0.3, (k) => put('left', plus(rope(-1), [-0.1 * k, 0, 0])));
      ok(`${who}: 동물을 든 동안에는 바구니가 안 움직인다`, own && m.held?.hand === 1 && !m.grip.busy(0) && table.version === version && m.pointing(0) !== 'rim');
      grab('left', false);
      grab('right', false);
      aside();
      emu.run(0.5);
    };
    // 밧줄은 어느 높이에서든 잡힌다: 점수판의 단추나 동물이 가로채지 않는다
    const lost: string[] = [];
    for (const [size, tilt, yaw] of [[0.5, 0, 0], [1, 0, 0], [1, -30, 30], [1, -45, 0], [2.5, 0, 0], [2.5, 0, -40]] as const) {
      fresh();
      pose(size, tilt, yaw);
      for (const k of [-1, 1]) for (const up of [0.1, 0.17, 0.24, 0.31, 0.38]) {
        const side = k < 0 ? 'left' : 'right';
        const at = rope(k, up);
        if (at[1] < 0.2) continue; // 바닥 가까이는 앉아서 손이 안 닿는다
        put(side, at);
        near(side, at);
        const hit = m.pointing(k < 0 ? 0 : 1);
        if (hit !== 'rim') lost.push(`${size * 100}% ${tilt} ${yaw} ${side} ${up}: ${hit}`);
        aside();
      }
    }
    ok('밧줄은 양쪽 어느 높이에서든 잡힌다', !lost.length, lost);
    gestures('손');
    // 적어 둔 크기와 각도
    both((v, k, side) => v.add(new Vector3(side * 0.05 * k, 0, 0)));
    const size0 = table.size;
    m.grip.restore(JSON.parse(localStorage.getItem('nap-basket')!));
    ok('맞춰 둔 크기를 이 기기에 적어 둔다', size0 > 1.1 && Math.abs(table.size - size0) < 0.002, { size0, 지금: table.size });
    plain();

    // ── 컨트롤러 ──
    pads = true;
    emu.device.primaryInputMode = 'controller';
    aside();
    emu.run(0.3);
    fresh();
    // 컨트롤러 끝에서 조금 앞이 집는 자리
    carry('right', 7.2);
    ok('컨트롤러로 집어 놓기 (7.2)', close(7.2, 0.4), spot());
    emu.run(0.6);
    const beamed = point('left', 2.2, [-0.1, 0.8, 0.1]);
    ok('컨트롤러로 멀리서 집어 놓기 (2.2)', beamed && close(2.2, 0.5), spot());
    d0 = drops();
    poke('again');
    poke('again');
    ok('컨트롤러로 다시 하기', d0 > 0 && drops() === 0);
    gestures('컨트롤러');
    // 허공에서 옆 단추로
    fresh();
    plain();
    const c1 = table.centre.clone();
    const air = [[-0.2, 0.8, -0.1], [0.2, 0.8, -0.1]] as const;
    put('left', air[0]);
    put('right', air[1]);
    emu.run(0.1);
    for (const s of ['left', 'right'] as const) emu.press(s, 'squeeze', true);
    emu.run(0.1);
    emu.run(0.5, (k) => {
      put('left', plus(air[0], [0, 0.05 * k, -0.1 * k]));
      put('right', plus(air[1], [0, 0.05 * k, -0.1 * k]));
    });
    emu.run(0.2);
    for (const s of ['left', 'right'] as const) emu.press(s, 'squeeze', false);
    emu.run(0.1);
    aside();
    const moved = table.centre.clone().sub(c1);
    ok('컨트롤러 옆 단추로 허공을 쥐고 옮기기', moved.distanceTo(new Vector3(0, 0.05, -0.1)) < 0.03, { 옮김: moved.toArray().map(f) });
    // 허공을 쥐고 눕히기: 나란히, 가까이, 앞뒤로
    for (const [name, at] of [
      ['나란히', [[-0.2, 0.8, -0.1], [0.2, 0.8, -0.1]]],
      ['가까이', [[-0.04, 0.8, -0.1], [0.04, 0.8, -0.1]]],
      ['앞뒤로', [[-0.1, 0.8, -0.02], [0.1, 0.8, -0.24]]],
    ] as [string, [V, V]][]) {
      plain();
      const h = heel();
      // 앞뒤로 벌어졌으면 앞의 손(왼손)을 든다
      const who2 = name === '앞뒤로' ? -1 : 1;
      const r = steer(at, (v, k, side) => (side === who2 ? v.add(new Vector3(0, 0.12 * k, 0)) : v), { air: true, shake: 0.002 });
      const lean = table.tilt / DEG;
      ok(`옆 단추로 허공을 쥐고 눕히기 (${name})`, lean < -10 && lean >= -45 && r.돌아감 < 8 && r.툭 < 4 && r.떨림 < 2, { ...r, 축이간거리: f(heel().distanceTo(h)), ...pose3() });
      const b = steer(at, (v, k, side) => (side === who2 ? v.add(new Vector3(0, -0.16 * k, 0)) : v), { air: true, shake: 0.002 });
      ok(`허공에서 내리면 다시 선다 (${name})`, table.tilt / DEG > -3 && b.툭 < 4, { ...b, ...pose3() });
    }
    plain();
    emu.stick('right', 0, -1);
    emu.run(0.5);
    emu.stick('right', 0, 0);
    emu.stick('left', 0, -1);
    emu.run(0.5);
    emu.stick('left', 0, 0);
    emu.run(0.1);
    const [grown, leaned] = [table.size, table.tilt / DEG];
    emu.stick('right', 1, 0);
    emu.run(0.4);
    emu.stick('right', 0, 0);
    emu.run(0.1);
    ok('스틱: 오른쪽 위아래 크기, 왼쪽을 위로 밀면 눕고, 옆으로 돌리기', grown > 1.2 && leaned < -8 && Math.abs(table.spin / DEG) > 15, pose3());
    plain();
    pads = false;
    emu.device.primaryInputMode = 'hand';
    aside();
    emu.run(0.3);

    // ── 한 판 끝까지 ──
    fresh(11);
    let turns = 0;
    const most = { 세모: 0, 그리기: 0, 마리: 0 };
    while (!bench.game.over && turns < 260) {
      const g = bench.game;
      const same = g.pieces.filter((p) => p.kind === g.held);
      const x = turns % 3 === 0 || !same.length ? 1 + ((turns * 3.7) % 8) : same.sort((a, b) => b.y - a.y)[0]!.x;
      carry(turns % 2 ? 'left' : 'right', x, 0.12);
      const { triangles, calls } = stage.renderer.info.render; // 두 눈을 더한 수
      if (triangles / 2 > most.세모) Object.assign(most, { 세모: triangles / 2, 그리기: calls / 2, 마리: g.pieces.length });
      if (++turns % 10 === 0) await wait(0);
    }
    const g = bench.game;
    ok('한 판 끝까지', g.over, { 놓은수: turns, 점수: g.score, 가장큰: ANIMALS[g.biggest]!.name, '한 눈에 가장 많이': most });
    emu.run(6);
    ok('다 깨면 결과가 나옴', !document.getElementById('result')!.hidden);
    poke('again');
    ok('결과에서 다시 하기는 한 번에', !bench.game.over && drops() === 0);

    // ── 나갔다가 다시 ──
    fresh(5);
    for (const x of [2, 5, 8]) carry('right', x, 0.15);
    emu.run(1);
    const keep = { game: bench.game, drops: drops() };
    poke('quit');
    const stay = m.on;
    emu.run(3);
    ready();
    put('right', over(bench.aim));
    near('right');
    grab('right', true);
    const holding = m.held !== null;
    m.leave();
    await until(() => !m.on);
    await wait(100);
    const back = !xr.isPresenting && stage.root.scale.x === 1 && stage.root.position.x === 0 && bench.game === keep.game && drops() === keep.drops;
    ok('나가기는 한 번 더 눌러야, 들고 있다가 나가도 하던 판이 화면에 그대로', stay && holding && back, { 놓은수: drops() });
    await enter();
    carry('right', 6, 0.2);
    ok('다시 들어와 이어 하기', m.on && bench.game === keep.game && drops() === keep.drops + 1);
    poke('quit');
    poke('quit');
    await until(() => !m.on);
    ok('나가기 단추로 나오기', !m.on);
  } catch (e) {
    ok('멈춤', false, e instanceof Error ? (e.stack ?? e.message).slice(0, 700) : String(e));
  } finally {
    console.error = error;
  }
  ok('도는 동안 오류가 없다', errors.length === 0, errors.join(' // '));
  out['결과'] = bad ? `실패 ${bad}가지` : '모두 통과';
  return out;
}
