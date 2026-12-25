// 흉내 퀘스트로 처음부터 끝까지: 켜기, 두 손으로 집어 놓기, 떨리는 손, 멀리서 집기, 취소, 메뉴, 크기와 기울기마다, 단추, 컨트롤러, 한 판 끝까지, 다시 하기, 나갔다가 다시 들어오기.
import { Euler, Vector3 } from 'three';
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
    const { place } = m;
    const eye = emu.device.position;
    ok('혼합현실 켜기', m.on && xr.isPresenting);

    // ── 도구 ──
    const room = (x: number, y: number, z: number): V => place.toRoom(new Vector3((x - BASKET.w / 2) * CELL, (y - FOOT) * CELL, z * CELL)).toArray();
    const over = (x: number): V => room(x, HOME.y, HOME.z);
    ok('바구니가 앞에, 동물이 눈보다 조금 아래에', Math.abs(eye.z - place.at.z - 0.56) < 0.03 && over(5)[1] < eye.y + 0.05 && over(5)[1] > eye.y - 0.2, { 앞: +(eye.z - place.at.z).toFixed(2), 책상: +place.at.y.toFixed(2), 동물: +over(5)[1].toFixed(2), 눈: eye.y });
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
    /** 손끝이 닿기 직전까지 오므린다. 흉내 손은 오므리면 손끝이 몇 cm 밀리므로, 손끝이 at에 오게 맞춘다 */
    const near = (side: Side, at?: Spot): void => {
      if (!pads) emu.pinch(side, NEARLY);
      emu.run(0.08);
      if (!at || pads) return;
      const s = m.input.pinchers[side === 'left' ? 0 : 1].sample;
      put(side, plus(at, plus(at, [s.px, s.py, s.pz], -1)));
      emu.run(0.08);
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
      put(side, from, room(was, 7, HOME.z));
      near(side);
      grab(side, true);
      const far = m.held?.carry.far === true;
      emu.run(0.6, (k) => put(side, from, room(was + (x - was) * k, 7, HOME.z)));
      emu.run(0.3);
      const to = x + (x - bench.aim);
      emu.run(0.5, () => put(side, from, room(to, 7, HOME.z)));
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
      place.size = size;
      place.turn.setFromEuler(new Euler((tilt * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ'));
      // 커지고 앞으로 기울면 사람이 물러나 앉은 만큼 멀리
      place.at.z -= Math.sin((tilt * Math.PI) / 180) * 0.3 * size;
      if (size > 1) {
        place.at.z -= (size - 1) * 0.2;
        place.at.y -= (size - 1) * 0.4;
      }
      place.changed();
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
    for (const [size, tilt, yaw] of [[0.5, 0, 0], [0.5, 45, 20], [1, 25, -30], [1.6, 0, 40], [2.5, 0, 0], [2.5, 45, 0]] as const) {
      fresh();
      pose(size, tilt, yaw);
      const name = `${size * 100}%, 기울기 ${tilt}도, 돌리기 ${yaw}도`;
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
    place.size = 1;
    m.recentre();
    emu.run(0.4);
    ok('정면을 다시 맞추면 앞에 똑바로', Math.abs(place.at.x) < 0.02 && Math.abs(place.turn.x) + Math.abs(place.turn.y) < 0.03);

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
