// PC와 전화 화면: 돌을 누르고 끌기 = 당기기, 빈 곳을 끌기 = 둘러보기, 휠이나 두 손가락 = 크게 작게.
import { Plane, Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { Pincher, type PinchSink } from './pincher.ts';

export interface ScreenSink extends PinchSink {
  /** 집을 것이 있으면 참. 없으면 둘러보기가 된다 */
  grabs(p: Pincher): boolean;
  look(dx: number, dy: number): void;
  zoom(k: number): void;
}

export class ScreenInput {
  readonly pincher = new Pincher(1, 'mouse');
  /** 손가락이면 넓게 골라 준다 */
  touch = false;
  private readonly plane = new Plane(new Vector3(0, 1, 0));
  private readonly el: HTMLElement;
  private readonly camera: PerspectiveCamera;
  private readonly sink: ScreenSink;
  private readonly now: () => number;
  private readonly caster = new Raycaster();
  private readonly at = new Vector2();
  private pointer = -1;
  private looking = -1;
  private x = 0;
  private y = 0;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private apart = 0;
  private on = false;

  constructor(el: HTMLElement, camera: PerspectiveCamera, sink: ScreenSink, now: () => number) {
    this.el = el;
    this.camera = camera;
    this.sink = sink;
    this.now = now;
  }

  /** 누른 자리를 잴 높이 */
  level(y: number): void {
    this.plane.constant = -y;
  }

  attach(): void {
    if (this.on) return;
    this.on = true;
    this.pincher.connected = true;
    this.el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.cancel);
    window.addEventListener('blur', this.stop);
    this.el.addEventListener('contextmenu', this.quiet);
    this.el.addEventListener('wheel', this.wheel, { passive: false });
    // 아이폰은 두 손가락 벌리기로 화면 전체를 키우려 한다
    document.addEventListener('gesturestart', this.quiet);
  }

  detach(): void {
    if (!this.on) return;
    this.on = false;
    this.stop();
    this.pincher.connected = this.pincher.sample.tracked = false;
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.cancel);
    window.removeEventListener('blur', this.stop);
    this.el.removeEventListener('contextmenu', this.quiet);
    this.el.removeEventListener('wheel', this.wheel);
    document.removeEventListener('gesturestart', this.quiet);
  }

  private readonly quiet = (e: Event): void => e.preventDefault();

  private readonly wheel = (e: WheelEvent): void => {
    e.preventDefault();
    const roll = Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 33 : e.deltaY));
    this.sink.zoom(Math.exp(-roll * 0.00115));
  };

  private spread(): number {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private readonly down = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // 둘째 손가락이 닿으면 하던 것을 멈추고 크게 작게
      if (this.touches.size > 1) {
        if (this.pointer >= 0) this.finish(false);
        this.looking = -1;
        this.pincher.sample.tracked = false;
        this.apart = this.spread();
        return;
      }
    }
    // 당기다가 오른쪽 단추를 누르면 취소
    if (e.button === 2 && this.pointer >= 0) this.finish(false);
    else if (this.pointer < 0 && this.looking < 0) {
      e.preventDefault();
      this.touch = e.pointerType !== 'mouse';
      this.aim(e);
      if (e.button === 0 && this.sink.grabs(this.pincher)) {
        this.pointer = e.pointerId;
        this.pincher.pinching = true;
        this.sink.start(this.pincher, this.now());
      } else this.looking = e.pointerId;
    }
  };

  private readonly move = (e: PointerEvent): void => {
    const touch = this.touches.get(e.pointerId);
    if (touch) {
      touch.x = e.clientX;
      touch.y = e.clientY;
      if (this.touches.size > 1) {
        const now = this.spread();
        if (this.apart > 0 && now > 0) this.sink.zoom(now / this.apart);
        this.apart = now;
        return;
      }
    }
    // 마우스는 끄는 동안 다른 단추를 떼도 pointerup이 오지 않는다
    if (e.pointerId === this.pointer && e.pointerType === 'mouse' && !(e.buttons & 1)) {
      this.finish(false);
      return;
    }
    if (e.pointerId === this.looking) this.sink.look(e.clientX - this.x, e.clientY - this.y);
    if ((this.pointer < 0 && !touch) || e.pointerId === this.pointer || e.pointerId === this.looking) this.aim(e);
  };

  private readonly up = (e: PointerEvent): void => {
    this.touches.delete(e.pointerId);
    this.apart = 0;
    if (e.pointerId === this.looking) this.looking = -1;
    if (e.pointerId === this.pointer) {
      this.aim(e);
      this.finish(true, e.timeStamp / 1000);
    }
    if (e.pointerType !== 'mouse') this.pincher.sample.tracked = false; // 손가락을 떼면 가리키는 곳도 없다
  };

  private readonly cancel = (e: PointerEvent): void => {
    this.touches.delete(e.pointerId);
    if (e.pointerId === this.looking) this.looking = -1;
    if (e.pointerId === this.pointer) this.finish(false);
    this.pincher.sample.tracked = false;
  };

  /** 하던 것을 모두 멈춤 (창이 바뀌거나 화면이 가려짐) */
  readonly stop = (): void => {
    this.touches.clear();
    this.looking = -1;
    if (this.pointer >= 0) this.finish(false);
  };

  /** at = 기기가 적어 준 뗀 시각: 화면이 바쁘면 알림이 늦게 온다. 시계가 다른 브라우저면 쓰지 않는다 */
  private finish(done: boolean, at = 0): void {
    const now = this.now();
    this.pointer = -1;
    this.pincher.pinching = false;
    this.sink.end(this.pincher, at > now - 0.1 && at < now ? at : now, done);
  }

  private aim(e: PointerEvent): void {
    this.x = e.clientX;
    this.y = e.clientY;
    this.pincher.sample.tracked = true;
    this.point();
  }

  private point(): void {
    const r = this.el.getBoundingClientRect();
    this.at.set(((this.x - r.left) / r.width) * 2 - 1, 1 - ((this.y - r.top) / r.height) * 2);
    this.camera.updateMatrixWorld();
    this.caster.setFromCamera(this.at, this.camera);
    const { origin: o, direction: d } = this.caster.ray;
    const s = this.pincher.sample;
    s.ox = o.x;
    s.oy = o.y;
    s.oz = o.z;
    s.dx = d.x;
    s.dy = d.y;
    s.dz = d.z;
    const k = d.y < -0.02 ? Math.min(4, -(o.y + this.plane.constant) / d.y) : 4;
    s.px = s.mx = o.x + d.x * k;
    s.py = s.my = o.y + d.y * k;
    s.pz = s.mz = o.z + d.z * k;
  }
}
