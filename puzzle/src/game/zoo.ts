// 신비한 동물들의 우리: 모델을 불러오고, 큰 몸을 빌려주고, 판 위의 작은 것들을 그린다.
// 판은 이것 없이도 바로 놀 수 있다. 아직 안 온 동물은 빛 덩이로 앉아 있다.
import * as THREE from 'three';
import { unzlibSync } from 'three/examples/jsm/libs/fflate.module.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { coil } from '../dragon/flight.ts';
import { loadHead, type HeadParts } from '../dragon/head.ts';
import { BOARD, DRAGON } from '../dragon/numbers.ts';
import { dragonSkin, dragonUniforms, type DragonUniforms, type Shared } from '../dragon/skin.ts';
import { Spine } from '../dragon/spine.ts';
import { N, SPECIALS, type Special } from '../sim/kinds.js';
import { Figure, Pack, openKit, type Kit } from './figure.ts';
import { TINT } from './fx.ts';
import dragonBin from './models/dragon.bin?url';
import foxBin from './models/fox.bin?url';
import foxMap from './models/fox.webp?url';
import phoenixBin from './models/phoenix.bin?url';
import phoenixMap from './models/phoenix.webp?url';
import tigerBin from './models/tiger.bin?url';
import tigerMap from './models/tiger.webp?url';
import * as P from './poses.ts';

const FILES = { tiger: [tigerBin, tigerMap], phoenix: [phoenixBin, phoenixMap], fox: [foxBin, foxMap] } as const;
export type Beast = 'tiger' | 'phoenix' | 'fox';

interface DragonKit {
  body: THREE.BufferGeometry[];
  head: THREE.BufferGeometry[];
  maps: Omit<HeadParts, 'shape'>;
}

/** 솎아 둔 용 (tools/rig/dragon.mjs) */
async function openDragon(): Promise<DragonKit> {
  const [raw, { shape, ...maps }] = await Promise.all([fetch(dragonBin).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`dragon ${r.status}`)))), loadHead(), MeshoptDecoder.ready]);
  const all = unzlibSync(new Uint8Array(raw));
  const size = new DataView(all.buffer, all.byteOffset).getUint32(0, true);
  interface Lv { n: number; tris: number; pos: number; nor: number; rgb: number; look: number; at: number; tile: number; idx: number } // prettier-ignore
  const meta = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + size))) as { body: Lv[]; head: { tris: number; idx: number }[] };
  let from = 4 + size;
  const take = (n: number): Uint8Array => all.subarray(from, (from += n));
  const index = (tris: number, bytes: number): THREE.BufferAttribute => {
    const out = new Uint8Array(tris * 12);
    MeshoptDecoder.decodeIndexBuffer(out, tris * 3, 4, take(bytes));
    return new THREE.BufferAttribute(Uint16Array.from(new Uint32Array(out.buffer)), 1);
  };
  const body = meta.body.map((l) => {
    const g = new THREE.BufferGeometry();
    const read = (bytes: number, stride: number): ArrayBuffer => {
      const out = new Uint8Array(l.n * stride);
      MeshoptDecoder.decodeVertexBuffer(out, l.n, stride, take(bytes));
      return out.buffer;
    };
    const p = new Uint16Array(read(l.pos, 8));
    const pos = new Float32Array(l.n * 3);
    for (let i = 0; i < l.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = (p[i * 4 + k]! / 65535) * 8 - 4;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(read(l.nor, 4)), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(read(l.rgb, 4)), 4, true));
    g.setAttribute('aLook', new THREE.BufferAttribute(new Uint8Array(read(l.look, 4)), 4, true));
    const a = new Uint16Array(read(l.at, 4));
    g.setAttribute('aAt', new THREE.BufferAttribute(Float32Array.from(a, (v, i) => (v / 65535) * (i % 2 ? 1 : 16)), 2));
    g.setAttribute('aTile', new THREE.BufferAttribute(new Int8Array(read(l.tile, 4)), 4, true));
    // 색은 셋만 쓴다: 네 번째 칸은 비어 있어 투명으로 읽히지 않게 채운다
    const c = g.getAttribute('color').array as Uint8Array;
    for (let i = 3; i < c.length; i += 4) c[i] = 255;
    g.setIndex(index(l.tris, l.idx));
    return g;
  });
  const head = meta.head.map((l) => {
    const g = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(shape.attributes)) g.setAttribute(k, v);
    g.setIndex(index(l.tris, l.idx));
    return g;
  });
  return { body, head, maps };
}

