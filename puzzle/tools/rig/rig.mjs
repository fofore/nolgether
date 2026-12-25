// 받은 모델(뼈 없음)에 뼈를 달고 줄인다. BAKE=<도구 폴더> node rig.mjs <모델 폴더> tiger fox phoenix
import path from 'node:path';
import { clamp, MODELS, pack, req, smooth } from './pack.mjs';
import { foxTails, plumes, tigerTail } from './tails.mjs';

const { NodeIO } = req('@gltf-transform/core');
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions');
const sharp = req('sharp');

const side = (list) => Object.assign({}, ...[1, -1].map((s) => list(s, s > 0 ? 'L' : 'R')));
/** 뼈 [어미, 자리(모델의 자리), 몸 안의 끝, 굵기]. 발바닥이 0이 되게 up만큼 올린다 */
const KITS = {
  tiger: {
    up: 0.744,
    size: 24000,
    more: tigerTail,
    bones: {
      root: [null, [0, -0.744, 0]],
      hips: ['root', [0, 0.1, -0.62], [0, 0.06, -0.72], 0.27],
      spine: ['hips', [0, 0.12, -0.3], [0, 0.04, -0.12], 0.26],
      chest: ['spine', [0, 0.14, 0.06], [0, 0.02, 0.24], 0.29],
      neck: ['chest', [0, 0.24, 0.34], [0, 0.32, 0.46], 0.27],
      head: ['neck', [0, 0.42, 0.56], [0, 0.48, 0.76], 0.27],
      ...side((s, n) => ({
        [`ear${n}`]: ['head', [s * 0.2, 0.6, 0.58], [s * 0.25, 0.71, 0.56], 0.07],
        [`arm${n}`]: ['chest', [s * 0.22, 0.08, 0.24], [s * 0.23, -0.16, 0.2], 0.17],
        [`fore${n}`]: ['arm' + n, [s * 0.235, -0.2, 0.19], [s * 0.24, -0.5, 0.26], 0.13],
        [`paw${n}`]: ['fore' + n, [s * 0.245, -0.58, 0.27], [s * 0.25, -0.68, 0.36], 0.12],
        [`leg${n}`]: ['hips', [s * 0.18, 0.08, -0.66], [s * 0.21, -0.18, -0.62], 0.19],
        [`shin${n}`]: ['leg' + n, [s * 0.22, -0.26, -0.6], [s * 0.23, -0.4, -0.82], 0.12],
        [`hock${n}`]: ['shin' + n, [s * 0.235, -0.42, -0.86], [s * 0.24, -0.6, -0.8], 0.1],
        [`toe${n}`]: ['hock' + n, [s * 0.24, -0.63, -0.78], [s * 0.25, -0.68, -0.68], 0.11],
      })),
    },
  },
  fox: {
    up: 0.952,
    size: 28000,
    more: foxTails,
    bones: {
      root: [null, [0, -0.952, 0]],
      hips: ['root', [0, 0, -0.62], [0, 0, -0.8], 0.26],
      spine: ['hips', [0, 0.02, -0.3], [0, 0.0, -0.05], 0.24],
      chest: ['spine', [0, 0, 0.1], [0, -0.05, 0.25], 0.26],
      neck: ['chest', [0, 0.1, 0.3], [0, 0.24, 0.4], 0.22],
      head: ['neck', [0, 0.3, 0.42], [0, 0.42, 0.6], 0.34],
      ...side((s, n) => ({
        [`ear${n}`]: ['head', [s * 0.2, 0.62, 0.42], [s * 0.3, 0.9, 0.42], 0.1],
        [`arm${n}`]: ['chest', [s * 0.14, -0.12, 0.2], [s * 0.13, -0.34, 0.24], 0.12],
        [`fore${n}`]: ['arm' + n, [s * 0.13, -0.38, 0.25], [s * 0.12, -0.66, 0.3], 0.09],
        [`paw${n}`]: ['fore' + n, [s * 0.12, -0.74, 0.31], [s * 0.12, -0.88, 0.38], 0.1],
        [`leg${n}`]: ['hips', [s * 0.17, -0.08, -0.62], [s * 0.19, -0.3, -0.58], 0.18],
        [`shin${n}`]: ['leg' + n, [s * 0.2, -0.36, -0.58], [s * 0.2, -0.56, -0.76], 0.1],
        [`hock${n}`]: ['shin' + n, [s * 0.2, -0.6, -0.79], [s * 0.2, -0.78, -0.75], 0.08],
        [`toe${n}`]: ['hock' + n, [s * 0.2, -0.82, -0.73], [s * 0.2, -0.88, -0.62], 0.09],
      })),
    },
  },
  phoenix: {
    up: 0.6,
    size: 28000,
    more: plumes,
    bones: {
      root: [null, [0, -0.6, 0]],
      body: ['root', [0, -0.25, 0], [0, -0.3, 0.02], 0.22],
      chest: ['body', [0, -0.05, 0.03], [0, -0.02, 0.05], 0.18],
      neck: ['chest', [0, 0.06, 0.05], [0, 0.14, 0.06], 0.1],
      head: ['neck', [0, 0.2, 0.07], [0, 0.3, 0.1], 0.14],
      rump: ['body', [0, -0.42, -0.08], [0, -0.56, -0.2], 0.1],
      ...side((s, n) => ({
        [`wing${n}`]: ['chest', [s * 0.15, 0.0, 0.0]],
        [`fan${n}`]: ['wing' + n, [s * 0.36, 0.14, 0]],
        [`tip${n}`]: ['fan' + n, [s * 0.6, 0.3, 0]],
      })),
    },
  },
};

