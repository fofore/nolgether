// 흉내 퀘스트로 친구와 겨루기: ?emu&fake=4&sec=70 으로 열고  await duelTest()
// 모이는 화면에서 고르기, 3·2·1, 시간이 끝나면 손에 든 것도 못 놓기, 등수표, 켜 둔 채로 한 판 더, 넘친 다음, 방이 끝남.
import { Raycaster, Vector3, type Mesh } from 'three';
import { BASKET } from '../numbers.js';
import { CELL } from '../xr/feel.ts';
import { FOOT, HOME } from '../xr/reach.ts';
import type { SignId } from '../xr/signs.ts';
import { NEARLY, type Bench, type Emu } from './emu.ts';
import type { Phase } from '../duel/duel.ts';
import type { FakeRoom } from './fake-room.ts';

type V = [number, number, number];

export async function duelTest(emu: Emu, bench: Bench): Promise<Record<string, string>> {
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
  const until = async (yes: () => boolean): Promise<void> => {
    for (let i = 0; i < 100 && !yes(); i++) await new Promise((r) => setTimeout(r, 50));
  };
  const at = <T extends HTMLElement>(name: string): T => document.querySelector<T>(`[data-at=${name}]`)!;
  const { stage } = bench;
  const { xr } = stage.renderer;
  const duel = bench.duel!;
  const room = duel.link as unknown as FakeRoom;
  const phase = (): Phase => duel.phase;
  try {
    // ── 모이는 화면에서 고르기 ──
    await until(() => !at('roomXr').hidden && !(at('roomXr') as HTMLButtonElement).disabled);
    ok('고르기 전에는 준비됐다고 하지 않는다', !room.mine.ready && room.table!.phase === 'gather' && phase() === 'wait');
    at('roomXr').click();
    await until(() => xr.isPresenting && bench.mixed!.on);
    const m = bench.mixed!;
    const session = xr.getSession();
    const { table } = m.grip;
    const aside = (): void => {
      for (const [side, x] of [['left', -0.5], ['right', 0.5]] as const) {
        emu.pinch(side, 0);
        emu.hand(side, [x, 0.7, 0.25], [x, 0.7, 5]);
      }
      emu.run(0.05);
    };
    const cell = (x: number, y: number, z: number): V => table.toRoom(new Vector3((x - BASKET.w / 2) * CELL, (y - FOOT) * CELL, z * CELL)).toArray();
    const over = (x: number): V => cell(x, HOME.y, HOME.z);
    /** 손끝이 at에 오게 */
    const near = (to: V): void => {
      emu.hand('right', to);
      emu.pinch('right', NEARLY);
      emu.run(0.08);
      const s = m.input.pinchers[1].sample;
      emu.hand('right', [to[0] * 2 - s.px, to[1] * 2 - s.py, to[2] * 2 - s.pz]);
      emu.run(0.08);
    };
    const grab = (on: boolean): void => emu.run(0.1, (k) => emu.pinch('right', on ? NEARLY + (1 - NEARLY) * k : 1 - k * 0.6));
    const carry = (x: number): void => {
      for (let i = 0; i < 100 && bench.game.wait > 0; i++) emu.run(0.03);
      const from = bench.aim;
      near(over(from));
      grab(true);
      emu.run(0.3, (k) => emu.hand('right', over(from + (x - from) * k)));
      emu.run(0.2);
      grab(false);
      aside();
    };
    const poke = (id: SignId): void => {
      near(m.signs.group.localToWorld(m.signs.centre(id, new Vector3())).toArray());
      grab(true);
      grab(false);
      aside();
    };
    /** 지금 보이는 표지판이 눈에서 바구니와 들고 있는 동물을 가리는 자리 */
    const ray = new Raycaster();
    const covered = (): string[] => {
      const signs = m.signs.group.children.filter((c) => c.visible) as Mesh[];
      const eye = new Vector3(emu.device.position.x, emu.device.position.y, emu.device.position.z);
      const lost: string[] = [];
      for (let x = 0; x <= BASKET.w; x++) for (const y of [0.5, 3, 6, 9, 12, HOME.y]) {
        const to = new Vector3(...cell(x, y, 0.5));
        const far = to.distanceTo(eye);
        ray.set(eye, to.sub(eye).normalize());
        ray.far = far - 0.01;
        if (ray.intersectObjects(signs, false).length) lost.push(`${x},${y}`);
      }
      return lost;
    };
    aside();
    m.grip.restore(null);
    m.recentre();
    emu.run(0.2);
    ok('고르면 준비되고 3·2·1', room.mine.ready && phase() === 'count', phase());

    // ── 3·2·1 ──
    const heard = new Set<string>();
    near(over(bench.aim));
    grab(true);
    const early = m.held !== null;
    grab(false);
    aside();
    while (phase() === 'count') {
      heard.add(m.duelText!.big);
      emu.run(0.05);
    }
    emu.run(0.1);
    heard.add(m.duelText!.big);
    ok('세는 동안에는 못 집는다', !early && bench.game.drops === 0);
    ok('숫자가 차례로', [...heard].join('').endsWith('1시작!'), [...heard].join(' '));

    // ── 놓기 ──
    for (const x of [2, 5, 8, 3.5]) carry(x);
    emu.run(0.6);
    ok('집어 놓으면 놓이고, 점수가 간다', bench.game.drops === 4 && room.told.at(-1)?.score === bench.game.score, { 놓은수: bench.game.drops, 점수: bench.game.score });
    ok('남은 시간과 등수', /^\d:\d\d$/.test(m.duelText!.time) && m.duelText!.rows.length === Math.min(5, room.table!.seats.length) && m.duelText!.rows.some((r) => r.me), { 시간: m.duelText!.time, 줄: m.duelText!.rows.map((r) => `${r.place} ${r.name} ${r.score}`) });
    const hidden: string[] = [];
    for (const [size, tilt, yaw] of [[1, 0, 0], [0.5, 0, 0], [0.5, -45, 20], [1, -30, 35], [1, -45, -30], [1.6, 0, 40], [2.5, 0, 0]] as const) {
      m.recentre();
      emu.run(0.1);
      m.grip.restore({ size, tilt, turn: yaw });
      if (size > 1) {
        table.bar.z -= (size - 1) * 0.2;
        table.bar.y -= (size - 1) * 0.4;
      }
      table.update();
      emu.run(0.1);
      const c = covered();
      if (c.length) hidden.push(`${size * 100}% ${tilt} ${yaw}: ${c.length}자리 ${c.slice(0, 4).join(' ')}`);
    }
    ok('표지판이 바구니와 든 동물을 가리지 않는다', !hidden.length, hidden);
    m.grip.restore(null);
    m.recentre();
    emu.run(0.2);

    // 옆으로 돌아가면 표지판이 따라온다
    const { x: ex, y: ey, z: ez } = emu.device.position;
    emu.device.position.set(table.centre.x + 0.52, ey, table.centre.z + 0.25);
    emu.run(1.2);
    const turned = m.signs.group.rotation.y;
    ok('옆으로 돌아가도 사람을 보고, 가리지 않는다', Math.abs(turned - Math.atan2(0.52, 0.25)) < 0.05 && !covered().length, { 방향: +turned.toFixed(2), 가림: covered() });
    emu.device.position.set(ex, ey, ez);
    emu.run(1.2);

    // ── 마지막 10초와 끝 ──
    while (!m.duelText!.last && phase() === 'play') emu.run(0.2);
    emu.run(0.1);
    ok('마지막 10초는 바구니 위에 큰 숫자', m.duelText!.big === '10' && !covered().length, m.duelText!.big);
    poke('quit');
    ok('하는 중의 나가기는 한 번 더', m.on && !room.leaving);
    while (duel.time.left > 2) emu.run(0.1);
    for (let i = 0; i < 40 && bench.game.wait > 0; i++) emu.run(0.03);
    const drops = bench.game.drops;
    near(over(bench.aim));
    grab(true);
    const held = m.held !== null;
    while (phase() === 'play') emu.run(1 / 72);
    emu.run(0.1);
    const cancelled = m.held === null;
    grab(false);
    aside();
    let sec = 0;
    while (!room.final && sec < 5) {
      emu.run(0.1);
      sec += 0.1;
    }
    ok('시간이 끝나면 들고 있던 것도 못 놓는다', held && cancelled && bench.game.drops === drops);
    ok('내려앉은 다음 마지막 점수를 보낸다', sec < 2.6 && room.final?.score === bench.game.score, { 초: +sec.toFixed(1), 점수: room.final?.score });

    // ── 등수표, 한 판 더 ──
    while (room.table!.phase !== 'result') emu.run(0.1);
    emu.run(2);
    const { card } = m.duelText!;
    ok('등수표', card !== null && card.rows.length === room.table!.seats.length && !covered().length, card?.title);
    const { game } = bench;
    poke('again');
    const asked = room.mine.again && m.duelText!.card?.asked === true;
    emu.run(1.2);
    ok('한 판 더: 켜 둔 채로 새 바구니', asked && m.on && xr.getSession() === session && bench.game !== game && phase() === 'count' && !m.duelText!.card, { 단계: phase(), 글: m.duelText!.big });

    // ── 넘치면 구경하다가 결과 ──
    while (phase() !== 'play') emu.run(0.1);
    const most = { 세모: 0, 그리기: 0, 마리: 0 };
    let n = 0;
    while (!bench.game.over && phase() === 'play' && n++ < 300) {
      // 이리저리 놓아 금방 넘치게
      const key = n % 4 < 2 ? 'ArrowLeft' : 'ArrowRight';
      dispatchEvent(new KeyboardEvent('keydown', { key }));
      emu.run(0.08 * (n % 5));
      dispatchEvent(new KeyboardEvent('keyup', { key }));
      dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      emu.run(0.3);
      const { triangles, calls } = stage.renderer.info.render;
      if (triangles / 2 > most.세모) Object.assign(most, { 세모: triangles / 2, 그리기: calls / 2, 마리: bench.game.pieces.length });
    }
    const full = bench.game.over;
    emu.run(5);
    ok('넘치면 친구들의 점수를 본다', full && phase() === 'out' && m.duelText!.rows.length === room.table!.seats.length && room.mine.out === true && !covered().length, { 놓은수: bench.game.drops, 점수: bench.game.score, 남은시간: m.duelText!.time, '한 눈에 가장 많이': most });
    while (room.table!.phase !== 'result') emu.run(0.2);
    emu.run(2);
    ok('다 끝나면 등수표', m.duelText!.card !== null && room.final?.score === bench.game.score, m.duelText!.card?.title);

    // ── 방이 끝남 ──
    room.finish();
    emu.run(0.3);
    ok('방이 끝나면 안경 안에서 알려 준다', m.on && m.duelText!.card?.title === '게임이 끝났어요');
    poke('quit');
    await until(() => !m.on);
    await until(() => document.title === '대기실');
    ok('나가면 대기실로', !m.on && document.title === '대기실');
  } catch (e) {
    ok('멈춤', false, e instanceof Error ? (e.stack ?? e.message).slice(0, 700) : String(e));
  } finally {
    console.error = error;
  }
  ok('도는 동안 오류가 없다', errors.length === 0, errors.join(' // '));
  out['결과'] = bad ? `실패 ${bad}가지` : '모두 통과';
  return out;
}
