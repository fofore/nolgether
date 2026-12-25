// 상대의 작은 판: 서버로 온 글자 56개를 그림으로. 동물 그림은 입체 동물을 한 번 찍어 둔 것을 쓴다.
import * as THREE from 'three';
import { BOARD, CELL } from '../dragon/numbers.ts';
import { TINT } from '../game/fx.ts';
import { EYE, type Stage } from '../game/stage.ts';
import { ANIMALS, H, N, SPECIALS, W, isSpecial, xOf, yOf, type Kind } from '../sim/kinds.js';
import { readPicture } from '../sim/picture.js';

/** 찍은 그림 한 장의 크기 (픽셀) */
const TILE = 88;
/** 한 장에 담기는 넓이 (미터) */
const SPAN = 0.072;
/** 한 칸에 그릴 때 칸보다 이만큼 크게 */
const OVER = SPAN / CELL;
/** 동물 다섯, 낙엽을 덮은 다섯, 신비한 넷 */
const ROWS = 3;
const css = (k: Kind): string => `rgb(${TINT[k].map((v) => Math.round(255 * Math.sqrt(Math.min(1, v)))).join()})`;

/** 입체 동물을 찍어 둔 그림판 */
export class Sheet {
  readonly canvas = document.createElement('canvas');
  /** 찍을 때마다 하나씩 */
  version = 0;
  private full = false;
  constructor() {
    this.canvas.width = 5 * TILE;
    this.canvas.height = ROWS * TILE;
  }
  /** 찍는다. 안경 안에서는 못 찍는다. 바로 다음에 화면을 다시 그려야 한다 */
  shoot(stage: Stage): void {
    const { renderer: r, view, scene, root } = stage;
    if (r.xr.isPresenting || this.full || stage.lost || view.leaves.busy) return;
    const size = r.getSize(new THREE.Vector2());
    const px = r.getPixelRatio();
    // 화면이 작으면 작게 찍는다
    const tile = Math.min(TILE, Math.floor((size.x * px) / 5), Math.floor((size.y * px) / ROWS));
    const [w, h] = [(5 * tile) / px, (ROWS * tile) / px];
    this.full = SPECIALS.every((k) => view.zoo.has(k));
    // 판은 치우고 동물만 줄지어 세운다
    const cam = new THREE.OrthographicCamera((-SPAN * 5) / 2, (SPAN * 5) / 2, (SPAN * ROWS) / 2, (-SPAN * ROWS) / 2, 0.1, 4);
    const [s, c] = [Math.sin(EYE.pitch), Math.cos(EYE.pitch)];
    cam.position.set(0, BOARD.top + 0.012 + s * 2, c * 2);
    cam.lookAt(0, BOARD.top + 0.012, 0);
    const hidden = [root, ...root.children, ...view.group.children].filter((o) => o !== root && o !== view.group && o !== view.flock.animals.group && o !== view.leaves.mesh && o !== view.zoo.group && o.visible);
    for (const o of hidden) o.visible = false;
    view.flock.pose5((col, row) => [(col - 2) * SPAN, ((row - (ROWS - 1) / 2) * SPAN) / s]);
    r.setClearColor(0, 0);
    r.setViewport(0, 0, w, h);
    r.setScissor(0, 0, w, h);
    r.setScissorTest(true);
    r.render(scene, cam);
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(r.domElement, 0, r.domElement.height - ROWS * tile, 5 * tile, ROWS * tile, 0, 0, this.canvas.width, this.canvas.height);
    r.setScissorTest(false);
    r.setViewport(0, 0, size.x, size.y);
    r.setClearColor(0x0d1011, 1);
    for (const o of hidden) o.visible = true;
    this.version++;
  }
  /** (x, y)에 크기 size로 */
  put(g: CanvasRenderingContext2D, k: Kind, leaf: boolean, x: number, y: number, size: number): void {
    const special = isSpecial(k);
    if (special) {
      // 신비한 동물은 제 빛깔의 자리 위에
      g.fillStyle = css(k);
      g.globalAlpha = 0.5;
      g.beginPath();
      g.roundRect(x + size * 0.04, y + size * 0.04, size * 0.92, size * 0.92, size * 0.2);
      g.fill();
      g.globalAlpha = 1;
    }
    const col = special ? SPECIALS.indexOf(k as never) : ANIMALS.indexOf(k as never);
    const row = special ? 2 : leaf ? 1 : 0;
    if (this.version && (!special || this.full)) g.drawImage(this.canvas, col * TILE, row * TILE, TILE, TILE, x - (size * (OVER - 1)) / 2, y - (size * (OVER - 1)) / 2, size * OVER, size * OVER);
    else {
      g.fillStyle = css(k);
      g.beginPath();
      g.arc(x + size / 2, y + size / 2, size * (special ? 0.3 : 0.4), 0, 7);
      g.fill();
    }
  }
}

/** 작은 판 하나. 바뀌었을 때만 다시 그린다 */
export class Mini {
  readonly canvas = document.createElement('canvas');
  private readonly sheet: Sheet;
  private last = '';
  /** 다시 그릴 때마다 하나씩 */
  version = 0;
  constructor(sheet: Sheet, cell: number) {
    this.sheet = sheet;
    this.size(cell);
  }
  /** 한 칸의 크기 (픽셀) */
  size(cell: number): void {
    const [w, h] = [Math.round(W * cell), Math.round(H * cell)];
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.last = '';
  }
  paint(picture: string): void {
    const key = `${this.sheet.version}${picture}`;
    if (key === this.last) return;
    this.last = key;
    this.version++;
    const { canvas } = this;
    const g = canvas.getContext('2d')!;
    const cell = canvas.width / W;
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (let c = 0; c < N; c++) {
      g.fillStyle = (xOf(c) + yOf(c)) % 2 ? '#1a2023' : '#232b2f';
      g.fillRect(xOf(c) * cell, yOf(c) * cell, cell + 0.5, cell + 0.5);
    }
    for (let c = 0; c < N; c++) {
      const p = readPicture(picture, c);
      if (p) this.sheet.put(g, p.k, p.leaf, xOf(c) * cell, yOf(c) * cell, cell);
    }
  }
}
