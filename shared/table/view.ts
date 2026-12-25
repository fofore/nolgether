// 테두리가 손 가까이에서만 은은하게 빛나는 줄과, 그 곁에 뜨는 짧은 글. 손이 없으면 아무것도 안 보인다. (방구석 헌터의 ui/rim.ts에서 옮겨 옴)
// 빛 한 번, 글 한 번. 두 번만 그린다.
import * as THREE from 'three';
import type { Rim } from './rim.ts';

export type Icon = 'move' | 'size' | 'tilt' | 'turn';

/** 빛과 글판의 모습. 놀이마다 바꿀 수 있다 */
export interface Look {
  /** 테두리의 빛: 가운데와 둘레 */
  readonly core: string;
  readonly glow: string;
  readonly font: string;
  /** 글판의 바탕, 테, 글씨 */
  readonly plate: string;
  readonly edge: string;
  readonly text: string;
  /** 잡고 있을 때의 바탕과 글씨 */
  readonly held: string;
  readonly heldText: string;
  /** 글에 딸린 그림의 색 */
  readonly icon: Readonly<Record<Icon, string>>;
}
/** 놀게더의 색 */
export const LOOK: Look = {
  core: '#ffffff',
  glow: '#7fddb6',
  font: "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Noto Sans KR', sans-serif",
  plate: '#161a1c',
  edge: '#465054',
  text: '#f2f5f4',
  held: '#7fddb6',
  heldText: '#0b1f18',
  icon: { move: '#ecc88e', turn: '#ecc88e', size: '#5fb4ff', tilt: '#8fdc5c' },
};

/** 손마다 빛나는 줄: 잡을 곳에서 양옆으로 이만큼 (미터), 이만큼 나누어서. 굵기의 반은 눈에서 apart 미터까지 그대로이고 더 멀면 그만큼 굵다 */
const GLOW = { long: 0.1, cuts: 28, wide: 0.016, apart: 0.7 } as const;
const HANDS = 2;

/** 글판: 두 손의 것과, 스틱으로 바꾼 값 */
const N = 3;
/** 글판 하나의 그림 크기와 진짜 크기 (눈에서 0.6m까지) */
const W = 440;
const H = 80;
const WIDE = 0.1375;
const TALL = (WIDE * H) / W;
const READ = 0.6;