const dist = (p, a, b) => {
  const ab = b.map((v, i) => v - a[i]);
  const ap = p.map((v, i) => v - a[i]);
  const t = clamp(ap.reduce((s, v, i) => s + v * ab[i], 0) / (ab.reduce((s, v) => s + v * v, 0) || 1));
  return Math.hypot(...ap.map((v, i) => v - ab[i] * t));
};
const [dir, ...want] = process.argv.slice(2);
for (const name of want) {
  const { bones, up, size, more } = KITS[name];
  const extra = more();
  Object.assign(bones, extra.bones);
  const names = Object.keys(bones);
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(path.join(dir, `${name}.glb`));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const mat = prim.getMaterial();
  const get = (k) => prim.getAttribute(k).getArray();
  const [P, N, T] = [get('POSITION'), get('NORMAL'), get('TEXCOORD_0')];
  // 거칠기와 금속은 꼭짓점에 옮겨 적는다 (그림 한 장을 아낀다)
  const orm = await sharp(Buffer.from(mat.getMetallicRoughnessTexture().getImage())).resize(512, 512).removeAlpha().raw().toBuffer();
  const a = { pos: [], nor: [...N], look: [], ws: [], idx: [...prim.getIndices().getArray()], uv: [...T] };
  for (let i = 0; i < P.length / 3; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    a.pos.push(p[0], p[1] + up, p[2]);
    const q = (clamp(Math.floor(T[i * 2 + 1] * 512), 0, 511) * 512 + clamp(Math.floor(T[i * 2] * 512), 0, 511)) * 3;
    a.look.push(orm[q + 1] / 255, orm[q + 2] / 255, 0);
    const x = Math.abs(p[0]);
    const n = p[0] > 0 ? 'L' : 'R';
    // 날개는 바깥으로 나간 만큼 마디를 나눈다
    const out = name === 'phoenix' ? smooth(0.12, 0.24, x + (p[1] < -0.3 ? -0.08 : 0)) : 0;
    const list = names.filter((b) => bones[b][2] && !(/[LR]$/.test(b) && !b.endsWith(n))).map((b) => [b, dist(p, bones[b][1], bones[b][2]) - bones[b][3]]).sort((u, v) => u[1] - v[1]);
    const main = list[0];
    let ws = list.filter(([b]) => b === main[0] || bones[b][0] === main[0] || bones[main[0]][0] === b).map(([b, d]) => [b, Math.max(0, 1 - (d - main[1]) / 0.13) ** 2]);
    const sum = ws.reduce((s, w) => s + w[1], 0);
    ws = ws.map(([b, w]) => [b, (w / sum) * (1 - out)]);
    if (out > 0) {
      const [f, t] = [smooth(0.28, 0.46, x), smooth(0.5, 0.72, x)];
      ws.push([`wing${n}`, out * (1 - f)], [`fan${n}`, out * f * (1 - t)], [`tip${n}`, out * f * t]);
    }
    ws = ws.filter((w) => w[1] > 0.01).sort((u, v) => v[1] - u[1]).slice(0, 4);
    a.ws.push(ws.map(([b, w]) => [names.indexOf(b), w]));
  }
  // 코드로 만든 꼬리
  const base = P.length / 3;
  for (const v of extra.verts) {
    a.pos.push(v.p[0], v.p[1] + up, v.p[2]);
    a.nor.push(...v.n);
    a.uv.push(...v.uv);
    a.look.push(v.rough, v.metal ?? 0, extra.look);
    a.ws.push(v.ws.map(([b, w]) => [names.indexOf(b), w]));
  }
  for (const i of extra.idx) a.idx.push(base + i);
  console.log(name, '꼬리', extra.idx.length / 3, '면');
  await pack(name, a, { bones: names.map((b) => [b, names.indexOf(bones[b][0]), bones[b][1][0], bones[b][1][1] + up, bones[b][1][2]]) }, [size, 10000, 4600]);
  const pic = await sharp(Buffer.from(mat.getBaseColorTexture().getImage())).resize(1024, 1024).webp({ quality: name === 'phoenix' ? 70 : 84 }).toFile(path.join(MODELS, `${name}.webp`));
  console.log('그림', pic.size);
}
