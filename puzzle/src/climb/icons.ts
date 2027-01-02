// 목표의 작은 그림: 판 위의 입체 동물, 낙엽, 상자를 곱게 한 번 찍어 둔다. 화면이 아니라 따로 둔 종이에 찍으므로 언제든(안경 안에서도) 된다.
import * as THREE from 'three';
import { BOARD } from '../dragon/numbers.ts';
import { TINT } from '../game/fx.ts';
import { EYE, type Stage } from '../game/stage.ts';
import { ANIMALS, SPECIALS, isSpecial } from '../sim/kinds.js';
import type { GoalKind } from '../stages.js';
import { PARTS, model, type Part } from './gift.ts';

const KINDS: readonly GoalKind[] = [...ANIMALS, ...SPECIALS, 'leaf', 'box', 'snow', 'egg'];
const [COLS, ROWS] = [4, 4];
/** 한 장에 담기는 너비와 높이 (미터. 구미호의 꼬리까지), 찍는 크기와 남기는 크기 (픽셀) */
const SPAN = [0.1, 0.15] as const;
const RAW = [400, 600] as const;
const TILE = 168;
const [W, H] = [COLS * RAW[0], ROWS * RAW[1]];
/** 그림 둘레에 두는 빈 자리 (비율) */
const PAD = 0.03;
/** 아이템 상자: 비스듬히 위에서. 담기는 크기 (상자의 단위), 찍는 크기와 남기는 크기 (픽셀) */
const BOX = { pitch: 0.42, yaw: -0.42, span: 1.3, raw: 480, tile: 220 } as const; // 임시값

const css = (k: GoalKind, a: number): string => {
  const hue = k === 'leaf' ? TINT.phoenix : k === 'box' ? TINT.chick : TINT[k];
  return `rgba(${hue.map((v) => Math.round(255 * Math.sqrt(Math.min(1, v)))).join()},${a})`;
};

export class Icons {
  private readonly at = new Map<GoalKind, HTMLCanvasElement>();
  private readonly urls = new Map<GoalKind, string>();
  private readonly parts = new Map<Part, HTMLCanvasElement>();
  private full = false;
  /** 찍을 때마다 하나씩 */
  version = 0;

  /** 그림 한 장. 아직이면 제 빛깔의 동그라미 */
  get(k: GoalKind): HTMLCanvasElement {
    let c = this.at.get(k);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = TILE;
    const g = c.getContext('2d')!;
    g.fillStyle = css(k, 1);
    g.arc(TILE / 2, TILE / 2, TILE * 0.36, 0, 7);
    g.fill();
    this.at.set(k, c);
    return c;
  }
  url(k: GoalKind): string {
    let u = this.urls.get(k);
    if (!u) this.urls.set(k, (u = this.get(k).toDataURL()));
    return u;
  }
  /** 아이템 상자의 그림. 셋이 같은 자리에 찍혀 있어 겹치면 맞는다 */
  part(p: Part): HTMLCanvasElement {
    return this.parts.get(p) ?? document.createElement('canvas');
  }

