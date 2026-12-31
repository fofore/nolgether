// 나무, 조개, 천 무늬를 그 자리에서 만든다 (그림 파일 없음).
import * as THREE from 'three';
import { makeRng } from '../sim/index.js';

type Rgb = readonly [number, number, number];
const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const soft = (t: number): number => t * t * (3 - 2 * t);

/** 이어지는 1차원 무작위 물결 */
function wave(seed: number, n: number): (x: number) => number {
  const r = makeRng(seed);
  const v = Array.from({ length: n }, r);
  return (x) => {
    const i = Math.floor(x);
    const k = soft(x - i);
    return v[((i % n) + n) % n]! * (1 - k) + v[(((i + 1) % n) + n) % n]! * k;
  };
}

export interface Wood {
  dark: number;
  light: number;
  /** 결이 몇 줄 들어가는지 */
  rings: number;
  /** 결이 얼마나 휘는지 */
  bend: number;
  /** 결의 또렷함 0~1 */
  bold: number;
  seed: number;
}

/** 결이 세로로 흐르는 나무를 (x, y, w, h) 칸에 칠한다 */
export function paintWood(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, o: Wood): void {
  const img = g.createImageData(w, h);
  const d = img.data;
  const [a, b] = [rgb(o.dark), rgb(o.light)];
  const [bendA, bendB, tone, band, thin] = [wave(o.seed, 32), wave(o.seed + 1, 32), wave(o.seed + 2, 64), wave(o.seed + 3, 256), wave(o.seed + 4, 1024)];
  const rnd = makeRng(o.seed + 9);
  // 자잘한 잔결: 세로로 길게 늘인 점들
  const fine = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lean = (bendA(v * 2.2) - 0.5) * o.bend + (bendB(v * 5 + 9) - 0.5) * o.bend * 0.3;
    for (let x = 0; x < w; x++) {
      if ((y + x * 7) % 11 === 0) fine[x] = fine[x]! * 0.6 + (rnd() - 0.5) * 0.4;
      const u = x / w;
      // 가운데에서 결이 넓게 부풀어 오르는 모양
      const swell = 1 + 0.25 * Math.sin((u + lean) * 5 + v * 1.7);
      const at = (u + lean * swell) * o.rings;
      const ring = band(at);
      const edge = Math.max(0, 1 - Math.abs((at % 1) - 0.5) * 5) * band(Math.floor(at) + 77.5);
      let k = 0.5 + (tone(u * 6 + lean * 4) - 0.5) * 0.35 + (ring - 0.5) * 0.7 * o.bold - edge * 0.32 * o.bold + (thin(at * 14) - 0.5) * 0.22 * o.bold + fine[x]! * 0.24;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const i = (y * w + x) * 4;
      d[i] = a[0] + (b[0] - a[0]) * k;
      d[i + 1] = a[1] + (b[1] - a[1]) * k;
      d[i + 2] = a[2] + (b[2] - a[2]) * k;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, x0, y0);
}

/** 나이테가 보이는 잘린 면: 아래쪽 멀리 가운데가 있는 둥근 줄 */
export function paintEnd(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, o: Wood): void {
  const img = g.createImageData(w, h);
  const d = img.data;
  const [a, b] = [rgb(o.dark), rgb(o.light)];
  const [band, bump] = [wave(o.seed + 5, 256), wave(o.seed + 6, 64)];
  const rnd = makeRng(o.seed + 7);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [u, v] = [(x / w - 0.42) * 9, 1.6 - y / h];
      const r = Math.hypot(u, v * 1.25) * 5 + bump(u * 3 + 40) * 0.6;
      const line = Math.max(0, 1 - Math.abs((r % 1) - 0.5) * 3.2);
      let k = 0.42 + (band(r) - 0.5) * 0.5 - line * 0.22 + (rnd() - 0.5) * 0.16;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) d[i + c] = a[c]! + (b[c]! - a[c]!) * k;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, x0, y0);
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // 보통 메모리에 그린다: 그래픽 메모리에 둔 그림은 올리기 전에 비워질 때가 있다 (방에서는 모이는 동안 만들어 두고 한참 뒤에 올린다)
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

export function texture(c: HTMLCanvasElement, sharp = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = sharp;
  return t;
}

/** 조개 돌의 옅은 줄무늬 */
export function shell(): THREE.CanvasTexture {
  const n = 256;
  const [c, g] = canvas(n, n);
  g.fillStyle = '#fbf7ee';
  g.fillRect(0, 0, n, n);
  const r = makeRng(4);
  g.lineCap = 'round';
  for (let i = 0; i < 34; i++) {
    const y = (i / 34) * n * 1.3 - n * 0.15;
    g.strokeStyle = `rgba(${196 + r() * 20}, ${180 + r() * 16}, ${150 + r() * 16}, ${0.12 + r() * 0.2})`;
    g.lineWidth = 0.8 + r() * 2;
    g.beginPath();
    g.moveTo(-10, y + r() * 4);
    g.quadraticCurveTo(n / 2, y - 26 - r() * 8, n + 10, y + r() * 4);
    g.stroke();
  }
  return texture(c, 4);
}

/** 삼베 깔개 */
export function linen(base: string, thread: string): THREE.CanvasTexture {
  const n = 256;
  const [c, g] = canvas(n, n);
  g.fillStyle = base;
  g.fillRect(0, 0, n, n);
  const r = makeRng(12);
  for (let i = 0; i < n; i += 4) {
    for (const up of [true, false]) {
      g.fillStyle = thread;
      g.globalAlpha = 0.1 + r() * 0.24;
      if (up) g.fillRect(i, 0, 1.6 + r(), n);
      else g.fillRect(0, i, n, 1.6 + r());
    }
  }
  g.globalAlpha = 1;
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
