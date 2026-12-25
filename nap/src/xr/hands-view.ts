// (알까기에서 옮겨 옴) 혼합현실의 손. 가짜 손을 그리는 대신, 손 모양만큼 판을 비쳐 보이게 해서 진짜 손이 보이게 한다.
// (그대로 두면 바구니와 동물이 언제나 진짜 손을 덮어 버린다.) 다 비우지는 않아서 손 밑의 동물도 은은히 보인다.
import * as THREE from 'three';
import { HELD_MARK } from '../view/herd.ts';
import type { Pincher } from './pincher.ts';

/** 손이 판을 비우는 정도 0~1 */
const CLEAR = 0.74; // 임시값

const BONES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [2, 6],
  ...[5, 10, 15, 20].flatMap((a) => [[0, a], [a, a + 1], [a + 1, a + 2], [a + 2, a + 3], [a + 3, a + 4]] as [number, number][]),
  [6, 11], [11, 16], [16, 21], [5, 10], [10, 15], [15, 20],
]; // prettier-ignore
const EACH = BONES.length;
const MOST = EACH * 2;

export class HandsView {
  readonly group = new THREE.Group();
  /** 사진에만 쓰는 살빛 손 (dev/shot.ts). 안경에서는 진짜 손이 보인다 */
  readonly skin: THREE.Mesh;
  private readonly a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly b = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly shape = new THREE.InstancedBufferGeometry();
  private readonly shown = [0, 0];
  private readonly beams: THREE.Mesh[] = [];
  private readonly dots: THREE.Mesh[] = [];
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly m = new THREE.Matrix4();

  constructor() {
    // 양 끝이 둥근 막대: 꼭짓점마다 어느 끝에 붙는지만 알면 된다
    const ball = new THREE.SphereGeometry(1, 14, 9);
    const p = ball.getAttribute('position') as THREE.BufferAttribute;
    const end = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) end[i] = p.getY(i) < 0 ? 1 : 0;
    this.shape.setIndex(ball.index);
    this.shape.setAttribute('position', p);
    this.shape.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.shape.setAttribute('aFrom', this.a);
    this.shape.setAttribute('aTo', this.b);
    this.shape.instanceCount = 0;
    const vertexShader = `
	attribute float end;
	attribute vec4 aFrom;
	attribute vec4 aTo;
	varying vec3 vN;
	varying vec3 vP;
	void main() {
		vec3 y = aFrom.xyz - aTo.xyz;
		float len = max( length( y ), 1e-5 );
		y /= len;
		vec3 x = normalize( cross( y, abs( y.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
		vec3 z = cross( x, y );
		vec3 n = x * position.x + y * position.y + z * position.z;
		vec4 e = mix( aFrom, aTo, end );
		vN = n;
		vP = e.xyz + n * e.w;
		gl_Position = projectionMatrix * viewMatrix * vec4( vP, 1.0 );
	}`;
    // 먼저 깊이만, 그다음 한 겹만 비운다 (겹친 손가락이 두 번 비지 않게)
    const depth = new THREE.Mesh(this.shape, new THREE.ShaderMaterial({ vertexShader, fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }', colorWrite: false, transparent: true }));
    const hole = new THREE.Mesh(
      this.shape,
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: `
	varying vec3 vN;
	varying vec3 vP;
	void main() {
		float face = max( dot( normalize( vN ), normalize( cameraPosition - vP ) ), 0.0 );
		float a = ${CLEAR.toFixed(2)} * smoothstep( 0.05, 0.55, face );
		float rim = pow( 1.0 - face, 2.5 ) * 0.07;
		gl_FragColor = vec4( vec3( 1.0, 0.86, 0.68 ) * rim, a );
	}`,
        transparent: true,
        depthWrite: false,
        depthFunc: THREE.EqualDepth,
        // 손에 든 동물 위는 비우지 않는다: 인형 뒤로 손가락이 돌아간 것처럼, 비쳐 보이는 데 없이
        stencilWrite: true,
        stencilRef: HELD_MARK,
        stencilFunc: THREE.NotEqualStencilFunc,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        premultipliedAlpha: true,
      }),
    );
    depth.frustumCulled = hole.frustumCulled = false;
    depth.renderOrder = 20;
    hole.renderOrder = 21;
    this.group.add(depth, hole);
    this.skin = new THREE.Mesh(this.shape, new THREE.ShaderMaterial({ vertexShader, fragmentShader: 'varying vec3 vN; void main() { gl_FragColor = vec4( mix( vec3( 0.42, 0.22, 0.15 ), vec3( 0.86, 0.6, 0.47 ), 0.5 + 0.5 * dot( normalize( vN ), normalize( vec3( -0.4, 0.8, 0.5 ) ) ) ), 1.0 ); }' }));
    this.skin.frustumCulled = false;

