// 혼합현실에서 판 곁에 서는 작은 표지판들. 손으로 닿거나 가리켜서 꼬집는다.
// 뒤: 누구 차례인지와 남은 돌. 오른쪽: 단추 셋. 앞: 자리 옮기기 손잡이. 끝나면 판 위: 결과.
import * as THREE from 'three';
import type { Plate } from '../input/pick.ts';
import { BOARD, bounds, type BoardMap } from '../sim/index.js';
import { canvas } from './textures.ts';

export const FONT = "'Jua', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const INK = '#2B2118';
const MUTED = '#8A7B6E';
const ORANGE = '#FF6B3D';
const SOFT = '#FFE6DC';
const PAPER = '#FFF7EE';
/** 1미터를 몇 픽셀로 그리는지 */
const PX = 2400;

export interface SignText {
  turn: string;
  /** 내 차례라 눈에 띄게 */
  mine: boolean;
  names: readonly string[];
  left: readonly number[];
  all: number;
  result: string;
  level: string;
  again: string;
  quit: string;
  /** 처음 하는 사람에게 보여 주는 한 줄 (없으면 '') */
  tip: string;
}

type Rect = readonly [id: string, x: number, y: number, w: number, h: number];

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}

/** 칸에 넘치면 글자를 줄여 언제나 한 줄 */
function word(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, most: number, align: CanvasTextAlign = 'center'): void {
  g.font = `${size}px ${FONT}`;
  const w = g.measureText(s).width;
  if (w > most) g.font = `${(size * most) / w}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y + size * 0.04);
}

function stone(g: CanvasRenderingContext2D, x: number, y: number, r: number, white: boolean, on: boolean): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  if (!on) {
    g.lineWidth = r * 0.16;
    g.strokeStyle = '#E2D2C0';
    g.stroke();
    return;
  }
  const l = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  l.addColorStop(0, white ? '#FFFFFF' : '#6b6e76');
  l.addColorStop(1, white ? '#E3DACB' : '#15161a');
  g.fillStyle = l;
  g.fill();
  if (white) {
    g.lineWidth = r * 0.07;
    g.strokeStyle = '#C9BBA6';
    g.stroke();
  }
}

class Panel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly plates: Plate[] = [];
  private readonly map: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private readonly w: number;
  private readonly h: number;
  private readonly rects: readonly Rect[];
  private last = '';

  constructor(w: number, h: number, rects: readonly Rect[]) {
    const [c, g] = canvas(Math.round(w * PX), Math.round(h * PX));
    this.g = g;
    this.w = w;
    this.h = h;
    this.rects = rects;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.map, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 5;
    for (const [id, , , rw, rh] of rects) this.plates.push({ id, center: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), w: rw / 2, h: rh / 2 });
  }

  at(x: number, y: number, z: number, lean: number, turn = 0): this {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(lean, turn, 0, 'YXZ');
    this.mesh.updateMatrix();
    const m = this.mesh.matrix;
    this.rects.forEach(([, rx, ry, rw, rh], i) => {
      const p = this.plates[i]!;
      p.right.setFromMatrixColumn(m, 0).normalize();
      p.up.setFromMatrixColumn(m, 1).normalize();
      p.center.set(rx + rw / 2 - this.w / 2, this.h / 2 - ry - rh / 2, 0).applyMatrix4(m);
    });
    return this;
  }

  /** key가 달라졌을 때만 다시 그린다 */
  draw(key: string, paint: (g: CanvasRenderingContext2D, w: number, h: number, rect: (id: string) => readonly [number, number, number, number]) => void): void {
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
}

export class Signs {
  readonly group = new THREE.Group();
  private readonly status = new Panel(0.4, 0.105, []);
  private readonly menu = new Panel(0.15, 0.172, [
    ['again', 0.01, 0.01, 0.13, 0.044],
    ['level', 0.01, 0.064, 0.13, 0.044],
    ['quit', 0.01, 0.118, 0.13, 0.044],
  ]);
  private readonly grip = new Panel(0.19, 0.036, [['grip', 0, 0, 0.19, 0.036]]);
  private readonly result = new Panel(0.32, 0.185, [
    ['quit', 0.018, 0.115, 0.13, 0.052],
    ['again', 0.158, 0.115, 0.144, 0.052],
  ]);
  private readonly tip = new Panel(0.34, 0.042, []);
  private readonly none: readonly Plate[] = [];
  private pop = 0;
  private over = false;

  constructor(map: BoardMap) {
    const b = bounds(map);
    this.status.at((b.x0 + b.x1) / 2, BOARD.thick + 0.05, b.z0 - 0.08, -0.32).mesh.scale.setScalar(1.22);
    this.menu.at(b.x1 + 0.12, 0.075, 0.03, -0.75, -0.25);
    this.tip.at((b.x0 + b.x1) / 2, BOARD.thick + 0.148, b.z0 - 0.112, -0.32).mesh.scale.setScalar(1.15);
    this.grip.at((b.x0 + b.x1) / 2, 0.022, b.z1 + 0.055, -0.8);
    this.result.at((b.x0 + b.x1) / 2, BOARD.thick + 0.15, 0.02, -0.42);
    this.group.add(this.status.mesh, this.menu.mesh, this.grip.mesh, this.result.mesh, this.tip.mesh);
    // 글꼴이 늦게 오면 다시 그린다
    // 글꼴은 글자 묶음마다 따로 받아진다: 새 묶음이 올 때마다 다시 그려야 몇 글자만 다른 글꼴로 남지 않는다
    const redo = (): void => [this.status, this.menu, this.grip, this.result, this.tip].forEach((p) => p.forget());
    document.fonts?.addEventListener('loadingdone', redo);
    document.fonts?.load(`40px 'Jua'`, '나 컴퓨터 내 차례 생각 중 자리 옮기기 처음부터 다시 하기 난이도 쉬움 보통 어려움 끝내기 한 번 더 눌러요 이겼어요! 졌어요 무승부!').then(redo, () => {});
  }

  /** 지금 누를 수 있는 단추들 */
  get plates(): readonly Plate[] {
    return !this.group.visible ? this.none : this.over ? (this.pop > 0.9 ? this.result.plates : this.none) : this.menu.plates;
  }
  get handle(): Plate | null {
    return this.group.visible ? this.grip.plates[0]! : null;
  }

  update(dt: number, s: SignText, hot: string): void {
    this.over = s.result !== '';
    this.pop = this.over ? Math.min(1, this.pop + dt * 3.2) : 0;
    const k = this.pop;
    this.result.mesh.visible = k > 0;
    this.result.mesh.scale.setScalar(k < 1 ? 1 + 1.9 * (k - 1) ** 3 + 0.9 * (k - 1) ** 2 : 1);
    this.menu.mesh.visible = this.status.mesh.visible = !this.over;

    this.status.draw(`${s.turn}|${s.mine}|${s.left}`, (g, w, h) => {
      round(g, 6, 6, w - 12, h - 12, 54, PAPER);
      round(g, w / 2 - 172, 26, 344, 96, 48, s.mine ? ORANGE : '#EFE2D2');
      word(g, s.turn, w / 2, 74, 58, s.mine ? '#fff' : INK, 310);
      s.names.forEach((name, who) => {
        const dir = who === 0 ? 1 : -1;
        const x = who === 0 ? 44 : w - 44;
        word(g, name, x, 74, 46, INK, 240, who === 0 ? 'left' : 'right');
        for (let i = 0; i < s.all; i++) stone(g, x + dir * (28 + i * 68), 180, 27, who === 1, i < s.left[who]!);
      });
    });
    this.tip.mesh.visible = s.tip !== '' && !this.over;
    if (s.tip) {
      this.tip.draw(s.tip, (g, w, h) => {
        round(g, 4, 4, w - 8, h - 8, h / 2, 'rgba(43, 33, 24, 0.82)');
        word(g, s.tip, w / 2, h / 2, 50, '#FFF7EE', w - 70);
      });
    }
    const names: Record<string, string> = { again: s.again, level: s.level, quit: s.quit };
    this.menu.draw(`${s.again}|${s.level}|${s.quit}|${hot}`, (g, w, h, at) => {
      round(g, 2, 2, w - 4, h - 4, 40, 'rgba(255, 247, 238, 0.94)');
      for (const id of ['again', 'level', 'quit']) {
        const [x, y, bw, bh] = at(id);
        const on = hot === id;
        round(g, x, y, bw, bh, 30, on ? ORANGE : id === 'quit' ? '#F3E8DA' : SOFT);
        word(g, names[id]!, x + bw / 2, y + bh / 2, 46, on ? '#fff' : id === 'quit' ? MUTED : ORANGE, bw - 36);
      }
    });
    this.grip.draw(`${hot === 'grip'}`, (g, w, h) => {
      const on = hot === 'grip';
      round(g, 4, 4, w - 8, h - 8, h / 2, on ? ORANGE : 'rgba(255, 247, 238, 0.92)');
      word(g, '↔ 자리 옮기기', w / 2, h / 2, 44, on ? '#fff' : MUTED, w - 60);
    });
    if (!this.over) return;
    this.result.draw(`${s.result}|${s.quit}|${hot}|${s.left}`, (g, w, h, at) => {
      round(g, 6, 6, w - 12, h - 12, 60, PAPER);
      word(g, s.result, w / 2, 112, 118, s.result.startsWith('이') ? ORANGE : INK, w - 80);
      word(g, `${s.names[0]} ${s.left[0]} : ${s.left[1]} ${s.names[1]}`, w / 2, 220, 46, MUTED, w - 80);
      for (const id of ['quit', 'again']) {
        const [x, y, bw, bh] = at(id);
        const on = hot === id;
        round(g, x, y, bw, bh, 36, id === 'again' ? (on ? '#FF8A5F' : ORANGE) : on ? '#E6D5C1' : '#F3E8DA');
        word(g, id === 'again' ? '다시 하기' : s.quit, x + bw / 2, y + bh / 2, 58, id === 'again' ? '#fff' : MUTED, bw - 40);
      }
    });
  }
}
