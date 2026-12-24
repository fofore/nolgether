// 두툼한 나무 바둑판. 맵 데이터(밟는 곳, 구멍)를 그대로 읽어 모양을 만들므로 새 맵도 같은 코드로 나온다.
import * as THREE from 'three';
import { BOARD, bounds, type BoardMap, type Shape } from '../sim/index.js';
import { canvas, paintEnd, paintWood, texture, type Wood } from './textures.ts';

const KAYA: Wood = { dark: 0xb87a34, light: 0xefc582, rings: 13, bend: 0.12, bold: 0.8, seed: 21 };
const TOP = 1536;

/** 모서리가 살짝 둥근 네모나 동그라미. 세로(판의 z)는 뒤집혀 있다: 눕히면 제자리 */
function outline<T extends THREE.Path>(p: T, s: Shape, round: number): T {
  if (s.kind === 'circle') {
    p.absarc(s.x, -s.z, s.r, 0, Math.PI * 2, false);
    return p;
  }
  const [x, y, w, h] = [s.x - s.w / 2, -s.z - s.d / 2, s.w, s.d];
  p.moveTo(x + round, y);
  p.lineTo(x + w - round, y);
  p.absarc(x + w - round, y + round, round, -Math.PI / 2, 0, false);
  p.lineTo(x + w, y + h - round);
  p.absarc(x + w - round, y + h - round, round, 0, Math.PI / 2, false);
  p.lineTo(x + round, y + h);
  p.absarc(x + round, y + h - round, round, Math.PI / 2, Math.PI, false);
  p.lineTo(x, y + round);
  p.absarc(x + round, y + round, round, Math.PI, Math.PI * 1.5, false);
  return p;
}

function geometry(map: BoardMap): THREE.BufferGeometry {
  const bevel = 0.004;
  const shapes = map.solids.map((s) => {
    const small: Shape = s.kind === 'circle' ? { ...s, r: s.r - bevel } : { ...s, w: s.w - bevel * 2, d: s.d - bevel * 2 };
    const shape = outline(new THREE.Shape(), small, BOARD.round);
    for (const h of map.holes) shape.holes.push(outline(new THREE.Path(), h.kind === 'circle' ? { ...h, r: h.r + bevel } : { ...h, w: h.w + bevel * 2, d: h.d + bevel * 2 }, BOARD.round));
    return shape;
  });
  const g = new THREE.ExtrudeGeometry(shapes, { depth: BOARD.thick - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, bevel);
  g.rotateX(-Math.PI / 2);
  // 윗면은 판 전체를 한 장으로, 옆면은 돌아가며: 앞뒤는 나이테, 양옆은 긴 결
  const b = bounds(map);
  const [p, n, uv] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i += 3) {
    // 삼각형마다 한 가지로
    const [ny, nx, nz] = [0, 1, 2].reduce((s, k) => [s[0]! + n.getY(i + k), s[1]! + Math.abs(n.getX(i + k)), s[2]! + Math.abs(n.getZ(i + k))], [0, 0, 0]) as [number, number, number];
    for (let k = i; k < i + 3; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      const [u, v] = [(x - b.x0) / (b.x1 - b.x0), (z - b.z0) / (b.z1 - b.z0)];
      if (Math.abs(ny) > 1.6) uv.setXY(k, u, 1 - v);
      else {
        const h = Math.min(1, Math.max(0, y / BOARD.thick)) * 0.48 + 0.01;
        uv.setXY(k, nz > nx ? u : v, nz > nx ? h + 0.5 : h);
      }
    }
  }
  return g;
}

function topTexture(map: BoardMap): THREE.CanvasTexture {
  const [c, g] = canvas(TOP, TOP);
  paintWood(g, 0, 0, TOP, TOP, KAYA);
  const b = bounds(map);
  const px = TOP / (b.x1 - b.x0);
  const X = (x: number): number => (x - b.x0) * px;
  const Z = (z: number): number => (z - b.z0) * px;
  const half = ((BOARD.lines - 1) / 2) * BOARD.gap;
  g.strokeStyle = g.fillStyle = 'rgba(38, 22, 10, 0.86)';
  g.lineCap = 'square';
  for (let i = 0; i < BOARD.lines; i++) {
    const at = -half + i * BOARD.gap;
    g.lineWidth = (i === 0 || i === BOARD.lines - 1 ? 0.0019 : 0.0012) * px;
    g.beginPath();
    g.moveTo(X(-half), Z(at));
    g.lineTo(X(half), Z(at));
    g.moveTo(X(at), Z(-half));
    g.lineTo(X(at), Z(half));
    g.stroke();
  }
  for (const [i, j] of [[0, 0], [-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
    g.beginPath();
    g.arc(X(i * BOARD.gap), Z(j * BOARD.gap), 0.0036 * px, 0, Math.PI * 2);
    g.fill();
  }
  // 가장자리로 갈수록 아주 살짝 짙게: 손때 묻은 느낌
  const e = g.createRadialGradient(TOP / 2, TOP / 2, TOP * 0.35, TOP / 2, TOP / 2, TOP * 0.75);
  e.addColorStop(0, 'rgba(120, 60, 10, 0)');
  e.addColorStop(1, 'rgba(120, 60, 10, 0.2)');
  g.fillStyle = e;
  g.fillRect(0, 0, TOP, TOP);
  return texture(c, 8);
}

function sideTexture(): THREE.CanvasTexture {
  const [w, h] = [1024, 256];
  const [c, g] = canvas(w, h);
  paintEnd(g, 0, 0, w, h / 2, { ...KAYA, dark: 0xb57a38, light: 0xe2b673 });
  // 옆결: 세로 결을 눕혀서
  const [side, s] = canvas(h / 2, w);
  paintWood(s, 0, 0, h / 2, w, { ...KAYA, dark: 0xb98242, light: 0xe6bb79, rings: 5, bend: 0.12, seed: 5 });
  g.save();
  g.translate(0, h);
  g.rotate(-Math.PI / 2);
  g.drawImage(side, 0, 0);
  g.restore();
  return texture(c, 8);
}

export class BoardView {
  readonly group = new THREE.Group();

  constructor(map: BoardMap) {
    const top = new THREE.MeshStandardMaterial({ map: topTexture(map), roughness: 0.5, metalness: 0, envMapIntensity: 0.55 });
    const side = new THREE.MeshStandardMaterial({ map: sideTexture(), roughness: 0.62, metalness: 0, envMapIntensity: 0.5 });
    this.group.add(new THREE.Mesh(geometry(map), [top, side]));
  }
}
