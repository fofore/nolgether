// 위에 덮는 화면(단계 고르기, 도움말)을 닫는 길: 닫기 단추 말고도 뒤로 가기와 Esc.
export class Cover {
  on = false;
  private readonly shut: () => void;
  /** 쌓아 둔 기록을 되돌리는 중 */
  private back: { done: Promise<void>; ok: () => void } | null = null;

  /** shut = 닫힐 때 할 일 */
  constructor(shut: () => void) {
    this.shut = shut;
    addEventListener('popstate', () => {
      if (this.back) {
        this.back.ok();
        this.back = null;
        // 되돌리는 사이에 또 열렸다
        if (this.on) history.pushState({ cover: true }, '');
      } else if (this.on) {
        this.on = false;
        this.shut();
      }
    });
    addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !this.on) return;
        e.preventDefault();
        e.stopPropagation();
        void this.close();
      },
      true,
    );
  }
  open(): void {
    if (this.on) return;
    this.on = true;
    if (!this.back) history.pushState({ cover: true }, '');
  }
  /** 바로 닫힌다. 약속은 기록까지 되돌린 다음에: 다른 주소로 떠날 때는 기다린다 */
  close(): Promise<void> {
    if (this.on) {
      this.on = false;
      this.shut();
      if (!this.back) {
        let ok = (): void => {};
        const done = new Promise<void>((r) => (ok = r));
        this.back = { done, ok };
        history.back();
      }
    }
    return this.back?.done ?? Promise.resolve();
  }
}
