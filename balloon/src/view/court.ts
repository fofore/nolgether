// 코트: 나무 테두리에 두 빛깔 천 매트, 작은 기둥과 그물. 그리고 바닥에 보이는 것들: 풍선 그림자, 떨어질 곳의 고리, 점수 난 쪽의 빛.
// 코트의 가운데 바닥(sim의 원점)은 매트의 윗면이다: 나무 바닥에서 TOP만큼 위.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALL, COURT, NET, RULES, makeRng } from '../sim/index.js';
import { MINT, VIOLET } from './glove.ts';
import { canvas, paintWood, texture } from './textures.ts';

/** 나무 바닥에서 매트의 윗면까지, 테두리의 너비, 테두리가 매트보다 올라온 높이 */
export const TOP = 0.022;
export const FRAME = 0.034;
const LIP = 0.009;
export const HIGH = TOP + LIP;

const { max, min } = Math;

function frame(): THREE.Mesh {
  const { w, d } = COURT;
  const bevel = 0.0035;
  // 모서리를 비스듬히 맞댄 널 넷. 결이 저마다 긴 쪽으로 흐른다
  const board = (half: number, turn: number, away: number, slide: number): THREE.BufferGeometry => {
    const s = new THREE.Shape();
    const g = 0.0003; // 맞댄 틈
    s.moveTo(-half + g, 0);
    s.lineTo(half - g, 0);
    s.lineTo(half + FRAME - g - bevel, FRAME - bevel);
    s.lineTo(-half - FRAME + g + bevel, FRAME - bevel);
    const e = new THREE.ExtrudeGeometry(s, { depth: HIGH - bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel * 0.5, bevelSegments: 3, curveSegments: 1 });
    const [p, uv] = [e.getAttribute('position'), e.getAttribute('uv')];
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getY(i) + p.getZ(i)) * 6 + slide, p.getX(i) * 0.9 + slide);
    return e.rotateX(-Math.PI / 2).translate(0, 0, -away).rotateY(turn);
  };
  const h = Math.PI / 2;
  const all = mergeGeometries([board(w, 0, d, 0.1), board(w, Math.PI, d, 0.4), board(d, h, w, 0.6), board(d, -h, w, 0.85)]);
  const [c, g] = canvas(512, 1024);
  paintWood(g, 0, 0, 512, 1024, { dark: 0xa8662f, light: 0xdda565, rings: 7, bend: 0.1, bold: 0.75, seed: 31 });
  const map = texture(c, 8);
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  return new THREE.Mesh(all, new THREE.MeshStandardMaterial({ map, roughness: 0.46, envMapIntensity: 0.6 }));
}

