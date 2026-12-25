// 시험: 빚은 동물을 사방에서 본다. window.look(동물, [돌림, 숙임]…)
import * as THREE from 'three';
import { makeRoom } from '../src/dragon/light.ts';
import { makeNoise } from '../src/dragon/noise.ts';
import { Field } from '../src/dragon/field.ts';
import { Figure, openKit } from '../src/game/figure.ts';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
r.toneMapping = THREE.NeutralToneMapping;
r.toneMappingExposure = 1.08;
r.setPixelRatio(devicePixelRatio);
r.setSize(innerWidth, innerHeight, false);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x20272a);
scene.environment = makeRoom(r, false);
scene.environmentIntensity = 0.62;
const sun = new THREE.DirectionalLight(0xfff0dc, 2.1);
sun.position.set(-0.5, 1.15, 0.55);
const rim = new THREE.DirectionalLight(0x9fe8d0, 0.9);
rim.position.set(0.6, 0.45, -0.9);
const fill = new THREE.DirectionalLight(0xffffff, 0);
scene.add(sun, rim, fill);
const floor = new THREE.Mesh(new THREE.CircleGeometry(2.4, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c3538, roughness: 0.8 }));
scene.add(floor);
const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30);
const shared = { uField: { value: new Field().map as THREE.Texture }, uNoise: { value: makeNoise() }, uTime: { value: 0 }, uHush: { value: 1 } };
const urls = import.meta.glob('../src/game/models/*.{bin,webp}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const made = new Map<string, Figure>();
const api = {
  THREE,
  fill,
  async figure(name: string, level = 0): Promise<Figure> {
    const f = new Figure(await openKit(urls[`../src/game/models/${name}.bin`]!, urls[`../src/game/models/${name}.webp`]), shared, 0x9fd0ff, level);
    made.forEach((o) => scene.remove(o.mesh));
    made.set(name + level, f);
    scene.add(f.mesh);
    return f;
  },
  /** views = [돌림, 숙임, 거리, 보는 높이, 보는 앞뒤]… 를 바둑판으로 */
  async poses(list: [number[], (f: Figure, m: unknown) => void][], cols: number): Promise<void> {
    const f = [...made.values()].pop()!;
    const m = await import('../src/game/poses.ts');
    list.forEach(([view, pose], i) => {
      f.relax();
      f.at.position.set(0, 0, 0);
      pose(f, m);
      f.settle();
      api.draw([view], cols, i, Math.ceil(list.length / cols));
    });
  },
  draw(views: number[][], cols: number, from = 0, rows = Math.ceil(views.length / cols)): void {
    const [w, h] = [innerWidth / cols, innerHeight / rows];
    r.setScissorTest(true);
    views.forEach(([yaw, pitch, far, y = 0.95, z = -0.1], n) => {
      const i = n + from;
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      cam.position.set(Math.sin(yaw!) * Math.cos(pitch!) * far!, y + Math.sin(pitch!) * far!, z + Math.cos(yaw!) * Math.cos(pitch!) * far!);
      cam.lookAt(0, y, z);
      fill.position.copy(cam.position);
      const [x, top] = [(i % cols) * w, Math.floor(i / cols) * h];
      r.setViewport(x, innerHeight - top - h, w, h);
      r.setScissor(x, innerHeight - top - h, w, h);
      r.render(scene, cam);
    });
  },
};
export type Look = typeof api;
(window as unknown as { look: Look }).look = api;