function glows(): THREE.BufferGeometry {
  const put: number[] = [];
  const index: number[] = [];
  const row = GLOW.cuts + 1;
  for (let h = 0; h < HANDS; h++)
    for (let i = 0; i < row; i++) {
      for (const side of [-1, 1]) put.push(side, (i / GLOW.cuts) * 2 - 1, h);
      if (i === GLOW.cuts) continue;
      const a = (h * row + i) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  const g = new THREE.BufferGeometry();
  const count = put.length;
  for (const name of ['position', 'aDir']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aPut', new THREE.Float32BufferAttribute(put, 3));
  g.setIndex(index);
  return g;
}

function plates(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < N; i++) {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      pos.push(u - 0.5, v - 0.5, i);
      uv.push(u, 1 - (i + 1 - v) / N);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** 그림 하나를 (x, y) 둘레 반지름 r로 */
function draw(g: CanvasRenderingContext2D, icon: Icon, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.lineWidth = r * 0.26;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  /** (x, y)로 a 쪽을 보며 끝나는 화살촉 */
  const tip = (px: number, py: number, a: number): void => {
    const h = r * 0.42;
    g.moveTo(px - Math.cos(a - 0.7) * h, py - Math.sin(a - 0.7) * h);
    g.lineTo(px, py);
    g.lineTo(px - Math.cos(a + 0.7) * h, py - Math.sin(a + 0.7) * h);
  };
  if (icon === 'move') {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      tip(Math.cos(a) * r, Math.sin(a) * r, a);
    }
  } else if (icon === 'size') {
    const d = r * 0.8;
    g.moveTo(-d, d);
    g.lineTo(d, -d);
    tip(d, -d, -Math.PI / 4);
    tip(-d, d, (Math.PI * 3) / 4);
  } else if (icon === 'tilt') {
    g.moveTo(r * 0.95, r * 0.7);
    g.lineTo(-r * 0.9, r * 0.7);
    g.lineTo(r * 0.62, -r * 0.62);
    g.moveTo(r * 0.3, r * 0.7);
    g.arc(-r * 0.9, r * 0.7, r * 1.2, 0, -0.72, true);
  } else {
    g.arc(0, 0, r * 0.82, -0.5, Math.PI * 1.35);
    tip(Math.cos(-0.5) * r * 0.82, Math.sin(-0.5) * r * 0.82, -Math.PI / 2 - 0.35);
  }
  g.stroke();
  g.restore();
}

export class RimView {
  /** 방의 좌표 그대로 그린다: 장면(scene)에 바로 넣는다 */
  readonly group = new THREE.Group();
  readonly glow: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly plates: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly look: Look;
  private readonly light = [0, 0];
  private readonly alpha = [0, 0, 0];
  private readonly at = Array.from({ length: N }, () => new THREE.Vector3());
  /** 글판마다 몇 배로: 멀면 그만큼 크게 */
  private readonly big = [1, 1, 1];
  private readonly drawn = ['', '', ''];
  private readonly g: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  /** order = 판 위의 다른 그림보다 나중에 그리게 할 renderOrder */
  constructor(look: Partial<Look> = {}, order = 26) {
    this.look = { ...LOOK, ...look };
    const see = { transparent: true, depthWrite: false } as const;
    this.glow = new THREE.Mesh(
      glows(),
      new THREE.ShaderMaterial({
        ...see,
        side: THREE.DoubleSide,
        uniforms: { uLight: { value: this.light }, uCore: { value: new THREE.Color(this.look.core) }, uGlow: { value: new THREE.Color(this.look.glow) } },
        vertexShader: `
	attribute vec3 aDir;
	attribute vec3 aPut;
	uniform float uLight[ ${HANDS} ];
	varying vec2 v;
	varying float vLight;
	void main() {
		v = aPut.xy;
		vLight = uLight[ int( aPut.z + 0.5 ) ];
		vec3 eye = cameraPosition - position;
		float wide = ${GLOW.wide} * max( 1.0, length( eye ) / ${GLOW.apart} );
		vec3 side = normalize( cross( aDir, eye ) + vec3( 0.0, 1e-5, 0.0 ) );
		// 판에 묻히지 않게 눈 쪽으로 조금
		vec3 p = position + side * aPut.x * wide + normalize( eye ) * 0.012;
		gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
	}`,
        fragmentShader: `
	uniform vec3 uCore;
	uniform vec3 uGlow;
	varying vec2 v;
	varying float vLight;
	void main() {
		float off = abs( v.x );
		float core = smoothstep( 0.3, 0.05, off );
		float halo = ( 1.0 - off ) * ( 1.0 - off );
		float ends = 1.0 - v.y * v.y;
		float a = vLight * ends * ends * ( 0.55 * core + 0.6 * halo );
		if ( a < 0.01 ) discard;
		gl_FragColor = vec4( mix( uGlow, uCore, core * 0.75 ), min( 1.0, a ) );
		#include <colorspace_fragment>
	}`,
      }),
    );
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H * N;
    this.g = c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.plates = new THREE.Mesh(
      plates(),
      new THREE.ShaderMaterial({
        ...see,
        // 판 뒤쪽을 잡을 때 판 위의 것에 가려지지 않게
        depthTest: false,
        uniforms: { map: { value: this.tex }, uAt: { value: this.at }, uBig: { value: this.big }, uShow: { value: this.alpha } },
        vertexShader: `
	uniform vec3 uAt[ ${N} ];
	uniform float uBig[ ${N} ];
	uniform float uShow[ ${N} ];
	varying vec2 v;
	varying float vShow;
	void main() {
		int i = int( position.z + 0.5 );
		v = uv;
		vShow = uShow[ i ];
		// 눈을 보되, 고개를 어디로 돌리고 있든 글줄은 옆으로 반듯하게
		vec3 right = normalize( vec3( viewMatrix[ 0 ].x, 0.0, viewMatrix[ 2 ].x ) );
		vec3 up = normalize( cross( cameraPosition - uAt[ i ], right ) );
		vec3 p = uAt[ i ] + ( right * position.x * ${WIDE} + up * position.y * ${TALL} ) * uBig[ i ];
		gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
	}`,
        fragmentShader: `
	uniform sampler2D map;
	varying vec2 v;
	varying float vShow;
	void main() {
		vec4 c = texture2D( map, v );
		c.a *= vShow;
		if ( c.a < 0.02 ) discard;
		gl_FragColor = c;
		#include <colorspace_fragment>
	}`,
      }),
    );
    this.glow.renderOrder = order;
    this.plates.renderOrder = order + 3;
    for (const m of [this.glow, this.plates]) {
      m.frustumCulled = m.visible = false;
      this.group.add(m);
    }
  }

  /** 손마다 장면마다 한 번: 테두리의 t번째 점 둘레를 light(0~1)만큼 */
  shine(hand: number, real: number, light: number, rim: Rim, t: number): void {
    const now = (this.light[hand]! += (light - this.light[hand]!) * Math.min(1, real * 14));
    if (light <= 0) return void (now < 0.01 && (this.light[hand] = 0));
    const { position, aDir } = this.glow.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const { a, b } = this;
    const row = GLOW.cuts + 1;
    for (let i = 0; i < row; i++) {
      const k = rim.along(t, ((i / GLOW.cuts) * 2 - 1) * GLOW.long);
      rim.point(k - 0.3, a);
      rim.point(k + 0.3, b).sub(a);
      rim.point(k, a);
      for (const n of [0, 1]) {
        const at = (hand * row + i) * 2 + n;
        position!.setXYZ(at, a.x, a.y, a.z);
        aDir!.setXYZ(at, b.x, b.y, b.z);
      }
    }
    position!.needsUpdate = aDir!.needsUpdate = true;
  }

  /** i번째 글판을 at에, 눈을 보게. word가 비었으면 사라진다. held = 잡고 있음 (밝은 바탕) */
  tell(i: number, real: number, icon: Icon, word: string, held: boolean, at: THREE.Vector3, head: THREE.Vector3): void {
    this.alpha[i]! += ((word ? 1 : 0) - this.alpha[i]!) * Math.min(1, real * 14);
    if (!word) return;
    this.at[i]!.copy(at);
    this.big[i] = Math.max(1, head.distanceTo(at) / READ);
    const key = `${icon}${word}${held}`;
    if (key === this.drawn[i]) return;
    this.drawn[i] = key;
    const { g, look } = this;
    const y = i * H;
    g.clearRect(0, y, W, H);
    g.font = `700 46px ${look.font}`;
    const wide = Math.min(W - 6, g.measureText(word).width + 110);
    const x = (W - wide) / 2;
    for (const [less, fill] of [[0, held ? look.heldText : look.edge], [4, held ? look.held : look.plate]] as const) {
      g.beginPath();
      g.roundRect(x + less, y + 6 + less, wide - less * 2, H - 12 - less * 2, 30 - less);
      g.fillStyle = fill;
      g.fill();
    }
    g.strokeStyle = held ? look.heldText : look.icon[icon];
    draw(g, icon, x + 44, y + H / 2, 17);
    g.fillStyle = held ? look.heldText : look.text;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(word, x + 76, y + H / 2 + 3, W - 110);
    this.tex.needsUpdate = true;
  }

  /** 다 정한 뒤 한 번. on이 거짓이면 모두 숨긴다 */
  done(on: boolean): void {
    this.glow.visible = on && this.light.some((v) => v > 0.01);
    this.plates.visible = on && this.alpha.some((v) => v > 0.02);
  }

  /** 글꼴이 늦게 왔을 때: 다음에 다시 그린다 */
  forget(): void {
    this.drawn.fill('');
  }

  /** 지금 떠 있는 글 (시험용) */
  get words(): readonly string[] {
    return this.drawn.map((key, i) => (this.alpha[i]! > 0.5 ? key.replace(/^[a-z]+|(true|false)$/g, '') : ''));
  }
  /** 손마다 빛나는 정도 (시험용) */
  get lights(): readonly number[] {
    return this.light;
  }
}