  /** 찍을 것이 남았나 */
  wants(zoo: Stage['view']['zoo']): boolean {
    return !this.full && (!this.version || SPECIALS.every((k) => zoo.has(k)));
  }
  /** 찍는다. 신비한 동물의 모양을 다 받은 뒤에 한 번 더 */
  shoot(stage: Stage): void {
    const { view } = stage;
    if (this.full || stage.lost || view.leaves.busy) return;
    this.full = SPECIALS.every((k) => view.zoo.has(k));
    const [s, c] = [Math.sin(EYE.pitch), Math.cos(EYE.pitch)];
    const cam = new THREE.OrthographicCamera((-SPAN[0] * COLS) / 2, (SPAN[0] * COLS) / 2, (SPAN[1] * ROWS) / 2, (-SPAN[1] * ROWS) / 2, 0.1, 4);
    cam.position.set(0, BOARD.top + 0.014 + s * 2, c * 2);
    cam.lookAt(0, BOARD.top + 0.014, 0);
    const mine = new Set<THREE.Object3D>([view.flock.animals.group, view.zoo.group, view.leaves.mesh, view.crates.mesh, view.snow.group, view.eggs.mesh]);
    const spot = (i: number): readonly [number, number] => [((i % COLS) - (COLS - 1) / 2) * SPAN[0], ((Math.floor(i / COLS) - (ROWS - 1) / 2) * SPAN[1]) / s];
    view.flock.model(spot);
    view.leaves.model(...spot(9), 1.3);
    view.crates.model(...spot(10), 1);
    view.snow.model(...spot(11), 1);
    view.eggs.model(...spot(12), 1);
    const px = this.print(stage, cam, W, H, mine);
    KINDS.forEach((k, i) => (!isSpecial(k as never) || view.zoo.has(k as never)) && this.cut(px, k, i));
    if (!this.parts.size) this.box(stage);
    this.urls.clear();
    this.version++;
  }
  /** mine만 남기고 따로 둔 종이에 찍어 읽는다. 아래 줄부터 */
  private print({ renderer: r, view, scene, root }: Stage, cam: THREE.Camera, w: number, h: number, mine: ReadonlySet<THREE.Object3D>): Uint8Array {
    // 판도, 안경 안의 표지와 책상도 치우고 빛만 남긴다
    const others = scene.children.filter((o) => o !== root && !(o as THREE.Light).isLight);
    const hidden = [...others, ...root.children, ...view.group.children].filter((o) => o !== view.group && !mine.has(o) && o.visible);
    for (const o of hidden) o.visible = false;
    // 기울이고 키운 판(혼합현실)에서도 반듯하게
    const [pose, turn, scale, seen] = [root.position.clone(), root.quaternion.clone(), root.scale.clone(), root.visible];
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.scale.setScalar(1);
    root.visible = true;
    const paper = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', generateMipmaps: false });
    // 화면에 그릴 때와 같은 빛깔로 (three는 안경의 화면에만 그렇게 해 준다)
    (paper as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    const [was, xr, light, power] = [r.getRenderTarget(), r.xr.enabled, scene.environment, scene.environmentIntensity];
    const [clear, alpha] = [r.getClearColor(new THREE.Color()), r.getClearAlpha()];
    r.xr.enabled = false;
    r.setRenderTarget(paper);
    r.setClearColor(0, 0);
    scene.environmentIntensity = Math.max(power, 0.8);
    r.clear();
    r.render(scene, cam);
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(paper, 0, 0, w, h, px);
    r.setRenderTarget(was);
    r.setClearColor(clear, alpha);
    r.xr.enabled = xr;
    scene.environment = light;
    scene.environmentIntensity = power;
    paper.dispose();
    root.position.copy(pose);
    root.quaternion.copy(turn);
    root.scale.copy(scale);
    root.visible = seen;
    for (const o of hidden) o.visible = true;
    return px;
  }
  /** 아이템 상자를 짓고 찍고 치운다 */
  private box(stage: Stage): void {
    const { pitch, yaw, span, raw, tile } = BOX;
    const n = PARTS.length;
    const set = new THREE.Group();
    PARTS.forEach((p, i) => {
      const m = model(stage.view.fx.shared, p);
      m.rotation.y = yaw;
      m.position.x = (i - (n - 1) / 2) * span;
      set.add(m);
    });
    stage.view.group.add(set);
    const cam = new THREE.OrthographicCamera((-span * n) / 2, (span * n) / 2, span / 2, -span / 2, 0.1, 9);
    cam.position.set(0, Math.sin(pitch) * 4, Math.cos(pitch) * 4);
    cam.lookAt(0, 0, 0);
    const w = raw * n;
    const px = this.print(stage, cam, w, raw, new Set([set]));
    stage.view.group.remove(set);
    set.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    PARTS.forEach((p, i) => {
      const from = document.createElement('canvas');
      from.width = from.height = raw;
      const g = from.getContext('2d')!;
      const img = g.createImageData(raw, raw);
      for (let y = 0; y < raw; y++) img.data.set(px.subarray(((raw - 1 - y) * w + i * raw) * 4, ((raw - 1 - y) * w + (i + 1) * raw) * 4), y * raw * 4);
      for (let q = 3; q < img.data.length; q += 4) img.data[q] = img.data[q]! < 200 ? 0 : 255;
      g.putImageData(img, 0, 0);
      const c = document.createElement('canvas');
      c.width = c.height = tile;
      const to = c.getContext('2d')!;
      to.imageSmoothingQuality = 'high';
      to.drawImage(from, 0, 0, tile, tile);
      this.parts.set(p, c);
    });
  }
  /** 한 장을 오려, 보이는 만큼만 가운데에 꽉 차게 */
  private cut(px: Uint8Array, k: GoalKind, i: number): void {
    const [ox, oy] = [(i % COLS) * RAW[0], Math.floor(i / COLS) * RAW[1]];
    const raw = document.createElement('canvas');
    [raw.width, raw.height] = RAW;
    const g = raw.getContext('2d')!;
    const img = g.createImageData(RAW[0], RAW[1]);
    const box: Record<'l' | 'r' | 't' | 'b', number> = { l: RAW[0], r: 0, t: RAW[1], b: 0 };
    for (let y = 0; y < RAW[1]; y++)
      for (let x = 0; x < RAW[0]; x++) {
        // 읽은 것은 아래부터
        const from = ((H - 1 - oy - y) * W + ox + x) * 4;
        if (px[from + 3]! < 200) continue;
        const to = (y * RAW[0] + x) * 4;
        for (let h = 0; h < 3; h++) img.data[to + h] = px[from + h]!;
        img.data[to + 3] = 255;
        box.l = Math.min(box.l, x);
        box.r = Math.max(box.r, x + 1);
        box.t = Math.min(box.t, y);
        box.b = Math.max(box.b, y + 1);
      }
    if (box.r <= box.l) return;
    g.putImageData(img, 0, 0);
    const c = document.createElement('canvas');
    c.width = c.height = TILE;
    const to = c.getContext('2d')!;
    to.imageSmoothingQuality = 'high';
    if (isSpecial(k as never)) {
      // 신비한 동물은 판 위에서처럼 제 빛깔의 빛 속에
      const [r, m] = [TILE / 2, to.createRadialGradient(TILE / 2, TILE / 2, 0, TILE / 2, TILE / 2, TILE / 2)];
      m.addColorStop(0, css(k, 0.75));
      m.addColorStop(0.55, css(k, 0.42));
      m.addColorStop(1, css(k, 0));
      to.fillStyle = m;
      to.arc(r, r, r, 0, 7);
      to.fill();
    }
    const [w, h] = [box.r - box.l, box.b - box.t];
    const size = (TILE * (1 - PAD * 2)) / Math.max(w, h);
    to.drawImage(raw, box.l, box.t, w, h, (TILE - w * size) / 2, (TILE - h * size) / 2, w * size, h * size);
    this.at.set(k, c);
  }
}
