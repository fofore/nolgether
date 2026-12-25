// 동물과 표정을 한눈에: /nap/sheet.html?kinds=0,1,2&faces=asleep,awake&size=200&yaw=0.3
import * as THREE from 'three';
import { Herd, type Pose } from '../view/herd.ts';
import { makeShared } from '../view/light.ts';

const q = new URLSearchParams(location.search);
const kinds = (q.get('kinds') ?? '0,1,2,3,4,5,6,7,8,9').split(',').map(Number);
const size = Number(q.get('size') ?? 200);
const FACES: Record<string, Partial<Pose>> = {
  drowsy: { eyeL: 0.45, eyeR: 0.4 },
  yawn: { mouth: 1, headPitch: -0.2, happy: 1 },
  asleep: { headRoll: 0.12 },
  open: { mouth: 0.34, headRoll: -0.12 },
  tongue: { tongue: 1, headRoll: 0.1 },
  peek: { eyeR: 0.75 },
  happy: { happy: 1 },
  awake: { eyeL: 1, eyeR: 1 },
  e6: { eyeL: 0.55, eyeR: 0.65 },
  e85: { eyeL: 0.8, eyeR: 0.9 },
  stretch: { mouth: 0.9, happy: 1, paws: 1, tall: 1.14, headPitch: -0.2 },
};
const faces = (q.get('faces') ?? Object.keys(FACES).join(',')).split(',');
const w = kinds.length * size;
const h = faces.length * size;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(w, h);
r.setClearColor(Number(q.get('bg') ?? 0x3d4f52));
r.toneMapping = THREE.NeutralToneMapping;
document.body.append(r.domElement);
const shared = makeShared();
const herd = new Herd(shared);
herd.layers = Number(q.get('fur') ?? 5);
const scene = new THREE.Scene();
scene.add(herd.group);
const cell = 2.9;
const cam = new THREE.PerspectiveCamera((Math.atan((h / size) * cell / 2 / 48) * 360) / Math.PI, w / h, 1, 200);
cam.position.set(0, Math.sin(0.19) * 48, Math.cos(0.19) * 48);
cam.lookAt(0, 0, 0);
scene.position.y = -100;
cam.position.y -= 0;
const t0 = performance.now();
kinds.forEach((k) => herd.toy(k));
const made = performance.now() - t0;
herd.begin();
kinds.forEach((kind, i) => faces.forEach((f, j) => {
  herd.put({
    kind, x: (i - (kinds.length - 1) / 2) * cell, y: ((faces.length - 1) / 2 - j) * cell - 0.1 + 100, z: 0, r: 1, turn: 0, a: 0, b: 0, tall: 1, yaw: Number(q.get('yaw') ?? 0), pitch: 0,
    eyeL: 0, eyeR: 0, mouth: 0, tongue: 0, headPitch: 0, headYaw: 0, headRoll: 0, happy: 0, earL: 0, earR: 0, tail: 0, breath: 0, fade: 1, warm: 0, paws: 0, solid: false, hug: false, close: false, near: -1, ...FACES[f],
  });
}));
herd.end();
r.render(scene, cam);
document.title = `ready ${Math.round(made)}ms ${kinds.map((k) => herd.toy(k).mesh.idx.length / 3 + '/' + herd.toy(k).mesh.thin.length / 3).join(' ')}`;