/** 큰 용 한 마리의 몸 */
export class DragonBody {
  readonly spine = new Spine();
  readonly skin: DragonUniforms;
  readonly group = new THREE.Group();
  private readonly kit: DragonKit;
  private readonly parts: THREE.Mesh[];
  constructor(kit: DragonKit, shared: Shared) {
    this.kit = kit;
    this.skin = dragonUniforms(shared, this.spine.map);
    this.skin.uTail.value = 1;
    this.parts = [new THREE.Mesh(kit.head[0]!, dragonSkin(this.skin, kit.maps)), new THREE.Mesh(kit.body[0]!, dragonSkin(this.skin, null))];
    for (const m of this.parts) m.frustumCulled = false;
    this.group.add(...this.parts);
  }
  level(n: number): void {
    this.parts[0]!.geometry = this.kit.head[n]!;
    this.parts[1]!.geometry = this.kit.body[n]!;
  }
}

/** 판 위에 앉은 작은 것 하나 */
export interface Mini {
  k: Special;
  x: number;
  y: number;
  z: number;
  size: number;
  /** 옆으로 기울기, 앞뒤로 기울기, 돌기 */
  roll: number;
  pitch: number;
  yaw: number;
  squash: number;
  /** 용: 날아갈 쪽 */
  way?: 'h' | 'v';
}
/** 용이 날아갈 쪽을 가리키는 화살표 한 쌍씩. 가운데는 밝고 둘레는 짙어 어느 동물 위에서도 보인다 */
class Arrows {
  readonly mesh: THREE.InstancedMesh;
  constructor() {
    const pos: number[] = [];
    const hue: number[] = [];
    // ㄱ자 화살촉: 끝(위), 바깥 어깨, 안쪽 어깨, 안쪽 끝
    for (const [grow, y, c] of [[0.0021, 0, [0.07, 0.035, 0.005]], [0, 0.0004, [1, 0.8, 0.3]]] as const) {
      const at: [number, number][] = [[0, -0.0072 - grow * 1.2], [0.0088 + grow, 0.0008 - grow * 0.2], [0.0074 + grow * 0.4, 0.0042 + grow], [0, -0.0026 + grow * 1.1]];
      for (const m of [1, -1])
        for (const k of m > 0 ? [0, 3, 1, 1, 3, 2] : [0, 1, 3, 1, 2, 3]) {
          pos.push(at[k]![0] * m, y, at[k]![1]);
          hue.push(...c);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hue), 3));
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, depthTest: false, depthWrite: false }), N * 2);
    // 앉은 동물들 위에, 나와서 노니는 큰 동물들 아래에 (그것들은 renderOrder 2)
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
}
/** 작은 용: 한 똬리를 나눠 쓴다 */
class Coils {
  readonly meshes: THREE.InstancedMesh[];
  readonly spine = new Spine();
  private readonly skin: DragonUniforms;
  constructor(kit: DragonKit, shared: Shared) {
    this.skin = dragonUniforms(shared, this.spine.map);
    this.skin.uClip.value = -9;
    this.skin.uLag.value = 0;
    this.skin.uUnder.value = 0.3;
    this.skin.uHeat.value = 0.16;
    this.meshes = [new THREE.InstancedMesh(kit.head[2]!, dragonSkin(this.skin, kit.maps), N), new THREE.InstancedMesh(kit.body[2]!, dragonSkin(this.skin, null), N)];
  }
  pose(t: number): void {
    const S = DRAGON.mini;
    const shape = coil(0, 0.004, S, 0, t);
    this.spine.set({
      body: (d, o, b) => {
        shape(d, o, b);
        o.y -= BOARD.top;
      },
      face: face.set(Math.sin(t * 1.3) * 0.12, 1.15 + Math.sin(t * 0.9) * 0.06, 1),
      up: up.set(0, 1, -1.1),
      scale: S * 1.06,
      raise: 0.6,
      sway: 0,
      heave: 0,
      beat: 0,
      dt: 0,
    });
  }
}
/** 작은 용은 머리가 크다: 멀리서도 얼굴이 보이게 */
const HEAD = 1.62; // 임시값
const bigger = new THREE.Matrix4();
const face = new THREE.Vector3();
const up = new THREE.Vector3();

