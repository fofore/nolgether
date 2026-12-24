// 만드는 중에만 쓰는 사진기: 혼합현실이 켜진 채로 아무 자리에서나 장면을 찍는다.
// 방 대신 나무 탁자 색 바탕을 깔고, 여러 장을 한 그림에 붙일 수 있다.
import { PerspectiveCamera, SRGBColorSpace, Vector3, WebGLRenderTarget } from 'three';
import type { Game } from '../game.ts';

export interface View {
  eye: readonly number[];
  at: readonly number[];
  fov?: number;
}

export class Camera {
  private readonly cam = new PerspectiveCamera(40, 1, 0.01, 20);
  private rt: WebGLRenderTarget | null = null;

  /** 한 장 찍어 캔버스로 */
  take(game: Game, v: View, w = 640, h = 480, back = '#8d8478'): HTMLCanvasElement {
    const r = game.renderer;
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) {
      this.rt?.dispose();
      this.rt = new WebGLRenderTarget(w, h, { samples: 4 });
      // 화면과 똑같은 색으로 나오게 (먼저 보통 그림으로 만들어 두고 색만 화면용으로)
      r.initRenderTarget(this.rt);
      this.rt.texture.colorSpace = SRGBColorSpace;
      (this.rt as WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    }
    this.cam.fov = v.fov ?? 40;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.cam.position.set(v.eye[0]!, v.eye[1]!, v.eye[2]!);
    this.cam.lookAt(new Vector3(v.at[0], v.at[1], v.at[2]));
    this.cam.updateMatrixWorld();
    const old = r.getRenderTarget();
    const xr = r.xr.enabled;
    r.xr.enabled = false;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(game.scene, this.cam);
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(this.rt, 0, 0, w, h, px);
    r.setRenderTarget(old);
    r.xr.enabled = xr;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    // 위아래를 뒤집고, 미리 곱한 색을 되돌린다
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((h - 1 - y) * w + x) * 4;
        const o = (y * w + x) * 4;
        const a = px[i + 3]!;
        for (let k = 0; k < 3; k++) img.data[o + k] = a ? Math.min(255, (px[i + k]! * 255) / a) : 0;
        img.data[o + 3] = a;
      }
    }
    const t = document.createElement('canvas');
    t.width = w;
    t.height = h;
    t.getContext('2d')!.putImageData(img, 0, 0);
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.drawImage(t, 0, 0);
    return c;
  }

  /** 여러 장을 한 줄에 cols개씩 */
  sheet(list: readonly HTMLCanvasElement[], cols: number): HTMLCanvasElement {
    const w = list[0]!.width;
    const h = list[0]!.height;
    const c = document.createElement('canvas');
    c.width = w * cols;
    c.height = h * Math.ceil(list.length / cols);
    const g = c.getContext('2d')!;
    list.forEach((x, i) => g.drawImage(x, (i % cols) * w, Math.floor(i / cols) * h));
    return c;
  }
}
