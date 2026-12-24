// 돌: 볼록한 렌즈 모양. 판 위에서는 규칙이 정한 자리에, 떨어지면 모서리에서 기울어 책상으로 굴러 내린 뒤 스르르 사라진다.
import * as THREE from 'three';
import type { Flow } from '../flow.ts';
import { BOARD, STONE, wayOut, type BoardMap, type Match, type RollEvent } from '../sim/index.js';
import { StoneShades } from './shade.ts';
import { shell } from './textures.ts';

const { abs, cos, exp, hypot, max, min, sin, PI } = Math;

/** 떨어지는 모습의 숫자. 진짜 중력이면 너무 순식간이라 조금 느리게 */
const FALL = { pull: 5.5, tip: 26, bounce: 0.34, drag: 0.9, rest: 0.7, fade: 0.55, least: 0.16 } as const; // 임시값

type State = 'on' | 'tip' | 'air' | 'rest' | 'gone';

class Falling {
  state: State = 'on';
  /** 나아가는 방향 */
  dx = 0;
  dz = 0;
  speed = 0;
  /** 모서리 (여기를 축으로 기운다) */
  ex = 0;
  ez = 0;
  out = 0;
  x = 0;
  y = 0;
  z = 0;
  vy = 0;
  tilt = 0;
  spin = 0;
  still = 0;
  fade = 1;
  hits = 0;
}

function lens(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const a = -PI / 2 + (PI * i) / n;
    // 가장자리는 둥글고 위아래는 완만한 렌즈
    const r = i === 0 || i === n ? 0 : STONE.r * cos(a) ** 0.72;
    const y = STONE.half * Math.sign(sin(a)) * abs(sin(a)) ** 1.12;
    pts.push(new THREE.Vector2(r, y));
  }
  const g = new THREE.LatheGeometry(pts, 40);
  // 무늬는 위에서 내려다본 그대로
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / STONE.r / 2 + 0.5, p.getZ(i) / STONE.r / 2 + 0.5);
  return g;
}

export interface StoneNoise {
  /** 책상에 부딪힘 (세기 0~1) */
  land(strength: number, x: number): void;
}