const o = new THREE.Object3D();
const turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class Zoo {
  readonly group = new THREE.Group();
  private readonly shared: Shared;
  private readonly kits: Partial<Record<Beast, Kit>> = {};
  private dragonKit: DragonKit | null = null;
  private readonly packs: Partial<Record<Beast, Pack>> = {};
  private coils: Coils | null = null;
  private readonly idle: Record<Beast, Figure[]> = { tiger: [], phoenix: [], fox: [] };
  private readonly idleDragons: DragonBody[] = [];
  /** 지금 나와 있는 큰 몸 */
  private out = 0;
  /** 느린 기기: 처음부터 가벼운 몸 */
  low = false;
  readonly minis: Mini[] = [];
  /** 다 왔을 때 한 번 */
  onReady: () => void = () => {};

  private readonly arrows = new Arrows();
  constructor(shared: Shared) {
    this.shared = shared;
    this.group.add(this.arrows.mesh);
  }

  /** 하나씩 불러온다. 하나가 실패해도 나머지는 산다 */
  async load(): Promise<void> {
    const beast = async (k: Beast): Promise<void> => {
      this.kits[k] = await openKit(...FILES[k]);
      const p = (this.packs[k] = new Pack(this.kits[k]!, this.shared, new THREE.Color(...TINT[k]), N));
      p.u.uHeat.value = 0.22;
      this.group.add(p.mesh);
    };
    const all = await Promise.allSettled([
      openDragon().then((k) => {
        this.dragonKit = k;
        this.coils = new Coils(k, this.shared);
        this.group.add(...this.coils.meshes);
        for (const m of this.coils.meshes) {
          m.frustumCulled = false;
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        }
      }),
      beast('tiger'),
      beast('phoenix'),
      beast('fox'),
    ]);
    for (const r of all) if (r.status === 'rejected') console.error(r.reason);
    this.onReady();
  }
  /** 처음 나올 때 끊기지 않게, 저마다 한 마리를 미리 만들어 둔다. 그리는 준비는 무대가 한다 */
  stock(): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    if (this.dragonKit) {
      const d = this.dragon();
      if (d) {
        list.push(d.group);
        this.back(d);
      }
    }
    for (const k of ['tiger', 'phoenix', 'fox'] as const) {
      const f = this.borrow(k);
      if (!f) continue;
      list.push(f.mesh);
      this.back(f, k);
    }
    return list;
  }
  has(k: Special): boolean {
    return k === 'dragon' ? !!this.dragonKit : !!this.kits[k];
  }

  /** 함께 나온 큰 몸이 많을수록 가벼운 것을 준다 */
  private lod(): number {
    return Math.min(2, (this.low ? 1 : 0) + (this.out > 2 ? 1 : 0) + (this.out > 6 ? 1 : 0));
  }
  /** 더 많으면 빛만으로 난다 */
  private get full(): boolean {
    return this.out >= (this.low ? 6 : 10);
  }
  borrow(k: Beast): Figure | null {
    const kit = this.kits[k];
    if (!kit || this.full) return null;
    const f = this.idle[k].pop() ?? new Figure(kit, this.shared, new THREE.Color(...TINT[k]));
    f.level(this.lod());
    f.relax();
    f.at.position.set(0, 0, 0);
    f.at.rotation.set(0, 0, 0);
    f.at.scale.setScalar(0.0001);
    f.u.uGone.value = f.u.uHeat.value = 0;
    this.out++;
    f.mesh.renderOrder = 2;
    this.group.add(f.mesh);
    return f;
  }
  dragon(): DragonBody | null {
    if (!this.dragonKit || this.full) return null;
    const d = this.idleDragons.pop() ?? new DragonBody(this.dragonKit, this.shared);
    d.level(this.lod());
    d.skin.uGone.value = d.skin.uHeat.value = 0;
    d.spine.jump();
    this.out++;
    for (const m of d.group.children) m.renderOrder = 2;
    this.group.add(d.group);
    return d;
  }
  back(f: Figure | DragonBody, k?: Beast): void {
    this.out--;
    if (f instanceof DragonBody) {
      this.group.remove(f.group);
      this.idleDragons.push(f);
    } else {
      this.group.remove(f.mesh);
      this.idle[k!].push(f);
    }
  }

  /** 판 위의 작은 것들을 그린다 */
  draw(t: number, face = 0, rise = 0): void {
    turn.setFromAxisAngle(UP, face);
    const n: Record<Special, number> = { tiger: 0, dragon: 0, phoenix: 0, fox: 0 };
    let arrows = 0;
    for (const m of this.minis) {
      o.position.set(m.x, m.y, m.z);
      o.rotation.set(m.pitch + (m.k === 'dragon' ? 0 : rise), m.yaw, m.roll);
      if (face) o.quaternion.premultiply(turn);
      const [w, h] = [m.size * (1 + m.squash * 0.6), m.size * (1 - m.squash)];
      o.scale.set(w, h, w);
      o.updateMatrix();
      const i = n[m.k]++;
      if (m.k === 'dragon') {
        if (!this.coils) continue;
        const { meshes, spine } = this.coils;
        meshes[1]!.setMatrixAt(i, o.matrix);
        const { x, y, z } = spine.head;
        bigger.makeScale(HEAD, HEAD, HEAD).setPosition(x * (1 - HEAD), y * (1 - HEAD) + 0.004, z * (1 - HEAD) - 0.003);
        meshes[0]!.setMatrixAt(i, bigger.premultiply(o.matrix));
        if (m.way)
          for (const s of [1, -1]) {
            const far = 0.0205 + 0.0022 * Math.sin(t * 5);
            const h = m.way === 'h';
            o.position.set(m.x + (h ? s * far : 0), m.y + 0.021, m.z + (h ? 0.001 : s > 0 ? far - 0.003 : -far - 0.007));
            o.rotation.set(0, h ? (s > 0 ? -Math.PI / 2 : Math.PI / 2) : s > 0 ? Math.PI : 0, 0);
            o.scale.setScalar(m.size);
            o.updateMatrix();
            this.arrows.mesh.setMatrixAt(arrows++, o.matrix);
          }
      } else {
        const p = this.packs[m.k];
        if (p) o.matrix.toArray(p.mesh.instanceMatrix.array, i * 16);
      }
    }
    this.minis.length = 0;
    this.arrows.mesh.count = arrows;
    this.arrows.mesh.visible = arrows > 0;
    if (arrows) this.arrows.mesh.instanceMatrix.needsUpdate = true;
    for (const k of SPECIALS) {
      if (k === 'dragon') {
        if (!this.coils) continue;
        for (const m of this.coils.meshes) {
          m.visible = n[k] > 0;
          m.count = n[k];
          m.instanceMatrix.needsUpdate = true;
        }
        if (n[k]) this.coils.pose(t);
        continue;
      }
      const p = this.packs[k];
      if (!p) continue;
      p.mesh.visible = n[k] > 0;
      p.mesh.count = n[k];
      p.mesh.instanceMatrix.needsUpdate = true;
      if (!n[k]) continue;
      p.relax();
      P.mini(p, k, t);
      p.settle();
    }
  }
}
