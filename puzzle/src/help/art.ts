// 도움말과 튜토리얼이 함께 쓰는 그림: 부르는 모양, 데려가는 칸이 빛나는 작은 판, 손가락. 화면의 종이에도 안경 안의 표지에도 그린다.
import type { Icons } from '../climb/icons.ts';
import { TINT } from '../game/fx.ts';
import { H, W, xOf, yOf, type Kind, type Special } from '../sim/kinds.js';
import { scene, type Scene, type Shape } from './deeds.ts';

type G = CanvasRenderingContext2D;
const css = (k: Kind | 'mint', a: number): string => `rgba(${TINT[k].map((v) => Math.round(255 * Math.sqrt(Math.min(1, v)))).join()},${a})`;
function tile(g: G, x: number, y: number, size: number, fill: string, r = 0.22): void {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, size, size, size * r);
  g.fill();
}

export const spanOf = (s: Shape): [number, number] => [1 + Math.max(...s.map((c) => c[0])), 1 + Math.max(...s.map((c) => c[1]))];
/** 모양: 같은 동물이 앉은 칸들. (x, y)가 왼쪽 위 */
export function drawShape(g: G, icons: Icons, s: Shape, x: number, y: number, cell: number, who: Kind = 'chick'): void {
  for (const [i, j] of s) {
    const [a, b] = [x + i * cell, y + j * cell];
    tile(g, a + cell * 0.03, b + cell * 0.03, cell * 0.94, css(who, 0.3));
    g.drawImage(icons.get(who), a + cell * 0.07, b + cell * 0.05, cell * 0.86, cell * 0.86);
  }
}

/** 작은 판: 데려가는 칸은 hue의 빛깔로 빛나고 나머지는 어둡다. k = 앉아 있는 동물 */
export function drawScene(g: G, icons: Icons, k: Special, hue: Special, s: Scene, x: number, y: number, cell: number): void {
  g.save();
  s.cells.forEach((who, c) => {
    const [a, b] = [x + xOf(c) * cell, y + yOf(c) * cell];
    const [lit, seat] = [s.lit.has(c), c === s.seat];
    tile(g, a + cell * 0.04, b + cell * 0.04, cell * 0.92, lit ? css(hue, 0.85) : seat ? css(hue, 0.4) : '#20282b');
    g.globalAlpha = lit || seat ? 1 : 0.3;
    const big = seat ? 1.5 : 0.84;
    if (!seat) g.drawImage(icons.get(who), a + (cell * (1 - big)) / 2, b + (cell * (1 - big)) / 2, cell * big, cell * big);
    g.globalAlpha = 1;
  });
  const [sx, sy] = [x + (xOf(s.seat) + 0.5) * cell, y + (yOf(s.seat) + 0.5) * cell];
  // 백호가 뛰는 길
  g.strokeStyle = '#ffffff';
  g.lineWidth = cell * 0.2;
  g.lineCap = 'round';
  g.setLineDash([0.01, cell * 0.42]);
  for (const c of s.leaps) {
    const [ex, ey] = [x + (xOf(c) + 0.5) * cell, y + (yOf(c) + 0.5) * cell];
    g.beginPath();
    g.moveTo(sx, sy);
    g.quadraticCurveTo((sx + ex) / 2, Math.min(sy, ey) - cell * 1.1, ex, ey);
    g.stroke();
  }
  g.setLineDash([]);
  const stand = (x: number, y: number, size: number, fade = 1): void => {
    g.globalAlpha = fade;
    g.drawImage(icons.get(k), x - (cell * size) / 2, y - (cell * size) / 2, cell * size, cell * size);
  };
  // 뛰어간 백호는 떠난 자리에 흐리게, 내려앉은 자리에 또렷하게
  stand(sx, sy, 1.7, s.leaps.length ? 0.5 : 1);
  for (const c of s.leaps) stand(x + (xOf(c) + 0.5) * cell, y + (yOf(c) + 0.5) * cell, 1.5);
  g.restore();
}

/** 종이 한 장: 화면의 점으로 w x h. 화면이 고우면 그만큼 곱게 */
export function sheet(w: number, h: number, paint: (g: G) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = Math.min(3, Math.max(2, devicePixelRatio || 1));
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  g.imageSmoothingQuality = 'high';
  paint(g);
  return c;
}
/** 모양들을 나란히, w x h 안의 가운데에 꽉 차게 */
export function shapesIn(g: G, icons: Icons, list: readonly Shape[], x: number, y: number, w: number, h: number, most = 99, who?: Kind): void {
  const spans = list.map(spanOf);
  const wide = spans.reduce((n, s) => n + s[0], 0) + (list.length - 1) * 0.6;
  const cell = Math.min(w / wide, h / Math.max(...spans.map((s) => s[1])), most);
  let at = x + (w - wide * cell) / 2;
  list.forEach((s, i) => {
    drawShape(g, icons, s, at, y + (h - spans[i]![1] * cell) / 2, cell, who);
    at += (spans[i]![0] + 0.6) * cell;
  });
}
/** a 하나, 또는 a와 b를 합친 것의 작은 판. 높이가 h. 너비를 돌려준다 */
export function sceneIn(g: G, icons: Icons, a: Special, b: Special | undefined, x: number, y: number, h: number): number {
  const cell = h / H;
  drawScene(g, icons, a, a === 'tiger' && b ? b : a, scene(a, b), x, y, cell);
  return cell * W;
}

/** 손가락 끝이 그림의 어디인가 (0~1) */
export const TIP = [0.24, 0.1] as const;
/** 짚어 보이는 흰 장갑 손 (size x size) */
export function drawHand(g: G, x: number, y: number, size: number): void {
  const k = size / 100;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.translate(TIP[0] * 100, TIP[1] * 100);
  g.rotate(-0.36);
  /** 둥근 막대들: 가운데 x, 위, 너비, 길이, 기울기 */
  const parts: readonly (readonly [number, number, number, number, number])[] = [
    [0, -1, 17, 52, 0],
    [15.5, 27, 16, 34, 0],
    [30, 30, 15.5, 32, 0],
    [43, 34, 14, 28, 0],
    [-13, 42, 15, 34, -0.62],
  ];
  const all = (draw: () => void): void => {
    for (const [cx, top, w, h, turn] of parts) {
      g.save();
      g.translate(cx, top);
      g.rotate(turn);
      g.beginPath();
      g.roundRect(-w / 2, 0, w, h, w / 2);
      draw();
      g.restore();
    }
    g.beginPath();
    g.roundRect(-8.5, 40, 58.5, 38, 15);
    draw();
  };
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 5 * k;
  g.shadowOffsetY = 2 * k;
  g.strokeStyle = '#17363a';
  g.lineWidth = 7;
  g.lineJoin = 'round';
  all(() => g.stroke());
  g.shadowColor = 'transparent';
  // 소매
  g.fillStyle = '#7fddb6';
  g.beginPath();
  g.roundRect(-4, 74, 50, 14, 6);
  g.stroke();
  g.fill();
  g.fillStyle = '#ffffff';
  all(() => g.fill());
  // 접은 손가락 사이
  g.strokeStyle = 'rgba(23,54,58,0.4)';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  for (const cx of [8, 22.8, 36.6]) {
    g.beginPath();
    g.moveTo(cx, 40);
    g.lineTo(cx, 53);
    g.stroke();
  }
  g.restore();
}
