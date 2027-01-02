// 단계 깨기의 나무 상자: 둥글린 널빤지로 짠 장난감 상자. 뚜껑에는 발바닥 하나, 띠를 두른 것은 리본까지. 옆에서 맞으면 덜컹,
// 리본이 풀려 날아가고(쇠띠와 자물쇠를 두른 것은 그것이 먼저 날아간다), 열릴 때는 폴짝 떠서 뚜껑과 옆판이 톡 벌어지며 빛과 잎이 나온다. 상자 모두를 한 번에, 리본 모두를 한 번에 그린다. 바위도 같은 자리를 차지하므로 여기서 함께 살핀다.
import * as THREE from 'three';
import { Clay, blend, dim, rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { BOARD, CELL, clamp, smooth } from '../dragon/numbers.ts';
import type { Shared } from '../dragon/skin.ts';
import { CLIMB } from '../numbers.js';
import type { Board } from '../sim/board.js';
import { ROCK } from '../sim/box.js';
import { N, W, xOf, yOf } from '../sim/kinds.js';
import type { Fx } from './fx.ts';
import { spotX, spotZ, type Ground } from './ground.ts';
import { Stones } from './stone.ts';

// ── 모양 (한 칸 = 1, 바닥이 0, 앞이 +z)

/** 옆판의 겉까지, 뚜껑의 끝까지, 뚜껑이 얹히는 높이, 뚜껑의 두께 */
const BOX = { half: 0.405, lid: 0.435, high: 0.5, thick: 0.1 } as const; // 임시값
/** 상자의 키 */
const TALL = BOX.high + BOX.thick;
/** 조각: 바닥, 뚜껑, 앞판, 뒤판, 오른쪽, 왼쪽 */
type Part = 0 | 1 | 2 | 3 | 4 | 5;
/** 나뭇결이 흐르는 쪽 */
type Grain = 'x' | 'y' | 'z';

class Wood extends Clay {
  /** [조각, 결의 쪽(0 x, 1 y, 2 z, 3 나무가 아님), 널빤지마다의 씨앗, 안쪽] */
  readonly bit: number[] = [];
  private n = 0;
  /** 이 조각의 것으로 */
  as(part: Part, grain: Grain | '', inner: number, build: () => void): void {
    build();
    const seed = ((this.n++ * 0.618) % 1) * 255;
    while (this.bit.length / 4 < this.count) this.bit.push(part, grain ? 'xyz'.indexOf(grain) : 3, seed, inner * 255);
  }
  /** 모서리를 둥글린 널빤지. 안 보이는 면은 뺀다 (skip = '-y'처럼) */
  plank(part: Part, grain: Grain, c: V3, h: V3, r: number, hue: V3, rough = 0.5, skip = '', inner = 0): void {
    this.as(part, grain, inner, () => {
      const v = [0, 0, 0];
      for (let a = 0; a < 3; a++)
        for (const s of [1, -1]) {
          if (skip.includes(`${s > 0 ? '+' : '-'}${'xyz'[a]}`)) continue;
          const [b, d] = [(a + 1) % 3, (a + 2) % 3];
          const list = (i: number): number[] => [-h[i]!, r - h[i]!, h[i]! - r, h[i]!];
          const base = this.count;
          for (const q of list(d))
            for (const p of list(b)) {
              v[a] = s * h[a]!;
              v[b] = p;
              v[d] = q;
              const n = v.map((x, i) => x - clamp(x, r - h[i]!, h[i]! - r));
              const l = Math.hypot(...n);
              const at = v.map((x, i) => c[i]! + clamp(x, r - h[i]!, h[i]! - r) + (n[i]! / l) * r) as unknown as V3;
              const edge = Math.abs(p) === h[b]! || Math.abs(q) === h[d]!;
              const i = this.add(at, edge ? dim(hue, 0.86) : hue, rough);
              for (let k = 0; k < 3; k++) this.nor[i * 3 + k] = n[k]! / l;
            }
          for (let j = 0; j < 3; j++)
            for (let i = 0; i < 3; i++) {
              const o = base + j * 4 + i;
              if (s > 0) this.quad(o, o + 1, o + 5, o + 4);
              else this.quad(o, o + 4, o + 5, o + 1);
            }
        }
    });
  }
  /** 처음과 끝이 만나는 납작한 띠. path = 0~1의 자리, a = 안팎의 두께, b = 위아래의 두께 */
  loop(path: (t: number) => V3, a: number, b: number, hue: (n: V3) => V3): void {
    const [SEG, RING] = [22, 9];
    const base = this.count;
    for (let i = 0; i <= SEG; i++) {
      const [p, q, r] = [path(i / SEG), path(i / SEG - 0.004), path(i / SEG + 0.004)];
      const [dx, dz] = [r[0] - q[0], r[2] - q[2]];
      const l = Math.hypot(dx, dz) || 1;
      const [ox, oz] = [dz / l, -dx / l];
      for (let j = 0; j <= RING; j++) {
        const w = (j / RING) * Math.PI * 2;
        const n: V3 = [Math.cos(w) * ox, Math.sin(w), Math.cos(w) * oz];
        const k = this.add([p[0] + n[0] * a, p[1] + n[1] * b, p[2] + n[2] * a], hue(n), 0.32);
        for (let h = 0; h < 3; h++) this.nor[k * 3 + h] = n[h]!;
        if (!i || !j) continue;
        const o = base + i * (RING + 1) + j;
        this.quad(o - RING - 2, o - RING - 1, o, o - 1);
      }
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = this.build();
    g.setAttribute('aBit', new THREE.BufferAttribute(new Uint8Array(this.bit), 4));
    return g;
  }
}

const HONEY = rgb(0xd98f49);
const LIGHT = rgb(0xecb06a);
const DEEP = rgb(0xa9622c);
const DARK = rgb(0x4a2712);
const CREAM = rgb(0xffe9c4);
const BRASS = rgb(0xffcf6b);

function crate(): THREE.BufferGeometry {
  const m = new Wood();
  const { half: A, lid: L, high: H, thick: T } = BOX;
  const nail = (part: Part, x: number, y: number, z: number, r: V3): void => m.as(part, '', 0, () => m.ball([x, y, z], r, BRASS, 0.28, 4, 0.7));
  // 바닥과 속
  m.plank(0, 'x', [0, 0.05, 0], [A - 0.02, 0.05, A - 0.02], 0.03, dim(DEEP, 0.6), 0.7, '-y', 1);
  // 옆판 넷: 널빤지 둘과 양끝의 기둥. 앞뒤 판이 기둥을 가진다
  const wall = (part: Part, s: 1 | -1, side: boolean): void => {
    const [w, t] = [side ? A - 0.075 : A - 0.02, 0.035];
    const at = (u: number, y: number, o: number): V3 => (side ? [s * o, y, u] : [u, y, s * o]);
    const size = (u: number, y: number, o: number): V3 => (side ? [o, y, u] : [u, y, o]);
    const back = side ? (s > 0 ? '-x' : '+x') : s > 0 ? '-z' : '+z';
    const grain: Grain = side ? 'z' : 'x';
    for (let i = 0; i < 2; i++) m.plank(part, grain, at(0, 0.14 + i * 0.235, A - t - 0.022), size(w, 0.113, t), 0.022, i ? HONEY : dim(HONEY, 0.86), 0.5, back);
    // 속에서 보이는 면
    m.plank(part, grain, at(0, 0.25, A - t * 2 - 0.028), size(w, 0.23, 0.008), 0.006, dim(HONEY, 0.72), 0.7, '-y', 1);
    if (side) return;
    for (const x of [-1, 1]) {
      m.plank(part, 'y', [x * (A - 0.062), 0.25, s * (A - 0.055)], [0.062, 0.25, 0.055], 0.026, LIGHT, 0.46, '-y+y');
      for (const y of [0.14, 0.375]) nail(part, x * (A - 0.062), y, s * A, [0.021, 0.021, 0.012]);
    }
  };
  wall(2, 1, false);
  wall(3, -1, false);
  wall(4, 1, true);
  wall(5, -1, true);
  // 뚜껑: 널빤지 넷, 가로지르는 살 둘, 가운데에 발바닥
  m.plank(1, 'x', [0, H + 0.02, 0], [L - 0.03, 0.02, L - 0.03], 0.012, DARK, 0.8, '', 1);
  for (let i = 0; i < 4; i++) m.plank(1, 'x', [0, H + T * 0.5, (i - 1.5) * ((L * 2) / 4)], [L, T * 0.5, L / 4 - 0.007], 0.028, i % 2 ? HONEY : blend(HONEY, LIGHT, 0.45), 0.46, '-y');
  for (const x of [-1, 1]) {
    m.plank(1, 'z', [x * (L - 0.085), H + T + 0.012, 0], [0.062, 0.03, L - 0.012], 0.024, LIGHT, 0.44, '-y');
    for (const z of [-1, 1]) nail(1, x * (L - 0.085), H + T + 0.04, z * (L - 0.095), [0.024, 0.013, 0.024]);
  }
  m.as(1, '', 0, () => {
    const y = H + T + 0.004;
    m.ball([0, y, 0.062], [0.125, 0.026, 0.1], CREAM, 0.42, 9, 0, 0, undefined, (n) => 1 - 0.14 * Math.max(0, n[2]) * (1 - Math.min(1, Math.abs(n[0]) * 1.6)));
    for (const [x, z, r] of [[-0.142, -0.035, 0.043], [-0.054, -0.118, 0.048], [0.054, -0.118, 0.048], [0.142, -0.035, 0.043]] as const) m.ball([x, y, z], [r, 0.024, r * 1.2], CREAM, 0.42, 6, 0, 0, [0, -x * 2.2, 0]);
  });
  return m.geometry();
}

/** 리본: 네 옆으로 내려온 띠와 뚜껑 위의 나비매듭. 풀리면 띠가 꽃잎처럼 벌어진다 */
function ribbon(): THREE.BufferGeometry {
  const m = new Wood();
  const { lid: L, high: H, thick: T } = BOX;
  const [mint, deep, light] = [rgb(0x35cfa6), rgb(0x148a72), rgb(0x9df5da)];
  const c = (n: V3): V3 => blend(deep, mint, clamp(n[1] * 0.55 + 0.7));
  const [top, wide, thin] = [H + T + 0.05, 0.075, 0.014];
  for (const [part, s, side] of [[2, 1, false], [3, -1, false], [4, 1, true], [5, -1, true]] as const) {
    const at = (o: number, y: number): V3 => (side ? [s * o, y, 0] : [0, y, s * o]);
    const size = (o: number, y: number): V3 => (side ? [o, y, wide] : [wide, y, o]);
    // 뚜껑 위와 옆구리
    m.plank(part, 'y', at(L / 2 + 0.012, top), size(L / 2 + 0.012, thin), 0.012, mint, 0.36, '-y');
    const from = m.count;
    m.plank(part, 'y', at(L + 0.012, top / 2 + 0.004), size(thin, top / 2 + 0.004), 0.012, mint, 0.36, '-y');
    // 뚜껑 아래로는 옆판에 감긴다
    for (let i = from; i < m.count; i++) if (m.pos[i * 3 + 1]! < 0.1) m.pos[i * 3 + (side ? 0 : 2)]! -= s * (L - BOX.half);
    // 가장자리의 밝은 줄
    for (const u of [-1, 1]) m.plank(part, 'y', side ? [s * (L / 2 + 0.012), top + 0.007, u * (wide - 0.016)] : [u * (wide - 0.016), top + 0.007, s * (L / 2 + 0.012)], side ? [L / 2 + 0.008, thin, 0.009] : [0.009, thin, L / 2 + 0.008], 0.008, light, 0.36, '-y');
  }
  while (m.bit.length / 4 < m.count) m.bit.push(0, 3, 0, 0);
  m.as(1, '', 0, () => {
    const y = top + 0.03;
    for (const s of [-1, 1]) {
      // 고리: 매듭에서 나와 둥글게 돌아오는 도톰한 띠
      const tilt = [Math.cos(0.32), Math.sin(0.32)] as const;
      m.loop(
        (t) => {
          const r = (1 - Math.cos(t * Math.PI * 2)) / 2;
          const [a, b] = [0.275 * r, 0.105 * Math.sin(t * Math.PI * 2) * Math.sqrt(r + 0.03)];
          return [s * (a * tilt[0] + b * tilt[1]), y + 0.03 + 0.2 * a, b * tilt[0] - a * tilt[1]];
        },
        0.04,
        0.044,
        (n) => blend(c(n), light, 0.55 * clamp(n[1] * 2.2 - 1.2)),
      );
      // 꼬리
      m.ball([s * 0.105, y - 0.012, 0.165], [0.05, 0.02, 0.135], c, 0.36, 8, 0, 0, [0.1, s * 0.5, 0], (n) => 1 + 0.28 * clamp(n[2]));
    }
    m.ball([0, y + 0.045, 0.012], [0.062, 0.058, 0.066], (n) => blend(mint, light, clamp(n[1]) * 0.6), 0.3, 8);
  });
  for (let i = 1; i < m.bit.length; i += 4) m.bit[i] = 3;
  return m.geometry();
}

/** 쇠띠 넷과 금빛 자물쇠: 세 번 맞아야 하는 상자. 첫 번에 통째로 풀려 날아가면 리본이 보인다 */
function lock(): THREE.BufferGeometry {
  const m = new Wood();
  const { lid: L, high: H, thick: T } = BOX;
  const [iron, pale, deep, gold, rich, dark] = [rgb(0x55656f), rgb(0x9fb2bd), rgb(0x333f47), rgb(0xffc23d), rgb(0xe08e16), rgb(0x3a2207)];
  const [top, wide, thin] = [H + T + 0.05, 0.085, 0.018];
  for (const [part, s, side] of [[2, 1, false], [3, -1, false], [4, 1, true], [5, -1, true]] as const) {
    const at = (o: number, y: number): V3 => (side ? [s * o, y, 0] : [0, y, s * o]);
    const size = (o: number, y: number): V3 => (side ? [o, y, wide] : [wide, y, o]);
    m.plank(part, 'y', at(L / 2 + 0.014, top), size(L / 2 + 0.014, thin), 0.012, iron, 0.34, '-y');
    const from = m.count;
    m.plank(part, 'y', at(L + 0.014, top / 2 + 0.004), size(thin, top / 2 + 0.004), 0.012, iron, 0.34, '-y');
    for (let i = from; i < m.count; i++) if (m.pos[i * 3 + 1]! < 0.1) m.pos[i * 3 + (side ? 0 : 2)]! -= s * (L - BOX.half);
    // 가장자리의 밝은 줄과 못
    for (const u of [-1, 1]) m.plank(part, 'y', side ? [s * (L / 2 + 0.014), top + 0.01, u * (wide - 0.012)] : [u * (wide - 0.012), top + 0.01, s * (L / 2 + 0.014)], side ? [L / 2 + 0.01, thin, 0.01] : [0.01, thin, L / 2 + 0.01], 0.008, deep, 0.4, '-y');
    m.as(part, '', 0, () => m.ball(side ? [s * (L - 0.05), top + 0.02, 0] : [0, top + 0.02, s * (L - 0.05)], [0.036, 0.022, 0.036], pale, 0.28, 5, 0.4));
  }
  while (m.bit.length / 4 < m.count) m.bit.push(0, 3, 0, 0);
  // 자물쇠: 뚜껑 가운데에 누워 이쪽을 본다
  const y = top + 0.075;
  m.as(1, '', 0, () => {
    m.loop((t) => [0.118 * Math.cos(t * Math.PI * 2), y + 0.012, -0.095 + 0.135 * Math.sin(t * Math.PI * 2)], 0.032, 0.034, (n) => blend(iron, pale, clamp(n[1] * 0.7 + 0.5)));
  });
  m.plank(1, 'y', [0, y, 0.085], [0.2, 0.062, 0.155], 0.05, gold, 0.26, '-y');
  m.plank(1, 'y', [0, y + 0.012, 0.085], [0.165, 0.058, 0.12], 0.03, rich, 0.3, '-y');
  m.as(1, '', 0, () => {
    m.ball([0, y + 0.068, 0.062], [0.042, 0.012, 0.042], dark, 0.5, 6);
    m.ball([0, y + 0.068, 0.118], [0.02, 0.012, 0.056], dark, 0.5, 6);
  });
  for (let i = 1; i < m.bit.length; i += 4) m.bit[i] = 3;
  return m.geometry();
}

/** 조각마다의 경첩. aOpen.x = 벌어진 정도. 옆판은 아래(리본은 뚜껑의 모서리)를 축으로 밖으로 눕고, 뚜껑은 뒤쪽 모서리를 축으로 젖혀진다 */
const hinge = (soft: boolean): string => `
	attribute vec4 aBit;
	attribute vec2 aOpen;
	varying vec4 vBit;
	varying vec3 vRest;
	varying float vLit;
	void turn( inout vec2 p, float a ) { float c = cos( a ); float s = sin( a ); p = vec2( p.x * c - p.y * s, p.x * s + p.y * c ); }
	void unfold( inout vec3 p, inout vec3 n ) {
		float k = aOpen.x;
		if ( k == 0.0 ) return;
		float part = aBit.x;
		if ( part > 0.5 && part < 1.5 ) {
			${
        soft
          ? 'p.y += k * 0.16; p.xz *= 1.0 + 0.25 * k;'
          : `vec3 o = vec3( 0.0, ${BOX.high.toFixed(3)}, ${(-BOX.lid).toFixed(3)} );
			p -= o;
			turn( p.zy, k * 1.15 );
			turn( n.zy, k * 1.15 );
			p += o + vec3( 0.0, k * 0.42, - k * 0.12 );`
      }
		} else if ( part > 1.5 ) {
			float side = part > 3.5 ? 1.0 : 0.0;
			float s = part == 2.0 || part == 4.0 ? 1.0 : -1.0;
			vec2 o = vec2( s * ${(soft ? 0.03 : BOX.half - 0.03).toFixed(3)}, ${(soft ? TALL + 0.05 : 0.03).toFixed(3)} );
			float a = s * k * ${soft ? '1.15' : '-0.72'};
			vec2 q = ( side > 0.5 ? p.xy : p.zy ) - o;
			vec2 m = side > 0.5 ? n.xy : n.zy;
			turn( q, a );
			turn( m, a );
			q += o;
			if ( side > 0.5 ) { p.xy = q; n.xy = m; } else { p.zy = q; n.zy = m; }
		}
	}`;

/** 찰흙 재질에 경첩과 나뭇결을 보탠다 */
function skin(shared: Shared, soft: boolean): THREE.MeshStandardMaterial {
  const mat = claySkin(shared, false);
  const old = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    old.call(mat, s, r);
    const swap = (src: string, from: string, to: string): string => {
      if (!src.includes(from)) throw new Error(`셰이더에 ${from}가 없음`);
      return src.replace(from, to);
    };
    s.vertexShader = `${hinge(soft)}\n${s.vertexShader}`;
    s.vertexShader = swap(s.vertexShader, '#include <beginnormal_vertex>', 'vec3 objectNormal = normal;\n	vec3 folded = position;\n	unfold( folded, objectNormal );\n	vBit = aBit;\n	vRest = position;\n	vLit = aOpen.y * aBit.w / 255.0;');
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', 'vec3 transformed = folded;');
    s.fragmentShader = `varying vec4 vBit;\nvarying vec3 vRest;\nvarying float vLit;\n${s.fragmentShader}`;
    if (!soft)
      s.fragmentShader = swap(
        s.fragmentShader,
        'diffuseColor.rgb *= vColor.rgb * vColor.rgb;',
        `diffuseColor.rgb *= vColor.rgb * vColor.rgb;
	float vein = 0.0;
	if ( vBit.y < 2.5 ) {
		// 나뭇결: 길게 늘인 잡음이 골을 만들고, 널빤지마다 다르다
		vec3 q = vBit.y < 0.5 ? vRest.xyz : vBit.y < 1.5 ? vRest.yxz : vRest.zyx;
		float id = floor( vBit.z + 0.5 ) * 0.173;
		float slow = texture( uNoise, vec3( q.x * 0.42 + id, q.y * 1.1 + id * 0.7, q.z * 1.1 ) ).r;
		float fine = texture( uNoise, vec3( q.x * 0.9 + id * 1.3, q.y * 5.5, q.z * 5.5 + id ) ).g;
		float wave = sin( ( q.z + q.y ) * 34.0 + slow * 15.0 + id * 40.0 );
		float soft = 1.0 - smoothstep( 0.6, 2.4, fwidth( ( q.z + q.y ) * 34.0 ) );
		vein = ( smoothstep( 0.35, 1.0, wave ) * 0.75 * soft + ( fine - 0.5 ) * 0.7 );
		diffuseColor.rgb *= mix( vec3( 1.06, 1.05, 1.02 ), vec3( 0.66, 0.52, 0.40 ), clamp( vein * 0.62, 0.0, 1.0 ) );
		diffuseColor.rgb *= 0.90 + 0.22 * slow;
	}`,
      );
    s.fragmentShader = swap(s.fragmentShader, 'totalEmissiveRadiance += diffuseColor.rgb * vLook.z;', 'totalEmissiveRadiance += diffuseColor.rgb * vLook.z + vec3( 1.0, 0.5, 0.09 ) * vLit * ( 0.95 - 0.62 * smoothstep( 0.05, 0.5, vRest.y ) - 0.3 * smoothstep( 0.0, 0.4, length( vRest.xz ) ) );');
  };
  mat.customProgramCacheKey = () => (soft ? 'clay-ribbon' : 'clay-crate');
  return mat;
}

/** 상자 하나 */
interface Crate {
  at: number;
  left: number;
  seed: number;
  /** 나온 때 (초) */
  born: number;
  /** 앞뒤·옆 기울기, 돌기, 눌림, 뛴 높이와 그 빠르기들 (용수철) */
  rx: number;
  rz: number;
  ry: number;
  sq: number;
  h: number;
  vx: number;
  vz: number;
  vy: number;
  vs: number;
  vh: number;
  /** 열린 지 (초). 음수면 닫혀 있다 */
  open: number;
  burst: boolean;
  /** 들어오는 동물에게 비켜 준 만큼 0~1. 0보다 크면 끝까지 비킨다 */
  off: number;
}
/** 풀려 날아가는 리본 */
interface Loose {
  x: number;
  y: number;
  z: number;
  t: number;
  way: number;
  /** 자물쇠가 날아간다 */
  iron: boolean;
}
/** 한 판의 상자와, 열리며 스러지는 중인 것 */
const MOST = N + 16;
const LEAFY = [
  [0.2, 0.52, 0.06],
  [0.36, 0.66, 0.1],
  [0.86, 0.56, 0.08],
  [0.94, 0.3, 0.06],
] as const;
const GLINT = [1, 0.72, 0.28] as const;
const SILK = [0.14, 0.82, 0.55] as const;
const SPARK = [1, 0.78, 0.3] as const;

export class Crates {
  readonly mesh: THREE.InstancedMesh;
  readonly bands: THREE.InstancedMesh;
  readonly locks: THREE.InstancedMesh;
  readonly stones: Stones;
  private readonly wide: THREE.InstancedBufferAttribute;
  private readonly slack: THREE.InstancedBufferAttribute;
  private readonly free: THREE.InstancedBufferAttribute;
  private list: Crate[] = [];
  private loose: Loose[] = [];
  /** 새 판에 자리를 내주는 상자들 (born = 사라지기 시작한 때) */
  private gone: Crate[] = [];
  private readonly o = new THREE.Object3D();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  /** 움직임을 줄인 화면 */
  calm = false;
  private clock = 0;

  constructor(shared: Shared) {
    const make = (shape: THREE.BufferGeometry, soft: boolean): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] => {
      const open = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(THREE.DynamicDrawUsage);
      shape.setAttribute('aOpen', open);
      const mesh = new THREE.InstancedMesh(shape, skin(shared, soft), MOST);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this.tint);
      mesh.frustumCulled = false;
      mesh.visible = false;
      return [mesh, open];
    };
    [this.mesh, this.wide] = make(crate(), false);
    [this.bands, this.slack] = make(ribbon(), true);
    [this.locks, this.free] = make(lock(), true);
    this.stones = new Stones(shared);
  }

  /** bye = 있던 상자는 쏙 줄어들어 사라진다 */
  reset(bye = false): void {
    this.gone = bye && !this.calm ? this.list.filter((c) => c.open < 0).map((c) => ({ ...c, born: this.clock })) : [];
    this.list = [];
    this.loose = [];
    this.stones.reset();
  }
  get busy(): boolean {
    return this.stones.busy || this.loose.length > 0 || this.gone.length > 0 || this.list.some((c) => c.open >= 0 || this.clock - c.born < 0.5 || Math.abs(c.rx) + Math.abs(c.rz) + Math.abs(c.ry) + Math.abs(c.sq) > 0.003 || c.h > 0 || Math.abs(c.vx) + Math.abs(c.vz) + Math.abs(c.vy) + Math.abs(c.vs) > 0.05);
  }
  /** 닫혀 있는 상자들과 바위들 */
  *standing(): Iterable<{ at: number; x: number; y: number }> {
    for (const c of this.list) if (c.open < 0) yield { at: c.at, x: xOf(c.at), y: yOf(c.at) };
    yield* this.stones.standing();
  }
  get any(): boolean {
    return this.list.length > 0 || this.stones.mesh.visible;
  }
  /** 동물이 (x, y)로 왔다: 열린 상자가 그 자리에 아직 있으면 비켜 준다 */
  yield(x: number, y: number): void {
    for (const c of this.list) if (c.open >= 0 && !c.off && Math.max(Math.abs(xOf(c.at) - x), Math.abs(yOf(c.at) - y)) < 0.96) c.off = 0.001;
  }
  /** 이 칸의 상자 */
  private of(at: number): Crate | undefined {
    return this.list.find((c) => c.at === at && c.open < 0);
  }
  /** 이 자리(칸 단위)에 닫힌 상자나 바위가 있나. 없으면 -1 */
  under(x: number, y: number): number {
    const [cx, cy] = [Math.round(x), Math.round(y)];
    const at = cy * W + cx;
    return cx >= 0 && cx < W && cy >= 0 && (this.of(at) || this.stones.has(at)) ? at : -1;
  }
  /** 시험: 지금 닫혀 있는 상자들과 바위들 */
  shown(): { at: number; left: number }[] {
    return [...this.list.filter((c) => c.open < 0).map(({ at, left }) => ({ at, left })), ...[...this.stones.standing()].map(({ at }) => ({ at, left: ROCK }))];
  }

  // ── 규칙이 알리는 일

  /** 맞았다. left = 앞으로 몇 번 더. 0이면 열린다 */
  hit(at: number, left: number): void {
    const c = this.of(at);
    if (!c) return;
    this.jolt(c, 1);
    if (left < c.left && c.left > 1) this.loose.push({ x: spotX(xOf(at)), y: BOARD.top, z: spotZ(yOf(at)), t: 0, way: c.seed < 0.5 ? -1 : 1, iron: c.left > 2 });
    c.left = left;
    if (left <= 0) c.open = 0;
  }
  /** 밀려고 했다: 살짝 흔들리기만 */
  nudge(at: number): void {
    this.stones.nudge(at);
    const c = this.of(at);
    if (!c) return;
    c.vy += (c.ry > 0 ? -1 : 1) * 3.4;
    c.vz += (c.seed < 0.5 ? -1 : 1) * 1.7;
    c.vs += 1.6;
  }
  /** 위로 동물이 콩 딛고 넘어간다 */
  brush(at: number): void {
    const c = this.of(at);
    if (c && c.vs < 1) c.vs += 2.2;
  }
  private jolt(c: Crate, k: number): void {
    const a = c.seed * 6.283 + this.clock * 3;
    c.vx += Math.cos(a) * 4.6 * k;
    c.vz += Math.sin(a) * 4.6 * k;
    c.vy += (c.seed < 0.5 ? -1 : 1) * 2.6 * k;
    c.vs += 3 * k;
    if (!this.calm && c.h <= 0) c.vh = 0.26 * k;
  }

  // ── 장면마다

  /** 규칙의 판과 같게: 새 상자는 톡 나오고, 알리지 않고 없어진 것은 치운다 */
  private match(b: Board): void {
    for (const c of this.list) if (c.open < 0 && !b.box[c.at]) c.at = -1;
    this.list = this.list.filter((c) => c.at >= 0);
    b.box.forEach((left, at) => {
      if (!left || left === ROCK) return;
      const c = this.of(at);
      if (c) c.left = left;
      else this.list.push({ at, left, seed: (at * 0.618034) % 1, born: this.clock + (this.calm ? -1 : (xOf(at) + yOf(at)) * 0.018), rx: 0, rz: 0, ry: 0, sq: 0, h: 0, vx: 0, vz: 0, vy: 0, vs: 0, vh: 0, open: -1, burst: false, off: 0 });
    });
  }

  /** blots = 발밑의 그늘을 적어 두는 곳 */
  update(b: Board, fx: Fx, ground: Ground, blots: { x: number; z: number; w: number }[], dt: number): void {
    this.clock = fx.clock;
    blots.length = 0;
    this.stones.update(b, ground, blots, dt);
    if (this.list.length || b.box.some((n) => n > 0)) this.match(b);
    let [n, k, i] = [0, 0, 0];
    const crowd = Math.min(1, Math.sqrt(5 / Math.max(1, this.list.filter((c) => c.open >= 0).length)));
    this.list = this.list.filter((c) => {
      this.spring(c, dt);
      if (c.open >= 0) c.open += dt;
      if (c.off) c.off += dt / CLIMB.open.yield;
      if (c.open > CLIMB.open.end || c.off >= 1) return false;
      const { o } = this;
      const [x, z] = [spotX(xOf(c.at)), spotZ(yOf(c.at))];
      const age = fx.clock - c.born;
      const u = clamp(age / 0.26);
      let size = age < 0 ? 0 : 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
      let up = c.h + ground.lift(c.at);
      let wide = 0;
      let lit = 0;
      let sq = c.sq;
      if (c.open >= 0) {
        // 웅크렸다가 폴짝 떠서 톡 벌어지고, 빛 속으로 스러진다
        const { duck, wide: full, fade, end } = CLIMB.open;
        const a = clamp((c.open - duck) / (full - duck));
        sq += 0.16 * Math.sin(clamp(c.open / duck) * Math.PI * 0.5) * (1 - a);
        wide = 1 + 2.4 * (a - 1) ** 3 + 1.4 * (a - 1) ** 2;
        lit = smooth(duck, duck + 0.05, c.open);
        up += (1 - (1 - clamp((c.open - duck) / 0.3)) ** 3) * CELL * 0.3 * (1 - c.off);
        size *= (1 + 0.04 * a) * (1 - smooth(fade, end, c.open)) * (1 - 0.6 * c.off * c.off);
        sq += (0.96 - sq) * c.off; // 납작하게
        if (!c.burst && c.open >= duck) {
          c.burst = true;
          this.burst(fx, ground, c, x, z, crowd);
        }
        fx.light(this.v.set(x, BOARD.top + 0.05, z), GLINT, 0.6 * lit * (1 - smooth(0.12, end, c.open)));
        fx.field.light(x, z, 0.04, 0.5 * lit * size, 0.27 * lit * size, 0.07 * lit * size);
      }
      if (size < 0.02) return true;
      o.position.set(x, BOARD.top + up, z);
      o.rotation.set(c.rx * 0.1, c.ry * 0.1 + (c.seed - 0.5) * 0.09, c.rz * 0.1);
      const spread = CELL * size * (1 + Math.min(sq, 0.2) * 0.4);
      o.scale.set(spread, CELL * size * (1 - sq), spread);
      o.updateMatrix();
      this.mesh.setMatrixAt(n, o.matrix);
      const shade = 0.93 + 0.12 * c.seed;
      this.mesh.setColorAt(n, this.tint.setRGB(shade, shade, shade));
      blots.push({ x: x + 0.002 + up * 0.1, z: z + 0.003 + up * 0.06, w: CELL * (1.42 + up * 5) * size * (1 - 0.7 * wide) });
      this.wide.setXY(n++, wide, lit);
      if (c.left > 2) {
        this.locks.setMatrixAt(i, o.matrix);
        this.free.setXY(i++, 0, 0);
      } else if (c.left > 1) {
        this.bands.setMatrixAt(k, o.matrix);
        this.slack.setXY(k++, 0, 0);
      }
      return true;
    });
    this.loose = this.loose.filter((l) => {
      l.t += dt;
      const u = l.t / CLIMB.loose;
      if (u >= 1) return false;
      const { o } = this;
      const e = 1 - (1 - u) ** 2;
      if (l.t - dt <= 0) fx.spray(this.v.set(l.x, l.y + CELL * 0.6, l.z), 12, l.iron ? SPARK : SILK, 0.16, 0.45, 0.5, 0.0011);
      o.position.set(l.x + l.way * 0.02 * e, l.y + CELL * (0.05 + 1.15 * e), l.z + 0.012 * e);
      o.rotation.set(0.5 * e * Math.sin(u * 5), l.way * 2.6 * e, l.way * 0.35 * Math.sin(u * 7));
      o.scale.setScalar(CELL * (1 + 0.12 * Math.sin(Math.min(1, u * 4) * Math.PI)) * (1 - smooth(0.55, 1, u)));
      o.updateMatrix();
      const wide = smooth(0, 0.35, u) * (1 + 0.12 * Math.sin(u * 14));
      if (l.iron) {
        this.locks.setMatrixAt(i, o.matrix);
        this.free.setXY(i++, wide, 0);
      } else {
        this.bands.setMatrixAt(k, o.matrix);
        this.slack.setXY(k++, wide, 0);
      }
      return true;
    });
    this.gone = this.gone.filter((c) => {
      const u = (fx.clock - c.born) / 0.24;
      if (u >= 1 || n >= MOST) return false;
      const { o } = this;
      o.position.set(spotX(xOf(c.at)), BOARD.top, spotZ(yOf(c.at)));
      o.rotation.set(0, (c.seed - 0.5) * 0.09, 0);
      o.scale.setScalar(CELL * (1 - u * u));
      o.updateMatrix();
      this.mesh.setMatrixAt(n, o.matrix);
      this.mesh.setColorAt(n, this.tint.setRGB(1, 1, 1));
      this.wide.setXY(n++, 0, 0);
      if (c.left > 2) {
        this.locks.setMatrixAt(i, o.matrix);
        this.free.setXY(i++, 0, 0);
      } else if (c.left > 1) {
        this.bands.setMatrixAt(k, o.matrix);
        this.slack.setXY(k++, 0, 0);
      }
      return true;
    });
    this.send(n, k, i);
  }
  private send(n: number, k: number, i = 0): void {
    for (const [mesh, open, count] of [[this.mesh, this.wide, n], [this.bands, this.slack, k], [this.locks, this.free, i]] as const) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) continue;
      mesh.instanceMatrix.needsUpdate = open.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  private spring(c: Crate, dt: number): void {
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      c.vx += (-620 * c.rx - 17 * c.vx) * h;
      c.vz += (-620 * c.rz - 17 * c.vz) * h;
      c.vy += (-520 * c.ry - 15 * c.vy) * h;
      c.vs += (-560 * c.sq - 19 * c.vs) * h;
      c.rx += c.vx * h * 8;
      c.rz += c.vz * h * 8;
      c.ry += c.vy * h * 8;
      c.sq = clamp(c.sq + c.vs * h, -0.14, 0.2);
    }
    if (c.vh === 0 && c.h <= 0) return;
    c.vh -= 4.4 * dt;
    c.h += c.vh * dt;
    if (c.h > 0 || c.vh > 0) return;
    c.vs += Math.min(3, -c.vh * 7);
    c.h = c.vh = 0;
  }
  /** 선물 상자가 열리듯: 속의 빛과 잎이 나온다 */
  private burst(fx: Fx, ground: Ground, c: Crate, x: number, z: number, crowd: number): void {
    const { v, w } = this;
    const { rnd } = fx;
    fx.rays.beam(x, z, fx.clock, 0.5, 0.12, 0.02, GLINT);
    fx.rays.rise(x, z, fx.clock, c.seed, 0.6 * crowd, GLINT, 3);
    fx.ring(x, z, GLINT, 0.9 * crowd, 0.42, 0.42, 0.014);
    fx.spray(v.set(x, BOARD.top + CELL * 0.6, z), 16 * crowd, GLINT, 0.16, 0.5, 0.6, 0.0012, SILK);
    ground.glow(c.at, GLINT, 0.8);
    for (let i = Math.ceil(7 * crowd); i > 0; i--) {
      const a = rnd() * 6.283;
      fx.leaves.throw(v.set(x + Math.cos(a) * 0.01, BOARD.top + CELL * 0.8, z + Math.sin(a) * 0.01), w.set(Math.cos(a) * 0.32, 0.5 + 0.35 * rnd(), Math.sin(a) * 0.3), 0.017 + 0.007 * rnd(), 1 + 0.6 * rnd(), LEAFY[i % LEAFY.length]!, rnd);
    }
  }

  /** 목표의 작은 그림을 찍을 때: 상자 하나를 (x, z)에 */
  model(x: number, z: number, size: number): void {
    const { o } = this;
    o.position.set(x, BOARD.top, z);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(CELL * size);
    o.updateMatrix();
    this.mesh.setMatrixAt(0, o.matrix);
    this.mesh.setColorAt(0, this.tint.setRGB(1, 1, 1));
    this.wide.setXY(0, 0, 0);
    this.send(1, 0);
  }
  /** 뛰어넘을 높이 (미터) */
  static readonly high = CELL * (TALL + 0.04 + CLIMB.hop.over);
}
