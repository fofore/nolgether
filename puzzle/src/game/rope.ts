// 겨루기의 밧줄: 두 그루터기 위의 동물이 양끝을 당기고, 리본 매듭이 더 당긴 쪽으로 온다. 매듭이 그루터기에 닿으면 끝.
// 그루터기의 테두리가 그 사람의 색이다. 한 덩어리로 한 번에 그리고, 동물은 판의 동물들과 함께 그린다.
import * as THREE from 'three';
import type { Critter } from '../dragon/animals.ts';
import { Clay, blend, dim, rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL, clamp } from '../dragon/numbers.ts';
import type { Shared } from '../dragon/skin.ts';
import { ANIMALS } from '../sim/kinds.js';

const V = THREE.Vector3;
/** 두 그루터기의 사이 (가운데에서 가운데까지, 미터) */
export const LONG = 0.35; // 임시값
const STUMP = 0.024;
/** 매듭이 가운데에서 끝까지 가는 길이 */
const TRAVEL = LONG / 2 - STUMP - 0.012;
/** 밧줄의 높이와, 동물 앞으로 나온 만큼 */
const UP = BOARD.top + 0.014;
const OUT = 0.016;
/** 꼬임 하나의 길이 */
const TWIST = 0.0135;
/** 조각마다의 몫: 0 밧줄(꼬임만큼 미끄러진다), 1 매듭, 2 그루터기, 3 내 색, 4 상대 색 */
type Part = 0 | 1 | 2 | 3 | 4;

function shape(): THREE.BufferGeometry {
  const m = new Clay();
  const parts: number[] = [];
  const as = (p: Part, build: () => void): void => {
    build();
    while (parts.length < m.count) parts.push(p);
  };
  const [tan, deep] = [rgb(0xe2bd84), rgb(0x9c6f3d)];
  as(0, () => {
    // 세 가닥이 꼬인 줄
    const t0 = m.triangles;
    const [n, w] = [140, 9];
    const half = LONG / 2 + TWIST;
    for (let i = 0; i <= n; i++) {
      const x = -half + (i / n) * half * 2;
      for (let j = 0; j <= w; j++) {
        const a = (j / w) * Math.PI * 2;
        const k = Math.abs(Math.cos(1.5 * (a + (x / TWIST) * ((Math.PI * 2) / 3))));
        const r = 0.0042 * (0.72 + 0.4 * k);
        m.add([x, UP + Math.cos(a) * r, OUT + Math.sin(a) * r], blend(deep, tan, k ** 0.7), 0.75);
        if (i && j) {
          const o = i * (w + 1) + j;
          m.quad(o - w - 2, o - 1, o, o - w - 1);
        }
      }
    }
    m.shade(t0);
  });
  as(1, () => {
    const [red, dark, gold] = [rgb(0xf0503c), rgb(0xb42c2a), rgb(0xffcf55)];
    const c = (n: V3): V3 => blend(dark, red, clamp(n[1] * 0.6 + 0.65));
    const z = OUT + 0.003;
    for (const s of [-1, 1]) {
      m.ball([s * 0.0125, UP + 0.004, z], [0.0115, 0.0078, 0.0062], c, 0.4, 10, 0, 0, [0, s * -0.25, s * 0.28]);
      m.ball([s * 0.0065, UP - 0.0095, z + 0.001], [0.0042, 0.0105, 0.003], c, 0.45, 7, 0, 0, [0, 0, s * 0.42]);
    }
    m.ball([0, UP, z + 0.002], [0.0062, 0.0068, 0.0066], gold, 0.3, 9);
  });
  const stump = (x: number, own: Part): void => {
    const [bark, wood, ring] = [rgb(0x6a4630), rgb(0xd9ab72), rgb(0xb98550)];
    const turn = (r: number, y: number, c: V3, rough: number, wave = 0): number[] => {
      const o: number[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const k = r * (1 + wave * Math.sin(a * 7));
        o.push(m.add([x + Math.cos(a) * k, y, Math.sin(a) * k], c, rough));
      }
      return o;
    };
    const stack = (rows: number[][]): void => rows.forEach((row, j) => j && row.forEach((o, i) => i && m.quad(rows[j - 1]![i - 1]!, row[i - 1]!, o, rows[j - 1]![i]!)));
    as(2, () => {
      const t0 = m.triangles;
      stack([turn(STUMP * 1.2, 0, dim(bark, 0.6), 0.8, 0.07), turn(STUMP * 1.05, 0.006, bark, 0.8, 0.05), turn(STUMP, 0.014, bark, 0.8, 0.04)]);
      m.shade(t0);
      const t1 = m.triangles;
      stack([turn(STUMP * 0.93, BOARD.top, wood, 0.6), turn(STUMP * 0.66, BOARD.top, ring, 0.6), turn(STUMP * 0.6, BOARD.top, wood, 0.6), turn(STUMP * 0.3, BOARD.top, ring, 0.6), turn(0.0001, BOARD.top, wood, 0.6)]);
      m.shade(t1);
    });
    // 테두리: 그 사람의 색
    as(own, () => {
      const t0 = m.triangles;
      const white = rgb(0xffffff);
      stack([turn(STUMP, 0.0135, dim(white, 0.7), 0.4, 0.03), turn(STUMP * 1.08, 0.0155, white, 0.35), turn(STUMP * 1.08, 0.0205, white, 0.35), turn(STUMP * 0.92, BOARD.top + 0.0004, white, 0.35)]);
      m.shade(t0);
    });
  };
  stump(-LONG / 2, 3);
  stump(LONG / 2, 4);
  const g = m.build();
  g.setAttribute('aPart', new THREE.BufferAttribute(new Uint8Array(parts), 1));
  return g;
}