export class StonesView {
  readonly group = new THREE.Group();
  /** 살짝 커 보이는 돌 (집은 돌) */
  lifted = -1;
  /** 검은 돌과 흰 돌의 재질 */
  readonly looks: readonly [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  private readonly shades: StoneShades;
  private readonly list: { mesh: THREE.Mesh; solid: THREE.Material; clear: THREE.MeshStandardMaterial; fall: Falling; turn: number; turning: number; big: number }[] = [];
  private readonly map: BoardMap;
  private readonly noise: StoneNoise;
  private readonly at = { x: 0, z: 0, vx: 0, vz: 0 };
  private readonly axis = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** 가장 빠른 돌의 빠르기 (미끄러지는 소리) */
  fastest = 0;
  /** 가장 빠른 돌의 가로 자리 */
  where = 0;

  constructor(map: BoardMap, noise: StoneNoise) {
    /** 돌마다 주인 (match.js의 createMatch와 같은 차례) */
    const owners = map.starts.flatMap((list, owner) => list.map(() => owner));
    const count = owners.length;
    this.map = map;
    this.noise = noise;
    this.shades = new StoneShades(count);
    this.group.add(this.shades.mesh);
    const shape = lens();
    const make = (black: boolean): THREE.MeshStandardMaterial =>
      black
        ? new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.27, metalness: 0, envMapIntensity: 1.4 })
        : new THREE.MeshStandardMaterial({ map: shell(), color: 0xece6da, roughness: 0.2, metalness: 0, envMapIntensity: 0.75 });
    const looks = (this.looks = [make(true), make(false)] as const);
    for (let i = 0; i < count; i++) {
      const solid = looks[owners[i]! % looks.length]!;
      const clear = solid.clone();
      clear.transparent = true;
      const mesh = new THREE.Mesh(shape, solid);
      this.group.add(mesh);
      this.list.push({ mesh, solid, clear, fall: new Falling(), turn: 0, turning: 0, big: 1 });
    }
  }

  /** 처음 쓰일 때 끊기지 않게, 비치는 재질도 미리 준비할 수 있게 내준다 */
  get spare(): THREE.Material[] {
    return [this.list[0]!.clear, this.list[this.list.length - 1]!.clear];
  }
  get shape(): THREE.BufferGeometry {
    return this.list[0]!.mesh.geometry;
  }

  fresh(m: Match): void {
    this.list.forEach((s, i) => {
      s.fall = new Falling();
      s.turn = (i * 2.399) % (PI * 2);
      s.turning = 0;
      s.mesh.material = s.solid;
      s.mesh.visible = m.stones[i]!.on;
    });
  }

  event(e: RollEvent): void {
    if (e.type === 'hit') {
      // 스친 만큼 돌아간다
      this.list[e.a]!.turning += (e.graze / STONE.r) * 0.35;
      this.list[e.b]!.turning += (e.graze / STONE.r) * 0.35;
      return;
    }
    const f = this.list[e.id]!.fall;
    const out = wayOut(this.map, e.x, e.z, STONE.r);
    const v = hypot(e.vx, e.vz);
    // 모서리에서 벗어나는 쪽과 가던 쪽을 섞는다
    let dx = out.x * FALL.least + e.vx;
    let dz = out.z * FALL.least + e.vz;
    const len = hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    Object.assign(f, { state: 'tip', dx, dz, ex: e.x, ez: e.z, speed: max(FALL.least, v), tilt: 0.02, out: 0.001 });
    this.list[e.id]!.turning *= 0.5;
  }

  /** 떨어진 돌이 아직 움직이는지 */
  get falling(): boolean {
    return this.list.some((s) => s.fall.state === 'tip' || s.fall.state === 'air');
  }

  update(dt: number, flow: Flow): void {
    this.fastest = 0;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i]!;
      const f = s.fall;
      s.turning *= exp(-dt * 2.2);
      s.turn += s.turning * dt;
      if (f.state === 'gone') continue;
      if (f.state !== 'on') {
        this.drop(s, f, dt);
        this.pose(i, s, f);
        continue;
      }
      if (!flow.match.stones[i]!.on) {
        s.mesh.visible = false;
        this.shades.set(i, 0, 0, 0, 0, 0, 0);
        continue;
      }
      const a = this.at;
      flow.spot(i, a);
      const v = hypot(a.vx, a.vz);
      if (v > this.fastest) {
        this.fastest = v;
        this.where = a.x;
      }
      if (v < 0.02) s.turning *= exp(-dt * 12);
      s.big += ((this.lifted === i ? 1.07 : 1) - s.big) * min(1, dt * 18);
      f.x = a.x;
      f.z = a.z;
      s.mesh.position.set(a.x, BOARD.thick + STONE.half * s.big, a.z);
      s.mesh.quaternion.setFromAxisAngle(this.up, s.turn);
      s.mesh.scale.setScalar(s.big);
      this.shades.set(i, a.x, BOARD.thick + 0.0006, a.z, STONE.r * 1.42, 1, 0);
    }
  }

  private drop(s: (typeof this.list)[number], f: Falling, dt: number): void {
    if (f.state === 'tip') {
      // 모서리를 축으로 기울며 미끄러진다
      f.out += f.speed * dt;
      f.spin += FALL.tip * (0.25 + min(1, f.out / STONE.r)) * dt * 2.4;
      f.tilt += f.spin * dt;
      const [c, n] = [cos(f.tilt), sin(f.tilt)];
      f.x = f.ex + f.dx * (f.out * c + STONE.half * n);
      f.z = f.ez + f.dz * (f.out * c + STONE.half * n);
      f.y = BOARD.thick + STONE.half * c - f.out * n;
      if (f.out < STONE.r * 0.9 && f.tilt < 1.05) return;
      f.state = 'air';
      f.vy = -f.speed * n - f.spin * f.out * c * 0.5;
      f.speed = max(0.2, f.speed * c + f.spin * STONE.half);
      return;
    }
    if (f.state === 'air') {
      f.vy -= FALL.pull * dt;
      f.y += f.vy * dt;
      f.x += f.dx * f.speed * dt;
      f.z += f.dz * f.speed * dt;
      f.tilt += f.spin * dt;
      const low = STONE.half * abs(cos(f.tilt)) + STONE.r * abs(sin(f.tilt));
      if (f.y <= low) {
        f.y = low;
        if (f.vy < -0.12 && f.hits < 3) this.noise.land(min(1, -f.vy / 1.1) * (f.hits ? 0.6 : 1), f.x);
        f.vy = -f.vy * FALL.bounce;
        f.spin *= 0.5;
        f.speed *= 0.72;
        f.hits++;
      }
      if (f.hits) {
        f.speed = max(0, f.speed - FALL.drag * dt);
        // 책상에 닿은 뒤로는 가까운 면으로 눕는다
        const flat = Math.round(f.tilt / PI) * PI;
        f.spin += (flat - f.tilt) * 420 * dt;
        f.spin *= exp(-dt * 16);
        if (f.speed <= 0.001 && abs(f.tilt - flat) < 0.02 && abs(f.vy) < 0.08) {
          f.tilt = flat;
          f.y = STONE.half;
          f.state = 'rest';
        }
      }
      return;
    }
    f.still += dt;
    if (f.still < FALL.rest) return;
    if (s.mesh.material !== s.clear) s.mesh.material = s.clear;
    f.fade = max(0, 1 - (f.still - FALL.rest) / FALL.fade);
    s.clear.opacity = f.fade;
    if (f.fade <= 0) f.state = 'gone';
  }

  private pose(i: number, s: (typeof this.list)[number], f: Falling): void {
    s.mesh.visible = f.state !== 'gone';
    if (f.state === 'gone') {
      this.shades.set(i, 0, 0, 0, 0, 0, 0);
      return;
    }
    // 나아가는 쪽으로 넘어간다
    this.axis.set(f.dz, 0, -f.dx);
    s.mesh.position.set(f.x, f.y, f.z);
    s.mesh.scale.setScalar(1);
    s.mesh.quaternion.setFromAxisAngle(this.axis, f.tilt).multiply(this.q.setFromAxisAngle(this.up, s.turn));
    const high = min(1, max(0, f.y - STONE.half) / BOARD.thick);
    this.shades.set(i, f.x, 0.0006, f.z, STONE.r * (1.42 + high * 0.6), f.state === 'tip' ? 0 : (1 - high * 0.6) * f.fade, high);
  }
}
