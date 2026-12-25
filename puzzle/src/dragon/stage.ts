// 무대: 그리는 것, 카메라, 보통 화면과 혼합현실.
import * as THREE from 'three';
import type { HeadParts } from './head.ts';
import { makeRoom } from './light.ts';
import { BEAT, BOARD, HALF_D, HALF_W, clamp, type Way } from './numbers.ts';
import { Show } from './show.ts';
import { Sound } from './sound.ts';
import { TableShade } from './table-shade.ts';
import { Mixed } from './xr/mixed.ts';

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.02, 12);
  /** 판. 가운데의 바닥이 책상에 닿는다 */
  readonly root = new THREE.Group();
  readonly show: Show;
  readonly mixed: Mixed;
  readonly sound = new Sound();
  slow = false;
  /** 시험: 시계를 손으로 넘긴다 */
  hand = false;
  /** 바뀔 때마다 화면의 단추를 고친다 */
  onState: () => void = () => {};
  private readonly rooms: { dark: THREE.Texture; bright: THREE.Texture };
  private readonly shade = new TableShade();
  private last = 0;
  /** 느린 기기에서는 선명함을 조금 내려 매끄러움을 지킨다 */
  private sharp = 2;
  private late = 0;
  private wait = 0.9;
  private was = false;
  private yaw = 0;
  private pitch = 0;
  private zoom = 1;
  private base = 1.2;
  private tall = false;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly v = new THREE.Vector3();
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, head: HeadParts) {
    this.canvas = canvas;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer = r;
    r.setClearColor(0x0d1011, 1);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.08;
    r.xr.enabled = true;
    r.xr.setReferenceSpaceType('local-floor');
    r.xr.setFoveation(1);
    this.rooms = { dark: makeRoom(r, false), bright: makeRoom(r, true) };
    this.scene.environment = this.rooms.dark;
    this.scene.environmentIntensity = 0.62;
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.1);
    sun.position.set(-0.5, 1.15, 0.55);
    const rim = new THREE.DirectionalLight(0x9fe8d0, 0.9);
    rim.position.set(0.6, 0.45, -0.9);
    this.scene.add(sun, rim);
    this.show = new Show(head);
    this.show.cue = (name, n, x) => this.sound.play(name, n, x);
    this.root.add(this.shade.mesh, this.show.group);
    this.scene.add(this.root);
    this.mixed = new Mixed(this);
    this.scene.add(this.mixed.group);
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => !this.mixed.on && this.sound.sleep(document.hidden));
    this.drag();
    this.resize();
  }

  /** 모든 재질을 미리 준비해, 솟는 순간에 끊기지 않게 */
  async warm(): Promise<void> {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible && o !== this.mixed.group) {
        o.visible = true;
        hidden.push(o);
      }
    });
    await this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = false;
  }

  start(): void {
    this.last = performance.now();
    this.renderer.setAnimationLoop(this.loop);
  }

  play(way: Way = this.show.way): void {
    this.sound.cut();
    this.show.reset(way);
    this.wait = 0.45;
    this.onState();
  }

  /** 소리 단추. 아직 한 번도 안 만졌으면 켜는 것이 먼저다 */
  hush(): void {
    if (this.sound.awake) this.sound.set(!this.sound.on);
    else this.sound.wake();
    this.onState();
  }
  get loud(): boolean {
    return this.sound.awake && this.sound.on;
  }

  /** 켜진 채로 화면이 가려져 있으면 쉰다 */
  private readonly loop = (now: number, frame?: XRFrame): void => {
    if (this.hand || (this.mixed.on && !frame)) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (!this.mixed.on && this.show.playing) {
      this.late = Math.max(0, this.late + (dt > 0.0225 ? 1 : -0.5));
      if (this.late > 18 && this.sharp > 1.1) {
        this.sharp -= 0.4;
        this.late = 0;
        this.resize();
      }
    }
    this.tick(dt, frame);
  };

  tick(dt: number, frame?: XRFrame): void {
    const xr = this.mixed.on;
    this.sound.pace = this.slow ? 4 : 1;
    this.sound.sleep(this.mixed.paused || (!xr && document.hidden));
    if (xr && frame) this.mixed.update(dt, frame);
    const k = this.mixed.paused ? 0 : dt * (this.slow && this.show.t > -1 ? 0.25 : 1);
    if (this.show.t < 0 && (this.wait -= k) <= 0) this.show.play();
    if (!xr) this.show.eye.copy(this.camera.position);
    const before = this.show.t;
    this.show.step(k);
    if (before < BEAT.burst && this.show.t >= BEAT.burst) this.mixed.buzz();
    const busy = this.show.playing || this.show.t < 0;
    if (busy !== this.was) {
      this.was = busy;
      this.onState();
    }
    if (!xr) this.seat();
    this.renderer.render(this.scene, this.camera);
  }

  /** 혼합현실에 들어가고 나올 때 */
  mode(xr: boolean): void {
    this.scene.environment = xr ? this.rooms.bright : this.rooms.dark;
    this.scene.environmentIntensity = xr ? 0.85 : 0.62;
    this.shade.real(xr);
    this.renderer.setClearColor(xr ? 0x000000 : 0x0d1011, xr ? 0 : 1);
    if (!xr) {
      this.root.position.set(0, 0, 0);
      this.root.rotation.set(0, 0, 0);
      this.root.visible = true;
      this.resize();
    }
    this.play();
  }

  // ── 보통 화면의 카메라 ──

  private drag(): void {
    const c = this.canvas;
    const at = new Map<number, [number, number]>();
    c.addEventListener('pointerdown', (e) => {
      at.set(e.pointerId, [e.clientX, e.clientY]);
      c.setPointerCapture(e.pointerId);
    });
    const up = (e: PointerEvent): void => void at.delete(e.pointerId);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointermove', (e) => {
      const p = at.get(e.pointerId);
      if (!p) return;
      const far = (): number => {
        const [a, b] = [...at.values()];
        return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
      };
      const old = far();
      const [dx, dy] = [e.clientX - p[0], e.clientY - p[1]];
      p[0] = e.clientX;
      p[1] = e.clientY;
      if (at.size === 1) this.look(-dx * 0.006, dy * 0.005);
      else if (old) this.zoom = clamp(this.zoom * (old / (far() || 1)), 0.5, 1.4);
    });
    c.addEventListener('wheel', (e) => (this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001), 0.5, 1.4)), { passive: true });
  }
  look(yaw: number, pitch: number, zoom = 1): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -0.85, 0.6);
    this.zoom *= zoom;
  }

  resize(): void {
    if (this.renderer.xr.isPresenting) return;
    const [w, h] = [innerWidth, innerHeight];
    this.renderer.setPixelRatio(Math.min(this.sharp, devicePixelRatio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.tall = w / h < 0.8;
    // 판과, 그 위로 용이 날아오를 자리가 화면에 들어오는 가장 가까운 거리
    const [x, z] = [HALF_W + BOARD.rim, HALF_D + BOARD.rim];
    const pts = [[-x, 0, z], [x, 0, z], [-x, 0, -z], [x, 0, -z], [-0.19, 0.115, 0], [0.19, 0.115, 0], [0, this.tall ? 0.36 : 0.3, 0]].map((p) => new THREE.Vector3(...(p as [number, number, number])));
    const [yaw, pitch, zoom] = [this.yaw, this.pitch, this.zoom];
    this.yaw = this.pitch = 0;
    this.zoom = 1;
    let [lo, hi] = [0.4, 5];
    for (let i = 0; i < 18; i++) {
      this.base = (lo + hi) / 2;
      this.seat();
      this.camera.updateMatrixWorld();
      const top = 1 - (2 * 54) / h;
      const low = -1 + (2 * 88) / h;
      if (pts.every((p) => (this.v.copy(p).project(this.camera), Math.abs(this.v.x) < 0.985 && this.v.y < top && this.v.y > low))) hi = this.base;
      else lo = this.base;
    }
    this.base = hi;
    [this.yaw, this.pitch, this.zoom] = [yaw, pitch, zoom];
    this.seat();
  }

  private seat(): void {
    const pitch = (this.tall ? 0.82 : 0.74) + this.pitch;
    const d = this.base * this.zoom;
    const c = Math.cos(pitch) * d;
    const cam = this.camera;
    const aim = this.v.set(0, this.tall ? 0.055 : 0.06, this.tall ? 0.02 : 0.01);
    const q = this.calm ? 0 : this.show?.quake ?? 0;
    const t = this.show?.t ?? 0;
    cam.position.set(aim.x + Math.sin(this.yaw) * c, aim.y + Math.sin(pitch) * d, aim.z + Math.cos(this.yaw) * c);
    aim.x += Math.sin(t * 91) * q * 0.0055;
    aim.y += Math.cos(t * 77) * q * 0.0065;
    cam.lookAt(aim);
    cam.updateProjectionMatrix();
  }
}