/** 어느 쪽: 0 나, 1 상대 */
export type End = 0 | 1;

export class Rope {
  readonly mesh: THREE.Mesh;
  /** 두 동물이 선 자리 (판 기준) */
  readonly ends = [new V(), new V()] as const;
  /** 양끝에서 당기는 동물: 토끼와 개구리 */
  private readonly pullers: readonly [Critter, Critter];
  private readonly u = { uKnot: { value: 0 }, uBuzz: { value: 0 }, uUp: { value: 0 }, uPlace: { value: new THREE.Matrix4() }, uMine: { value: new THREE.Color(0x7fddb6) }, uTheirs: { value: new THREE.Color(0xff8a6b) } };
  /** 매듭이 있을 곳과 지금 있는 곳, 빠르기: 1 = 내 쪽 끝 */
  private goal = 0;
  private at = 0;
  private v = 0;
  private buzz = 0;
  private time = 0;
  /** 막 당긴 힘, 눈 깜빡임까지, 뛰어오른 높이 */
  private readonly heave = [0, 0];
  private readonly wink = [2, 3.4];
  private readonly hop = [0, 0];
  private readonly rise = [0, 0];
  /** 이긴 쪽. 끝나면 둘 다 뛰고, 이긴 쪽이 더 높이 뛴다 */
  won: End | -1 | null = null;

