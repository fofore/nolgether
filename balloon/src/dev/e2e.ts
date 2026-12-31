// 흉내 퀘스트로 처음부터 끝까지: 켜기, 여러 쪽에서 느리게와 아주 빠르게 치기, 두 손, 얹기, 컨트롤러, 두 손으로 코트 맞추기, 단추, 메타 메뉴, 한 판 끝까지, 나갔다 들어오기.
import { Vector3 } from 'three';
import type { Game } from '../game.ts';
import { COURT, RULES, ballAt, ready, type Hit } from '../sim/index.js';
import { FRAME, HIGH, TOP } from '../view/court.ts';
import { NEARLY, type Emu, type Side, type Spot } from './emu.ts';

type V = [number, number, number];
const plus = (a: Spot, b: Spot, k = 1): V => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];
const n2 = (v: number): number => +v.toFixed(2);
const unit = (v: Spot): V => new Vector3(v[0], v[1], v[2]).normalize().toArray();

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
  const mine = localStorage.getItem('balloon.table');
  localStorage.removeItem('balloon.table');
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  try {
    // ── 켜기 ──
    if (find()?.state === 'xr') find()!.stop();
    await wait(50);
    const enter = async (): Promise<Game> => {
      xrButton.click();
      for (let i = 0; i < 100 && find()?.state !== 'xr'; i++) await wait(50);
      aside();
      emu.run(0.6);
      return find()!;
    };
    let pads = false;
    const aside = (which: readonly Side[] = ['left', 'right']): void => {
      for (const side of which) {
        const x = side === 'left' ? -0.7 : 0.7;
        if (pads) {
          emu.pad(side, [x, 0.6, 0.25], [x, 0.6, -5]);
          emu.press(side, 'trigger', false);
        } else {
          emu.pinch(side, 0);
          emu.hand(side, [x, 0.6, 0.25]);
        }
      }
      emu.run(0.1);
    };
    const g = await enter();
    ok('혼합현실 켜기', g.state === 'xr' && g.scene.background === null, g.state);
    const { flow } = g;
    const { table } = g.grip;
    const eye = emu.device.position;
    ok('코트가 앞에, 눈 아래에', table.centre.y < eye.y - 0.3 && table.centre.z < eye.z - 0.3 && Math.abs(table.centre.x - eye.x) < 0.05, { 가운데: table.centre.toArray().map(n2), 크기: table.size });

    // ── 도구 ──
    const room = (x: number, y: number, z: number): V => table.toRoom(new Vector3(x, y + TOP, z)).toArray();
    const ball = (): V => {
      const b = ballAt(flow.match, flow.match.t, { x: 0, y: 0, z: 0 });
      return room(b.x, b.y, b.z);
    };
    const hits: Hit[] = [];
    const old = g.event.bind(g);
    g.event = (e) => {
      if (e.type === 'hit') hits.push(e.hit);
      old(e);
    };
    const put = (side: Side, at: Spot, to?: Spot): void => {
      if (pads) emu.pad(side, at, to ?? plus(at, [0, 0, -1]));
      else emu.hand(side, at, to);
    };
    /** 새 판: 풍선이 떠서 기다린다 */
    const fresh = (): void => {
      aside();
      flow.begin();
      emu.run(0.3);
      hits.length = 0;
    };
    /** 앞을 가리킨 손의 한가운데(가운뎃손가락 뿌리)가 꼬집는 점에서 벗어난 만큼: 손 가운데로 풍선을 치게 */
    const heart: Record<Side, V> = { left: [0, 0, 0], right: [0, 0, 0] };
    for (const [i, side] of (['left', 'right'] as const).entries()) {
      const at: V = [i ? 0.5 : -0.5, 0.6, 0.2];
      put(side, at, plus(at, [0, 0, -1]));
      emu.run(0.05);
      const m = g.xr.pinchers[i]!.joints!.mats;
      heart[side] = plus([m[11 * 16 + 12]!, m[11 * 16 + 13]!, m[11 * 16 + 14]!], at, -1);
    }
    /** 풍선을 dir 쪽으로 speed(m/s)로 지나가며 친다. 풍선 앞뒤로 long미터씩, off만큼 비켜서 */
    const whack = (side: Side, dir: Spot, speed: number, long = 0.4, off: Spot = [0, 0, 0]): Hit[] => {
      const d = unit(dir);
      const aim = pads ? off : plus(off, heart[side], -1);
      let b = plus(ball(), aim);
      const n = hits.length;
      // 치러 가는 동안 풍선을 건드리지 않게 손을 잠깐 감췄다가
      const set = (on: boolean): void => {
        const hand = pads ? emu.device.controllers[side]! : emu.device.hands[side]!;
        hand.connected = on;
      };
      set(false);
      emu.run(1 / 72);
      put(side, plus(b, d, -long));
      set(true);
      emu.run(1 / 24);
      emu.run((long * 2) / speed, (k) => {
        // 떠 있거나 떨어지는 풍선을 눈으로 따라가며 친다
        if (hits.length === n) b = plus(ball(), aim);
        put(side, plus(b, d, long * (2 * k - 1)));
      });
      emu.run(0.25);
      return hits.slice(n).filter((h) => h.by === 0);
    };

    // ── 여러 쪽에서, 느리게와 아주 빠르게 ──
    const ways: readonly (readonly [string, V, (h: Hit) => boolean])[] = [
      ['밑에서 위로', [0, 1, 0], (h) => h.kind === 'tap' && h.lz > 0],
      ['앞으로', [0, 0, -1], (h) => h.kind === 'over' && Math.abs(h.lx) < 0.24],
      ['앞으로 올려', [0, 0.7, -0.7], (h) => h.kind === 'over'],
      ['오른쪽 앞으로', [0.6, 0.1, -0.8], (h) => h.kind === 'over' && h.lx > 0.05],
      ['왼쪽 앞으로', [-0.6, 0.1, -0.8], (h) => h.kind === 'over' && h.lx < -0.05],
      ['오른쪽으로', [1, 0, 0], (h) => h.lx > 0.03],
      ['왼쪽으로', [-1, 0, 0], (h) => h.lx < -0.03],
      ['내 쪽으로', [0, 0, 1], (h) => h.lz > 0.2],
      ['위에서 앞으로', [0, -0.7, -0.7], (h) => h.kind === 'over'],
    ];
    const all = (what: string): void => {
      const wrong: string[] = [];
      const spun: string[] = [];
      const power: Record<string, number[]> = {};
      let n = 0;
      for (const [name, dir, right] of ways)
        for (const side of ['left', 'right'] as const)
          for (const speed of [0.7, 1.5, 4, 9]) {
            fresh();
            const h = whack(side, dir, speed);
            n++;
            for (const x of h) if (x.bend || x.dive) spun.push(`${name} ${side} ${speed}m/s: 휨 ${n2(x.bend ?? 0)} 위 ${n2(x.dive ?? 0)}`);
            if (h.length !== 1 || !right(h[0]!)) wrong.push(`${name} ${side} ${speed}m/s: ${h.length}번 ${h.map((x) => `${x.kind} ${n2(x.lx)},${n2(x.lz)}`).join('/')}`);
            else if (name === '앞으로') (power[side] ??= []).push(n2(h[0]!.power));
          }
      ok(`${what}: 아홉 쪽, 0.7~9m/s, 언제나 딱 한 번`, wrong.length === 0, wrong.length ? wrong.slice(0, 12) : { 해본것: n, 앞으로친세기: power });
      ok(`${what}: 가운데를 친 것은 어느 쪽으로 어떻게 쳐도 안 돈다`, spun.length === 0, spun.slice(0, 12));
      const grows = Object.values(power).every((p) => p.every((v, i) => !i || v >= p[i - 1]!) && p[0]! < 0.35 && p.at(-1) === 1);
      ok(`${what}: 빠를수록 세고, 아주 빨라도 1까지`, grows, power);
    };
    // ── 회전: 풍선의 오른쪽, 왼쪽, 위를 일부러 친다 ──
    // 손을 옆으로 조금씩 더 비켜 가며, 풍선에 닿는 끝자리까지
    const spins = (what: string): void => {
      const seen: Record<string, string[]> = {};
      const wrong: string[] = [];
      for (const side of ['left', 'right'] as const)
        for (const [name, way] of [['오른쪽', [1, 0, 0]], ['왼쪽', [-1, 0, 0]], ['위', [0, 1, 0]]] as const) {
          const got: number[] = [];
          let edge = 0;
          for (let off = 0; off <= 0.24; off += 0.01) {
            fresh();
            if (name === '위') {
              // 윗 회전은 내리칠 때 다 걸린다: 한 번 띄운 풍선이 그물 앞에 높이 떠 있는 것으로
              const { match: m } = flow;
              m.touches = 1;
              Object.assign(m.flight, { hover: 0.42 });
              m.flight.leg.z = 0.2;
              emu.run(0.05);
            }
            const [h] = whack(side, [0, 0, -1], name === '위' ? 3.4 : 2.4, 0.3, plus([0, 0, 0], way, off));
            if (!h) {
              if (off > 0.09) break;
              continue;
            }
            edge = off;
            const turn = name === '위' ? (h.dive ?? 0) : (h.bend ?? 0) / -way[0];
            got.push(turn);
            if (off <= 0.03 && (h.bend || h.dive)) wrong.push(`${side} ${name} ${n2(off)}: 가운데인데 돈다 ${n2(h.bend ?? 0)} ${n2(h.dive ?? 0)}`);
            if (turn < 0) wrong.push(`${side} ${name} ${n2(off)}: 거꾸로 휜다`);
          }
          // 닿는 끝자리 3cm 안에서는 언제나 넉넉히
          const last = got.slice(-3);
          if (!last.every((v) => v > (name === '위' ? 0.4 : 0.1))) wrong.push(`${side} ${name} 끝자리 ${last.map(n2)}`);
          seen[`${side} ${name}`] = [`끝 ${n2(edge)}m`, ...got.map((v) => String(n2(v)))];
        }
      ok(`${what}: 옆과 위를 치면 언제나 돈다`, wrong.length === 0, wrong.length ? { 틀린것: wrong, 본것: seen } : seen);
    };

    all('손');
    spins('손');

    // ── 옆으로 비켜 간 손 ──
    fresh();
    ok('비켜 간 손은 안 친다', whack('right', [0, 0, -1], 2, 0.4, [0.3, 0, 0]).length === 0);

    // ── 두 손으로 번갈아: 띄우고, 내리치기 ──
    fresh();
    whack('left', [0, 1, -0.2], 0.8, 0.25);
    aside(['left']);
    for (let i = 0; i < 80 && !ready(flow.match); i++) emu.run(1 / 72);
    const lit = ready(flow.match);
    const s = whack('right', [0, -0.35, -1], 3.2, 0.3);
    ok('왼손으로 띄우고 오른손으로 내리치기', lit && s[0]?.kind === 'smash' && hits.length >= 2, { 빛남: lit, 친것: hits.map((h) => h.kind) });

    // ── 얹기 ──
    fresh();
    flow.match.flight.hover = 0;
    let c = { ...g.counts };
    put('right', plus(room(0, 0.16, 0.3), [0, 0, 0]), pads ? undefined : plus(room(0, 0.16, 0.3), [0, 0, -1]));
    emu.run(0.05);
    let rested = 0;
    for (let i = 0; i < 200 && !hits.length; i++) {
      emu.run(1 / 72);
      if (flow.held) rested++;
    }
    ok('가만히 받친 손에는 얹혔다가 저절로 톡', g.counts.rests === c.rests + 1 && hits.length === 1 && hits[0]!.kind === 'tap' && Math.abs(rested / 72 - RULES.rest) < 0.05, { 얹힌초: n2(rested / 72), 친것: hits.map((h) => h.kind) });
    const first = hits.length;
    emu.run(0.35);
    ok('저절로 뜬 풍선을 같은 손이 바로 또 치지 않는다', hits.length === first);

    fresh();
    flow.match.flight.hover = 0;
    c = { ...g.counts };
    const palm = plus(room(0, 0.16, 0.3), [0, 0, 0]);
    put('left', palm, plus(palm, [0, 0, -1]));
    for (let i = 0; i < 200 && !flow.held; i++) emu.run(1 / 72);
    const got = flow.held;
    const up = 0.12;
    emu.run(0.09, (k) => put('left', plus(palm, [0, up * k, -up * k]), plus(plus(palm, [0, up * k, -up * k]), [0, 0, -1])));
    ok('얹은 풍선을 앞으로 올려 보내기', got && hits.length === 1 && hits[0]!.kind === 'over', { 얹힘: got, 친것: hits.map((h) => `${h.kind} ${n2(h.power)}`) });

    // ── 손이 사라졌다가 다른 곳에 나타나도 ──
    fresh();
    const b0 = ball();
    put('right', plus(b0, [0, 0, 0.4]));
    emu.run(0.1);
    emu.device.hands.right!.connected = false;
    emu.run(0.1);
    put('right', plus(b0, [0, 0, -0.4]));
    emu.device.hands.right!.connected = true;
    emu.run(0.2);
    ok('사라졌다 나타난 손은 그사이의 길로 치지 않는다', hits.length === 0);

    // ── 두 손으로 코트 맞추기 ──
    const rim = (x: number): V => table.toRoom(new Vector3(x * (COURT.w + FRAME), HIGH, 0)).toArray();
    const both = (to: number, sec = 0.6, during?: () => void): void => {
      const [L, R] = [rim(-1), rim(1)];
      put('left', L);
      put('right', R);
      for (const h of ['left', 'right'] as const) emu.pinch(h, NEARLY);
      emu.run(0.3);
      emu.run(0.12, (k) => (['left', 'right'] as const).forEach((h) => emu.pinch(h, NEARLY + (1 - NEARLY) * k)));
      emu.run(0.1);
      const wide = (R[0] - L[0]) * (to / table.size - 1) * 0.5;
      emu.run(sec, (k) => {
        put('left', plus(L, [-wide * k, 0, 0]));
        put('right', plus(R, [wide * k, 0, 0]));
      });
      emu.run(0.3);
      during?.();
      emu.run(0.12, (k) => (['left', 'right'] as const).forEach((h) => emu.pinch(h, 1 - k)));
      emu.run(0.1);
      aside();
    };
    fresh();
    const ask = { 전: 0, 후: 0 };
    put('left', rim(-1));
    put('right', rim(1));
    for (const h of ['left', 'right'] as const) emu.pinch(h, NEARLY);
    emu.run(0.35);
    out['코트에 손을 대면'] = [...g.grip.view.words].join(' / ');
    aside();
    for (const [size, word] of [[0.5, '작게'], [2.5, '크게']] as const) {
      fresh();
      // 상대에게 넘긴 뒤, 풍선이 나는 동안
      whack('right', [0, 0.3, -1], 0.8);
      aside();
      let t0 = 0;
      let moving = false;
      both(size * (size < 1 ? 0.8 : 1.1), 0.7, () => {
        t0 = flow.match.t;
        emu.run(0.5);
        ask.후 = flow.match.t - t0;
        moving = g.grip.hands.moving;
      });
      ok(`두 손으로 ${word} (${size * 100}%), 그동안 풍선은 기다림`, moving && Math.abs(table.size - size) < 0.03 && ask.후 < 0.01, { 크기: n2(table.size), 그동안흐른초: n2(ask.후) });
      const t1 = flow.match.t;
      emu.run(0.3);
      const slow = flow.match.t - t1;
      emu.run(1);
      const t2 = flow.match.t;
      emu.run(0.3);
      ok(`${word} 맞춘 뒤 서서히 이어짐`, slow < 0.12 && flow.match.t - t2 > 0.28, { 처음: n2(slow), 나중: n2(flow.match.t - t2) });
      // 이 크기에서도 같은 손놀림이 같은 공이 된다
      const seen: string[] = [];
      let same = true;
      for (const [name, dir, right] of ways.slice(0, 5)) {
        fresh();
        const h = whack('right', dir, 1.5, 0.35 * Math.max(1, table.size * 0.7));
        same &&= h.length === 1 && right(h[0]!);
        seen.push(`${name} ${h.map((x) => `${x.kind} ${n2(x.power)}`).join('/')}`);
      }
      ok(`${size * 100}%에서 치기`, same, seen);
    }
    g.grip.restore({ size: 1, tilt: 0, turn: 0 });
    g.grip.settled();
    g['recentre']();
    aside();
    emu.run(0.5);

    // ── 풍선이 내 쪽에 있으면 코트를 못 잡는다 ──
    fresh();
    whack('right', [0, 1, 0], 0.7, 0.2);
    const was = table.size;
    const mineNow = g['busy'];
    both(1.6, 0.4);
    ok('풍선이 내 쪽에 있을 때는 코트를 못 잡는다', mineNow && Math.abs(table.size - was) < 1e-6, { 내쪽: mineNow, 크기: n2(table.size), 친것: hits.map((h) => h.kind), 남은: n2(flow.left) });

    // ── 단추 ──
    const poke = (id: string, side: Side = 'right'): boolean => {
      const plate = g.signs.plates.find((x) => x.id === id);
      if (!plate) return false;
      const to = plate.center.toArray();
      if (pads) put(side, plus(to, [-0.05, 0.12, 0.16]), to);
      else put(side, to);
      const press = (on: boolean): void => {
        if (pads) {
          emu.press(side, 'trigger', on);
          emu.run(0.06);
        } else emu.run(0.12, (k) => emu.pinch(side, on ? NEARLY + (1 - NEARLY) * k : 1 - k * 0.6));
      };
      if (!pads) emu.pinch(side, NEARLY);
      emu.run(0.15);
      press(true);
      press(false);
      emu.run(0.05);
      return true;
    };
    const buttons = (what: string): void => {
      fresh();
      const lv = g.level;
      const found = poke('level');
      const lv2 = g.level;
      poke('level');
      poke('level');
      ok(`${what}: 난이도 바꾸기`, found && lv !== lv2 && g.level === lv, `${lv} → ${lv2} → ${g.level}`);
      fresh();
      whack('right', [0, 0, -1], 1);
      aside();
      const m = flow.match;
      poke('again');
      const once = flow.match === m;
      poke('again');
      aside();
      ok(`${what}: 처음부터는 한 번 더 눌러야`, once && flow.match !== m && flow.waiting);
    };
    buttons('손');

    // ── 메타 메뉴 ──
    fresh();
    flow.match.flight.hover = 0;
    put('right', palm, plus(palm, [0, 0, -1]));
    for (let i = 0; i < 200 && !flow.held; i++) emu.run(1 / 72);
    const had = flow.held;
    emu.device.updateVisibilityState('visible-blurred');
    emu.run(0.1);
    const tm = flow.match.t;
    emu.run(0.5);
    const frozen = g.paused && flow.match.t === tm && !flow.held;
    aside();
    emu.device.updateVisibilityState('visible');
    emu.run(0.2);
    const ramp = flow.match.t - tm;
    emu.run(0.6);
    ok('메타 메뉴가 뜨면 놓고 멈췄다가 서서히 이어짐', had && frozen && !g.paused && ramp < 0.08 && flow.match.t - tm > 0.1, { 처음: n2(ramp), 나중: n2(flow.match.t - tm) });

    // ── 컨트롤러 ──
    pads = true;
    emu.device.primaryInputMode = 'controller';
    aside();
    emu.run(0.3);
    all('컨트롤러');
    spins('컨트롤러');
    buttons('컨트롤러');
    pads = false;
    emu.device.primaryInputMode = 'hand';
    aside();
    emu.run(0.3);

    // ── 한 판 끝까지: 두 손으로 띄우고 넘기고 내리치기 ──
    const keep = g.level;
    g.level = 'easy';
    fresh();
    const kinds: Record<string, number> = {};
    let loops = 0;
    while (!flow.over && loops++ < 4000) {
      if (!flow.mine || !flow.open) {
        emu.run(0.05);
        continue;
      }
      const { match: m } = flow;
      const side: Side = loops % 2 ? 'left' : 'right';
      if (m.touches === 0) {
        if (ball()[1] > room(0, 0.42, 0)[1] && !flow.waiting) {
          emu.run(0.04);
          continue;
        }
        whack(side, [0, 1, -0.1], 1.6, 0.22);
      } else if (ready(m)) whack(side, [((loops * 7) % 5) * 0.15 - 0.3, -0.35, -1], 3.5, 0.3);
      else if (ball()[1] < room(0, 0.3, 0)[1] && flow.left < 0.5) whack(side, [((loops * 7) % 5) * 0.15 - 0.3, 0.4, -1], 2, 0.3);
      else emu.run(0.03);
      aside([side]);
    }
    for (const h of hits) if (h.by === 0) kinds[h.kind] = (kinds[h.kind] ?? 0) + 1;
    aside();
    ok('컴퓨터와 한 판 끝까지', flow.over && flow.match.score.includes(RULES.goal), { 점수: flow.match.score.join(' : '), 내가친것: kinds, 초: n2(flow.match.t) });
    emu.run(2.2);
    const card = g.signs.plates.map((x) => x.id);
    poke('again');
    aside();
    ok('쪽지에서 다시 하기', flow.waiting && flow.match.score.join() === '0,0', card);
    g.level = keep;

    // ── 나갔다 들어오기 ──
    whack('right', [0, 0, -1], 1);
    aside();
    flow.match.score = [2, 1];
    g.grip.table.setSize(1.3);
    g.grip.settled();
    poke('quit');
    const stay = g.state === 'xr';
    poke('quit');
    for (let i = 0; i < 40 && (g.state as string) === 'xr'; i++) await wait(50);
    const left = !document.getElementById('start')!.hidden;
    ok('나가기는 한 번 더 눌러야, 시작 화면으로', stay && (g.state as string) !== 'xr' && left, { 상태: g.state, 단추: xrButton.textContent });
    const kept = localStorage.getItem('balloon.table');
    g.startScreen();
    const plain = g.grip.saved.size;
    emu.run(0.1);
    g.stop();
    await enter();
    ok('다시 들어오면 점수와 크기 그대로, 보통 화면은 늘 100%', flow.match.score.join() === '2,1' && Math.abs(table.size - 1.3) < 0.01 && plain === 1, { 적힌것: kept, 점수: flow.match.score, 화면: plain });
    g.event = old;
    g.stop();
    for (let i = 0; i < 40 && (g.state as string) === 'xr'; i++) await wait(50);
  } catch (e) {
    ok('멈춤', false, e instanceof Error ? (e.stack ?? e.message).slice(0, 500) : String(e));
  } finally {
    console.error = error;
    if (mine === null) localStorage.removeItem('balloon.table');
    else localStorage.setItem('balloon.table', mine);
  }
  ok('도는 동안 오류가 없다', errors.length === 0, errors.join(' // '));
  out['결과'] = bad ? `실패 ${bad}가지` : '모두 통과';
  return out;
}

