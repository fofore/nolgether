// 무대: 그리는 것과 카메라. 판이 놓인 자리(root)는 여기 한 곳에만 있다: 혼합현실에서 옮기고, 돌리고, 기울이고, 키우는 것은 root만 고친다.
import * as THREE from 'three';
import { makeRoom } from '../dragon/light.ts';
import { BOARD, CELL, COLS, HALF_D, HALF_W, ROWS } from '../dragon/numbers.ts';
import { TableShade } from '../dragon/table-shade.ts';
import { layout, layoutClimb, layoutDuel, layoutTour, type Layout, type Shape } from '../layout.ts';
import { LONG, ROOM } from './rope.ts';
import type { View } from './view.ts';

/** 내려다보는 각도와 거리. 거리가 멀어 앞줄과 뒷줄의 크기가 거의 같다 */
export const EYE = { pitch: 1.13, far: 1.6 } as const; // 임시값
/** 손가락이 짚는 높이: 이 높이의 판을 짚은 것으로 친다 (동물 몸의 가운데) */
const TOUCH = 0.02; // 임시값
/** 판 곁의 글을 어떻게 놓나 */
const LAY = { free: layout, duel: layoutDuel, climb: layoutClimb, tour: layoutTour } as const;
/** 선명함의 단계 */
const SHARP = [2, 1.6, 1.3, 1] as const;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.05, 12);
  /** 판. 가운데의 바닥이 책상에 닿는다 */
  readonly root = new THREE.Group();
  readonly view: View;
  readonly shade = new TableShade();
  spot!: Layout;
  /** 그림 장치를 잃었다 (전화가 메모리를 거둬 갔을 때). 돌아올 때까지 시계도 멈춘다 */
  lost = false;
  private rooms: { dark: THREE.Texture; bright: THREE.Texture };
  private readonly shape: Shape;
  private grade = 0;
  private late = 0;
  private quakeAt = 0;
  private readonly ray = new THREE.Raycaster();
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector2();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BOARD.top + TOUCH));

  constructor(canvas: HTMLCanvasElement, view: View) {
    this.view = view;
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
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      // 그림과 모양은 three가 다시 올린다. 여기서 그려 만든 방의 빛만 다시 만든다
      this.rooms = { dark: makeRoom(r, false), bright: makeRoom(r, true) };
      this.scene.environment = r.xr.isPresenting ? this.rooms.bright : this.rooms.dark;
      this.lost = false;
    });
    this.lights();
    this.root.add(this.shade.mesh, view.group);
    this.scene.add(this.root);
    // 판의 테두리와 맨 뒷줄 동물의 머리가 화면에 어떻게 보이나
    const [x, z] = [HALF_W + BOARD.rim, HALF_D + BOARD.rim];
    const pts = [[-x, 0, z], [x, 0, z], [-x, BOARD.top, z], [x, BOARD.top, z], [-x, BOARD.top, -z], [x, BOARD.top, -z], [0, BOARD.top + 0.04, -HALF_D - 0.01]].map((p) => this.flat(new THREE.Vector3(...(p as [number, number, number]))));
    this.shape = { left: Math.min(...pts.map((p) => p[0])), right: Math.max(...pts.map((p) => p[0])), top: Math.min(...pts.map((p) => p[1])), bottom: Math.max(...pts.map((p) => p[1])), back: 0, side: 0 };
    // 밧줄: 판 뒤에 가로로, 또는 판 왼쪽에 세로로
    this.shape.back = this.flat(new THREE.Vector3(0, ROOM.high, -z - ROOM.gap))[1];
    this.shape.side = this.flat(new THREE.Vector3(-x - ROOM.gap - ROOM.over, BOARD.top, LONG / 2 + ROOM.over))[0];
  }
  private lights(): void {
    const key = new THREE.DirectionalLight(0xffeed8, 1.35);
    key.position.set(-1.2, 3, 1.4);
    const rim = new THREE.DirectionalLight(0xbfe4ff, 0.5);
    rim.position.set(1.5, 1.4, -2);
    this.scene.add(key, rim);
  }
  /** 초점 거리가 1일 때 화면의 자리 (아래가 +) */
  private flat(p: THREE.Vector3): [number, number] {
    const [s, c] = [Math.sin(EYE.pitch), Math.cos(EYE.pitch)];
    const [y, z] = [p.y - BOARD.top - EYE.far * s, p.z - EYE.far * c];
    const deep = -(y * s + z * c);
    return [p.x / deep, -(y * c - z * s) / deep];
  }

  /** duel = 겨루기: 밧줄과 상대의 작은 판까지, climb = 단계 깨기: 목표와 남은 횟수까지, tour = 튜토리얼: 할 말까지 놓는다 */
  resize(w: number, h: number, safe: { top: number; bottom: number; left: number; right: number }, how: keyof typeof LAY = 'free'): Layout {
    const spot = (this.spot = LAY[how](w, h, safe, this.shape));
    if (this.renderer.xr.isPresenting) return spot;
    this.renderer.setPixelRatio(Math.min(SHARP[this.grade]!, devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    const cam = this.camera;
    cam.aspect = w / h;
    cam.fov = (2 * Math.atan(h / 2 / spot.f) * 180) / Math.PI;
    cam.setViewOffset(w, h, w / 2 - spot.cx, h / 2 - spot.cy, w, h);
    this.seat(0);
    const { flock, rope } = this.view;
    if (spot.duel) {
      // 이긴 만큼의 빛은 내 그루터기로. 내 쪽은 왼쪽, 세로로 놓이면 가까운 쪽
      const [x, z] = [HALF_W + BOARD.rim + ROOM.gap, HALF_D + BOARD.rim + ROOM.gap];
      if (spot.duel.tall) rope.place(0, -z, 0);
      else rope.place(-x, 0, Math.PI / 2);
      flock.home.copy(rope.ends[0]).y += 0.03;
      return spot;
    }
    // 센 동물의 빛이 날아가는 곳: 숫자가 적힌 자리
    this.over(spot.info.x + 84, spot.info.y + (spot.wide ? 34 : 38), flock.home);
    return spot;
  }
  /** 화면의 점 → 판 위로 살짝 뜬 점 (판 기준) */
  over(x: number, y: number, out: THREE.Vector3): THREE.Vector3 {
    this.aim(x, y);
    const { origin, direction } = this.ray.ray;
    return out.copy(origin).addScaledVector(direction, (BOARD.top + 0.05 - origin.y) / direction.y);
  }
  private aim(x: number, y: number, w = innerWidth, h = innerHeight): void {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(this.n.set((x / w) * 2 - 1, 1 - (y / h) * 2), this.camera);
  }
  /** 화면의 점 → 칸 (칸의 가운데가 정수) */
  cellAt(x: number, y: number): readonly [number, number] {
    this.aim(x, y);
    const p = this.ray.ray.intersectPlane(this.plane, this.v);
    return p ? [p.x / CELL + (COLS - 1) / 2, p.z / CELL + (ROWS - 1) / 2] : [-9, -9];
  }
  /** 칸 → 화면의 점 (시험) */
  pointOf(cx: number, cy: number): [number, number] {
    this.pointAt(cx, cy, this.v).project(this.camera);
    return [((this.v.x + 1) / 2) * innerWidth, ((1 - this.v.y) / 2) * innerHeight];
  }

  /** 칸 단위의 자리 → 판의 점 (짚는 높이) */
  pointAt(cx: number, cy: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set((cx - (COLS - 1) / 2) * CELL, BOARD.top + TOUCH, (cy - (ROWS - 1) / 2) * CELL);
  }

  private seat(dt: number): void {
    const cam = this.camera;
    const q = this.view.fx.quake;
    this.quakeAt += dt;
    const t = this.quakeAt;
    cam.position.set(0, BOARD.top + Math.sin(EYE.pitch) * EYE.far, Math.cos(EYE.pitch) * EYE.far);
    this.v.set(Math.sin(t * 91) * q * 0.005, BOARD.top + Math.cos(t * 77) * q * 0.006, 0);
    cam.lookAt(this.v);
    cam.updateProjectionMatrix();
  }

  /** 혼합현실에 들어가고 나올 때 */
  mode(xr: boolean): void {
    this.scene.environment = xr ? this.rooms.bright : this.rooms.dark;
    this.scene.environmentIntensity = xr ? 0.85 : 0.62;
    this.shade.real(xr);
    this.renderer.setClearColor(xr ? 0x000000 : 0x0d1011, xr ? 0 : 1);
    if (xr) return;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(1);
    this.root.visible = true;
  }
  /** 장면이 늦으면 선명함과 빛의 양을 조금씩 내린다. slow = 이보다 길면 늦은 것. 참이면 크기를 다시 잡아야 한다 */
  pace(dt: number, slow = 0.0225): boolean {
    this.late = Math.max(0, this.late + (dt > slow ? 1 : -0.4));
    if (this.late < 20 || this.grade >= SHARP.length - 1) return false;
    this.late = 0;
    this.grade++;
    this.view.zoo.low = this.grade > 0;
    this.view.fx.much = [1, 0.75, 0.55, 0.4][this.grade]!;
    return true;
  }
  get level(): number {
    return this.grade;
  }

  draw(dt: number): void {
    this.view.fx.scale = this.root.scale.x;
    if (!this.renderer.xr.isPresenting) {
      this.seat(dt);
      this.view.fx.eye.copy(this.camera.position);
    }
    this.renderer.render(this.scene, this.camera);
  }
  /** 모든 재질을 미리 준비해, 처음 나오는 순간에 끊기지 않게 */
  async warm(extra: readonly THREE.Object3D[] = []): Promise<void> {
    const spare = new THREE.Group();
    const homes = extra.map((o) => [o, o.parent] as const);
    if (extra.length) spare.add(...extra);
    this.root.add(spare);
    const hidden: THREE.Object3D[] = [];
    this.root.traverse((o) => {
      if (o.visible) return;
      o.visible = true;
      hidden.push(o);
    });
    const done = this.renderer.compileAsync(this.scene, this.camera);
    // 무엇을 만들지는 벌써 정해졌다: 기다리는 동안 놀이가 바꾼 것을 덮어쓰지 않게 바로 되돌린다
    for (const o of hidden) o.visible = false;
    for (const [o, home] of homes) home ? home.add(o) : spare.remove(o);
    this.root.remove(spare);
    await done;
  }
}
