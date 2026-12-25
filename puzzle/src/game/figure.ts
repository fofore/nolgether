// 뼈가 있는 신비한 동물 (백호, 불사조, 구미호). tools/rig가 만든 꾸러미를 읽어, 뼈를 코드로 움직인다.
import * as THREE from 'three';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FIELD_GLSL } from '../dragon/field.ts';
import { patch, type Shared, type Uniforms } from '../dragon/skin.ts';

interface Level {
  n: number;
  tris: number;
  pos: number;
  nor: number;
  look: number;
  bone: number;
  way: number;
  uv: number;
  idx: number;
}
interface Meta {
  /** 이름, 어미의 차례, 자리 */
  bones: [string, number, number, number, number][];
  levels: Level[];
}
export interface Kit {
  meta: Meta;
  /** [가까이, 여럿이 함께일 때, 판 위의 작은 것] */
  shapes: THREE.BufferGeometry[];
  map: THREE.Texture;
}

/** 꾸러미를 푼다 */
export async function openKit(url: string, picture: string): Promise<Kit> {
  const [raw, map] = await Promise.all([
    fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url} ${r.status}`)))),
    new THREE.TextureLoader().loadAsync(picture),
    MeshoptDecoder.ready,
  ]);
  const all = unzlibSync(new Uint8Array(raw));
  const size = new DataView(all.buffer, all.byteOffset).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + size))) as Meta;
  let at = 4 + size;
  const take = (n: number): Uint8Array => all.subarray(at, (at += n));
  const shapes = meta.levels.map((l) => {
    const g = new THREE.BufferGeometry();
    const read = (bytes: number, stride: number): Uint8Array => {
      const out = new Uint8Array(l.n * stride);
      MeshoptDecoder.decodeVertexBuffer(out, l.n, stride, take(bytes));
      return out;
    };
    const p = new Uint16Array(read(l.pos, 8).buffer);
    const pos = new Float32Array(l.n * 3);
    for (let i = 0; i < l.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = (p[i * 4 + k]! / 65535) * 5.6 - 2.8;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const four = (name: string, a: Uint8Array | Int8Array, norm: boolean): void => void g.setAttribute(name, new THREE.BufferAttribute(a, 4, norm));
    four('normal', new Int8Array(read(l.nor, 4).buffer), true);
    four('aLook', read(l.look, 4), true);
    four('skinIndex', read(l.bone, 4), false);
    four('skinWeight', read(l.way, 4), true);
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(read(l.uv, 4).buffer), 2, true));
    const idx = new Uint8Array(l.tris * 12);
    MeshoptDecoder.decodeIndexBuffer(idx, l.tris * 3, 4, take(l.idx));
    const wide = new Uint32Array(idx.buffer);
    g.setIndex(new THREE.BufferAttribute(l.n < 65536 ? Uint16Array.from(wide) : wide, 1));
    return g;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 4;
  return { meta, shapes, map };
}

export interface FigureUniforms extends Uniforms {
  /** 0 = 온전함, 1 = 모두 빛이 됨 */
  uGone: { value: number };
  /** 속에서 비치는 빛 */
  uHeat: { value: number };
  /** 제 빛깔 */
  uHue: { value: THREE.Color };
}
export const figureUniforms = (shared: Shared, hue: THREE.ColorRepresentation): FigureUniforms => ({ ...shared, uGone: { value: 0 }, uHeat: { value: 0 }, uHue: { value: new THREE.Color(hue) } });

export function figureSkin(u: FigureUniforms, map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, map });
  patch(mat, 'figure', u, {
    vertexTop: `
	attribute vec4 aLook;
	varying vec3 vLook;
	varying vec2 vTail;
	varying vec3 vRest;
	varying vec3 vAt;
	varying vec3 vWay;`,
    vertex: {
      skinning_vertex: `@
	vLook = aLook.xyz;
	vTail = uv;
	vRest = position;
	#ifdef USE_INSTANCING
		vAt = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
		vWay = mat3( instanceMatrix ) * objectNormal;
	#else
		vAt = transformed;
		vWay = objectNormal;
	#endif`,
    },
    fragmentTop: `${FIELD_GLSL}
	uniform sampler3D uNoise;
	uniform float uGone;
	uniform float uHeat;
	uniform vec3 uHue;
	varying vec3 vLook;
	varying vec2 vTail;
	varying vec3 vRest;
	varying vec3 vAt;
	varying vec3 vWay;
	float gEdge = 0.0;
	float gTip = 0.0;
	/** 코드로 만든 꼬리의 무늬. t = 뿌리에서 끝 */
	vec3 tailColor( float t, float a ) {
		float hair = texture( uNoise, vec3( t * 1.3, cos( a * 6.2832 ) * 0.9, sin( a * 6.2832 ) * 0.9 ) ).g - 0.5;
		if ( vLook.z < 0.37 ) {
			// 백호: 흰 바탕에 짙은 남빛 고리, 끝은 남빛
			float q = t * 8.2 + hair * 0.17 + sin( a * 12.566 + t * 40.0 ) * 0.04;
			float w = fwidth( q ) + 0.02;
			float ring = smoothstep( 0.27 + w, 0.27, abs( fract( q ) - 0.60 ) ) * smoothstep( 0.10, 0.16, t );
			ring = max( ring, smoothstep( 0.845, 0.86, t + hair * 0.03 ) );
			return mix( vec3( 0.84, 0.83, 0.85 ) * ( 1.0 + hair * 0.25 ), vec3( 0.014, 0.024, 0.085 ) * ( 1.0 + hair * 0.8 ), ring );
		}
		if ( vLook.z < 0.62 ) {
			// 구미호: 크림빛에서 보랏빛 끝으로
			gTip = smoothstep( 0.55, 1.0, t );
			vec3 c = mix( vec3( 0.86, 0.60, 0.50 ), vec3( 0.93, 0.82, 0.78 ), smoothstep( 0.0, 0.35, t ) );
			c = mix( c, vec3( 0.42, 0.13, 0.66 ), smoothstep( 0.50, 0.74, t + hair * 0.16 ) );
			return mix( c, vec3( 0.13, 0.030, 0.33 ), smoothstep( 0.76, 0.98, t + hair * 0.12 ) ) * ( 1.0 + hair * 0.35 );
		}
		// 불사조: 붉은 깃대, 금빛 테, 옥빛 눈
		vec3 c = mix( vec3( 0.50, 0.010, 0.016 ), vec3( 0.95, 0.20, 0.03 ), smoothstep( 0.35, 0.72, t + hair * 0.1 ) );
		float e = length( vec2( ( t - 0.85 ) * 9.0, ( abs( fract( a * 2.0 ) - 0.5 ) - 0.5 ) * 2.4 + 0.0 ) );
		gTip = smoothstep( 0.6, 0.95, t );
		c = mix( c, vec3( 0.98, 0.62, 0.14 ), smoothstep( 1.25, 1.05, e ) );
		c = mix( c, vec3( 0.05, 0.46, 0.46 ), smoothstep( 0.72, 0.62, e ) );
		return mix( c, vec3( 0.45, 0.01, 0.03 ), smoothstep( 0.36, 0.28, e ) ) * ( 1.0 + hair * 0.3 );
	}`,
    fragment: {
      clipping_planes_fragment: `
	if ( uGone > 0.0 ) {
		// 아래에서 위로, 빛이 되어 날아오른다
		// 모양과 그늘은 그대로 둔 채 속에서 빛이 차오르고, 발끝부터 위로 비치듯 옅어진다. 부서지는 조각은 없다
		float n = vRest.y * 0.36 + texture( uNoise, vRest * 0.8 ).r * 0.34;
		float left = smoothstep( 0.0, 0.62, n - uGone * 1.75 + 0.62 );
		float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
		if ( left <= grain * 0.98 ) discard;
		gEdge = max( 0.75 * smoothstep( 0.0, 0.5, uGone ), 1.0 - left );
	}`,
      color_fragment: 'if ( vLook.z > 0.1 ) diffuseColor.rgb = tailColor( vTail.x, vTail.y );',
      roughnessmap_fragment: 'float roughnessFactor = clamp( vLook.x, 0.12, 1.0 );',
      metalnessmap_fragment: 'float metalnessFactor = vLook.y;',
      // 흰 털이 방의 민트빛에 물들지 않게, 그늘을 살짝 따뜻하게
      aomap_fragment: `
	{
		float pale = 1.0 - smoothstep( 0.05, 0.4, max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) - min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) ) );
		reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, dot( reflectedLight.indirectDiffuse, vec3( 0.36, 0.42, 0.22 ) ) * vec3( 1.06, 1.0, 1.04 ), pale * 0.85 );
	}`,
      emissivemap_fragment: `
	{
		vec3 nB = normalize( vWay );
		vec3 eye = normalize( vViewPosition );
		float rim = pow( 1.0 - clamp( dot( normal, eye ), 0.0, 1.0 ), 3.0 );
		totalEmissiveRadiance += diffuseColor.rgb * fieldAt( vAt.xz ).rgb * clamp( 1.0 - vAt.y * 4.0, 0.2, 1.0 ) * ( 0.3 + 0.7 * clamp( 0.5 - nB.y, 0.0, 1.0 ) );
		// 제 몸이 품은 빛
		totalEmissiveRadiance += diffuseColor.rgb * uHeat * 0.30 + uHue * uHeat * ( rim * 0.9 + 0.03 );
		totalEmissiveRadiance += diffuseColor.rgb * gTip * uHeat * 1.2;
		vec3 hot = mix( uHue, vec3( 1.0, 0.98, 0.95 ), 0.45 );
		// 빛이 되어도 무늬와 얼굴과 그늘은 그대로 보인다
		totalEmissiveRadiance += ( diffuseColor.rgb * 0.45 + 0.05 ) * hot * gEdge + uHue * rim * gEdge * 1.5;
	}`,
    },
  });
  return mat;
}

