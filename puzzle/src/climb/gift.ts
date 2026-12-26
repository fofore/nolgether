// 아이템 상자: 보랏빛 몸에 금빛 띠와 별. 판 위의 나무 상자, 리본 상자와 헷갈리지 않게 빛깔도 생김새도 다르다.
// 입체로 지어 icons.ts가 한 번 찍어 두고, 열리는 장면은 그 그림으로 그린다: 화면의 종이에도 안경 안의 쪽지에도.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { rgb, type V3 } from '../dragon/clay.ts';
import { claySkin } from '../dragon/clayskin.ts';
import { clamp, smooth } from '../dragon/numbers.ts';
import type { Shared } from '../dragon/skin.ts';
import { TINT } from '../game/fx.ts';
import { GIFT } from '../numbers.js';
import type { Special } from '../sim/kinds.js';
import type { Icons } from './icons.ts';

/** 닫힌 것, 뚜껑을 연 몸, 뚜껑 */
export const PARTS = ['shut', 'body', 'lid'] as const;
export type Part = (typeof PARTS)[number];

const [VIOLET, LILAC, GOLD, LIGHT, SEAM] = [rgb(0x6d4be0), rgb(0x9276ff), rgb(0xffc348), rgb(0xfff0c2), rgb(0x2c1a6b)];
/** 몸의 너비, 높이, 깊이와 뚜껑의 높이 */
const [WIDE, HIGH, DEEP, TOP] = [0.86, 0.42, 0.62, 0.23];

/** 셋 가운데 하나를 짓는다. 가운데가 0, 바닥에서 뚜껑 끝까지 */
export function model(shared: Shared, part: Part): THREE.Group {
  const all = new THREE.Group();
  const skin = claySkin(shared, false);
  const put = (g: THREE.BufferGeometry, hue: V3, rough: number, metal: number, glow: number, x: number, y: number, z: number): THREE.Mesh => {
    const n = g.getAttribute('position').count;
    const fill = (v: V3): THREE.BufferAttribute => new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => v).flat()), 3);
    g.setAttribute('color', fill([Math.sqrt(hue[0]), Math.sqrt(hue[1]), Math.sqrt(hue[2])]));
    g.setAttribute('aLook', fill([rough, metal, glow]));
    const m = new THREE.Mesh(g, skin);
    m.position.set(x, y, z);
    all.add(m);
    return m;
  };
  const block = (w: number, h: number, d: number, r: number, hue: V3, x: number, y: number, z: number, rough = 0.34, metal = 0, glow = 0): THREE.Mesh => put(new RoundedBoxGeometry(w, h, d, 5, r), hue, rough, metal, glow, x, y, z);
  const strap = (x: number, y: number, h: number, d: number, r: number): THREE.Mesh => block(0.1, h, d, r, GOLD, x, y, 0, 0.26, 0.25);
  const lid = part !== 'body';
  if (part !== 'lid') {
    for (const x of [-1, 1]) for (const z of [-1, 1]) block(0.14, 0.1, 0.14, 0.045, GOLD, x * (WIDE / 2 - 0.09), 0.03, z * (DEEP / 2 - 0.08), 0.26, 0.25);
    block(WIDE, HIGH, DEEP, 0.09, VIOLET, 0, 0.05 + HIGH / 2, 0);
    for (const x of [-0.27, 0.27]) strap(x, 0.05 + HIGH / 2, HIGH + 0.02, DEEP + 0.03, 0.02);
    const rim = 0.05 + HIGH - 0.02;
    block(WIDE + 0.04, 0.075, DEEP + 0.04, 0.03, lid ? SEAM : GOLD, 0, rim, 0, 0.26, lid ? 0 : 0.25);
    // 열린 속은 환하다
    if (!lid) block(WIDE - 0.09, 0.03, DEEP - 0.09, 0.014, LIGHT, 0, rim + 0.032, 0, 0.6, 0, 0.9);
  }
  if (lid) {
    const y = 0.05 + HIGH + 0.02 + TOP / 2;
    block(WIDE + 0.05, TOP, DEEP + 0.05, 0.1, LILAC, 0, y, 0, 0.3);
    for (const x of [-0.27, 0.27]) strap(x, y + 0.004, TOP + 0.03, DEEP + 0.08, 0.05);
    // 앞에 별 하나
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const [a, r] = [(i / 10) * Math.PI * 2, i % 2 ? 0.075 : 0.145];
      star[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
    }
    const g = new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 4, curveSegments: 4 });
    put(g, LIGHT, 0.24, 0.1, 0.12, 0, y - 0.075, DEEP / 2 + 0.03);
  }
  all.position.y = -(HIGH + TOP + 0.07) / 2;
  const turned = new THREE.Group();
  turned.add(all);
  return turned;
}

