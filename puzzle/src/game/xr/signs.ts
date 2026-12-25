// 혼합현실에서 판 곁에 서는 표지판 둘. 뒤: 이름과 센 수. 오른쪽: 단추. 글과 단추의 크기는 판을 따라가지 않고, 눈에 보이는 크기가 늘 비슷하다. (알까기의 표지판에서 옮겨 옴)
import * as THREE from 'three';
import type { Table } from '../../../../shared/table/index.ts';
import { BOARD } from '../../dragon/numbers.ts';

export type SignId = 'again' | 'sound' | 'quit';
export interface SignText {
  count: number;
  again: string;
  sound: string;
  quit: string;
  /** 처음 하는 사람에게 하는 말 (없으면 '') */
  tip: string;
}

const FONT = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const PANEL = '#161A1C';
/** 어두운 방에서도 판의 끝이 보이게 */
const EDGE = '#465054';
const FIELD = '#2B3336';
const INK = '#F2F5F4';
const SUB = '#B4BDBB';
const MINT = '#7FDDB6';
const MINT_INK = '#0B1F18';
/** 1미터를 몇 픽셀로 */
const PX = 2400;
const UP = new THREE.Vector3(0, 1, 0);

/** 100%일 때 놓이는 모습. lean과 turn은 그때의 각도, up과 across는 그때 눈이 보이던 각도 */
interface Spot {
  /** 눈까지의 거리: 이보다 멀면 그만큼 크게, 가까우면 작게 */
  far: number;
  least: number;
  most: number;
  lean: number;
  up: number;
  turn: number;
  across: number;
}
const COUNT: Spot = { far: 0.92, least: 0.62, most: 2.2, lean: -0.34, up: 0.4, turn: 0, across: 0 }; // 임시값
const MENU: Spot = { far: 0.75, least: 0.75, most: 2.4, lean: -0.72, up: 0.6, turn: -0.25, across: -0.5 }; // 임시값

/** 네모난 단추 (방의 미터) */
interface Plate {
  id: SignId;
  y: number;
  h: number;
}
const WIDE = 0.13;
const PLATES: readonly Plate[] = (['again', 'sound', 'quit'] as const).map((id, i) => ({ id, y: 0.01 + i * 0.054, h: 0.044 }));

class Panel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly map: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  private last = '';

  constructor(w: number, h: number) {
    [this.w, this.h] = [w, h];
    const c = document.createElement('canvas');
    c.width = Math.round(w * PX);
    c.height = Math.round(h * PX);
    this.g = c.getContext('2d')!;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 5;
    this.mesh.matrixAutoUpdate = false;
  }
  /** key가 달라졌을 때만 다시 그린다 */
  draw(key: string, paint: (box: (x: number, y: number, w: number, h: number, r: number, fill: string) => void, word: (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign, weight?: number) => number) => void): void {
    if (key === this.last) return;
    this.last = key;
    const { g, w, h } = this;
    const box = (x: number, y: number, bw: number, bh: number, r: number, fill: string): void => {
      g.beginPath();
      g.roundRect(x * PX, y * PX, bw * PX, bh * PX, r * PX);
      g.fillStyle = fill;
      g.fill();
    };
    g.clearRect(0, 0, w * PX, h * PX);
    box(0.0008, 0.0008, w - 0.0016, h - 0.0016, 0.018, EDGE);
    box(0.0025, 0.0025, w - 0.005, h - 0.005, 0.0164, PANEL);
    paint(box, (s, x, y, size, color, align = 'center', weight = 700) => {
      g.font = `${weight} ${size * PX}px ${FONT}`;
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.fillText(s, x * PX, (y + size * 0.04) * PX);
      return g.measureText(s).width / PX;
    });
    this.map.needsUpdate = true;
  }
  forget(): void {
    this.last = '';
  }
}

export class Signs {
  /** 방의 좌표 그대로 */
  readonly group = new THREE.Group();
  /** 센 수가 적힌 자리 (방): 떠나는 빛이 이리로 간다 */
  readonly home = new THREE.Vector3();
  private readonly count = new Panel(0.27, 0.088);
  private readonly menu = new Panel(WIDE + 0.02, 0.172);
  private readonly tip = new Panel(0.3, 0.042);
  private readonly inverse = new THREE.Matrix4();
  private laid = -1;
  private readonly v = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor() {
    this.group.add(this.count.mesh, this.menu.mesh, this.tip.mesh);
    // 글꼴은 글자 묶음마다 따로 받아진다: 올 때마다 다시 그린다
    const redo = (): void => [this.count, this.menu, this.tip].forEach((p) => p.forget());
    document.fonts?.addEventListener('loadingdone', redo);
    void document.fonts?.load(`700 40px 'Pretendard Variable'`, '숲속 대소동 치운 동물 처음부터 정말 다시? 소리 켬 끔 나가기 나갈까요? 동물을 꼬집어 옆으로 밀어요 방아쇠로 집어 0123456789').then(redo, () => {});
  }

