// 흉내 퀘스트로 판을 두 손으로 옮기고 키우고 기울이고 돌리기 (shared/table), 그리고 어떤 크기와 각도에서도 돌이 똑같이 나가는지. e2e.ts가 부른다.
import { Vector3 } from 'three';
import { DEG } from '../../../shared/table/index.ts';
import type { Game } from '../game.ts';
import { BOARD, STONE, type Shot } from '../sim/index.js';
import { NEARLY, type Emu, type Side, type Spot } from './emu.ts';

type V = [number, number, number];
export interface Tools {
  emu: Emu;
  g: Game;
  ok: (name: string, pass: boolean, note?: unknown) => void;
  aside: () => void;
  fresh: () => void;
  spot: (id: number) => V;
  put: (side: Side, at: Spot, to?: Spot) => void;
  grab: (side: Side, on: boolean) => void;
  strike: (id: number, dx: number, dz: number, power: number, side?: Side, want?: number) => readonly [number, number];
  until: () => number;
  sent: () => Shot | null;
  poke: (id: string) => boolean;
  pads: (on: boolean) => void;
}

const UP = new Vector3(0, 1, 0);
const n2 = (v: number): number => +v.toFixed(2);

export function tableTest(tools: Tools): void {
  const { emu, g, ok, aside, fresh, spot, put, grab, strike, until, sent, poke, pads } = tools;
  const { grip } = g;
  const { table, hands, view } = grip;
  const { flow } = g;
  /** 테두리의 점들 (판에서 본 x, z)로 가장 그쪽인 곳. 방의 자리 */
  const rimAt = (x: number, z: number): Vector3 => {
    const half = BOARD.size / 2;
    const k = half / Math.max(Math.abs(x), Math.abs(z), 1e-6);
    return table.toRoom(new Vector3(x * k, BOARD.thick, z * k));
  };
  /** 플레이어가 보기에 왼쪽과 오른쪽 가운데 */
  const side = (dir: number): Vector3 => {
    const v = new Vector3(dir, 0, 0).applyAxisAngle(UP, -table.spin);
    return rimAt(v.x, v.z);
  };
  const pose = (): string => [...table.bar.toArray(), table.size, table.tilt, table.spin, table.yaw].map((v) => v.toFixed(6)).join();
  const words = (): string[] => [...view.words];
  /** 이 크기와 각도(도)로 곧바로. 자리는 처음 놓인 그대로 */
  const set = (size = 1, tilt = 0, turn = 0): void => {
    grip.restore({ size, tilt, turn });
    grip.settled();
    emu.run(0.1);
  };
  const home = (): void => {
    aside();
    set();
    g['recentre']();
    emu.run(0.4);
  };
  const near = (side: Side): void => emu.pinch(side, NEARLY);
  let pad = false;
  /** 두 손을 테두리에 대고 꼬집는다 */
  const both = (l: Spot, r: Spot): void => {
    put('left', l);
    put('right', r);
    if (!pad) {
      near('left');
      near('right');
    }
    emu.run(0.25);
    grab('left', true);
    grab('right', true);
    emu.run(0.1);
  };
  const letGo = (): void => {
    grab('left', false);
    grab('right', false);
    emu.run(0.1);
  };
  const add = (a: Vector3, x: number, y: number, z: number, k = 1): V => [a.x + x * k, a.y + y * k, a.z + z * k];

  for (const what of ['손', '컨트롤러'] as const) {
    if (what === '컨트롤러') pads((pad = true));
    home();
    // ── 한 손만으로는 그대로 ──
    let still = 0;
    const seen = [new Set<string>(), new Set<string>()] as const;
    for (const [x, z] of [[0, 1], [1, 0.1], [-1, 0.1]] as const) {
      const was = pose();
      const at = rimAt(x, z);
      put('right', at.toArray());
      if (!pad) near('right');
      emu.run(0.35);
      seen[0].add(words()[1]!);
      grab('right', true);
      let same = hands.held === 1;
      emu.run(0.4, (k) => {
        put('right', add(at, 0.1, 0.15, 0.1, k));
        same &&= pose() === was;
      });
      emu.run(0.3);
      seen[1].add(words()[1]!);
      grab('right', false);
      emu.run(0.2);
      if (same && pose() === was) still++;
      aside();
      emu.run(0.2);
    }
    ok(`${what}: 한쪽만 잡으면 그대로`, still === 3 && [...seen[0]].join() === '두 손으로 잡기' && [...seen[1]].join() === '다른 손도 잡기', { 그대로: `${still}/3`, 글: seen.map((w) => [...w].join()) });

    // ── 옮기기 ──
    let [L, R] = [side(-1), side(1)];
    put('left', L.toArray());
    put('right', R.toArray());
    if (!pad) {
      near('left');
      near('right');
    }
    emu.run(0.35);
    const ask = words();
    both(L.toArray(), R.toArray());
    const ask2 = words();
    const off = (i: 0 | 1): Vector3 => {
      const { mx, my, mz } = g.xr.pinchers[i].sample;
      return hands.spot(i, new Vector3()).sub(new Vector3(mx, my, mz));
    };
    let start = [off(0), off(1)] as const;
    const c0 = table.centre.clone();
    emu.run(0.6, (k) => {
      put('left', add(L, 0.05, 0.08, -0.1, k));
      put('right', add(R, 0.05, 0.08, -0.1, k));
    });
    emu.run(0.3);
    const slip = Math.max(...([0, 1] as const).map((i) => off(i).distanceTo(start[i])));
    const went = table.centre.clone().sub(c0);
    letGo();
    ok(`${what}: 두 손으로 옮기기`, slip < 0.006 && went.distanceTo(new Vector3(0.05, 0.08, -0.1)) < 0.012 && table.size === 1 && table.tilt === 0, { 밀린cm: n2(slip * 100), 옮긴cm: went.toArray().map((v) => n2(v * 100)) });
    ok(`${what}: 무엇을 할 수 있는지 글로`, ask[0] === '잡고 옮기기' && ask[1] === '벌려서 크게' && ask2[0] === '들어서 기울기' && ask2[1] === '벌려서 크게', { 대면: ask, 잡으면: ask2 });

    // ── 쥐는 동안에는 그대로 ── 손가락이 오므라들며 꼬집은 점이 1cm쯤 흐른다
    const drifts: number[] = [];
    for (const [size, tilt] of [[0.6, 0], [1, 20], [1.6, 0]] as const) {
      home();
      set(size, tilt, 10);
      const was = [table.size * 100, table.tilt / DEG, table.heading / DEG, table.centre.y * 1000];
      [L, R] = [side(-1), side(1)];
      put('left', L.toArray());
      put('right', R.toArray());
      if (!pad) {
        near('left');
        near('right');
      }
      emu.run(0.3);
      // 두 손이 거의 함께, 한달음에
      if (pad) for (const s of ['left', 'right'] as const) emu.press(s, 'trigger', true);
      else emu.run(0.1, (k) => (['left', 'right'] as const).forEach((s, i) => emu.pinch(s, NEARLY + (1 - NEARLY) * Math.min(1, Math.max(0, k * 1.4 - i * 0.4)))));
      emu.run(0.4);
      if (hands.held === 2) drifts.push(Math.max(...[table.size * 100, table.tilt / DEG, table.heading / DEG, table.centre.y * 1000].map((v, i) => Math.abs(v - was[i]!))));
      letGo();
    }
    ok(`${what}: 두 손으로 쥐는 동안 판은 그대로`, drifts.length === 3 && Math.max(...drifts) < 1.5, { '가장 많이 바뀐 것(%, 도, mm)': drifts.map(n2) });

    // ── 키우고 줄이기, 끝과 100% ──
    home();
    [L, R] = [side(-1), side(1)];
    both(L.toArray(), R.toArray());
    start = [off(0), off(1)];
    emu.run(0.8, (k) => {
      put('left', add(L, -0.12, 0, 0, k));
      put('right', add(R, 0.12, 0, 0, k));
    });
    emu.run(0.3);
    const grown = table.size;
    const said = words()[1];
    const slip2 = Math.max(...([0, 1] as const).map((i) => off(i).distanceTo(start[i])));
    ok(`${what}: 벌리면 커지고 잡은 곳은 손에`, Math.abs(grown - 1.48) < 0.06 && slip2 < 0.012 && said === `${Math.round(grown * 100)}%`, { 크기: n2(grown), 글: said, 밀린cm: n2(slip2 * 100) });
    emu.run(1, (k) => {
      put('left', add(L, -0.12 - 0.6 * k, 0, 0));
      put('right', add(R, 0.12 + 0.6 * k, 0, 0));
    });
    const most = table.size;
    emu.run(1, (k) => {
      put('left', add(L, -0.72 + 0.93 * k, 0, 0));
      put('right', add(R, 0.72 - 0.93 * k, 0, 0));
    });
    emu.run(0.3);
    const least = table.size;
    let notches = 0;
    let stuck = false;
    const { notch } = grip;
    grip.notch = (h) => {
      notches++;
      notch.call(grip, h);
    };
    emu.run(1, (k) => {
      put('left', add(L, 0.21 * (1 - k), 0, 0));
      put('right', add(R, -0.21 * (1 - k), 0, 0));
      stuck ||= table.size === 1;
    });
    emu.run(0.3);
    grip.notch = notch;
    letGo();
    ok(`${what}: 50%~250%에서 멈추고 100%에 걸린다`, most === 2.5 && least === 0.5 && stuck && notches > 0, { 가장크게: most, 가장작게: least, 끝: n2(table.size), 걸림: notches });

    // ── 돌리기 ──
    home();
    [L, R] = [side(-1), side(1)];
    const mid = L.clone().add(R).multiplyScalar(0.5);
    both(L.toArray(), R.toArray());
    const arm = R.clone().sub(L).multiplyScalar(0.5);
    const h0 = table.heading;
    emu.run(0.8, (k) => {
      const a = arm.clone().applyAxisAngle(UP, 40 * DEG * k);
      put('left', mid.clone().sub(a).toArray());
      put('right', mid.clone().add(a).toArray());
    });
    emu.run(0.3);
    const round = (table.heading - h0) / DEG;
    const told = words()[0]!;
    letGo();
    ok(`${what}: 두 손으로 돌리기`, Math.abs(round - 40) < 4 && told.startsWith('돌리기') && table.tilt === 0 && Math.abs(table.size - 1) < 0.04, { 돌아간도: n2(round), 글: told });

    // ── 기울이기 ──
    home();
    [L, R] = [side(-1), side(1)];
    both(L.toArray(), R.toArray());
    emu.run(0.8, (k) => put('right', add(R, 0, 0.16, 0, k)));
    emu.run(0.3);
    const lean = table.tilt / DEG;
    const told2 = words()[0]!;
    emu.run(0.8, (k) => put('right', add(R, 0, 0.16 + 0.3 * k, 0)));
    emu.run(0.3);
    const top = table.tilt / DEG;
    emu.run(0.8, (k) => {
      put('right', add(R, 0, 0.46 * (1 - k), 0));
      put('left', add(L, 0, 0.3 * k, 0));
    });
    emu.run(0.3);
    letGo();
    ok(`${what}: 한쪽을 들면 기울고 0~45도에서 멈춘다`, lean > 12 && lean < 40 && told2 === `기울기 ${Math.round(lean)}도` && Math.abs(top - 45) < 0.01, { 기울기: n2(lean), 글: told2, 끝까지: n2(top), 돌아간도: n2(table.spin / DEG) });

    // ── 두 손으로 함께 톡톡 ──
    home();
    set(1.7, 25, 10); // 돌 곁의 테두리는 돌이 먼저라, 돌이 없는 데를 짚는다
    const tap = (...sides: Side[]): void => {
      for (const side of sides) if (pad) emu.press(side, 'trigger', true);
      emu.run(0.08, (k) => void (pad || sides.forEach((s) => emu.pinch(s, NEARLY + (1 - NEARLY) * k))));
      for (const side of sides) if (pad) emu.press(side, 'trigger', false);
      emu.run(0.08, (k) => void (pad || sides.forEach((s) => emu.pinch(s, 1 - (1 - NEARLY + 0.1) * k))));
      emu.run(0.06);
    };
    [L, R] = [side(-1), side(1)];
    put('right', R.toArray());
    if (!pad) near('right');
    emu.run(0.3);
    tap('right');
    tap('right');
    emu.run(0.6);
    const oneHand = JSON.stringify(grip.saved);
    put('left', L.toArray());
    if (!pad) near('left');
    emu.run(0.3);
    tap('left', 'right');
    const once = JSON.stringify(grip.saved);
    tap('left', 'right');
    emu.run(0.8);
    const twice = JSON.stringify(grip.saved);
    aside();
    ok(`${what}: 두 손으로 톡톡 하면 100%와 0도로`, oneHand === '{"size":1.7,"tilt":25,"turn":10}' && once === oneHand && twice === '{"size":1,"tilt":0,"turn":0}', { 한손톡톡: oneHand, 한번: once, 두번: twice });

    // ── 판 위와 가장자리에서 두 손을 꼬집어도 ──
    let moved = 0;
    let tries = 0;
    for (const size of [0.5, 1, 2.5]) {
      home();
      set(size);
      const h = BOARD.size / 2 - 0.03 / size;
      for (const [x, y, z] of [[h, 0.02, h], [h * 0.6, 0.03, h], [h, 0.05, 0], [h * 0.4, 0.1, 0]] as const) {
        const was = pose();
        const at = (k: number): V => {
          const v = table.toRoom(new Vector3(x * k, BOARD.thick, z));
          return [v.x, v.y + y, v.z];
        };
        // 바늘 시험이 아니므로 돌을 집어도 되돌려 놓는다
        const [l, r] = [at(-1), at(1)];
        both(l, r);
        emu.run(0.3, (k) => {
          put('left', [l[0] - 0.012 * k, l[1] + 0.1 * k, l[2]]);
          put('right', [r[0] + 0.012 * k, r[1] + 0.1 * k, r[2]]);
        });
        emu.run(0.2, (k) => {
          put('left', [l[0], l[1] + 0.1 * (1 - k), l[2]]);
          put('right', [r[0], r[1] + 0.1 * (1 - k), r[2]]);
        });
        letGo();
        aside();
        tries++;
        if (pose() !== was) moved++;
        if (!flow.mine) fresh();
      }
    }
    ok(`${what}: 판 위에서는 두 손을 꼬집어도 판이 안 움직인다`, moved === 0, { 움직임: `${moved}/${tries}` });

    // ── 돌을 쥔 동안 ──
    home();
    fresh();
    const c = { ...g.counts };
    const at = spot(1);
    const was = pose();
    put('right', at);
    if (!pad) near('right');
    emu.run(0.15);
    grab('right', true);
    const holds = g.held !== null;
    L = side(-1);
    put('left', L.toArray());
    if (!pad) near('left');
    emu.run(0.2);
    const quiet = words()[0] === '' && view.lights[0]! < 0.05;
    grab('left', true);
    if (pad) emu.press('left', 'squeeze', true);
    emu.run(0.3, (k) => {
      put('left', add(L, -0.1, 0.1, 0, k));
      if (pad) emu.device.controllers.left!.updateAxis('thumbstick', 'y-axis', -1);
    });
    const same = pose() === was && g.held !== null;
    if (pad) {
      emu.device.controllers.left!.updateAxis('thumbstick', 'y-axis', 0);
      emu.press('left', 'squeeze', false);
    }
    grab('left', false);
    grab('right', false);
    aside();
    ok(`${what}: 돌을 쥔 동안에는 다른 손이 테두리를 잡아도 그대로`, holds && quiet && same && pose() === was && g.counts.shot === c.shot, { 쥠: holds, 조용함: quiet, 그대로: same });

    // ── 어떤 크기, 기울기, 방향에서도 똑같은 세기 ──
    const poses = [[1, 0, 0], [0.5, 0, 0], [2.5, 0, 0], [1, 45, 0], [1, 0, 70], [0.5, 45, -40], [2.5, 30, 130]] as const;
    const shots: string[] = [];
    let worst = 0;
    let bent = 0;
    let first: Shot | null = null;
    for (const [size, tilt, turn] of poses) {
      for (const [i, [dx, dz, power]] of ([[0, -1, 0.6], [0.6, -0.8, 0.9]] as const).entries()) {
        home();
        fresh();
        set(size, tilt, turn);
        strike(2, dx, dz, power);
        if (!shots.length) {
          // 처음 한 번은 놓는 데 걸리는 시간을 재느라
          fresh();
          strike(2, dx, dz, power);
        }
        const s = sent();
        if (!s || s.stone !== 2) {
          worst = 9;
          shots.push(`${size}/${tilt}/${turn} 안 나감`);
          continue;
        }
        if (!first) first = s;
        // 바늘은 가운데에서 조금 어긋날 수 있다: 가운데 칸이면 겨눈 그대로 나간다
        worst = Math.max(worst, Math.abs(s.power - power));
        bent = Math.max(bent, Math.abs(Math.atan2(s.dx * dz - s.dz * dx, s.dx * dx + s.dz * dz)) / DEG);
        shots.push(`${size}/${tilt}/${turn}${i ? 'b' : ''} ${s.power.toFixed(3)}`);
        until();
      }
    }
    ok(`${what}: 크기와 각도가 달라도 같은 손놀림이면 같은 수`, worst < 0.13 && bent < 4, { 세기차이: n2(worst), 방향차이도: n2(bent), 수: shots.join(' · ') });
  }

  // ── 컨트롤러만의 것: 스틱과 옆 단추 ──
  home();
  const axis = (side: Side, x: number, y: number, sec: number): void => {
    const c = emu.device.controllers[side]!;
    c.updateAxis('thumbstick', 'x-axis', x);
    c.updateAxis('thumbstick', 'y-axis', y);
    emu.run(sec);
    const w = view.words[2]!;
    c.updateAxis('thumbstick', 'x-axis', 0);
    c.updateAxis('thumbstick', 'y-axis', 0);
    emu.run(0.05);
    last = w;
  };
  let last = '';
  axis('right', 0, -1, 0.8);
  const [big, w1] = [table.size, last];
  axis('left', 0, -1, 0.6);
  const [lean, w2] = [table.tilt / DEG, last];
  axis('right', 1, 0, 0.5);
  const [turn, w3] = [table.spin / DEG, last];
  axis('left', -1, 0, 0.6);
  ok('스틱: 오른쪽 위아래는 크기, 왼쪽 위아래는 기울기, 옆은 돌리기', big > 1.5 && w1 === `${Math.round(big * 100)}%` && lean > 10 && w2.startsWith('기울기') && turn > 20 && w3.startsWith('돌리기'), { 크기: n2(big), 기울기: n2(lean), 돌리기: n2(turn), 되돌림: n2(table.spin / DEG), 글: [w1, w2, w3] });
  axis('right', 0, 1, 0.2);
  let paused = 0;
  emu.device.controllers.right!.updateAxis('thumbstick', 'y-axis', 1);
  emu.run(1.2, () => void (table.size === 1 && paused++));
  axis('right', 0, 0, 0.05);
  ok('스틱: 100%에서 잠깐 쉰다', paused > 8 && table.size < 1, { 쉰장면: paused });

  home();
  const squeeze = (on: boolean, ...sides: Side[]): void => {
    for (const s of sides) emu.press(s, 'squeeze', on);
    emu.run(0.06);
  };
  const air = (l: V, r: V): void => {
    emu.pad('left', l, [l[0], l[1] - 0.2, l[2] + 5]);
    emu.pad('right', r, [r[0], r[1] - 0.2, r[2] + 5]);
  };
  air([-0.25, 0.8, 0.1], [0.25, 0.8, 0.1]);
  emu.run(0.2);
  let was = pose();
  squeeze(true, 'right');
  emu.run(0.3, (k) => air([-0.25, 0.8, 0.1], [0.25 + 0.1 * k, 0.8 + 0.1 * k, 0.1]));
  const asked = words()[1];
  const alone = pose() === was;
  emu.run(2.6);
  const hush = words()[1];
  air([-0.25, 0.8, 0.1], [0.25, 0.8, 0.1]);
  emu.run(0.1);
  squeeze(true, 'left');
  const c1 = table.centre.clone();
  emu.run(0.5, (k) => air([-0.25 + 0.05 * k, 0.8 + 0.06 * k, 0.1 - 0.05 * k], [0.25 + 0.05 * k, 0.8 + 0.06 * k, 0.1 - 0.05 * k]));
  emu.run(0.2);
  const drift = table.centre.clone().sub(c1).distanceTo(new Vector3(0.05, 0.06, -0.05));
  emu.run(0.5, (k) => air([-0.2 - 0.12 * k, 0.86, 0.05], [0.3 + 0.12 * k, 0.86, 0.05]));
  const wide = table.size;
  squeeze(false, 'left', 'right');
  ok('옆 단추: 허공에서 둘 다 쥐면 옮기고 키운다. 하나로는 그대로이고 글은 곧 사라진다', alone && asked === '다른 손도 잡기' && hush === '' && drift < 0.012 && wide > 1.3, { 하나로는그대로: alone, 글: [asked, hush], 어긋난cm: n2(drift * 100), 크기: n2(wide) });

  // 하나는 테두리의 방아쇠, 하나는 옆 단추
  home();
  let R = side(1);
  put('right', R.toArray());
  emu.run(0.2);
  grab('right', true);
  emu.pad('left', [-0.3, 0.8, 0.1], [-0.3, 0.6, 5]);
  emu.run(0.1);
  squeeze(true, 'left');
  emu.run(0.5, (k) => {
    emu.pad('left', [-0.3 - 0.15 * k, 0.8, 0.1]);
    put('right', add(R, 0.1, 0, 0, k));
  });
  const mixed = table.size;
  squeeze(false, 'left');
  grab('right', false);
  // 옆 단추를 혼자 쥔 채로도 돌을 친다
  home();
  fresh();
  aside();
  squeeze(true, 'right');
  const shot = g.counts.shot;
  strike(2, 0, -1, 0.5);
  const still = g.counts.shot === shot + 1 && table.size === 1;
  squeeze(false, 'right');
  until();
  ok('방아쇠와 옆 단추를 섞어도 되고, 옆 단추를 쥔 채로도 돌을 친다', mixed > 1.2 && still, { 크기: n2(mixed), 쳐짐: still });
  pads((pad = false));

  // ── 광선으로 잡기 ──
  home();
  let L = side(-1);
  R = side(1);
  const [fl, fr]: V[] = [[-0.3, 1, 0.1], [0.3, 1, 0.1]];
  put('left', fl!, L.toArray());
  put('right', fr!, R.toArray());
  near('left');
  near('right');
  emu.run(0.3);
  const lit = words();
  grab('left', true);
  grab('right', true);
  emu.run(0.5, (k) => {
    put('left', [fl![0] - 0.1 * k, fl![1], fl![2]], L.toArray());
    put('right', [fr![0] + 0.1 * k, fr![1], fr![2]], R.toArray());
  });
  emu.run(0.2);
  const far = table.size;
  letGo();
  ok('멀리서 광선으로 잡아 키우기', lit[1] === '두 손으로 잡기' && far > 1.15, { 글: lit, 크기: n2(far) });

  // ── 손이 멀면 아무것도 안 보인다 ──
  aside();
  emu.run(0.5);
  ok('손이 멀면 빛도 글도 없다', !view.glow.visible && !view.plates.visible, view.lights.map(n2));

  // ── 상대 차례에 바꾸기 ──
  home();
  fresh();
  Object.assign(flow, { phase: 'think' });
  g.changed();
  const plan = flow.match.stones.map((s) => [s.x, s.z].join()).join(' ');
  // 끝에 있는 내 돌 바로 곁의 테두리도 이때는 잡힌다
  const own = flow.match.stones.find((s) => s.owner === 0)!;
  const [ox, oz] = [own.x, own.z];
  own.x = -0.23;
  own.z = 0;
  L = side(-1);
  R = side(1);
  both(L.toArray(), R.toArray());
  emu.run(0.5, (k) => {
    put('left', add(L, -0.1, 0, 0, k));
    put('right', add(R, 0.1, 0, 0, k));
  });
  const grew = table.size;
  letGo();
  own.x = ox;
  own.z = oz;
  ok('상대 차례에도 바꿀 수 있고, 돌은 판 위 그 자리', grew > 1.25 && flow.match.stones.map((s) => [s.x, s.z].join()).join(' ') === plan, { 크기: n2(grew) });
  aside();
  fresh();
  strike(2, 0, -1, 0.7);
  // 구르고 컴퓨터가 치는 동안 내내 바꾼다
  L = side(-1);
  R = side(1);
  both(L.toArray(), R.toArray());
  const shots0 = flow.match.shots;
  emu.run(4, (k) => {
    const w = Math.sin(k * 12) * 0.1;
    put('left', add(L, -w, 0, 0));
    put('right', add(R, w, Math.max(0, w), 0));
  });
  letGo();
  aside();
  until();
  ok('돌이 구르고 상대가 치는 동안 바꿔도 이어진다', flow.mine && flow.match.shots === 2, { 처음: shots0, 수: flow.match.shots, 단계: flow.phase });

  // ── 떨어지는 돌 ──
  const falls: string[] = [];
  let clean = true;
  for (const [size, tilt, turn, x, z] of [[1, 0, 0, 1, 0], [2.5, 45, 0, 0, -1], [2.5, 45, 0, 1, 0], [0.5, 30, 40, 0, 1], [1, 45, 90, -1, 0]] as const) {
    home();
    fresh();
    set(size, tilt, turn);
    const s = flow.match.stones[2]!;
    [s.x, s.z] = [x * 0.24, z * 0.24];
    g.stones.event({ type: 'fall', t: 0, id: 2, x: x * 0.25, z: z * 0.25, vx: x * 0.5, vz: z * 0.5 });
    const f = g.stones['list'][2]!;
    const seen = new Vector3();
    const prev = f.mesh.getWorldPosition(new Vector3());
    let jump = 0;
    emu.run(0.02);
    f.mesh.getWorldPosition(prev);
    emu.run(1.6, () => {
      g.scene.updateMatrixWorld();
      f.mesh.getWorldPosition(seen);
      jump = Math.max(jump, seen.distanceTo(prev));
      prev.copy(seen);
    });
    const down = (seen.y - table.bar.y) / table.scale;
    // 책상에 반듯이 누워, 판 밖에
    const up = new Vector3(0, 1, 0).applyQuaternion(f.mesh.getWorldQuaternion(f.mesh.quaternion.clone())).y;
    const good = f.fall.state === 'rest' || f.fall.state === 'gone';
    if (!good || Math.abs(down - STONE.half) > 0.002 || Math.abs(up) < 0.99 || jump > 0.12 * Math.max(1, size)) clean = false;
    falls.push(`${size}/${tilt}/${turn} ${f.fall.state} 높이${n2(down * 100)}cm 한장면${n2(jump * 100)}cm`);
  }
  ok('떨어진 돌은 어떤 크기와 기울기에서도 책상에 눕는다', clean, falls.join(' · '));

  // ── 표지판 ──
  const signs: string[] = [];
  let readable = true;
  for (const [size, tilt] of [[1, 0], [0.5, 0], [2.5, 0], [1, 45], [2.5, 45]] as const) {
    home();
    fresh();
    set(size, tilt);
    const eye = emu.device.position;
    const { mesh } = g.signs['status'];
    const seen = (0.4 * mesh.scale.x) / mesh.position.distanceTo(new Vector3(eye.x, eye.y, eye.z));
    signs.push(`${size}/${tilt} ${n2(seen)}`);
    if (seen < 0.42 || seen > 0.65) readable = false;
    const lv = g.level;
    if (!poke('level') || g.level === lv) readable = false;
    g.level = lv;
  }
  ok('표지판은 눈에 보이는 크기가 늘 비슷하고 단추가 눌린다', readable, signs.join(' · '));

  // ── 정면 다시 맞추기: 크기와 각도는 그대로, 자리만 앞으로 ──
  home();
  set(1.6, 20, 15);
  table.bar.x += 0.4;
  table.update();
  g['recentre']();
  emu.run(0.4);
  ok('정면을 다시 맞추면 고른 크기 그대로 다시 앞으로', Math.abs(table.bar.x) < 0.02 && table.size === 1.6 && Math.abs(table.tilt / DEG - 20) < 0.01, grip.saved);
  home();
}
