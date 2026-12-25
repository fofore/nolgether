// 혼합현실에서 바구니 곁에 서는 표지판. 색과 모양은 알까기의 표지판과 같다.
// 오른쪽: 점수, 다음 동물, 다시 하기, 나가기 (끝나면 결과). 위: 처음 하는 사람에게 하는 말.
// 바구니를 돌리거나 기울여도 표지판은 바로 서서 사람 쪽을 본다. 크기는 바구니보다 덜 변한다: 줄여도 글이 읽히고 단추가 눌린다.
// "다음"과 "가장 큰 동물"은 그림이 아니라 진짜 인형이다: 자리만 비워 두고 mixed.ts가 앉힌다.
import * as THREE from 'three';

const FONT = "'Pretendard Variable', Pretendard, 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const PANEL = '#161A1C';
const EDGE = '#465054';
const FIELD = '#2B3336';
const INK = '#F2F5F4';
const SUB = '#B4BDBB';
const MINT = '#7FDDB6';
const MINT_INK = '#0B1F18';
/** 1미터를 몇 픽셀로 그리는지 */
const PX = 2400;

export type SignId = 'again' | 'quit';
export interface SignText {
  score: number;
  /** 끝났을 때 가장 큰 동물의 이름. 한창 하는 중이면 '' */
  biggest: string;
  again: string;
  quit: string;
  tip: string;
}

type Rect = readonly [id: SignId, x: number, y: number, w: number, h: number];
type G = CanvasRenderingContext2D;

