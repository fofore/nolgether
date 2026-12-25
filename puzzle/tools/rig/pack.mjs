// 겉면을 솎아 두 단계(가까이, 판 위의 작은 것)로 만들고, 눌러 담는다. 푸는 쪽은 src/game/figure.ts
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** gltf-transform, meshoptimizer, sharp가 깔린 폴더에서 가져온다 */
export const req = createRequire(path.join(process.env.BAKE ?? '.', 'x.js'));
export const MODELS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src/game/models');
const { MeshoptSimplifier: S, MeshoptEncoder: E } = req('meshoptimizer');

/** a = { pos, nor, look, ws, idx, uv }. look는 셋씩 [거칠기, 금속, 코드로 만든 것의 무늬]. sizes = 단계마다 세모의 수 */
export async function pack(name, a, meta, sizes) {
  await S.ready;
  await E.ready;
  const count = a.pos.length / 3;
  const P = Float32Array.from(a.pos);
  const wide = 8;
  const attr = new Float32Array(count * wide);
  for (let i = 0; i < count; i++) attr.set([a.nor[i * 3], a.nor[i * 3 + 1], a.nor[i * 3 + 2], a.uv[i * 2], a.uv[i * 2 + 1], a.look[i * 3], a.look[i * 3 + 1], a.look[i * 3 + 2]], i * wide);
  const ALL = Uint32Array.from(a.idx);
  const parts = [];
  const put = (buf) => { parts.push(buf); return buf.length; };
  meta.levels = [];
  for (const tris of sizes) {
    const [raw, err] = tris * 3 >= ALL.length ? [ALL, 0] : S.simplifyWithAttributes(ALL, P, 3, attr, wide, [0.25, 0.25, 0.25, 1, 1, 0.1, 0.1, 1], null, tris * 3, 0.1, []);
    const idx = Uint32Array.from(raw);
    const [remap, n] = E.reorderMesh(idx, true, true);
    const v = { pos: new Uint16Array(n * 4), nor: new Int8Array(n * 4), look: new Uint8Array(n * 4), bone: new Uint8Array(n * 4), way: new Uint8Array(n * 4), uv: new Uint16Array(n * 2) };
    for (let i = 0; i < count; i++) {
      const o = remap[i];
      if (o === 0xffffffff) continue;
      for (let k = 0; k < 3; k++) {
        v.pos[o * 4 + k] = Math.round(((P[i * 3 + k] + 2.8) / 5.6) * 65535);
        v.nor[o * 4 + k] = Math.round(a.nor[i * 3 + k] * 127);
      }
      for (let k = 0; k < 3; k++) v.look[o * 4 + k] = Math.round(clamp(a.look[i * 3 + k]) * 255);
      for (let k = 0; k < 2; k++) v.uv[o * 2 + k] = Math.round(clamp(a.uv[i * 2 + k]) * 65535);
      const ws = a.ws[i];
      const sum = ws.reduce((s, w) => s + w[1], 0);
      let left = 255;
      ws.forEach(([b, w], k) => { const q = k === ws.length - 1 ? left : Math.min(left, Math.round((w / sum) * 255)); left -= q; v.bone[o * 4 + k] = b; v.way[o * 4 + k] = q; });
    }
    const enc = (x, size) => put(E.encodeVertexBuffer(new Uint8Array(x.buffer), n, size));
    const lv = { n, tris: idx.length / 3, pos: enc(v.pos, 8), nor: enc(v.nor, 4), look: enc(v.look, 4), bone: enc(v.bone, 4), way: enc(v.way, 4), uv: enc(v.uv, 4) };
    lv.idx = put(E.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4));
    meta.levels.push(lv);
    console.log(`${n}점 ${lv.tris}면`, err.toFixed(5));
  }
  const text = Buffer.from(JSON.stringify(meta));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(text.length);
  const out = zlib.deflateSync(Buffer.concat([head, text, ...parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))]), { level: 9 });
  fs.mkdirSync(MODELS, { recursive: true });
  fs.writeFileSync(path.join(MODELS, `${name}.bin`), out);
  console.log(name, out.length, '바이트');
}