/** 뼈마다 돌리는 각도. +x = 앞으로 숙인다(다리는 뒤로 간다) */
export type Pose = Readonly<Record<string, readonly [number, number?, number?]>>;
/** 양쪽에 같은 것을 (왼쪽 L, 오른쪽 R은 거울) */
export const both = (p: Pose): Pose => Object.fromEntries(Object.entries(p).flatMap(([n, [x, y = 0, z = 0]]) => [[`${n}L`, [x, y, z]], [`${n}R`, [x, -y, -z]]] as const));

/** 뼈대. 뼈의 자리는 판의 자리로 잰다 */
class Rig {
  /** 놓이는 자리, 방향, 크기 */
  readonly at = new THREE.Bone();
  readonly bones: Record<string, THREE.Bone> = {};
  readonly rest: Record<string, THREE.Vector3> = {};
  readonly list: THREE.Bone[] = [];
  readonly skeleton: THREE.Skeleton;

  constructor(kit: Kit) {
    kit.meta.bones.forEach(([name, up, x, y, z]) => {
      const b = new THREE.Bone();
      const p = kit.meta.bones[up];
      b.position.set(x - (p?.[2] ?? 0), y - (p?.[3] ?? 0), z - (p?.[4] ?? 0));
      (this.list[up] ?? this.at).add(b);
      this.list.push(b);
      this.bones[name] = b;
      this.rest[name] = b.position.clone();
    });
    this.at.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.list);
  }
  /** 모든 뼈를 처음 자리로 */
  relax(): void {
    for (const k in this.bones) {
      this.bones[k]!.position.copy(this.rest[k]!);
      this.bones[k]!.rotation.set(0, 0, 0);
      this.bones[k]!.scale.setScalar(1);
    }
  }
  /** 자세를 k만큼 더한다 */
  pose(p: Pose, k = 1): void {
    if (k === 0) return;
    for (const n in p) {
      const [x, y = 0, z = 0] = p[n]!;
      this.turn(n, x * k, y * k, z * k);
    }
  }
  turn(name: string, x: number, y = 0, z = 0): void {
    const r = this.bones[name]?.rotation;
    if (r) r.set(r.x + x, r.y + y, r.z + z);
  }
  /** 뼈에서 잰 자리를 판의 자리로 */
  where(name: string, out: THREE.Vector3): THREE.Vector3 {
    return this.bones[name]!.localToWorld(out);
  }
  /** 자세를 다 잡은 뒤에 부른다 */
  settle(): void {
    this.at.updateMatrixWorld(true);
  }
}