function round(g: G, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}
function board(g: G, w: number, h: number, r: number, fill = PANEL): void {
  round(g, 2, 2, w - 4, h - 4, r, EDGE);
  round(g, 6, 6, w - 12, h - 12, r - 4, fill);
}
/** 칸에 넘치면 글자를 줄여 언제나 한 줄 */
function word(g: G, s: string, x: number, y: number, size: number, color: string, most: number, align: CanvasTextAlign = 'center', bold = 700): void {
  g.font = `${bold} ${size * 0.94}px ${FONT}`;
  const w = g.measureText(s).width;
  if (w > most) g.font = `${bold} ${(size * 0.94 * most) / w}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y + size * 0.04);
}

class Panel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly w: number;
  readonly h: number;
  readonly rects: readonly Rect[];
  private readonly map: THREE.CanvasTexture;
  private readonly g: G;
  private last = '';
  private readonly here = new THREE.Matrix4();
  private readonly back = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector3();

  constructor(w: number, h: number, rects: readonly Rect[]) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * PX);
    c.height = Math.round(h * PX);
    this.g = c.getContext('2d')!;
    this.w = w;
    this.h = h;
    this.rects = rects;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 5;
  }

  at(x: number, y: number, z: number, lean: number, turn = 0): this {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(lean, turn, 0, 'YXZ');
    // 튀어나오는 동안의 크기는 빼고
    this.here.compose(this.mesh.position, this.mesh.quaternion, this.v.set(1, 1, 1));
    this.back.copy(this.here).invert();
    return this;
  }

  /** 판 위의 자리(왼쪽 위가 0, 미터)에서 out만큼 앞으로 나온 곳 */
  spot(x: number, y: number, out: number, to: THREE.Vector3): THREE.Vector3 {
    return to.set(x - this.w / 2, this.h / 2 - y, out).applyMatrix4(this.here);
  }

  draw(key: string, paint: (g: G, w: number, h: number, rect: (id: SignId) => readonly [number, number, number, number]) => void): void {
    if (key === this.last) return;
    this.last = key;
    const { g, w, h } = this;
    g.clearRect(0, 0, w * PX, h * PX);
    paint(g, w * PX, h * PX, (id) => {
      const r = this.rects.find((x) => x[0] === id)!;
      return [r[1] * PX, r[2] * PX, r[3] * PX, r[4] * PX];
    });
    this.map.needsUpdate = true;
  }
  forget(): void {
    this.last = '';
  }

  private find(x: number, y: number, slack: number): SignId | '' {
    let best: SignId | '' = '';
    let least = slack;
    for (const [id, rx, ry, rw, rh] of this.rects) {
      const [dx, dy] = [Math.max(0, Math.abs(x + this.w / 2 - rx - rw / 2) - rw / 2), Math.max(0, Math.abs(this.h / 2 - y - ry - rh / 2) - rh / 2)];
      const d = Math.hypot(dx, dy);
      if (d < least) [best, least] = [id, d];
    }
    return best;
  }
  touch(p: THREE.Vector3, near: number): SignId | '' {
    const v = this.v.copy(p).applyMatrix4(this.back);
    return Math.abs(v.z) < near ? this.find(v.x, v.y, near * 0.5) : '';
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, slack: number): SignId | '' {
    const v = this.v.copy(o).applyMatrix4(this.back);
    const n = this.n.copy(d).transformDirection(this.back);
    if (v.z <= 0 || n.z > -0.05) return '';
    const k = -v.z / n.z;
    return this.find(v.x + n.x * k, v.y + n.y * k, slack);
  }
}

/** 판 위에 비워 둔 인형 자리: 가운데(왼쪽 위에서, 미터)와 인형의 반지름(바구니 칸) */
const NEXT = { x: 0.108, y: 0.055, r: 0.68 };
const BEST = { x: 0.105, y: 0.052, r: 0.98 };

export class Signs {
  readonly group = new THREE.Group();
  private readonly side = new Panel(0.15, 0.196, [
    ['again', 0.01, 0.094, 0.13, 0.042],
    ['quit', 0.01, 0.144, 0.13, 0.042],
  ]);
  private readonly card = new Panel(0.21, 0.292, [
    ['again', 0.014, 0.182, 0.182, 0.046],
    ['quit', 0.014, 0.235, 0.182, 0.043],
  ]);
  private readonly tip = new Panel(0.34, 0.042, []);
  private readonly all: readonly Panel[];
  private pop = 0;
  private over = false;

  constructor() {
    this.fit(0.19, 0.085, 0.54);
    this.all = [this.side, this.card, this.tip];
    this.group.add(...this.all.map((p) => p.mesh));
    this.card.mesh.visible = false;
    // 글꼴은 글자 묶음마다 따로 받아진다: 새 묶음이 올 때마다 다시 그린다
    document.fonts?.addEventListener('loadingdone', this.redo);
    document.fonts?.load("700 40px 'Pretendard Variable'", '점수 다음 다시 하기 정말 다시? 나가기 나갈까요? 모두 깼어요 가장 큰 동물은 동물을 꼬집어 옮기고 놓아요 방아쇠로 0123456789').then(this.redo, () => {});
  }
  private readonly redo = (): void => this.all.forEach((p) => p.forget());

  /** 바구니가 차지하는 만큼 비켜 선다 (표지판의 미터): 가운데에서 오른쪽으로, 앞으로, 들고 있는 동물의 머리까지 위로 */
  fit(right: number, front: number, top: number): void {
    this.side.at(right + 0.093, 0.165, front - 0.055, -0.32, -0.36);
    this.card.at(right + 0.122, 0.195, front - 0.055, -0.28, -0.4);
    this.tip.at(0, top + 0.03, -0.03, 0.05);
  }

  /** 인형을 앉힐 자리 (표지판의 미터)와 크기 */
  seat(out: THREE.Vector3): number {
    const s = this.over ? BEST : NEXT;
    (this.over ? this.card : this.side).spot(s.x, s.y, 0.004, out);
    return s.r * (this.over ? this.pop : 1);
  }

  touch(p: THREE.Vector3, near: number): SignId | '' {
    return this.live.touch(p, near);
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, slack: number): SignId | '' {
    return this.live.ray(o, d, slack);
  }
  centre(id: SignId, out: THREE.Vector3): THREE.Vector3 {
    const p = this.live;
    const [, x, y, w, h] = p.rects.find((r) => r[0] === id)!;
    return p.spot(x + w / 2, y + h / 2, 0, out);
  }
  private get live(): Panel {
    return this.over ? this.card : this.side;
  }

  update(dt: number, s: SignText, hot: string): void {
    this.over = s.biggest !== '';
    this.pop = this.over ? Math.min(1, this.pop + dt * 3.2) : 0;
    const k = this.pop;
    this.side.mesh.visible = !this.over;
    this.card.mesh.visible = this.over;
    this.card.mesh.scale.setScalar(k < 1 ? Math.max(0.01, 1 + 1.9 * (k - 1) ** 3 + 0.9 * (k - 1) ** 2) : 1);
    const score = s.score.toLocaleString('ko-KR');

    if (!this.over) {
      this.side.draw(`${score}|${s.again}|${s.quit}|${hot}`, (g, w, h, at) => {
        board(g, w, h, 40);
        word(g, '점수', 34, 50, 34, SUB, 120, 'left', 500);
        word(g, score, 34, 124, 72, INK, 144, 'left', 800);
        // 다음 인형이 앉는 동그란 자리
        const [cx, cy] = [NEXT.x * PX, NEXT.y * PX];
        g.beginPath();
        g.arc(cx, cy + 6, 72, 0, Math.PI * 2);
        g.fillStyle = FIELD;
        g.fill();
        word(g, '다음', cx, 34, 34, SUB, 100, 'center', 500);
        for (const [id, text] of [['again', s.again], ['quit', s.quit]] as const) {
          const [x, y, bw, bh] = at(id);
          const on = hot === id;
          round(g, x, y, bw, bh, 26, on ? MINT : FIELD);
          word(g, text, x + bw / 2, y + bh / 2, 46, on ? MINT_INK : id === 'quit' ? SUB : INK, bw - 36);
        }
      });
    } else {
      this.card.draw(`${score}|${s.biggest}|${s.quit}|${hot}`, (g, w, h, at) => {
        board(g, w, h, 56);
        g.beginPath();
        g.arc(BEST.x * PX, BEST.y * PX + 6, 100, 0, Math.PI * 2);
        g.fillStyle = FIELD;
        g.fill();
        word(g, '모두 깼어요', w / 2, 262, 40, SUB, w - 60, 'center', 600);
        word(g, score, w / 2, 326, 88, MINT, w - 60, 'center', 800);
        word(g, `가장 큰 동물은 ${s.biggest}`, w / 2, 404, 38, SUB, w - 60, 'center', 500);
        for (const [id, text] of [['again', '다시 하기'], ['quit', s.quit]] as const) {
          const [x, y, bw, bh] = at(id);
          const on = hot === id;
          round(g, x, y, bw, bh, 32, id === 'again' ? (on ? '#C4F5E1' : MINT) : on ? '#46535A' : FIELD);
          word(g, text, x + bw / 2, y + bh / 2, 50, id === 'again' ? MINT_INK : on ? INK : SUB, bw - 36);
        }
      });
    }
    this.tip.mesh.visible = s.tip !== '';
    if (s.tip) {
      this.tip.draw(s.tip, (g, w, h) => {
        board(g, w, h, h / 2 - 2);
        word(g, s.tip, w / 2, h / 2, 50, INK, w - 70);
      });
    }
  }
}