/** 매트 그림: 내 쪽은 민트, 상대 쪽은 연보라. 흰 줄은 실로 놓은 것처럼 */
function cloth(): THREE.CanvasTexture {
  const px = 860;
  const [W, H] = [Math.round(COURT.w * 2 * px), Math.round(COURT.d * 2 * px)];
  const [c, g] = canvas(W, H);
  const r = makeRng(5);
  for (const [y, color] of [[0, '#7f8bc9'], [H / 2, '#5cae92']] as const) {
    g.fillStyle = color;
    g.fillRect(0, y, W, H / 2);
  }
  // 올: 가로와 세로로 엇갈린 실
  for (let i = 0; i < W; i += 3) {
    g.fillStyle = `rgba(255, 255, 255, ${r() * 0.09})`;
    g.fillRect(i, 0, 1.5, H);
  }
  for (let j = 0; j < H; j += 3) {
    g.fillStyle = `rgba(30, 40, 70, ${r() * 0.1})`;
    g.fillRect(0, j, W, 1.5);
  }
  g.globalAlpha = 0.5;
  for (let i = 0; i < 260; i++) {
    const [x, y, s] = [r() * W, r() * H, 30 + r() * 90];
    const l = g.createRadialGradient(x, y, 0, x, y, s);
    const light = r() < 0.5;
    l.addColorStop(0, light ? 'rgba(255, 255, 255, 0.07)' : 'rgba(20, 30, 60, 0.06)');
    l.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = l;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  g.globalAlpha = 1;
  // 흰 줄
  const line = 0.0085 * px;
  const stitch = (x: number, y: number, w: number, h: number, a = 0.95): void => {
    g.fillStyle = `rgba(253, 250, 242, ${a})`;
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(90, 100, 130, 0.16)';
    const long = w > h;
    for (let k = 0; k < (long ? w : h); k += 5) g.fillRect(long ? x + k : x, long ? y : y + k, long ? 1.4 : w, long ? h : 1.4);
  };
  const e = 0.017 * px;
  stitch(e, e, W - e * 2, line);
  stitch(e, H - e - line, W - e * 2, line);
  stitch(e, e, line, H - e * 2);
  stitch(W - e - line, e, line, H - e * 2);
  stitch(e, H / 2 - line * 0.6, W - e * 2, line * 1.2);
  // 테두리에 드리운 그늘
  const edge = 0.02 * px;
  for (const [x0, y0, x1, y1, a] of [[0, 0, edge * 1.6, 0, 0.34], [W, 0, W - edge, 0, 0.16], [0, 0, 0, edge * 1.6, 0.34], [0, H, 0, H - edge, 0.16]] as const) {
    const l = g.createLinearGradient(x0, y0, x1, y1);
    l.addColorStop(0, `rgba(30, 24, 50, ${a})`);
    l.addColorStop(1, 'rgba(30, 24, 50, 0)');
    g.fillStyle = l;
    g.fillRect(0, 0, W, H);
  }
  return texture(c, 8);
}

/** 그물 그림: 마름모가 아니라 반듯한 코, 위에는 흰 띠 */
const MESH = { low: 0.045, wide: COURT.w * 2 + 0.03 } as const;
function mesh(): THREE.CanvasTexture {
  const px = 1100;
  const [W, H] = [Math.round(MESH.wide * px), Math.round((NET.h - MESH.low) * px)];
  const [c, g] = canvas(W, H);
  g.strokeStyle = 'rgba(255, 252, 244, 0.92)';
  const step = 0.0235 * px;
  g.lineWidth = 0.0021 * px;
  g.beginPath();
  for (let x = W / 2 % step; x < W; x += step) {
    g.moveTo(x, 0);
    g.lineTo(x, H);
  }
  for (let y = step; y < H; y += step) {
    g.moveTo(0, y);
    g.lineTo(W, y);
  }
  g.stroke();
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, W, 0.017 * px);
  g.fillRect(0, H - 0.006 * px, W, 0.006 * px);
  g.fillStyle = 'rgba(120, 100, 80, 0.35)';
  g.fillRect(0, 0.017 * px, W, 1.5);
  for (let x = 6; x < W; x += 12) g.fillRect(x, 0.0135 * px, 6, 1.6);
  const t = texture(c, 8);
  t.generateMipmaps = true;
  return t;
}

