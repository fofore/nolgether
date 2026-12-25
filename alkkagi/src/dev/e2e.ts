// 흉내 퀘스트로 처음부터 끝까지: 켜기, 손으로 치기, 바늘, 취소, 손 사라짐, 판 옮기기와 돌리기, 멀리서 치기, 컨트롤러, 단추, 한 판 끝까지, 나가기.
import { Vector3 } from 'three';
import type { Game } from '../game.ts';
import { beats } from '../input/needle.ts';
import { NEEDLE, PULL } from '../numbers.ts';
import { BOARD, STONE, Thinker, makeRng, type Shot } from '../sim/index.js';
import { NEARLY, type Emu, type Side, type Spot } from './emu.ts';

type V = [number, number, number];
const plus = (a: Spot, b: Spot, k = 1): V => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];

export async function emuTest(emu: Emu, find: () => Game | null, xrButton: HTMLButtonElement): Promise<Record<string, string>> {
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
  try {
    // ── 켜기 ──
    if (find()?.state === 'xr') find()!.stop();
    await wait(50);
    xrButton.click();
    for (let i = 0; i < 100 && find()?.state !== 'xr'; i++) await wait(50);
    const g = find()!;
    ok('혼합현실 켜기', g.state === 'xr', g.state);
    let pads = false;
    const aside = (): void => {
      for (const [side, x] of [['left', -0.55], ['right', 0.55]] as const) {
        if (pads) {
          emu.pad(side, [x, 0.7, 0.25], [x, 0.7, 5]);
          emu.press(side, 'trigger', false);
        } else {
          emu.pinch(side, 0);
          emu.hand(side, [x, 0.7, 0.25], [x, 0.7, 5]);
        }
      }
      emu.run(0.1);
    };
    aside();
    emu.run(0.6);
    const { flow, table } = g;
    const eye = emu.device.position;
    const flat = Math.hypot(table.x - eye.x, table.z - eye.z);
    ok('판이 앞에, 눈 아래에', flat > 0.4 && flat < 0.7 && table.y < eye.y - 0.3 && table.z < eye.z && g.scene.background === null, { 앞: +flat.toFixed(2), 높이: +table.y.toFixed(2) });

    // ── 도구 ──
    const room = (x: number, y: number, z: number): V => table.toRoom(new Vector3(x, y, z)).toArray();
    const spot = (id: number): V => {
      const s = flow.match.stones[id]!;
      return room(s.x, BOARD.thick + STONE.half, s.z);
    };
    /** 판 기준의 방향을 방 기준으로 */
    const way = (dx: number, dz: number): V => {
      const [a, b] = [room(0, 0, 0), room(dx, 0, dz)];
      return [b[0] - a[0], 0, b[2] - a[2]];
    };
    const grab = (side: Side, on: boolean): void => {
      if (pads) {
        emu.press(side, 'trigger', on);
        emu.run(0.05);
      } else emu.run(0.12, (k) => emu.pinch(side, on ? NEARLY + (1 - NEARLY) * k : 1 - k * 0.6));
    };
    /** 손(이나 컨트롤러 끝)을 at에 */
    const put = (side: Side, at: Spot, to?: Spot): void => {
      if (pads) emu.pad(side, plus(at, [0, 0.03, 0.03]), to ?? at);
      else emu.hand(side, at, to);
    };
    const pull = (side: Side, at: Spot, by: V, sec = 0.35, to?: Spot): void => {
      emu.run(sec, (k) => (pads ? emu.pad(side, plus(plus(at, [0, 0.03, 0.03]), by, k)) : emu.hand(side, plus(at, by, k), to)));
      emu.run(0.15);
    };
    /** 내 차례가 오거나 끝날 때까지 */
    const until = (): number => {
      let n = 0;
      while (!flow.mine && flow.phase !== 'over' && n < 400) {
        emu.run(0.1);
        n++;
      }
      return n / 10;
    };
    const fresh = (): void => {
      aside();
      flow.begin(0);
      emu.run(0.1);
    };
    /** 손을 펴기 시작한 뒤, 놓은 것으로 치는 순간까지 걸리는 시간 (손, 컨트롤러). 처음 칠 때 잰다 */
    const slow: Record<string, number> = {};
    /** 바늘이 want에 올 때를 기다렸다가 놓는다. 돌려주는 것은 [그때 바늘이 있어야 할 자리, 실제로 친 자리] */
    const release = (side: Side, want = 0): readonly [number, number] => {
      const kind = pads ? 'controller' : 'hand';
      const n = g.held?.needle;
      const guess = (): number => Math.sin(n!['phase'] + beats(g.held!.pull.aim.power) * Math.PI * 2 * (slow[kind] ?? 0));
      for (let i = 0; n && i < 400 && Math.abs(guess() - want) > 0.08; i++) emu.run(1 / 72);
      const [due, t] = [n ? guess() : 0, g.now()];
      grab(side, false);
      if (g.frozen) slow[kind] ??= g.frozen.t - PULL[kind].lookback - t;
      return [due, g.frozen?.at ?? 9];
    };
    /** 실제로 나간 수 */
    let sent: Shot | null = null;
    const real = g.shot.bind(g);
    g.shot = (s) => {
      if (flow.match.turn === flow.me) sent = s;
      real(s);
    };
    /** 돌 id를 집어 (dx, dz)로 power만큼, 바늘이 want일 때 쳐 본다 */
    const strike = (id: number, dx: number, dz: number, power: number, side: Side = 'right', want = 0): readonly [number, number] => {
      sent = null;
      const at = spot(id);
      put(side, at);
      if (!pads) emu.pinch(side, NEARLY);
      emu.run(0.12);
      grab(side, true);
      const len = 0.022 + (0.13 - 0.022) * power;
      pull(side, at, way(-dx * len, -dz * len));
      const seen = release(side, want);
      aside();
      return seen;
    };

    // ── 손 ──
    fresh();
    strike(2, 0, -1, 0.6); // 놓는 데 걸리는 시간 재기
    fresh();
    strike(2, 0, -1, 0.6);
    let s = sent as Shot | null;
    ok('손으로 꼬집어 치기', !!s && s.stone === 2 && s.dz < -0.99 && Math.abs(s.power - 0.6) < 0.12, s ?? '안 나감');
    const secs = until();
    ok('컴퓨터가 겨누고 치고 차례가 돌아옴', flow.phase === 'aim' && flow.match.shots === 2, { 걸린초: secs, 수: flow.match.shots });

    // ── 바늘 ──
    for (const [name, want] of [['왼쪽', -0.8], ['오른쪽', 0.8]] as const) {
      fresh();
      const [due, real] = strike(2, 0, -1, 0.9, 'right', want);
      s = sent as Shot | null;
      const fair = Math.abs(due - real) < 0.03; // 손을 펴기 전, 눈으로 본 그 순간의 바늘
      ok(`바늘이 ${name}일 때 놓으면 ${name}으로 휜다`, !!s && fair && s.dx * want > 0.1 && s.power < 0.9 * (1 - NEEDLE.loss * 0.5), { 본바늘: +due.toFixed(2), 친바늘: +real.toFixed(2), ...s });
    }

    fresh();
    let c = { ...g.counts };
    let at = spot(1);
    put('right', at);
    emu.pinch('right', NEARLY);
    emu.run(0.1);
    grab('right', true);
    pull('right', at, [0, 0, 0.09]);
    const bent = g.held?.pull.aim.power ?? 0;
    pull('right', plus(at, [0, 0, 0.09]), [0, 0, -0.09], 0.3);
    grab('right', false);
    ok('되돌려 놓으면 취소', bent > 0.4 && g.counts.shot === c.shot && g.counts.cancel === c.cancel + 1 && flow.mine, { 당김: +bent.toFixed(2) });

    c = { ...g.counts };
    at = spot(1);
    put('right', at);
    emu.pinch('right', NEARLY);
    emu.run(0.1);
    grab('right', true);
    pull('right', at, [0.02, 0, 0.09]);
    emu.device.hands.right!.connected = false;
    emu.run(0.4);
    ok('당기다 손이 사라지면 취소', g.held === null && g.counts.shot === c.shot && g.counts.lost === c.lost + 1);
    emu.device.hands.right!.connected = true;
    aside();

    c = { ...g.counts };
    at = spot(1);
    put('right', at);
    emu.pinch('right', NEARLY);
    emu.run(0.1);
    grab('right', true);
    pull('right', at, [0, 0, 0.09]);
    emu.device.updateVisibilityState('visible-blurred');
    emu.run(0.2);
    const stopped = g.held === null && g.paused;
    emu.device.updateVisibilityState('visible');
    emu.run(0.1);
    grab('right', false);
    ok('메타 메뉴가 뜨면 취소하고 멈췄다가 이어짐', stopped && !g.paused && g.counts.shot === c.shot);

    // ── 멀리서 ──
    fresh();
    sent = null;
    at = spot(3);
    const far: V = [0.12, 0.95, 0.02];
    put('right', far, at);
    emu.pinch('right', NEARLY);
    emu.run(0.15);
    grab('right', true);
    const took = g.held as { stone: number } | null;
    pull('right', far, [0, 0, 0.1], 0.35, at);
    release('right');
    s = sent as Shot | null;
    ok('멀리서 가리켜 치기', took?.stone === 3 && !!s && s.dz < -0.97, s ?? { 집음: took?.stone ?? '없음' });
    until();

    // ── 판 옮기기 ──
    const where = (): string => [table.x, table.y, table.z, table.yaw].map((x) => x.toFixed(3)).join(' ');
    fresh();
    let was = { x: table.x, y: table.y, z: table.z, yaw: table.yaw };
    at = room(0.1, 0.03, 0.262);
    put('right', at);
    emu.pinch('right', NEARLY);
    emu.run(0.1);
    grab('right', true);
    pull('right', at, [0.06, -0.08, -0.05]);
    grab('right', false);
    aside();
    ok('모서리를 잡아 옮기기 (높이까지)', Math.abs(table.x - was.x - 0.06) < 0.012 && Math.abs(table.y - was.y + 0.08) < 0.012 && Math.abs(table.z - was.z + 0.05) < 0.012 && table.yaw === was.yaw, where());
    was = { x: table.x, y: table.y, z: table.z, yaw: table.yaw };
    const L = room(-0.262, 0.03, 0.05);
    const R = room(0.262, 0.03, 0.05);
    put('left', L);
    put('right', R);
    emu.pinch('left', NEARLY);
    emu.pinch('right', NEARLY);
    emu.run(0.1);
    grab('left', true);
    grab('right', true);
    emu.run(0.4, (k) => {
      put('left', plus(L, [0, 0, -0.08], k));
      put('right', plus(R, [0, 0, 0.08], k));
    });
    emu.run(0.2);
    grab('left', false);
    grab('right', false);
    aside();
    const turned = ((table.yaw - was.yaw) * 180) / Math.PI;
    ok('두 손으로 돌리기', Math.abs(turned) > 12 && Math.abs(turned) < 22, `${turned.toFixed(1)}도`);
    strike(2, 0, -1, 0.5);
    s = sent as Shot | null;
    ok('돌린 판에서도 당긴 반대쪽으로', !!s && s.dz < -0.99, s ?? '안 나감');

    // 상대 차례에 끝에 있는 내 돌을 꼬집어도 판이 끌려가지 않는다
    const p0 = where();
    fresh();
    flow.match.stones[0]!.x = -0.235;
    flow.match.stones[0]!.z = 0.235;
    Object.assign(flow, { phase: 'think' });
    g.changed();
    at = spot(0);
    put('right', at);
    emu.pinch('right', NEARLY);
    emu.run(0.05);
    grab('right', true);
    pull('right', at, [0, 0, 0.08], 0.2);
    grab('right', false);
    ok('돌 집기가 판 옮기기로 새지 않음', where() === p0);
    aside();

    g['recentre']();
    emu.run(0.4);
    ok('정면을 다시 맞추면 다시 앞으로', Math.abs(table.x) < 0.02 && Math.abs(table.yaw) < 0.05, where());

    // ── 단추 ──
    fresh();
    const poke = (id: string, side: Side = 'right'): boolean => {
      const plate = id === 'grip' ? g.signs.handle : g.signs.plates.find((x) => x.id === id);
      if (!plate) return false;
      const to = table.toRoom(plate.center.clone()).toArray();
      put(side, pads ? plus(to, [-0.05, 0.12, 0.12]) : to, pads ? to : undefined);
      if (!pads) emu.pinch(side, NEARLY);
      emu.run(0.12);
      grab(side, true);
      grab(side, false);
      emu.run(0.05);
      return true;
    };
    const lv = g.level;
    poke('level');
    const lv2 = g.level;
    poke('level');
    poke('level');
    ok('난이도 바꾸기', lv !== lv2 && g.level === lv, `${lv} → ${lv2}`);
    aside();
    strike(2, 0, -1, 0.3);
    until();
    const n0 = flow.match.shots;
    poke('again');
    const once = flow.match.shots === n0;
    poke('again');
    aside();
    ok('처음부터: 한 번 더 눌러야', once && n0 > 0 && flow.match.shots === 0, { 전: n0, 후: flow.match.shots });

    // ── 컨트롤러 ──
    pads = true;
    emu.device.primaryInputMode = 'controller';
    aside();
    emu.run(0.2);
    fresh();
    strike(2, 0.3, -0.954, 0.8); // 놓는 데 걸리는 시간 재기
    fresh();
    strike(2, 0.3, -0.954, 0.8);
    s = sent as Shot | null;
    ok('컨트롤러로 치기', !!s && s.stone === 2 && Math.abs(s.dx - 0.3) < 0.06 && Math.abs(s.power - 0.8) < 0.12, s ?? '안 나감');
    until();
    was = { x: table.x, y: table.y, z: table.z, yaw: table.yaw };
    at = room(0, 0.06, 0.29);
    put('right', at);
    emu.run(0.1);
    emu.press('right', 'squeeze', true);
    emu.run(0.05);
    pull('right', at, [0, 0.05, 0]);
    emu.press('right', 'squeeze', false);
    emu.run(0.05);
    ok('컨트롤러 옆 단추로 옮기기', Math.abs(table.y - was.y - 0.05) < 0.01, where());
    aside();
    pads = false;
    emu.device.primaryInputMode = 'hand';
    aside();
    emu.run(0.2);

    // ── 한 판 끝까지 ──
    fresh();
    const keep = g.level;
    g.level = 'normal';
    const rng = makeRng(77);
    let turns = 0;
    while (flow.phase !== 'over' && turns < 60) {
      if (!flow.mine) {
        until();
        continue;
      }
      const best = new Thinker(flow.match, 'hard', rng).choose();
      const before = flow.match.shots;
      strike(best.stone, best.dx, best.dz, best.power, turns % 2 ? 'left' : 'right');
      turns++;
      if (flow.match.shots === before && flow.mine) emu.run(0.2);
      until();
    }
    ok('컴퓨터와 한 판 끝까지', flow.phase === 'over' && flow.match.winner !== null, { 내가친수: turns, 이긴쪽: flow.match.winner, 남은돌: flow.left });
    aside();
    emu.run(0.6);
    const first = flow.match.first;
    poke('again');
    aside();
    ok('다시 하기: 먼저 하는 쪽이 바뀜', flow.match.first === 1 - first && (flow.phase as string) !== 'over', { 전: first, 후: flow.match.first });
    g.level = keep;
    g.shot = real;

    // ── 나가기 ──
    until();
    at = spot(flow.match.stones.find((x) => x.on && x.owner === 0)!.id);
    put('right', at);
    emu.pinch('right', NEARLY);
    emu.run(0.1);
    grab('right', true);
    c = { ...g.counts };
    pull('right', at, [0, 0, 0.09]);
    g.stop();
    for (let i = 0; i < 40 && (g.state as string) !== 'off'; i++) await wait(50);
    ok('당기다 나가도 깨끗이 끝남', (g.state as string) === 'off' && g.held === null && g.counts.shot === c.shot && !document.getElementById('start')!.hidden);
  } catch (e) {
    ok('멈춤', false, e instanceof Error ? (e.stack ?? e.message).slice(0, 500) : String(e));
  } finally {
    console.error = error;
  }
  ok('도는 동안 오류가 없다', errors.length === 0, errors.join(' // '));
  out['결과'] = bad ? `실패 ${bad}가지` : '모두 통과';
  return out;
}
