// 혼합현실에서 판 앞에 기대선 작은 단추판. 색은 놀게더 홈과 같다.
import * as THREE from 'three';
import { BOARD, HALF_D, type Way } from '../numbers.ts';

export type SignId = 'again' | 'way' | 'slow' | 'sound' | 'quit';
const [W, H] = [0.385, 0.044];
const PX = 2600;
const FONT = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
/** [이름, 왼쪽, 너비] (미터) */
const BUTTONS: readonly (readonly [SignId, number, number])[] = [['again', 0.005, 0.098], ['way', 0.108, 0.078], ['slow', 0.191, 0.066], ['sound', 0.262, 0.05], ['quit', 0.317, 0.063]];

export class Sign {
  readonly mesh: THREE.Mesh;
  private readonly map: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private last = '';
  private readonly v = new THREE.Vector3();

  constructor() {
    const c = document.createElement('canvas');
    c.width = Math.round(W * PX);
    c.height = Math.round(H * PX);
    this.g = c.getContext('2d')!;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.position.set(0, 0.024, HALF_D + BOARD.rim + 0.036);
    this.mesh.rotation.x = -0.95;
    this.mesh.renderOrder = 5;
    this.mesh.updateMatrix();
  }

  draw(s: { way: Way; slow: boolean; loud: boolean }, hot: string): void {
    const key = `${s.way}${s.slow}${s.loud}${hot}`;
    if (key === this.last) return;
    this.last = key;
    const { g } = this;
    const box = (x: number, y: number, w: number, h: number, r: number, fill: string): void => {
      g.beginPath();
      g.roundRect(x * PX, y * PX, w * PX, h * PX, r * PX);
      g.fillStyle = fill;
      g.fill();
    };
    g.clearRect(0, 0, W * PX, H * PX);
    box(0, 0, W, H, 0.012, '#465054');
    box(0.0012, 0.0012, W - 0.0024, H - 0.0024, 0.011, '#161A1C');
    const label: Record<SignId, string> = { again: '다시 보기', way: s.way === 'row' ? '세로로' : '가로로', slow: '느리게', sound: '소리', quit: '나가기' };
    for (const [id, x, w] of BUTTONS) {
      const mint = id === 'again' || (id === 'slow' && s.slow) || (id === 'sound' && s.loud);
      box(x, 0.006, w, H - 0.012, 0.008, mint ? (hot === id ? '#A6F0D2' : '#7FDDB6') : hot === id ? '#46545A' : '#2B3336');
      g.fillStyle = mint ? '#0B1F18' : '#F2F5F4';
      g.font = `700 ${0.0135 * PX}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label[id], (x + w / 2) * PX, (H / 2 + 0.0006) * PX);
    }
    this.map.needsUpdate = true;
  }

  private hit(local: THREE.Vector3, slack: number): SignId | '' {
    if (Math.abs(local.y) > H / 2 + slack) return '';
    for (const [id, x, w] of BUTTONS) if (local.x > x - W / 2 - 0.0025 && local.x < x + w - W / 2 + 0.0025) return id;
    return '';
  }
  /** 손끝이 가까이 */
  touch(p: THREE.Vector3, near: number): SignId | '' {
    const v = this.mesh.worldToLocal(this.v.copy(p).applyMatrix4(this.mesh.parent!.matrixWorld));
    return Math.abs(v.z) < near ? this.hit(v, near * 0.4) : '';
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, slack: number): SignId | '' {
    const n = this.v.set(0, 0, 1).applyQuaternion(this.mesh.quaternion);
    const k = d.dot(n);
    if (Math.abs(k) < 1e-3) return '';
    const t = (n.dot(this.mesh.position) - n.dot(o)) / k;
    if (t < 0.02) return '';
    const v = this.v.copy(o).addScaledVector(d, t).sub(this.mesh.position).applyQuaternion(this.mesh.quaternion.clone().invert());
    return this.hit(v, slack);
  }
  centre(id: SignId, out: THREE.Vector3): THREE.Vector3 {
    const [, x, w] = BUTTONS.find((b) => b[0] === id)!;
    return out.set(x + w / 2 - W / 2, 0, 0).applyMatrix4(this.mesh.matrix);
  }
}
