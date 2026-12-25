// 안경 없이 할 때의 방: 따뜻한 나무 책상, 삼베 깔개, 바둑통 둘, 찻잔, 작은 화분.
import * as THREE from 'three';
import { makeRng } from '../sim/index.js';
import { boxShade } from './shade.ts';
import { canvas, linen, paintWood, texture } from './textures.ts';

const BACK = 0x8a5a3a;

const lathe = (pts: readonly (readonly [number, number])[], m: THREE.Material, n = 40): THREE.Mesh => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), m);

/** 둥근 물건의 그늘 */
function under(r: number): THREE.Mesh {
  const s = boxShade(r * 2, r * 2, r * 0.8, 0.8, r);
  s.position.y = 0.0012;
  return s;
}

function bowl(stones: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7c3f1f, roughness: 0.34, envMapIntensity: 0.8 });
  g.add(lathe([[0, 0], [0.036, 0], [0.043, 0.003], [0.058, 0.02], [0.063, 0.038], [0.058, 0.056], [0.049, 0.064], [0.045, 0.063], [0.05, 0.054], [0.05, 0.04], [0, 0.04]], wood)); // prettier-ignore
  const pile = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0112, 16, 10).scale(1, 0.42, 1), stones, 26);
  const r = makeRng(3);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399;
    const d = 0.0088 * Math.sqrt(i) * 0.86;
    q.setFromEuler(e.set((r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7));
    m.compose(new THREE.Vector3(Math.cos(a) * d, 0.05 + (1 - (d / 0.045) ** 2) * 0.009 + r() * 0.003, Math.sin(a) * d), q, new THREE.Vector3(1, 1, 1));
    pile.setMatrixAt(i, m);
  }
  g.add(pile, under(0.056));
  return g;
}

function cup(): THREE.Group {
  const g = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({ color: 0xc9d0c6, roughness: 0.28, envMapIntensity: 0.8 });
  const tea = new THREE.MeshStandardMaterial({ color: 0x8a4a14, roughness: 0.08, envMapIntensity: 1 });
  g.add(lathe([[0, 0], [0.021, 0], [0.022, 0.004], [0.031, 0.014], [0.036, 0.036], [0.037, 0.056], [0.0345, 0.056], [0.033, 0.036], [0.0325, 0.03]], clay)); // prettier-ignore
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.0342, 32).rotateX(-Math.PI / 2), tea);
  top.position.y = 0.045;
  const dish = lathe([[0, 0], [0.034, 0], [0.056, 0.006], [0.055, 0.0085], [0.034, 0.004], [0, 0.004]], new THREE.MeshStandardMaterial({ color: 0x9a6236, roughness: 0.5, envMapIntensity: 0.6 }));
  g.add(top, dish, under(0.05));
  return g;
}

function plant(): THREE.Group {
  const g = new THREE.Group();
  g.add(lathe([[0, 0], [0.032, 0], [0.034, 0.003], [0.046, 0.062], [0.049, 0.064], [0.049, 0.074], [0.044, 0.074], [0.042, 0.062], [0, 0.062]], new THREE.MeshStandardMaterial({ color: 0xb35c38, roughness: 0.75, envMapIntensity: 0.5 }))); // prettier-ignore
  const leaf = new THREE.SphereGeometry(1, 14, 8).scale(0.012, 0.0045, 0.03).translate(0, 0, 0.026);
  const leaves = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, envMapIntensity: 0.6 }), 34);
  const r = makeRng(8);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  o.rotation.order = 'YXZ';
  for (let i = 0; i < 34; i++) {
    const k = i / 34;
    o.position.set(0, 0.066 + k * 0.03, 0);
    o.rotation.set(-0.15 - k * 1.15, i * 2.399, 0);
    o.scale.setScalar(1.15 - k * 0.55);
    o.updateMatrix();
    leaves.setMatrixAt(i, o.matrix);
    leaves.setColorAt(i, c.setHSL(0.29 + r() * 0.05, 0.36 + r() * 0.12, 0.17 + k * 0.1 + r() * 0.04));
  }
  g.add(leaves, under(0.045));
  return g;
}

export class Room {
  readonly group = new THREE.Group();
  private readonly props: readonly THREE.Object3D[];
  private tall = false;
  private white = false;
  static readonly back = new THREE.Color(BACK);
  static readonly fog = new THREE.Fog(BACK, 1.7, 4.2);

  constructor(black: THREE.Material, white: THREE.Material) {
    const [c, g] = canvas(1024, 1024);
    paintWood(g, 0, 0, 1024, 1024, { dark: 0x4a2a18, light: 0x7d4d2f, rings: 9, bend: 0.14, bold: 0.6, seed: 44 });
    // 널빤지 사이 틈
    for (const x of [0, 341, 682]) {
      g.fillStyle = 'rgba(30, 14, 6, 0.55)';
      g.fillRect(x, 0, 3, 1024);
      g.fillStyle = 'rgba(255, 210, 160, 0.12)';
      g.fillRect(x + 3, 0, 2, 1024);
    }
    const map = texture(c);
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
    map.repeat.set(5, 5);
    map.rotation = Math.PI / 2;
    const desk = new THREE.Mesh(new THREE.CircleGeometry(3.6, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.55, envMapIntensity: 0.4 }));
    desk.position.y = -0.004;

    const cloth = linen('#e9dcc3', '#a08258');
    cloth.repeat.set(5, 4.4);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.004, 0.62), new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.95, envMapIntensity: 0.4 }));
    mat.position.y = -0.002;
    const matShade = boxShade(0.72, 0.62, 0.02, 0.6, 0.004);
    matShade.position.y = -0.0032;

    this.props = [bowl(black), bowl(white), cup(), plant()];
    this.group.add(desk, matShade, mat, ...this.props);
    this.arrange(false);
  }

  /** 세로로 긴 화면은 위쪽에, 넓은 화면은 양옆에 놓는다 */
  arrange(tall: boolean): void {
    this.tall = tall;
    this.place();
  }
  /** 내 돌 통이 내 쪽에 */
  side(white: boolean): void {
    this.white = white;
    this.place();
  }
  private place(): void {
    const { tall, white } = this;
    const at = tall ? [[0.44, 0.13], [-0.44, -0.17], [0.24, -0.45], [-0.2, -0.47]] : [[0.47, 0.12], [-0.47, 0.03], [0.47, -0.16], [-0.5, -0.26]];
    this.props.forEach((p, i) => {
      const k = white && i < 2 ? 1 - i : i;
      p.position.set(at[k]![0]!, 0, at[k]![1]!);
    });
  }
}
