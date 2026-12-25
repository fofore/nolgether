// 혼합현실: 진짜 책상 위에 판을 놓고, 손이나 컨트롤러로 단추를 누르고 판을 옮긴다. 자리와 손은 알까기에서 옮겨 왔다.
import * as THREE from 'three';
import { BOARD, HALF_D, HALF_W } from '../numbers.ts';
import type { Stage } from '../stage.ts';
import { BUZZ, PICK } from './feel.ts';
import { HandsView } from './hands-view.ts';
import type { Pincher, PinchSink } from './pincher.ts';
import { Table } from './table.ts';
import { Sign, type SignId } from './sign.ts';
import { XrInput } from './xr-source.ts';

type Hit = SignId | 'rim' | '';

export class Mixed implements PinchSink {
  readonly group = new THREE.Group();
  readonly sign = new Sign();
  on = false;
  paused = false;
  private readonly stage: Stage;
  private readonly table = new Table();
  private readonly hands = new HandsView();
  private readonly head = new THREE.Vector3(0, 1.2, 0);
  private readonly input: XrInput;
  private session: XRSession | null = null;
  private placed = false;
  private seen = 0;
  private time = 0;
  private readonly hover: Hit[] = ['', ''];
  private readonly p = new THREE.Vector3();
  private readonly o = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly to = [new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor(stage: Stage) {
    this.stage = stage;
    this.group.add(this.hands.group);
    this.group.visible = false;
    this.sign.mesh.visible = false;
    stage.root.add(this.sign.mesh);
    this.input = new XrInput(this, () => this.time, this.head);
  }

  async enter(): Promise<void> {
    const r = this.stage.renderer;
    // 단추를 누른 바로 그 순간에 물어봐야 허락된다
    const s = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'layers'] });
    s.addEventListener('end', this.finish);
    s.addEventListener('visibilitychange', () => (this.paused = s.visibilityState !== 'visible'));
    this.session = s;
    this.on = true;
    try {
      await r.xr.setSession(s);
      const ref = r.xr.getReferenceSpace();
      if (!ref) throw new Error('자리를 잡지 못함');
      ref.addEventListener('reset', () => this.recentre());
      const rates = s.supportedFrameRates;
      if (rates && Array.from(rates).includes(72)) s.updateTargetFrameRate?.(72)?.catch(() => {});
      this.group.visible = this.sign.mesh.visible = true;
      this.recentre();
      this.input.attach(s, ref);
      this.stage.mode(true);
    } catch (e) {
      await s.end().catch(() => {});
      throw e;
    }
  }
  private readonly finish = (): void => {
    this.input.detach();
    this.session = null;
    this.on = this.paused = false;
    this.group.visible = this.sign.mesh.visible = false;
    this.stage.mode(false);
  };
  private recentre(): void {
    this.placed = false;
    this.seen = 0;
  }

  update(dt: number, frame: XRFrame): void {
    this.time += dt;
    const { root, show, renderer } = this.stage;
    const ref = renderer.xr.getReferenceSpace();
    const pose = ref && frame.getViewerPose(ref);
    if (pose) {
      const m = pose.transform.matrix;
      this.head.set(m[12]!, m[13]!, m[14]!);
      if (!this.placed && ++this.seen > 11) {
        this.table.before(this.head, -m[8]!, -m[10]!);
        this.placed = true;
        this.stage.play();
      }
    }
    root.visible = this.placed;
    if (!this.placed) return;
    this.input.poll(frame, this.time);
    for (const p of this.input.pinchers) this.point(p);
    this.table.apply(root);
    show.eye.copy(this.table.toLocal(this.p.copy(this.head)));
    this.sign.draw({ way: show.way, slow: this.stage.slow, loud: this.stage.loud }, this.hover[0] || this.hover[1] || '');
    this.hands.update(dt, this.input.pinchers);
  }

  /** 손끝이 닿았거나 가리키는 것 */
  private find(p: Pincher): Hit {
    const s = p.sample;
    if (!p.tracked) return '';
    const { p: at, o, d } = this;
    this.table.toLocal(at.set(s.px, s.py, s.pz));
    this.table.toLocal(o.set(s.ox, s.oy, s.oz));
    this.table.turnLocal(d.set(s.dx, s.dy, s.dz));
    const near = this.sign.touch(at, PICK.buttonNear);
    if (near) return near;
    const out = Math.hypot(Math.max(0, Math.abs(at.x) - HALF_W - BOARD.rim), Math.max(0, Math.abs(at.z) - HALF_D - BOARD.rim), Math.max(0, Math.abs(at.y - 0.01) - 0.015));
    const inside = Math.abs(at.x) < HALF_W && Math.abs(at.z) < HALF_D;
    if (!inside && out < PICK.rimNear) return 'rim';
    return s.aims ? this.sign.ray(o, d, PICK.buttonRay) : '';
  }
  private point(p: Pincher): void {
    const i = p.hand;
    const s = p.sample;
    if (p.tracked) this.table.drag(i, s.mx, s.my, s.mz);
    const busy = p.pinching || this.table.holding(i);
    const hit = busy ? '' : this.find(p);
    if (hit && hit !== this.hover[i]) p.pulse(BUZZ.hover);
    this.hover[i] = hit;
    let to: THREE.Vector3 | null = null;
    if (hit && hit !== 'rim' && s.aims) {
      to = this.table.toRoom(this.sign.centre(hit, this.to[i as 0 | 1]));
      const k = Math.max(0.05, (to.x - s.ox) * s.dx + (to.y - s.oy) * s.dy + (to.z - s.oz) * s.dz);
      to.set(s.ox + s.dx * k, s.oy + s.dy * k, s.oz + s.dz * k);
    }
    this.hands.mark(p, to, hit !== '', hit !== '');
  }

  start(p: Pincher): void {
    if (!this.placed || this.paused) return;
    const hit = this.table.held ? 'rim' : this.find(p) || this.hover[p.hand]!;
    if (hit === 'rim') this.lift(p);
    else if (hit) {
      p.pulse(BUZZ.button);
      this.press(hit);
    }
  }
  private press(id: SignId): void {
    const { stage } = this;
    if (id === 'again') stage.play();
    else if (id === 'way') stage.play(stage.show.way === 'row' ? 'col' : 'row');
    else if (id === 'slow') stage.slow = !stage.slow;
    else if (id === 'sound') stage.hush();
    else void this.session?.end().catch(() => {});
    stage.onState();
  }
  end(p: Pincher): void {
    this.table.letGo(p.hand);
  }
  squeeze(p: Pincher, on: boolean): void {
    if (!on) this.table.letGo(p.hand);
    else if (this.placed && p.tracked && (this.table.held || this.find(p) === 'rim')) this.lift(p);
  }
  drop(p: Pincher): void {
    this.table.letGo(p.hand);
    this.hover[p.hand] = '';
  }
  private lift(p: Pincher): void {
    this.table.grab(p.hand, p.sample.mx, p.sample.my, p.sample.mz);
    p.pulse(BUZZ.grab);
  }
  /** 용이 솟는 순간 컨트롤러가 울린다 */
  buzz(): void {
    if (this.on) for (const p of this.input.pinchers) p.pulse(BUZZ.burst);
  }
}
