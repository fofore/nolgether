// 혼합현실: 진짜 책상 위에 바구니를 놓고, 졸린 동물을 손으로 집어 옆으로 옮기다 놓는다.
// 켜기, 자리 잡기, 나가기는 알까기(alkkagi/src/game.ts)와 같게 한다. 규칙은 그대로이고, 손에서는 놓을 칸 하나만 온다.
// 바구니의 자리와 방향과 크기는 grip.table 하나에만 있다. 두 손으로 밧줄을 잡아 옮기고, 돌리고, 키우고, 기울이는 것은 놀게더의 다른 놀이와 함께 쓰는 ../shared/table이 한다.
import * as THREE from 'three';
import { tr } from '../../../shared/lang.js';
import { Table, TableGrip, type Saved } from '../../../shared/table/index.ts';
import { ANIMALS, BASKET } from '../numbers.js';
import type { Game } from '../sim/game.js';
import type { Sound } from '../audio/sound.ts';
import { makeBasket, PILLOW } from '../view/basket.ts';
import { Herd } from '../view/herd.ts';
import { Quality } from '../view/quality.ts';
import { Sleeper } from '../view/sleeper.ts';
import type { Room, Stage } from '../view/stage.ts';
import { BUZZ, CARRY, CELL, PICK, PLACE, SURE, type InputKind } from './feel.ts';
import { gripShape } from './grip-shape.ts';
import { HandsView } from './hands-view.ts';
import type { Pincher, PinchSink } from './pincher.ts';
import { above, beam, Carry, FOOT, HOME, onBasket, toCell, touches } from './reach.ts';
import { shade } from './shade.ts';
import { Signs, type DuelText, type SignId } from './signs.ts';
import { XrInput } from './xr-source.ts';

/** 친구와 겨루는 동안 */
export interface Contest {
  /** 지금 놓을 수 있다 */
  readonly open: boolean;
  /** 한창 하는 중: 나가기는 한 번 더 눌러야 */
  readonly busy: boolean;
  /** 게임이 끝나 방으로 돌아갈 일만 남았다 */
  readonly ended: boolean;
  readonly text: DuelText;
  /** 바구니 위의 한 줄. 할 말이 없으면 '' */
  readonly tip: string;
  again(): void;
  leave(): void;
}
/** 놀이(main.ts)가 빌려주는 것 */
export interface Host {
  readonly stage: Stage;
  readonly sound: Sound;
  readonly game: Game;
  /** 보이는 점수 (조금씩 올라간다) */
  readonly shown: number;
  /** 다 깨어나고 결과가 나올 때 */
  readonly done: boolean;
  /** 결과의 최고 점수나 새 기록 */
  readonly best: string;
  readonly duel: Contest | null;
  aim: number;
  /** 놓는다. 아직 못 놓으면 잠깐 기억했다가 놓는다 */
  release(): void;
  start(): void;
  frame(dt: number): void;
  /** 안경에서 나왔다 */
  back(): void;
}

/** 동물 그물의 성김: 두 눈을 따로 그리므로 화면의 3분의 1쯤으로 */
const ROUGH = 0.5;
const HOW: Record<InputKind, string> = {
  hand: tr('동물을 꼬집어 옮기고 놓아요', 'Pinch an animal, move it, let go'),
  controller: tr('방아쇠로 집어 옮기고 놓아요', 'Hold the trigger, move, let go'),
  mouse: '',
};

type Hit = SignId | 'toy' | 'rim' | '';
/** 이 기기에 적어 둔 바구니의 크기와 각도 */
const KEEP = 'nap-basket';
function kept(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEEP) ?? 'null');
  } catch {
    return null;
  }
}
function keep(now: Saved): void {
  try {
    localStorage.setItem(KEEP, JSON.stringify(now));
  } catch {
    // 적어 둘 수 없는 기기
  }
}
const UP = new THREE.Vector3(0, 1, 0);
/** 바구니가 책상을 덮는 네모 (미터): 가로의 절반, 앞뒤의 절반, 그 가운데, 키 */
const UNDER = { w: (BASKET.w / 2 + 0.75) * CELL, d: 2.7 * CELL, z: -0.45 * CELL, h: (BASKET.h + 0.5 - FOOT) * CELL };

