// PC와 전화 화면의 손가락과 마우스 → Strokes. 손가락 여러 개가 저마다 칠 수 있다.
import { Strokes, type StrokeSink } from './strokes.ts';

export class ScreenInput {
  readonly strokes: Strokes;
  private readonly el: HTMLElement;
  private readonly now: () => number;
  private on = false;
  /** 마지막에 누른 것이 마우스인지 */
  mouse = false;

  constructor(el: HTMLElement, sink: StrokeSink, now: () => number) {
    this.el = el;
    this.now = now;
    this.strokes = new Strokes(sink);
  }

  attach(): void {
    if (this.on) return;
    this.on = true;
    this.el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.cancel);
    window.addEventListener('blur', this.stop);
    this.el.addEventListener('contextmenu', this.quiet);
    // 밀기를 화면 넘기기로 여기면, 바로 뒤에 누른 단추를 "넘기던 것을 멈추는 손"으로 보고 삼켜 버린다
    this.el.addEventListener('touchstart', this.quiet, { passive: false });
    // 아이폰은 두 손가락 벌리기로 화면 전체를 키우려 한다
    document.addEventListener('gesturestart', this.quiet);
  }
  detach(): void {
    if (!this.on) return;
    this.on = false;
    this.stop();
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    window.removeEventListener('pointercancel', this.cancel);
    window.removeEventListener('blur', this.stop);
    this.el.removeEventListener('contextmenu', this.quiet);
    this.el.removeEventListener('touchstart', this.quiet);
    document.removeEventListener('gesturestart', this.quiet);
  }

  private readonly quiet = (e: Event): void => e.preventDefault();

  /** 기기가 적어 준 시각. 화면이 바쁘면 알림이 늦게 온다. 시계가 다른 브라우저면 쓰지 않는다 */
  private when(e: PointerEvent): number {
    const now = this.now();
    const at = e.timeStamp / 1000;
    return at > now - 0.1 && at <= now ? at : now;
  }

  private readonly down = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    this.mouse = e.pointerType === 'mouse';
    this.strokes.down(e.pointerId, this.when(e), e.clientX, e.clientY);
  };
  private readonly move = (e: PointerEvent): void => {
    // 마우스는 끄는 동안 다른 단추를 떼도 pointerup이 오지 않는다
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.strokes.cancel(e.pointerId);
    // 화면 한 장 사이에 모인 자리들도 다 받아야 짧게 튕긴 빠르기를 안다
    const all = e.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) this.strokes.move(e.pointerId, this.when(p), p.clientX, p.clientY);
  };
  private readonly up = (e: PointerEvent): void => this.strokes.up(e.pointerId, this.when(e), e.clientX, e.clientY);
  private readonly cancel = (e: PointerEvent): void => this.strokes.cancel(e.pointerId);

  /** 하던 것을 모두 멈춤 (창이 바뀌거나 화면이 가려짐) */
  readonly stop = (): void => this.strokes.clear();
}
