// 받은 머리 모델을 등뼈의 좌표로 옮긴다: 두개골은 이음매에 단단히 붙고, 목은 등뼈를 따라 휜다.
// 그래서 머리의 목과 코드로 만든 몸이 한 뼈대로 함께 움직이고, 이음매가 벌어지지 않는다.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, smooth } from './numbers.ts';
import url from './head.glb?url';

/** 모델 안에서 목의 뼈대 (y, z). 앞이 +z, 위가 +y */
const BONE: readonly (readonly [number, number])[] = [[0.06, -0.29], [-0.06, -0.295], [-0.2, -0.29], [-0.36, -0.23], [-0.52, -0.13], [-0.68, -0.05], [-0.87, 0.005], [-1.05, 0.04]];

/** 입 안 가운데 (불이 나오는 곳): 이음매에서 앞으로, 위로 */
export const MOUTH = { ahead: 1.02, up: -0.16 } as const;

export interface HeadParts {
  shape: THREE.BufferGeometry;
  map: THREE.Texture | null;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}

export async function loadHead(): Promise<HeadParts> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.loadAsync(url);
  scene.updateMatrixWorld(true);
  let mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) mesh = o as typeof mesh;
  });
  const m = mesh!;
  const g = m.geometry;
  const [P, N] = [g.getAttribute('position'), g.getAttribute('normal')];
  const n = P.count;
  const pos = new Float32Array(n * 3);
  const nor = new Int8Array(n * 3);
  const at = new Float32Array(n * 2);
  const look = new Uint8Array(n * 3);

  // 뼈대를 잘게 나눈다
  const c = new THREE.CatmullRomCurve3(BONE.map(([y, z]) => new THREE.Vector3(0, y, z)), false, 'centripetal');
  const K = 120;
  const pts = c.getSpacedPoints(K);
  const each = c.getLength() / K;
  const tan = pts.map((_, i) => c.getTangentAt(i / K));

  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
    w.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
    // 가장 가까운 뼈대 자리
    let [best, k] = [9, 0];
    for (let j = 0; j <= K; j++) {
      const e = (v.y - pts[j]!.y) ** 2 + (v.z - pts[j]!.z) ** 2;
      if (e < best) [best, k] = [e, j];
    }
    // 턱과 수염은 목 앞에 있어도 머리에 붙는다
    const t0 = tan[k]!;
    const front = -(v.y - pts[k]!.y) * t0.z + (v.z - pts[k]!.z) * t0.y; // + = 등 쪽
    const throat = 1 - smooth(0.36, 0.47, -front);
    const d = clamp(k * each * throat, 0, 1.2);
    const j = Math.round(d / each);
    const o = pts[j]!;
    const t = tan[j]!; // 꼬리 쪽
    // 등 쪽 = 꼬리 쪽을 90도 돌린 것 (맨 위에서 목이 곧게 내려갈 때 -z)
    const [by, bz] = [-t.z, t.y];
    const put = (y: number, z: number): readonly [number, number] => [y * by + z * bz, y * t.y + z * t.z];
    const [up, back] = put(v.y - o.y, v.z - o.z);
    pos.set([-v.x, up, back + (d - j * each)], i * 3);
    const [nu, nb] = put(w.y, w.z);
    nor.set([Math.round(-w.x * 127), Math.round(nu * 127), Math.round(nb * 127)], i * 3);
    // 긴 수염과 갈기 끝은 머리를 조금 늦게 따라온다
    const side = Math.abs(v.x);
    const whisker = 0.85 * smooth(0.24, 0.5, side) * smooth(0.42, 0.55, v.z);
    const behind = v.z < pts[k]!.z ? Math.hypot(v.y - pts[k]!.y, v.z - pts[k]!.z) : 0;
    const mane = 0.6 * smooth(0.4, 0.8, behind) * (1 - smooth(0.24, 0.34, side) * smooth(0.32, 0.46, v.y));
    at.set([d, Math.max(whisker, mane)], i * 2);
    // 뿔만 금속으로
    const antler = v.y > 0.42 ? smooth(0.42, 0.5, v.y) * smooth(0.27, 0.31, Math.abs(v.x)) * smooth(-0.5, -0.36, v.z) : 0;
    look[i * 3 + 1] = antler * 255;
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  shape.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  shape.setAttribute('uv', g.getAttribute('uv'));
  shape.setAttribute('aAt', new THREE.BufferAttribute(at, 2));
  shape.setAttribute('aLook', new THREE.BufferAttribute(look, 3, true));
  shape.setIndex(g.index);
  const { map, normalMap, roughnessMap } = m.material;
  for (const x of [map, normalMap]) if (x) x.anisotropy = 4;
  return { shape, map, normalMap, roughnessMap };
}
