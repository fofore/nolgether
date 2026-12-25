// 용의 몸(src/dragon/body.ts가 짓는 것)과 머리를 세 단계로 솎아 담는다. BAKE=<도구 폴더> node dragon.mjs
// 견본(dragon.html)은 온전한 몸을 그 자리에서 짓고, 게임은 여러 마리가 함께 날기에 이것을 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildBody } from '../../src/dragon/body.ts';
import { MODELS, req } from './pack.mjs';

const { MeshoptSimplifier: S, MeshoptEncoder: E, MeshoptDecoder } = req('meshoptimizer');
await S.ready;
await E.ready;
const BODY = [24000, 9000, 3400];
const HEAD = [16000, 7000, 2600];

const parts = [];
const put = (buf) => { parts.push(buf); return buf.length; };
const g = buildBody();
const n = g.getAttribute('position').count;
const [pos, nor, col, look, at, tile] = ['position', 'normal', 'color', 'aLook', 'aAt', 'aTile'].map((k) => g.getAttribute(k).array);
// 등뼈를 이리저리 굽혀 놓고 솎는다. 곧게 펴 놓고 솎으면 길쭉한 세모가 남아, 몸을 감을 때 안쪽을 가로지른다
const STEP = 0.01;
const BEND = 0.42;
const frames = [];
{
  let [o, x, y, z] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const mixed = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let s = -4; s < 20; s += STEP) {
    frames.push([o, x, y, z]);
    o = mixed(o, z, STEP);
    z = unit(mixed(mixed(z, x, BEND * Math.cos(s * 0.9) * STEP), y, BEND * Math.sin(s * 0.9) * STEP));
    y = unit(cross(z, x));
    x = cross(y, z);
  }
}
const bent = (x, y, s) => {
  const [o, a, b] = frames[Math.max(0, Math.min(frames.length - 1, Math.round((s + 4) / STEP)))];
  return [0, 1, 2].map((k) => o[k] + a[k] * x + b[k] * y);
};
const P = new Float32Array(n * 3);
const A = new Float32Array(n * 11);
for (let i = 0; i < n; i++) {
  P.set(bent(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2] + at[i * 2]), i * 3);
  A.set([nor[i * 3] / 127, nor[i * 3 + 1] / 127, nor[i * 3 + 2] / 127, col[i * 3] / 255, col[i * 3 + 1] / 255, col[i * 3 + 2] / 255, tile[i * 2] / 127, tile[i * 2 + 1] / 127, look[i * 3] / 255, look[i * 3 + 1] / 255, at[i * 2 + 1]], i * 11);
}
const full = Uint32Array.from(g.index.array);
const meta = { body: [], head: [] };
for (const tris of BODY) {
  const [raw, err] = S.simplifyWithAttributes(full, P, 3, A, 11, [0.3, 0.3, 0.3, 0.6, 0.6, 0.6, 0.35, 0.35, 0.1, 0.2, 0.4], null, tris * 3, 0.2, tris < 9000 ? ['Prune'] : []);
  const idx = Uint32Array.from(raw);
  const [remap, m] = E.reorderMesh(idx, true, true);
  const v = { pos: new Uint16Array(m * 4), nor: new Int8Array(m * 4), rgb: new Uint8Array(m * 4), look: new Uint8Array(m * 4), at: new Uint16Array(m * 2), tile: new Int8Array(m * 4) };
  for (let i = 0; i < n; i++) {
    const o = remap[i];
    if (o === 0xffffffff) continue;
    for (let k = 0; k < 3; k++) {
      v.pos[o * 4 + k] = Math.round(((pos[i * 3 + k] + 4) / 8) * 65535);
      v.nor[o * 4 + k] = nor[i * 3 + k];
      v.rgb[o * 4 + k] = col[i * 3 + k];
      v.look[o * 4 + k] = look[i * 3 + k];
    }
    v.at.set([Math.round((at[i * 2] / 16) * 65535), Math.round(at[i * 2 + 1] * 65535)], o * 2);
    v.tile.set([tile[i * 2], tile[i * 2 + 1]], o * 4);
  }
  const enc = (x, size) => put(E.encodeVertexBuffer(new Uint8Array(x.buffer), m, size));
  meta.body.push({ n: m, pos: enc(v.pos, 8), nor: enc(v.nor, 4), rgb: enc(v.rgb, 4), look: enc(v.look, 4), at: enc(v.at, 4), tile: enc(v.tile, 4), tris: idx.length / 3, idx: put(E.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4)) });
  console.log('몸', m, idx.length / 3, err.toFixed(4));
}
// 머리: 꼭짓점은 head.glb의 것을 그대로 쓰고 세모만 줄인다
const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
await MeshoptDecoder.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(path.join(MODELS, '../../dragon/head.glb'));
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const el = (k, size) => { const a = prim.getAttribute(k); const out = new Float32Array(a.getCount() * size); const e = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); out.set(e.slice(0, size), i * size); } return out; };
const [hp, hn, hu] = [el('POSITION', 3), el('NORMAL', 3), el('TEXCOORD_0', 2)];
const hc = hp.length / 3;
const ha = new Float32Array(hc * 5);
for (let i = 0; i < hc; i++) ha.set([hn[i * 3], hn[i * 3 + 1], hn[i * 3 + 2], hu[i * 2], hu[i * 2 + 1]], i * 5);
const hi = Uint32Array.from(prim.getIndices().getArray());
for (const tris of HEAD) {
  const [raw, err] = S.simplifyWithAttributes(hi, hp, 3, ha, 5, [0.25, 0.25, 0.25, 1, 1], null, tris * 3, 0.1, []);
  const idx = Uint32Array.from(raw);
  meta.head.push({ tris: idx.length / 3, idx: put(E.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4)) });
  console.log('머리', idx.length / 3, err.toFixed(4));
}
const text = Buffer.from(JSON.stringify(meta));
const head = Buffer.alloc(4);
head.writeUInt32LE(text.length);
const out = zlib.deflateSync(Buffer.concat([head, text, ...parts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))]), { level: 9 });
fs.writeFileSync(path.join(MODELS, 'dragon.bin'), out);
console.log('용', out.length, '바이트');