    const tube = new THREE.CylinderGeometry(0.0009, 0.0016, 1, 8, 1, true).translate(0, 0.5, 0);
    const dot = new THREE.SphereGeometry(0.0045, 14, 10);
    for (let i = 0; i < 2; i++) {
      const beam = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: 0xfff1dc, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
      const d = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
      beam.renderOrder = 22;
      d.renderOrder = 23;
      beam.visible = d.visible = false;
      this.beams.push(beam);
      this.dots.push(d);
      this.group.add(beam, d);
    }
  }

  hide(): void {
    this.shape.instanceCount = 0;
    this.shown.fill(0);
    for (const x of [...this.beams, ...this.dots]) x.visible = false;
  }

  /** 손마다. to = 광선이 닿은 곳 (광선을 안 보이면 null), near = 손끝 점을 보일지, hot = 집을 것이 있음 */
  mark(p: Pincher, to: THREE.Vector3 | null, near: boolean, hot: boolean): void {
    const beam = this.beams[p.hand]!;
    const dot = this.dots[p.hand]!;
    const s = p.sample;
    beam.visible = p.tracked && to !== null;
    dot.visible = p.tracked && (to !== null || near);
    (dot.material as THREE.MeshBasicMaterial).color.set(hot ? 0xff8a2b : 0xffffff);
    if (to && beam.visible) {
      // 손 바로 앞은 비워 두고 시작한다
      this.v.set(s.ox + s.dx * 0.05, s.oy + s.dy * 0.05, s.oz + s.dz * 0.05);
      const len = Math.max(0.001, this.v.distanceTo(to));
      beam.position.copy(this.v);
      beam.quaternion.setFromUnitVectors(this.up, this.w.copy(to).sub(this.v).normalize());
      beam.scale.set(1, len, 1);
      dot.position.copy(to);
    } else dot.position.set(s.px, s.py, s.pz);
    dot.scale.setScalar(hot ? 1.25 : 0.85);
  }

  update(dt: number, list: readonly Pincher[]): void {
    let n = 0;
    for (const p of list) {
      const i = p.hand;
      const seen = p.tracked && (p.kind === 'controller' || p.joints?.valid === true);
      this.shown[i] = Math.min(1, Math.max(0, this.shown[i]! + (seen ? dt : -dt) * 8));
      if (!seen) continue;
      const k = this.shown[i]!;
      if (p.kind === 'controller') {
        // 컨트롤러: 둥근 머리와 손잡이, 그 둘레의 손
        this.m.fromArray(p.grip);
        this.rod(n++, [0, -0.004, -0.024], 0.033 * k, [0, 0, 0.01], 0.03 * k);
        this.rod(n++, [0, 0, 0.0], 0.03 * k, [0, 0.002, 0.075], 0.026 * k);
        continue;
      }
      const { mats, radii } = p.joints!;
      for (const [a, b] of BONES) {
        for (const [at, j] of [[this.a, a], [this.b, b]] as const) {
          at.setXYZW(n, mats[j * 16 + 12]!, mats[j * 16 + 13]!, mats[j * 16 + 14]!, Math.min(0.022, Math.max(0.0065, radii[j]! * (j === 0 ? 1 : 1.08))) * k);
        }
        n++;
      }
    }
    this.shape.instanceCount = n;
    this.a.needsUpdate = this.b.needsUpdate = true;
  }

  private rod(i: number, from: readonly number[], r0: number, to: readonly number[], r1: number): void {
    this.v.set(from[0]!, from[1]!, from[2]!).applyMatrix4(this.m);
    this.a.setXYZW(i, this.v.x, this.v.y, this.v.z, r0);
    this.v.set(to[0]!, to[1]!, to[2]!).applyMatrix4(this.m);
    this.b.setXYZW(i, this.v.x, this.v.y, this.v.z, r1);
  }
}