  constructor(shared: Shared) {
    const mat = claySkin(shared, false);
    const old = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      old.call(mat, s, r);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = `attribute float aPart;\nuniform float uKnot;\nuniform float uBuzz;\nuniform float uUp;\nuniform float uTime;\nuniform mat4 uPlace;\nvarying float vPart;\n${s.vertexShader
        .replace(
          'vLook = aLook;',
          `vLook = aLook;
	vPart = aPart;
	float slide = - uKnot * ${TRAVEL.toFixed(4)};
	if ( aPart < 0.5 ) transformed.x += mod( slide, ${TWIST.toFixed(4)} );
	else if ( aPart < 1.5 ) transformed.x += slide;
	// 그루터기는 밑동을 두고 키만 자란다
	transformed.y += uUp * step( 0.001, position.y );
	// 당길 때마다 줄이 떨린다: 매듭 가까이가 가장 크게
	if ( aPart < 1.5 ) {
		float far = abs( ( aPart < 0.5 ? transformed.x : slide ) ) / ${(LONG / 2).toFixed(4)};
		transformed.y += uBuzz * ( 1.0 - far * far ) * sin( uTime * 46.0 + transformed.x * 40.0 * ( 1.0 - step( 0.5, aPart ) ) ) * 0.004;
	}`,
        )
        .replace('vAt = transformed;', 'vAt = ( uPlace * vec4( transformed, 1.0 ) ).xyz;')}`;
      s.fragmentShader = `uniform vec3 uMine;\nuniform vec3 uTheirs;\nvarying float vPart;\n${s.fragmentShader.replace('float roughnessFactor = vLook.x;', 'if ( vPart > 2.5 ) diffuseColor.rgb *= vPart < 3.5 ? uMine : uTheirs;\n	float roughnessFactor = vLook.x;')}`;
    };
    mat.customProgramCacheKey = () => 'clay-rope';
    this.mesh = new THREE.Mesh(shape(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const one = (k: 'rabbit' | 'frog', seed: number): Critter => ({ kind: ANIMALS.indexOf(k), x: 0, y: BOARD.top, z: 0, joy: 0, ax: 0, az: 1, lean: 0, spin: 0, sway: 0, squash: 0, size: 0.95, glow: 0, seed, blink: 0, look: 0 });
    this.pullers = [one('rabbit', 0.3), one('frog', 0.8)];
  }

  /** 밧줄의 가운데가 놓일 자리 (판 기준)와, 위에서 보아 돌아간 각도. 0이면 내 쪽이 왼쪽. up = 그루터기를 이만큼 키운다 */
  place(x: number, z: number, turn: number, up = 0): void {
    const { mesh, ends, u } = this;
    mesh.position.set(x, 0, z);
    mesh.rotation.set(0, turn, 0);
    mesh.updateMatrix();
    u.uPlace.value.copy(mesh.matrix);
    u.uUp.value = up;
    ends.forEach((e, i) => e.set((i ? 1 : -1) * (LONG / 2), BOARD.top + up, 0).applyMatrix4(mesh.matrix));
  }
  colors(mine: string, theirs: string): void {
    this.u.uMine.value.set(mine);
    this.u.uTheirs.value.set(theirs);
  }
  /** 새 판. at = 매듭이 있던 자리 (이어 할 때) */
  reset(at = 0): void {
    this.goal = this.at = at;
    this.v = this.buzz = 0;
    this.heave.fill(0);
    this.won = null;
  }
  /** 매듭을 여기로 */
  pull(k: number): void {
    this.goal = k;
  }
  /** 이쪽이 힘껏 당겼다 (0~1) */
  tug(end: End, power: number): void {
    this.heave[end] = Math.min(1, this.heave[end]! + 0.35 + 0.65 * power);
    this.buzz = Math.min(1, this.buzz + 0.25 + 0.6 * power);
  }
  get busy(): boolean {
    return this.mesh.visible && (Math.abs(this.goal - this.at) > 0.002 || this.buzz > 0.02 || this.heave[0]! + this.heave[1]! > 0.03 || this.won !== null);
  }
  /** 매듭이 지금 있는 자리 (판 기준) */
  knot(out: THREE.Vector3): THREE.Vector3 {
    return out.set(-this.at * TRAVEL, UP + this.u.uUp.value, OUT).applyMatrix4(this.mesh.matrix);
  }

  step(dt: number, face: number, calm: boolean, list: Critter[]): void {
    if (!this.mesh.visible) return;
    this.time += dt;
    // 용수철: 당긴 쪽으로 휙 왔다가 살짝 되돌아온다
    const n = Math.max(1, Math.ceil(dt / 0.008));
    for (let i = 0; i < n; i++) {
      this.v += ((this.goal - this.at) * 120 - this.v * 15) * (dt / n);
      this.at += this.v * (dt / n);
    }
    this.at = clamp(this.at, -1.03, 1.03);
    this.buzz *= Math.exp(-dt * 5);
    this.u.uKnot.value = this.at;
    this.u.uBuzz.value = calm ? 0 : this.buzz;
    const turn = this.mesh.rotation.y;
    this.pullers.forEach((c, i) => {
      const h = (this.heave[i]! *= Math.exp(-dt * 3.2));
      const out = i ? 1 : -1;
      const glad = this.won !== null;
      if (this.hop[i]! <= 0 && glad && !calm) {
        this.hop[i] = 0.0001;
        this.rise[i] = this.won === i ? 0.3 : 0.2;
      }
      if (this.hop[i]! > 0) {
        this.rise[i]! -= 2.6 * dt;
        this.hop[i] = Math.max(0, this.hop[i]! + this.rise[i]! * dt);
      }
      // 뒤로 몸을 젖혀 당긴다: 밀리는 쪽은 줄 쪽으로 끌려간다
      const back = glad ? 0 : 0.16 + 0.34 * h + (calm ? 0 : 0.03 * Math.sin(this.time * 5 + i * 2));
      const [side, deep] = [Math.cos(turn), -Math.sin(turn)];
      const e = this.ends[i]!;
      c.x = e.x + out * side * 0.004 * h;
      c.z = e.z + out * deep * 0.004 * h;
      c.y = e.y + this.hop[i]!;
      c.sway = -out * back * Math.cos(turn - face) + (glad ? Math.sin(this.time * 9 + i) * 0.12 : 0);
      c.squash = 0.12 * h * Math.sin(this.time * 22) * (calm ? 0 : 1) + 0.04 * h;
      c.joy += ((glad ? 1 : h > 0.12 ? 1 : 0) - c.joy) * (1 - Math.exp(-dt * 10));
      this.wink[i]! -= dt;
      if (this.wink[i]! < 0) this.wink[i] = 2 + 3 * c.seed;
      c.blink = this.wink[i]! < 0.13 ? Math.sin((this.wink[i]! / 0.13) * Math.PI) : 0;
      // 서로를 바라본다
      c.look = glad ? 0 : -out * 0.7 * Math.cos(turn - face);
      list.push(c);
    });
  }
}
/** 그루터기 위 동물의 키까지 넣은 밧줄의 자리: 화면에서 자리를 잡을 때 (판의 끝에서 밧줄의 가운데까지, 그 너머로 더 필요한 만큼). up = 안경에서는 낮게 보아도 맨 뒷줄 동물의 머리 위로 보이게 올린다 */
export const ROOM = { gap: 0.03, over: 0.024, high: BOARD.top + CELL * 0.95, up: 0.05 } as const; // 임시값