/** 바닥에 깔리는 네모 하나 */
function floor(uniforms: Record<string, THREE.IUniform>, fragment: string, order: number, w = 1, d = 1): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 2, d * 2).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
	varying vec2 vAt;
	void main() {
		vAt = position.xz;
		gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
	}`,
      fragmentShader: `varying vec2 vAt;\n${fragment}`,
    }),
  );
  m.renderOrder = order;
  m.frustumCulled = false;
  return m;
}

export class CourtView {
  /** 나무 바닥이 y = 0. 안의 field는 sim의 좌표 그대로 */
  readonly group = new THREE.Group();
  readonly field = new THREE.Group();
  private readonly net: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly shake = { uAt: { value: new THREE.Vector2() }, uPush: { value: 0 } };
  private push = 0;
  private rate = 0;
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private lit = 0;
  private readonly studs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly used = [-1, -1];
  private readonly pulse = [0, 0];
  private readonly colors = [new THREE.Color(MINT), new THREE.Color(VIOLET)] as const;
  private readonly c = new THREE.Color();
  private seen = 0;

  constructor() {
    const { w, d } = COURT;
    this.field.position.y = TOP;
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, d * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: cloth(), roughness: 0.92, envMapIntensity: 0.55 }));

    const wood = new THREE.MeshStandardMaterial({ color: 0xc98646, roughness: 0.42, envMapIntensity: 0.7 });
    const post = (x: number): THREE.BufferGeometry[] => [
      new THREE.CylinderGeometry(0.0075, 0.0085, NET.h + 0.012, 16).translate(x, (NET.h + 0.012) / 2 + LIP, 0),
      new THREE.SphereGeometry(0.0125, 18, 12).translate(x, NET.h + 0.027, 0),
      new THREE.CylinderGeometry(0.0155, 0.0165, 0.009, 20).translate(x, LIP + 0.0045, 0),
    ];
    const posts = new THREE.Mesh(mergeGeometries([...post(-w - FRAME / 2), ...post(w + FRAME / 2)]), wood);

    const m = new THREE.MeshStandardMaterial({ map: mesh(), transparent: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.8, alphaTest: 0.02 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.shake);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uAt;\nuniform float uPush;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
	// 기둥에 묶인 양 끝은 그대로, 닿은 곳이 가장 많이 밀린다
	float pin = 1.0 - pow( abs( position.x ) / ${(MESH.wide / 2).toFixed(4)}, 4.0 );
	vec2 away = ( position.xy - uAt ) * vec2( 7.0, 9.0 ); // 음수의 pow는 기기마다 답이 달라서 곱한다
	transformed.z += uPush * pin * exp( - away.x * away.x ) * ( 0.55 + 0.45 * exp( - away.y * away.y ) );`,
      );
    };
    this.net = new THREE.Mesh(new THREE.PlaneGeometry(MESH.wide, NET.h - MESH.low, 28, 6).translate(0, (NET.h + MESH.low) / 2, 0), m);
    this.net.renderOrder = 4;

    this.shade = floor(
      { uDark: { value: 0 }, uSoft: { value: 0 } },
      `
	uniform float uDark;
	uniform float uSoft;
	void main() {
		float r = length( vAt );
		float a = ( 1.0 - smoothstep( 0.62 - uSoft * 0.5, 0.72 + uSoft * 0.28, r ) ) * uDark;
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( 0.10, 0.05, 0.12, a );
		#include <colorspace_fragment>
	}`,
      3,
    );
    this.ring = floor(
      { uTint: { value: new THREE.Color() }, uLeft: { value: 1 }, uSeen: { value: 0 }, uTime: { value: 0 } },
      `
	uniform vec3 uTint;
	uniform float uLeft; // 떨어지기까지 남은 시간 1 → 0
	uniform float uSeen;
	uniform float uTime;
	float band( float r, float at, float w ) { return 1.0 - smoothstep( w * 0.55, w, abs( r - at ) ); }
	void main() {
		float r = length( vAt );
		// 가운데의 고리와, 다가와서 겹치는 순간 떨어지는 바깥 고리
		float near = 0.40;
		float white = band( r, near, 0.055 );
		float dark = band( r, near, 0.085 );
		float far = mix( near, 0.97, uLeft );
		float come = band( r, far, 0.05 ) * ( 0.62 + 0.38 * ( 1.0 - uLeft ) );
		float fill = ( 1.0 - smoothstep( near - 0.02, near, r ) ) * ( 0.16 + 0.26 * ( 1.0 - uLeft ) );
		vec3 c = mix( uTint * 0.35, uTint, max( white, fill * 2.0 ) );
		c = mix( c, vec3( 1.0 ), white * 0.55 );
		float a = max( max( white, dark * 0.5 ), max( come, fill ) );
		c = mix( c, mix( uTint, vec3( 1.0 ), 0.6 ), come * ( 1.0 - white ) );
		a *= uSeen;
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( c, a );
		#include <colorspace_fragment>
	}`,
      2,
    );
    this.ring.scale.setScalar(0.128);
    this.glow = floor(
      { uTint: { value: new THREE.Color() }, uLit: { value: 0 } },
      `
	uniform vec3 uTint;
	uniform float uLit;
	void main() {
		vec2 e = 1.0 - abs( vAt ) / vec2( ${w.toFixed(3)}, ${(d / 2).toFixed(3)} );
		float rim = exp( - min( e.x * ${(w * 34).toFixed(1)}, e.y * ${((d / 2) * 34).toFixed(1)} ) );
		float a = ( 0.24 + 0.76 * rim ) * uLit;
		if ( a < 0.004 ) discard;
		gl_FragColor = vec4( mix( uTint, vec3( 1.0 ), rim * 0.55 ), a );
		#include <colorspace_fragment>
	}`,
      1,
      w,
      d / 2,
    );
    this.shade.position.y = 0.0016;
    this.ring.position.y = 0.0012;
    this.glow.position.y = 0.0006;

    // 몇 번 쳤는지: 테두리에 박힌 구슬 세 개씩
    this.studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0135, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), RULES.touches * 2);
    this.studs.frustumCulled = false;
    const o = new THREE.Matrix4();
    for (const side of [0, 1]) for (let i = 0; i < RULES.touches; i++) this.studs.setMatrixAt(side * RULES.touches + i, o.setPosition((i - (RULES.touches - 1) / 2) * 0.046 * (side ? -1 : 1), LIP - 0.0005, (d + FRAME / 2) * (side ? -1 : 1)));
    this.count(0, 0);
    this.count(1, 0);

    this.field.add(mat, posts, this.net, this.shade, this.ring, this.glow, this.studs);
    this.group.add(frame(), this.field);
  }

  /** side 편이 n번 쳤다 */
  count(side: 0 | 1, n: number): void {
    if (this.used[side] === n) return;
    if (n > this.used[side]!) this.pulse[side] = 1;
    this.used[side] = n;
    this.paint(side);
  }
  private paint(side: 0 | 1): void {
    for (let i = 0; i < RULES.touches; i++) {
      const on = i < this.used[side]!;
      this.c.set(0x4a2c18);
      if (on) this.c.copy(this.colors[side]).lerp(WHITE, i === this.used[side]! - 1 ? this.pulse[side]! * 0.7 : 0);
      this.studs.setColorAt(side * RULES.touches + i, this.c);
    }
    this.studs.instanceColor!.needsUpdate = true;
  }

  /** 풍선이 그물을 스쳤다. way = 밀린 쪽 (z) */
  brush(x: number, y: number, way: number, k: number): void {
    this.shake.uAt.value.set(x, y);
    this.rate += way * k * 1.5;
  }

  /** 점수가 난 편의 코트가 빛난다 */
  flash(side: 0 | 1): void {
    this.lit = 1;
    this.glow.position.z = (COURT.d / 2) * (side ? -1 : 1);
    (this.glow.material.uniforms['uTint']!.value as THREE.Color).copy(this.colors[side]).lerp(WHITE, 0.25);
  }

  /** 풍선의 자리와, 떨어질 곳(없으면 to = -1), 떨어지기까지 남은 비율 */
  update(dt: number, ball: THREE.Vector3, shown: number, land: { x: number; z: number }, to: -1 | 0 | 1, left: number): void {
    // 그물의 용수철
    const n = 3;
    for (let i = 0; i < n; i++) {
      this.rate += (-520 * this.push - 9 * this.rate) * (dt / n);
      this.push += this.rate * (dt / n);
    }
    this.shake.uPush.value = max(-0.05, min(0.05, this.push));

    const high = max(0, ball.y - BALL.r);
    const s = this.shade;
    s.position.x = ball.x + high * 0.05;
    s.position.z = ball.z + high * 0.04;
    s.scale.setScalar(BALL.r * (1.12 + high * 0.55));
    s.material.uniforms['uDark']!.value = shown * (0.5 - 0.3 * min(1, high / 0.6));
    s.material.uniforms['uSoft']!.value = 0.35 + 0.65 * min(1, high / 0.5);

    this.seen += ((to < 0 ? 0 : 1) - this.seen) * (1 - Math.exp(-dt * 16));
    const r = this.ring;
    r.visible = this.seen > 0.02;
    if (to >= 0) {
      r.position.x = land.x;
      r.position.z = land.z;
      (r.material.uniforms['uTint']!.value as THREE.Color).copy(this.colors[to as 0 | 1]);
      r.material.uniforms['uLeft']!.value = max(0, min(1, left));
    }
    r.material.uniforms['uSeen']!.value = this.seen;

    this.lit *= Math.exp(-dt * 2.1);
    this.glow.visible = this.lit > 0.01;
    this.glow.material.uniforms['uLit']!.value = min(0.9, this.lit * 1.1);
    for (const side of [0, 1] as const) {
      if (this.pulse[side]! <= 0) continue;
      this.pulse[side] = max(0, this.pulse[side]! - dt * 2.5);
      this.paint(side);
    }
  }
}
const WHITE = new THREE.Color(0xffffff);