type G = CanvasRenderingContext2D;
const css = (k: Special, a: number): string => `rgba(${TINT[k].map((v) => Math.round(255 * Math.sqrt(Math.min(1, v)))).join()},${a})`;
/** 끝에서 살짝 넘쳤다 돌아온다 */
const spring = (u: number): number => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;

/**
 * 상자 하나를 size x size 안에. t = 연 지 (초, 음수면 닫혀 있다), k = 나온 동물, calm = 움직임을 줄인 화면.
 * 움찔 웅크렸다가, 뚜껑이 날아가고, 빛 속에서 동물이 폴짝 뛰어나와 까딱까딱 기뻐한다
 */
export function drawGift(g: G, icons: Icons, x: number, y: number, size: number, t: number, k: Special | null, calm = false): void {
  if (calm && t >= 0) t = 9;
  const at = (img: CanvasImageSource, cx: number, cy: number, w: number, h: number, turn = 0): void => {
    g.save();
    g.translate(x + cx * size, y + cy * size);
    if (turn) g.rotate(turn);
    g.drawImage(img, (-w / 2) * size, (-h / 2) * size, w * size, h * size);
    g.restore();
  };
  g.save();
  g.imageSmoothingQuality = 'high';
  if (t < 0 || !k) {
    at(icons.part('shut'), 0.5, 0.52, 0.96, 0.96);
    g.restore();
    return;
  }
  const { duck, fly, jump } = GIFT;
  // ── 웅크린다
  if (t < duck) {
    const u = Math.sin((t / duck) * Math.PI * 0.5);
    at(icons.part('shut'), 0.5, 0.52 + 0.07 * u, 0.96 + 0.1 * u, 0.96 - 0.14 * u);
    g.restore();
    return;
  }
  const s = t - duck;
  // ── 상자는 뒤로 물러나고, 그 앞에 빛
  const back = smooth(0, jump, s);
  g.globalAlpha = 1 - 0.55 * back;
  at(icons.part('body'), 0.5, 0.52 + 0.1 * back, 0.96 - 0.16 * back, 0.96 - 0.16 * back);
  g.globalAlpha = 1;
  const lit = clamp(s / 0.12) * (1 - 0.45 * smooth(0.3, 0.9, s));
  const [cx, cy, r] = [x + size * 0.5, y + size * 0.46, size * 0.5];
  const m = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  m.addColorStop(0, css(k, 0.85 * lit));
  m.addColorStop(0.5, css(k, 0.35 * lit));
  m.addColorStop(1, css(k, 0));
  g.fillStyle = m;
  g.fillRect(x, y, size, size);
  // 반짝이가 둥글게 퍼진다
  const far = smooth(0, 0.6, s);
  if (far < 1) {
    g.fillStyle = `rgba(255,240,194,${1 - far})`;
    for (let i = 0; i < 9; i++) {
      const a = i * 0.698 + 0.3;
      g.beginPath();
      g.arc(cx + Math.sin(a) * r * (0.35 + 0.6 * far), cy - Math.cos(a) * r * (0.35 + 0.6 * far), size * 0.02 * (1.2 - far), 0, 7);
      g.fill();
    }
  }
  // ── 뚜껑
  const up = clamp(s / fly);
  if (up < 1) {
    g.globalAlpha = 1 - smooth(0.55, 1, up);
    at(icons.part('lid'), 0.5 + 0.16 * up, 0.52 - 0.5 * up * (1.7 - up), 0.96, 0.96, 0.7 * up);
    g.globalAlpha = 1;
  }
  // ── 동물
  const u = clamp(s / jump);
  const big = 0.92 * Math.max(0.12, spring(u));
  const glad = calm ? 0 : 1 - smooth(jump + 0.5, jump + 1.1, s);
  at(icons.get(k), 0.5, 0.52 - 0.16 * Math.sin(u * Math.PI) - 0.05 * glad * Math.abs(Math.sin(Math.max(0, s - jump) * 9)), big, big, 0.1 * glad * u * Math.sin(s * 9));
  g.restore();
}
/** 이만큼 지나면 더는 달라지지 않는다 (초) */
export const DONE = GIFT.duck + GIFT.jump + 1.2;