  /** 판이 움직였을 때만 다시 놓는다: 고개를 움직여도 가만히 있다 */
  lay(table: Table, head: THREE.Vector3): void {
    if (this.laid === table.version) return;
    this.laid = table.version;
    const { side, scale } = table;
    const thick = BOARD.top * scale;
    // 뒤 끝의 너머. 맨 뒷줄 동물의 머리에 가리지 않게 살짝 위로
    this.put(this.count, COUNT, table, head, (m, v) => table.around(v, 0, thick + 0.03 * scale + 0.045 * m, side.deep + 0.06 * m));
    const c = this.count.mesh;
    this.place(this.tip, this.v.setFromMatrixColumn(c.matrix, 1).multiplyScalar(0.075).add(c.position), c.rotation.x, c.rotation.y, c.scale.x);
    this.home.set(-0.02, -0.012, 0.004).applyMatrix4(this.count.mesh.matrix);
    // 오른쪽. 판이 넓어지면 뒤쪽 모서리로 물러나며 올라온다: 고개를 크게 돌리지 않아도 보인다
    const wide = THREE.MathUtils.smoothstep(side.deep, 0.5, 0.95); // 임시값
    const deep = THREE.MathUtils.lerp(side.deep * 0.52, side.deep, wide);
    this.put(this.menu, MENU, table, head, (m, v) => table.around(v, side.right + 0.115 * m, 0.075 * m + (thick + 0.03 * m) * wide, deep));
    this.inverse.copy(this.menu.mesh.matrix).invert();
  }
  private put(p: Panel, s: Spot, table: Table, head: THREE.Vector3, where: (m: number, v: THREE.Vector3) => THREE.Vector3): void {
    const { v, eye } = this;
    // 크기에 따라 자리가, 자리에 따라 크기가 조금 달라진다: 두 번이면 넉넉하다
    let m = 1;
    for (let i = 0; i < 2; i++) m = Math.min(s.most, Math.max(s.least, head.distanceTo(where(m, v)) / s.far));
    where(m, v);
    eye.subVectors(head, v).applyAxisAngle(UP, -table.yaw);
    const flat = Math.hypot(eye.x, eye.z);
    const lean = s.lean - (Math.atan2(eye.y, flat) - s.up);
    const turn = flat > 0.1 ? s.turn + Math.max(-0.9, Math.min(0.9, Math.atan2(eye.x, eye.z) - s.across)) : s.turn;
    this.place(p, v, Math.max(-1.3, Math.min(0.6, lean)), table.yaw + turn, m);
  }
  private place(p: Panel, at: THREE.Vector3, lean: number, turn: number, big: number): void {
    p.mesh.position.copy(at);
    p.mesh.rotation.set(lean, turn, 0, 'YXZ');
    p.mesh.scale.setScalar(big);
    p.mesh.updateMatrix();
    p.mesh.matrixWorldNeedsUpdate = true;
  }

  update(s: SignText, hot: SignId | ''): void {
    this.count.draw(`${s.count}`, (_, word) => {
      word('숲속 대소동', 0.018, 0.026, 0.0165, SUB, 'left', 500);
      const w = word('치운 동물', 0.018, 0.058, 0.022, INK, 'left');
      word(String(s.count), 0.018 + w + 0.01, 0.0575, 0.028, MINT, 'left', 800);
    });
    this.tip.mesh.visible = s.tip !== '';
    if (s.tip) this.tip.draw(s.tip, (_, word) => word(s.tip, this.tip.w / 2, this.tip.h / 2, 0.0185, INK));
    this.menu.draw(`${s.again}${s.sound}${s.quit}${hot}`, (box, word) => {
      for (const { id, y, h } of PLATES) {
        const on = hot === id;
        box(0.01, y, WIDE, h, 0.011, on ? MINT : FIELD);
        word(s[id], 0.01 + WIDE / 2, y + h / 2, 0.019, on ? MINT_INK : id === 'again' ? INK : SUB);
      }
    });
  }

  /** 판(방의 미터로 잰 표지판의 좌표) 위의 점에 있는 단추. slack만큼 벗어나도 (방의 미터) */
  private at(v: THREE.Vector3, slack: number): SignId | '' {
    const k = this.menu.mesh.scale.x;
    const [x, y] = [Math.abs(v.x), this.menu.h / 2 - v.y];
    if (x > WIDE / 2 + slack / k) return '';
    let best: SignId | '' = '';
    let near = slack / k + 0.0001;
    for (const p of PLATES) {
      const off = Math.max(p.y - y, y - p.y - p.h, 0);
      if (off < near) [near, best] = [off, p.id];
    }
    return best;
  }
  /** 손끝이 닿은 단추 */
  touch(p: THREE.Vector3, near: number): SignId | '' {
    const v = this.v.copy(p).applyMatrix4(this.inverse);
    return Math.abs(v.z) * this.menu.mesh.scale.x < near ? this.at(v, near * 0.4) : '';
  }
  /** 광선이 가리키는 단추 */
  ray(o: THREE.Vector3, dir: THREE.Vector3, slack: number): SignId | '' {
    const v = this.v.copy(o).applyMatrix4(this.inverse);
    const d = this.d.copy(dir).transformDirection(this.inverse);
    if (d.z > -1e-3 || v.z < 0) return '';
    return this.at(v.addScaledVector(d, -v.z / d.z), slack);
  }
  centre(id: SignId, out: THREE.Vector3): THREE.Vector3 {
    const p = PLATES.find((q) => q.id === id)!;
    return out.set(0, this.menu.h / 2 - p.y - p.h / 2, 0).applyMatrix4(this.menu.mesh.matrix);
  }
}
