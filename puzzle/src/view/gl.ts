// 네모난 그림들을 한 번에 그린다 (WebGL2). 모든 그림이 한 장(아틀라스)에 있고 더하기 빛도 같은 섞기로 풀어서, 한 장면이 그리기 한 번이다.
import { DRAWN, PAINTED, type PictureName } from '../art/pictures.ts';

const SIZE = 2048;
/** 그림 하나의 크기(점)와 사이. 바깥 변수는 200x200 자리 */
const PIC = 200;
const GAP = 4;
const PER_ROW = Math.floor(SIZE / (PIC + GAP * 2));
const FLOATS = 16;
const MOST = 4096;

const VERT = `#version 300 es
in vec2 q; in vec4 box; in vec2 turn; in vec4 uv; in vec4 tint; in vec2 how;
uniform vec2 view; out vec2 t; out vec4 c; out vec2 h;
void main(){ vec2 p = q * box.zw; p = vec2(p.x*turn.x - p.y*turn.y, p.x*turn.y + p.y*turn.x) + box.xy;
 gl_Position = vec4(p.x/view.x*2.0-1.0, 1.0-p.y/view.y*2.0, 0.0, 1.0); t = mix(uv.xy, uv.zw, q+0.5); c = tint; h = how; }`;
const FRAG = `#version 300 es
precision mediump float; in vec2 t; in vec4 c; in vec2 h; uniform sampler2D pics; out vec4 o;
void main(){ vec4 p = texture(pics, t, -0.6); p.rgb = mix(p.rgb*c.rgb, vec3(p.a), h.y); p *= c.a; p.a *= 1.0-h.x; o = p; }`;

/** 모든 그림이 담긴 한 장 */
export async function buildAtlas(): Promise<{ sheet: HTMLCanvasElement; spots: Map<PictureName, readonly [number, number, number, number]> }> {
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = SIZE;
  const c = sheet.getContext('2d')!;
  const spots = new Map<PictureName, readonly [number, number, number, number]>();
  const names = Object.keys(DRAWN) as PictureName[];
  const painted = new Map<PictureName, HTMLImageElement>();
  await Promise.all(
    names.map(async (n) => {
      if (!PAINTED[n]) return;
      const img = new Image();
      img.src = PAINTED[n];
      // 못 받으면 코드로 그린 것을 쓴다
      await img.decode().then(() => painted.set(n, img), () => {});
    }),
  );
  names.forEach((n, i) => {
    const x = (i % PER_ROW) * (PIC + GAP * 2) + GAP;
    const y = Math.floor(i / PER_ROW) * (PIC + GAP * 2) + GAP;
    c.save();
    c.beginPath();
    c.rect(x, y, PIC, PIC);
    c.clip();
    c.translate(x, y);
    const img = painted.get(n) ?? painted.get(n.split('-')[0] as PictureName);
    if (img) c.drawImage(img, 0, 0, PIC, PIC);
    else DRAWN[n](c);
    c.restore();
    spots.set(n, [x / SIZE, y / SIZE, (x + PIC) / SIZE, (y + PIC) / SIZE]);
  });
  return { sheet, spots };
}

export interface Tint {
  r?: number;
  g?: number;
  b?: number;
  a?: number;
  /** 1이면 아래 그림에 빛으로 더해진다 */
  add?: number;
  /** 1이면 하얗게 */
  flash?: number;
}

export class Painter {
  private gl!: WebGL2RenderingContext;
  private view!: WebGLUniformLocation | null;
  private readonly data = new Float32Array(MOST * FLOATS);
  private n = 0;
  private readonly spots: Awaited<ReturnType<typeof buildAtlas>>['spots'];
  /** 지난 장면에 그린 그림 수 (시험용) */
  count = 0;

  private readonly canvas: HTMLCanvasElement;
  private readonly atlas: Awaited<ReturnType<typeof buildAtlas>>;

  constructor(canvas: HTMLCanvasElement, atlas: Awaited<ReturnType<typeof buildAtlas>>) {
    this.canvas = canvas;
    this.atlas = atlas;
    this.spots = atlas.spots;
    this.setUp();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.setUp());
  }

  private setUp(): void {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    const prog = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(prog) ?? 'shader');
    gl.useProgram(prog);
    this.view = gl.getUniformLocation(prog, 'view');
    const q = gl.getAttribLocation(prog, 'q');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(q);
    gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    let at = 0;
    for (const [name, size] of [['box', 4], ['turn', 2], ['uv', 4], ['tint', 4], ['how', 2]] as const) {
      const l = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, FLOATS * 4, at);
      gl.vertexAttribDivisor(l, 1);
      at += size * 4;
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.atlas.sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // 바탕 #0D1011
    gl.clearColor(13 / 255, 16 / 255, 17 / 255, 1);
  }

  /** 가운데 (x, y), 크기 w x h, 돌린 각도 */
  put(name: PictureName, x: number, y: number, w: number, h: number, turn = 0, t: Tint = {}): void {
    if (this.n >= MOST || t.a === 0) return;
    const d = this.data;
    const s = this.spots.get(name)!;
    let i = this.n++ * FLOATS;
    d[i++] = x;
    d[i++] = y;
    d[i++] = w;
    d[i++] = h;
    d[i++] = turn ? Math.cos(turn) : 1;
    d[i++] = turn ? Math.sin(turn) : 0;
    d[i++] = s[0];
    d[i++] = s[1];
    d[i++] = s[2];
    d[i++] = s[3];
    d[i++] = t.r ?? 1;
    d[i++] = t.g ?? 1;
    d[i++] = t.b ?? 1;
    d[i++] = t.a ?? 1;
    d[i++] = t.add ?? 0;
    d[i] = t.flash ?? 0;
  }

  /** 둥근 모서리를 지키며 늘인 네모 (slab을 아홉 조각으로) */
  panel(x: number, y: number, w: number, h: number, round: number, t: Tint): void {
    const s = this.spots.get('slab')!;
    const px = 1 / SIZE;
    const cut = 52 * px;
    const u = [s[0] + 4 * px, s[0] + cut, s[2] - cut, s[2] - 4 * px];
    const v = [s[1] + 4 * px, s[1] + cut, s[3] - cut, s[3] - 4 * px];
    const xs = [x, x + round, x + w - round, x + w];
    const ys = [y, y + round, y + h - round, y + h];
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const [w0, h0] = [xs[i + 1]! - xs[i]!, ys[j + 1]! - ys[j]!];
        this.put('slab', xs[i]! + w0 / 2, ys[j]! + h0 / 2, w0, h0, 0, t);
        const o = (this.n - 1) * FLOATS + 6;
        this.data[o] = u[i]!;
        this.data[o + 1] = v[j]!;
        this.data[o + 2] = u[i + 1]!;
        this.data[o + 3] = v[j + 1]!;
      }
    }
  }

  resize(w: number, h: number): void {
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
  }

  /** 모은 것을 그린다. scale = CSS 점 하나에 화면 점 몇 개 */
  flush(scale: number): void {
    const gl = this.gl;
    this.count = this.n;
    if (gl.isContextLost()) {
      this.n = 0;
      return;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.view, this.canvas.width / scale, this.canvas.height / scale);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    this.n = 0;
  }
}