/** 한 마리 */
export class Figure extends Rig {
  readonly mesh: THREE.SkinnedMesh;
  readonly u: FigureUniforms;
  readonly kit: Kit;

  constructor(kit: Kit, shared: Shared, hue: THREE.ColorRepresentation, level = 0) {
    super(kit);
    this.kit = kit;
    this.u = figureUniforms(shared, hue);
    this.mesh = new THREE.SkinnedMesh(kit.shapes[level]!, figureSkin(this.u, kit.map));
    this.mesh.frustumCulled = false;
    // 뼈는 그림의 나무 밖에 둔다: 판의 자리가 곧 뼈의 자리라, 혼합현실에서 판을 옮겨도 함께 간다
    this.mesh.bind(this.skeleton, new THREE.Matrix4());
    this.mesh.bindMode = THREE.DetachedBindMode;
  }
  level(n: number): void {
    this.mesh.geometry = this.kit.shapes[Math.min(n, this.kit.shapes.length - 1)]!;
  }
}

/** 판 위의 작은 것들: 한 자세를 나눠 쓰며 한 번에 그린다 */
export class Pack extends Rig {
  readonly mesh: THREE.SkinnedMesh & { count: number; instanceMatrix: THREE.InstancedBufferAttribute };
  readonly u: FigureUniforms;

  constructor(kit: Kit, shared: Shared, hue: THREE.ColorRepresentation, most: number) {
    super(kit);
    this.u = figureUniforms(shared, hue);
    const m = new THREE.SkinnedMesh(kit.shapes[kit.shapes.length - 1]!, figureSkin(this.u, kit.map));
    m.frustumCulled = false;
    m.bind(this.skeleton, new THREE.Matrix4());
    m.bindMode = THREE.DetachedBindMode;
    // 셋(three)에는 뼈가 있으면서 여럿인 것이 따로 없어, 여럿이라는 표시만 더한다
    this.mesh = Object.assign(m, { isInstancedMesh: true, count: 0, instanceColor: null, morphTexture: null, instanceMatrix: new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 16).setUsage(THREE.DynamicDrawUsage) });
  }
}