export class Mixed implements PinchSink, Room {
  readonly herd: Herd;
  readonly basket = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.02, 20);
  readonly grip: TableGrip;
  readonly signs = new Signs();
  readonly input: XrInput;
  /** 느리면 털의 겹부터 줄인다. 안경은 1초에 72장 */
  readonly quality: Quality;
  on = false;
  paused = false;
  /** 들고 있는 손 */
  held: { hand: number; carry: Carry; seen: number } | null = null;
  /** 시험할 때 보는 수 */
  readonly counts = { drop: 0, cancel: 0 };

  private readonly host: Host;
  private readonly hands = new HandsView();
  /** 책상에 드리운 그늘: 바구니를 기울여도 책상에 납작하다 */
  private readonly shadow = new THREE.Group();
  private readonly shades: readonly THREE.Mesh[];
  private laid = -1;
  /** 눕히기 전의 바구니: 방석과 그늘은 책상에 남는다 */
  private readonly flat = new Table(gripShape());
  private readonly m = new THREE.Matrix4();
  /** 표지판이 보는 방향 */
  private facing = 0;
  /** 사람을 따라 도는 중 */
  private following = false;
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly head = new THREE.Vector3(0, 1.2, 0);
  private readonly guest = new Sleeper(0, 1, () => 0.4);
  private guestIn = 0;
  private session: XRSession | null = null;
  private placed = false;
  private headFrames = 0;
  private last = 0;
  private using: InputKind = 'hand';
  /** 다시 보이기 시작한 때 */
  private awake = -9;
  /** 한 번이라도 놓아 봤으면 도움말을 안 보인다 */
  private taught = false;
  private sure = { id: '', until: 0 };
  private readonly hover: Hit[] = ['', ''];
  private readonly lastHit: { hit: Hit; t: number }[] = [{ hit: '', t: -9 }, { hit: '', t: -9 }];
  private readonly p = new THREE.Vector3();
  private readonly o = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly lo = new THREE.Vector2();
  private readonly hi = new THREE.Vector2();
  private readonly to = [new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor(host: Host) {
    this.host = host;
    const { stage } = host;
    this.herd = new Herd(stage.shared, stage.herd);
    this.quality = new Quality((_, layers) => (this.herd.layers = layers), [[1, 2], [1, 1], [1, 0]], 1 / 58);
    this.basket.add(makeBasket(stage.shared, true));
    // 책상에 닿은 그늘 (바구니와 방석)
    const under = shade(UNDER.w * 2, UNDER.d * 2, 0.05, 0.85, 2 * CELL);
    const pillow = shade(PILLOW.w * 2 * CELL, PILLOW.d * 2 * CELL, 0.022, 0.75, PILLOW.d * CELL);
    pillow.position.set((PILLOW.x - BASKET.w / 2) * CELL, 0.0008, PILLOW.z * CELL);
    this.shades = [under, pillow];
    this.shadow.add(under, pillow);
    this.show(false);
    this.input = new XrInput(this, this.now, this.head);
    this.grip = new TableGrip({
      shape: gripShape(),
      // 허공을 쥐고 키울 때는 바구니의 가운데에서
      pivot: [0, 0.2, 0],
      place: PLACE,
      // 앞이 트여 있으니 뒤로만 눕는다: 자는 얼굴이 사람을 올려다본다
      tilt: [-45, 0],
      // 동물을 들고 있는 동안에는 바구니를 잡을 수 없다
      yields: () => this.held !== null,
      sound: (what) => {
        const { sound } = host;
        if (what === 'notch') sound.notch();
        else if (what === 'home') sound.button();
        else sound.hold(what === 'hold');
      },
      pulse: (hand, buzz) => this.input.pinchers[hand as 0 | 1].pulse(buzz),
      save: keep,
    });
    this.grip.view.group.visible = false;
    stage.scene.add(this.shadow, this.signs.group, this.hands.group, this.grip.view.group);
  }

  /** 화면용 동물이 다 빚어진 다음에 부른다: 성긴 동물을 미리 빚어 둔다 */
  prepare(): void {
    this.herd.hire(ROUGH);
  }

  /** 초. 손짓과 화면이 같은 시계를 쓴다 */
  readonly now = (): number => performance.now() / 1000;

  // ── 켜고 끄기 ──────────────────────────────────────

  async enter(): Promise<void> {
    const { stage } = this.host;
    const { xr } = stage.renderer;
    // 단추를 누른 바로 그 순간에 물어봐야 허락된다
    const session = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    session.addEventListener('end', this.finish);
    session.addEventListener('visibilitychange', this.onVisibility);
    this.session = session;
    this.on = true;
    try {
      xr.enabled = true;
      xr.setReferenceSpaceType('local-floor');
      xr.setFoveation(1);
      stage.move(this);
      await xr.setSession(session);
      const ref = xr.getReferenceSpace();
      if (!ref) throw new Error('자리를 잡지 못함');
      // 메타 단추로 정면을 다시 맞추면 바구니도 다시 앞으로
      ref.addEventListener('reset', this.recentre);
      const rates = session.supportedFrameRates;
      if (rates && Array.from(rates).includes(72)) session.updateTargetFrameRate?.(72)?.catch(() => {});
      this.input.attach(session, ref);
    } catch (e) {
      await session.end().catch(() => {});
      this.finish();
      throw e;
    }
    this.using = 'hand';
    this.hands.group.visible = this.grip.view.group.visible = true;
    this.hands.hide();
    this.grip.restore(kept()); // 지난번에 맞춰 둔 크기와 각도로
    this.recentre();
    this.last = this.now();
    this.onVisibility();
    stage.renderer.setAnimationLoop(this.loop);
  }

  /** 시험할 때 표지판의 글을 읽는다 */
  get duelText(): DuelText | null {
    return this.host.duel?.text ?? null;
  }
  /** 켜져 있는 혼합현실. shared/room이 안경을 보고 있는지 안다 */
  get live(): XRSession | null {
    return this.session;
  }
  /** 지금 동물을 집을 수 있다 */
  private get can(): boolean {
    const { game, duel } = this.host;
    return !game.over && (duel?.open ?? true);
  }

  leave(): void {
    void this.session?.end().catch(() => {});
  }

  private readonly finish = (): void => {
    if (!this.on) return;
    this.dropAll();
    this.input.detach();
    this.on = this.paused = false;
    this.session = null;
    this.sure.id = '';
    this.show(false);
    this.hands.group.visible = this.grip.view.group.visible = false;
    const { stage } = this.host;
    stage.renderer.setAnimationLoop(null);
    stage.renderer.xr.enabled = false;
    stage.move(null);
    // three도 이 세션이 끝난 것을 안 다음에야 화면 크기를 다시 맞출 수 있다
    setTimeout(() => !this.on && this.host.back());
  };

  private show(on: boolean): void {
    this.shadow.visible = this.signs.group.visible = on;
  }

  readonly recentre = (): void => {
    this.dropAll();
    this.placed = false;
    this.headFrames = 0;
  };

  /** 안경을 벗거나 메타 메뉴가 뜨면 멈춘다. 들고 있던 동물은 떨어지지 않고 구름 위로 돌아간다 */
  private readonly onVisibility = (): void => {
    if (!this.session) return;
    const on = this.session.visibilityState !== 'visible';
    if (on) {
      this.dropAll();
      this.hands.hide(); // 메타 메뉴의 손과 겹치지 않게
    }
    else this.awake = this.now();
    if (on !== this.paused) this.host.sound.sleep(on);
    this.paused = on;
  };

  // ── 한 장면 ──────────────────────────────────────

  private readonly loop = (_time: number, frame?: XRFrame): void => {
    if (!frame || !this.on) return;
    const t = this.now();
    const real = Math.max(0, t - this.last);
    const dt = this.paused ? 0 : Math.min(0.1, real);
    this.last = t;
    this.readHead(frame);
    const { root } = this.host.stage;
    root.visible = this.placed;
    this.show(this.placed);
    if (!this.placed) return this.host.frame(0);
    if (!this.paused) {
      this.quality.frame(real);
      this.input.poll(frame, t);
      for (const p of this.input.pinchers) this.grip.move(p);
      this.grip.tick(dt, this.head, this.stick);
      for (const p of this.input.pinchers) this.point(p, t);
    }
    const { carry } = this.host.stage;
    carry.on = this.held !== null;
    carry.hot = this.hover.includes('toy');
    if (this.sure.id && t > this.sure.until) this.sure.id = '';
    this.follow(dt);
    this.lay();
    const { game, done, shown, best, duel } = this.host;
    const hot = this.hover.find((h) => h !== '' && h !== 'toy' && h !== 'rim') || '';
    const text = duel?.text ?? null;
    this.signs.update(dt, {
      score: shown,
      biggest: done && !duel ? ANIMALS[game.biggest]!.name : '',
      again: this.sure.id === 'again' ? tr('정말 다시?', 'Restart?') : tr('다시 하기', 'Restart'),
      quit: this.sure.id === 'quit' ? tr('나갈까요?', 'Exit?') : duel?.ended ? tr('대기실로', 'To lobby') : tr('나가기', 'Exit'),
      tip: duel?.tip || (this.taught || game.over || text?.card ? '' : HOW[this.using]),
      best,
      duel: text,
    }, hot);
    // 눈에 가까운 동물일수록 곱게
    this.herd.eye.copy(toCell(this.grip.table.toField(this.v.copy(this.head))) as THREE.Vector3);
    this.herd.metre = CELL * this.grip.table.size;
    if (!this.paused) this.hands.update(dt, this.input.pinchers);
    this.grip.show(
      dt,
      this.input.pinchers,
      (hand) => (this.hover[hand] === 'rim' ? 'rim' : this.hover[hand] ? 'other' : ''),
      () => this.held !== null,
      !this.paused,
    );
    this.host.frame(dt);
  };

  /** 스틱: 동물을 들고 있는 동안과 방아쇠를 누른 손은 안 된다 */
  private readonly stick = (hand: number): { x: number; y: number } | null => {
    const p = this.input.pinchers[hand as 0 | 1];
    const axes = p.pad?.axes;
    if (!axes || this.held || p.pinching || !p.tracked) return null;
    return { x: axes[2] ?? 0, y: axes[3] ?? 0 };
  };

  /** 바구니에서 사람 쪽 */
  private toward(): number {
    const { centre } = this.grip.table;
    return Math.atan2(this.head.x - centre.x, this.head.z - centre.z);
  }
  /** 겨룰 때는 등수를 언제든 볼 수 있게: 사람이 옆으로 돌아가면 표지판도 천천히 따라 돈다 */
  private follow(dt: number): void {
    if (!this.host.duel || this.laid !== this.grip.table.version) return;
    const d = this.toward() - this.facing;
    const off = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(off) > 0.3) this.following = true;
    if (!this.following) return;
    this.following = Math.abs(off) > 0.02;
    this.stand(this.facing + off * Math.min(1, dt * 5));
  }

  /** 바구니가 움직였으면 바구니, 그늘, 표지판을 다시 놓는다 */
  private lay(): void {
    const { flat } = this;
    const { table: place } = this.grip;
    if (this.laid === place.version) return;
    this.laid = place.version;
    const { root } = this.host.stage;
    const cells = (t: Table): void => {
      t.apply(root);
      root.scale.multiplyScalar(CELL);
      root.position.copy(t.toRoom(this.v.set((-BASKET.w / 2) * CELL, -FOOT * CELL, 0)));
      root.updateMatrix();
    };
    flat.bar.copy(place.bar);
    [flat.yaw, flat.spin, flat.size] = [place.yaw, place.spin, place.size];
    flat.update();
    cells(flat);
    this.m.copy(root.matrix);
    cells(place);
    this.host.stage.shared.uDesk.value.copy(root.matrix).invert().multiply(this.m);

    this.stand(this.toward());
    // 그늘은 책상에 납작하게: 누운 바구니가 위에서 덮는 만큼, 뒤 끝이 닿은 데서 가장 짙게
    this.shadow.position.copy(flat.centre);
    this.shadow.rotation.set(0, flat.heading, 0);
    this.shadow.scale.setScalar(flat.size);
    const under = this.shades[0]!;
    const { uHalf, uLean } = (under.material as THREE.ShaderMaterial).uniforms as { uHalf: THREE.IUniform<THREE.Vector2>; uLean: THREE.IUniform<THREE.Vector4> };
    const up = flat.fromRoomTurn(this.w.set(0, 1, 0).applyQuaternion(place.turn));
    const slant = Math.hypot(up.x, up.z);
    const lean = uLean.value.set(0, 1, 0, 0);
    if (slant > 1e-3) lean.set(-up.x / slant, -up.z / slant, Infinity, slant / up.y);
    const [lo, hi] = [this.lo.set(Infinity, Infinity), this.hi.set(-Infinity, -Infinity)];
    for (const x of [-UNDER.w, UNDER.w]) for (const y of [0, UNDER.h]) for (const z of [UNDER.z - UNDER.d, UNDER.z + UNDER.d]) {
      const c = flat.toField(place.toRoom(this.v.set(x, y, z)));
      lo.set(Math.min(lo.x, c.x), Math.min(lo.y, c.z));
      hi.set(Math.max(hi.x, c.x), Math.max(hi.y, c.z));
      if (!y) lean.z = Math.min(lean.z, lean.x * c.x + lean.y * c.z);
    }
    uHalf.value.copy(hi).sub(lo).multiplyScalar(0.5);
    under.position.set((lo.x + hi.x) / 2, 0.0012, (lo.y + hi.y) / 2);
    lean.z = slant > 1e-3 ? lean.z - lean.x * under.position.x - lean.y * under.position.z : 0;
  }

  /** 표지판을 facing 쪽에서 볼 때의 바구니 둘레에 세운다: 오른쪽과 왼쪽 끝, 앞 끝, 들고 있는 동물의 머리 */
  private stand(facing: number): void {
    const { table: place } = this.grip;
    this.facing = facing;
    const [rx, rz] = [Math.cos(this.facing), -Math.sin(this.facing)];
    let [right, left, front] = [0, 0, 0];
    const low = place.bar.y;
    for (const x of [-0.19, 0.19]) for (const y of [0, 0.42]) for (const z of [-0.11, 0.085]) {
      place.toRoom(this.v.set(x, y, z));
      const across = (this.v.x - place.centre.x) * rx + (this.v.z - place.centre.z) * rz;
      right = Math.max(right, across);
      left = Math.max(left, -across);
      front = Math.max(front, (this.v.z - place.centre.z) * rx - (this.v.x - place.centre.x) * rz);
    }
    const top = place.toRoom(this.v.set(0, (HOME.y + 1.6 - FOOT) * CELL, 0)).y;
    // 바구니를 키우고 줄여도 글은 조금만
    const k = Math.min(1.5, Math.max(0.8, place.size ** 0.5));
    const { group } = this.signs;
    group.position.set(place.centre.x, low, place.centre.z);
    group.rotation.set(0, this.facing, 0);
    group.scale.setScalar(k);
    group.updateMatrixWorld();
    // 바구니에 가려지지 않게 앞 끝에 나란히. 눈앞까지는 오지 않게
    front = Math.min(front, Math.hypot(this.head.x - place.centre.x, this.head.z - place.centre.z) - 0.4);
    this.signs.fit(right / k, left / k, front / k, (top - low) / k);
  }

  /** 표지판에 앉은 인형: 다음 동물, 끝나면 가장 큰 동물 */
  extra(herd: Herd, dt: number): void {
    const { game, duel } = this.host;
    const done = this.host.done && !duel;
    const kind = done ? game.biggest : game.next;
    const s = this.guest;
    if (s.pose.kind !== kind) {
      s.pose.kind = kind;
      this.guestIn = 0;
    }
    this.guestIn = Math.min(1, this.guestIn + dt * 5);
    if (done) s.smile(1);
    const q = s.update(dt, { place: 'held', spin: 0, vx: 0, vy: 0, restless: 0, lean: 0, over: 0 });
    const r = this.signs.seat(this.v);
    const { group } = this.signs;
    const { table } = this.grip;
    const c = toCell(table.toField(group.localToWorld(this.v)));
    q.r = ((r * group.scale.x) / table.size) * (1 - (1 - this.guestIn) ** 3);
    q.x = c.x;
    q.y = c.y;
    q.z = c.z;
    // 바구니를 돌리고 기울여도 표지판에 바로 앉아 사람을 본다
    this.e.setFromQuaternion(this.q.copy(table.turn).invert().multiply(this.q2.setFromAxisAngle(UP, this.facing - 0.6)), 'ZYX');
    [q.pitch, q.yaw, q.turn] = [this.e.x, this.e.y, this.e.z];
    q.solid = false;
    if (q.r > 0.02) herd.put(q);
  }

  private readHead(frame: XRFrame): void {
    const ref = this.host.stage.renderer.xr.getReferenceSpace();
    const pose = ref && frame.getViewerPose(ref);
    if (!pose) return;
    const m = pose.transform.matrix;
    this.head.set(m[12]!, m[13]!, m[14]!);
    if (this.placed || ++this.headFrames < 12) return; // 처음 몇 장면은 머리 자리가 튄다
    // 서 있어도 너무 높이 놓이지 않게
    this.v.copy(this.head).y = Math.min(this.head.y, PLACE.highest + PLACE.below);
    this.grip.place(this.v, -m[8]!, -m[10]!);
    this.placed = true;
  }

  // ── 무엇을 집었나 ──────────────────────────────────────

  /** 손을 바구니 기준으로: p 손끝, o·d 광선 */
  private read(p: Pincher): void {
    const s = p.sample;
    const { table } = this.grip;
    table.toField(this.p.set(s.px, s.py, s.pz));
    table.toField(this.o.set(s.ox, s.oy, s.oz));
    table.fromRoomTurn(this.d.set(s.dx, s.dy, s.dz));
  }

  /** 손끝이 동물에 닿았거나 그 위의 허공에 있는가 */
  private atToy(c: { x: number; y: number; z: number }): boolean {
    const { game, aim } = this.host;
    const { size } = this.grip.table;
    return this.can && (above(c, size) || touches(c, aim, ANIMALS[game.held]!.r, size));
  }

  /** 손끝에 닿는 동물 → 단추 → 밧줄, 그다음 광선이 가리키는 단추 → 밧줄 → 동물. 다른 무엇도 동물 집기를 가로채지 않는다 */
  private find(p: Pincher): Hit {
    if (!p.tracked) return '';
    this.read(p);
    const { signs } = this;
    const { game } = this.host;
    const s = p.sample;
    if (this.atToy(toCell(this.p))) return 'toy';
    // 표지판은 바구니와 따로 선다: 단추와의 거리는 방의 길이로
    const k = 1 / signs.group.scale.x;
    const near = signs.touch(signs.group.worldToLocal(this.v.set(s.px, s.py, s.pz)), PICK.buttonNear * k);
    if (near) return near;
    const held = this.hover[p.hand] === 'rim';
    if (this.grip.touches(s, held)) return 'rim';
    if (!s.aims) return this.grip.reaches(s, held) ? 'rim' : '';
    const from = signs.group.worldToLocal(this.v.set(s.ox, s.oy, s.oz));
    const along = this.w.set(s.dx, s.dy, s.dz).applyQuaternion(this.q.copy(signs.group.quaternion).invert());
    const far = signs.ray(from, along, PICK.buttonRay * k);
    if (far) return far;
    const at = beam(toCell(this.o), this.d);
    // 기다리는 동물을 가리키면 밧줄이 스쳐도 동물. 그 밖의 바구니 앞은 밧줄 위만 밧줄이다
    const { aim } = this.host;
    const toy = this.can && at !== null && onBasket(at);
    if (toy && Math.hypot(at.x - aim, at.y - HOME.y) < ANIMALS[game.held]!.r + 0.6) return 'toy';
    if (this.grip.reaches(s, held)) return 'rim';
    return toy ? 'toy' : '';
  }

  private point(p: Pincher, t: number): void {
    const i = p.hand;
    const h = this.held;
    if (h?.hand === i) {
      if (p.tracked) {
        h.seen = t;
        this.carry(p, h.carry, t);
      } else if (t - h.seen > CARRY.lost) this.cancel();
      if (this.held && !this.can) this.cancel();
    }
    const hit = p.pinching || this.held || this.grip.busy(i) ? '' : this.find(p);
    if (hit && hit !== this.hover[i]) p.pulse(BUZZ.hover);
    this.hover[i] = hit;
    if (hit) this.lastHit[i] = { hit, t };
    this.mark(p, hit);
  }

  private carry(p: Pincher, c: Carry, t: number): void {
    this.read(p);
    const { host } = this;
    const { carry } = host.stage;
    const hand = toCell(this.p);
    if (c.far) {
      const at = beam(toCell(this.o), this.d);
      if (at && p.sample.aims) host.aim = host.game.aim(c.move(t, at.x));
      [carry.y, carry.z] = [0.25, 0.3];
      return;
    }
    host.aim = host.game.aim(c.move(t, hand.x));
    // 손끝이 인형의 아래쪽을 뒤에서 쥔 듯이: 얼굴이 손가락에 가리지 않는다
    const r = ANIMALS[host.game.held]!.r;
    carry.y = Math.max(CARRY.y[0], Math.min(CARRY.y[1], hand.y - HOME.y)) + r * CARRY.over;
    carry.z = Math.max(CARRY.z[0], Math.min(CARRY.z[1], hand.z - HOME.z)) + r * CARRY.before;
  }

  /** 광선과 손끝 점 */
  private mark(p: Pincher, hit: Hit): void {
    const s = p.sample;
    const far = this.held?.hand === p.hand && this.held.carry.far;
    let to: THREE.Vector3 | null = null;
    if (p.tracked && s.aims && (far || hit)) {
      const out = this.to[p.hand as 0 | 1];
      const { aim } = this.host;
      if (hit === 'rim') out.copy(this.grip.spot(p).at);
      else if (far || hit === 'toy') out.set((aim - BASKET.w / 2) * CELL, (HOME.y - FOOT) * CELL, HOME.z * CELL);
      else this.signs.group.localToWorld(this.signs.centre(hit as SignId, out));
      if (far || hit === 'toy') this.grip.table.toRoom(out);
      const close = Math.hypot(s.px - out.x, s.py - out.y, s.pz - out.z) < 0.09 || (hit === 'toy' && this.atToy(toCell(this.p))) || (hit === 'rim' && this.grip.spot(p).far === 0);
      if (!close) {
        // 가리키는 것 가까이, 광선 위의 점
        const k = Math.max(0.05, (out.x - s.ox) * s.dx + (out.y - s.oy) * s.dy + (out.z - s.oz) * s.dz);
        to = out.set(s.ox + s.dx * k, s.oy + s.dy * k, s.oz + s.dz * k);
      }
    }
    this.hands.mark(p, to, hit !== '', hit !== '' || far);
  }

  // ── 꼬집기 ──────────────────────────────────────

  start(p: Pincher, t: number): void {
    if (!this.placed || this.paused) return;
    if (t - this.awake < 0.25) return; // 메뉴를 닫던 손: 한 번 폈다가 꼬집어야 집는다
    this.using = p.kind;
    this.host.sound.unlock();
    if (!this.grip.press(p.hand, t) || this.held) return;
    const was = this.lastHit[p.hand]!;
    let hit = this.find(p);
    // 꼬집느라 동물에서 살짝 벗어난 손이 밧줄을 잡지 않게, 방금까지 고르던 동물이 밧줄보다 먼저
    if ((!hit || (hit === 'rim' && was.hit === 'toy')) && t - was.t <= PICK.memory) hit = was.hit;
    if (hit === 'toy') this.grab(p, t);
    else if (hit === 'rim') this.grip.hold(p, t);
    else if (hit) {
      p.pulse(BUZZ.button);
      this.press(hit);
    }
  }

  private grab(p: Pincher, t: number): void {
    const { host } = this;
    this.grip.hands.freeze(); // 제자리로 돌아가던 바구니는 바로 닿는다: 들고 있는 동안에는 안 움직인다
    this.read(p);
    const hand = toCell(this.p);
    const near = this.atToy(hand);
    const at = near ? hand : beam(toCell(this.o), this.d);
    if (!at) return;
    const on = Math.hypot(at.x - host.aim, at.y - HOME.y) < ANIMALS[host.game.held]!.r + 0.7 / Math.min(1, this.grip.table.size);
    this.held = { hand: p.hand, carry: new Carry(p.kind, t, at.x, host.aim, on, !near), seen: t };
    host.sound.pick();
    p.pulse(BUZZ.grab);
  }

  end(p: Pincher, t: number, done: boolean): void {
    this.grip.release(p.hand, t, done && p.tracked);
    const h = this.held;
    if (h?.hand !== p.hand) return;
    if (!done || !p.tracked || !this.can) return this.cancel();
    this.carry(p, h.carry, t);
    this.host.aim = this.host.game.aim(h.carry.release(t));
    this.held = null;
    this.taught = true;
    this.counts.drop++;
    this.host.release();
    p.pulse(BUZZ.drop);
  }

  /** 놓지 않고 구름 위로 돌려보낸다 */
  private cancel(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    this.counts.cancel++;
    this.input.pinchers[h.hand as 0 | 1].pulse(BUZZ.cancel);
  }

  /** 컨트롤러 옆 단추: 바구니 옮기기 (두 손으로) */
  squeeze(p: Pincher, on: boolean): void {
    if (on && (this.paused || !this.placed || this.held)) return;
    this.grip.squeeze(p, on, this.now());
  }
  drop(p: Pincher): void {
    this.grip.drop(p.hand);
    if (this.held?.hand === p.hand) this.cancel();
    this.hover[p.hand] = '';
  }

  private dropAll(): void {
    this.cancel();
    this.grip.dropAll();
    for (const i of [0, 1]) {
      this.hover[i] = '';
      this.lastHit[i]!.t = -9;
    }
  }

  /** 지금 가리키는 것 (시험용) */
  pointing(hand: number): string {
    return this.hover[hand]!;
  }

  // ── 단추 ──────────────────────────────────────

  press(id: string): void {
    const { host } = this;
    host.sound.button();
    const t = this.now();
    const sure = this.sure.id === id && t < this.sure.until;
    this.sure = { id: '', until: 0 };
    const { duel } = host;
    // 한창 하는 중이면 한 번 더 눌러야 (알까기와 같다)
    if (!sure && (duel ? duel.busy : !host.game.over && host.game.drops > 0)) this.sure = { id, until: t + SURE };
    else if (id === 'again') {
      if (duel) duel.again();
      else host.start();
    }
    else if (id === 'quit') {
      duel?.leave();
      this.leave();
    }
  }

  /** 합쳐질 때 컨트롤러가 울린다 */
  buzz(kind: number): void {
    if (this.on) for (const p of this.input.pinchers) p.pulse([BUZZ.merge[0] + kind * 0.05, BUZZ.merge[1] + kind * 6]);
  }
}
