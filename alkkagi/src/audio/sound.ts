// 소리는 모두 그 자리에서 만들어 낸다 (파일 없음).
type Wave = OscillatorType;

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private slideGain: GainNode | null = null;
  private slidePan: StereoPannerNode | null = null;
  private readonly last = new Map<string, number>();
  /** 시험할 때 어떤 소리가 났는지 보려고 (최근 것만) */
  readonly log: string[] = [];

  /** 단추를 누른 순간에 불러야 소리가 켜진다 */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const soft = ctx.createDynamicsCompressor();
      soft.threshold.value = -14;
      this.out = ctx.createGain();
      this.out.gain.value = 0.7;
      this.out.connect(soft).connect(ctx.destination);
      const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      this.ctx = ctx;
      // 미끄러지는 소리는 늘 켜 두고 크기만 바꾼다
      const src = ctx.createBufferSource();
      src.buffer = n;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1500;
      f.Q.value = 0.8;
      this.slideGain = ctx.createGain();
      this.slideGain.gain.value = 0;
      this.slidePan = ctx.createStereoPanner();
      src.connect(f).connect(this.slideGain).connect(this.slidePan).connect(this.out);
      src.start();
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  sleep(on: boolean): void {
    if (!this.ctx) return;
    this.slide(0, 0);
    void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  private ready(name: string, gap: number): AudioContext | null {
    this.log.push(name);
    if (this.log.length > 60) this.log.shift();
    const c = this.ctx;
    if (!c || c.state !== 'running') return null;
    if (c.currentTime - (this.last.get(name) ?? -9) < gap) return null;
    this.last.set(name, c.currentTime);
    return c;
  }

  private to(c: AudioContext, x: number): AudioNode {
    if (Math.abs(x) < 0.02) return this.out;
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-0.6, Math.min(0.6, x * 2));
    p.connect(this.out);
    return p;
  }

  private tone(c: AudioContext, f0: number, f1: number, sec: number, vol: number, wave: Wave = 'sine', wait = 0, to: AudioNode = this.out): void {
    const t = c.currentTime + wait;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + sec);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.004, sec * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + sec + 0.02);
  }

  private hiss(c: AudioContext, f0: number, f1: number, sec: number, vol: number, q: number, to: AudioNode = this.out): void {
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + sec);
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(f).connect(g).connect(to);
    s.start(t, Math.random() * 0.5, sec + 0.05);
  }

  /** 돌끼리 딱. k = 세기 0~1 */
  clack(k: number, x: number): void {
    const c = this.ready('clack', 0.012);
    if (!c) return;
    const to = this.to(c, x);
    const v = 0.12 + 0.75 * k ** 0.8;
    const f = 2500 + 500 * k + Math.random() * 260;
    this.hiss(c, 5200, 3000, 0.012 + 0.012 * k, v * 0.9, 0.8, to);
    this.tone(c, f, f * 0.985, 0.045 + 0.04 * k, v * 0.5, 'sine', 0, to);
    this.tone(c, f * 1.52, f * 1.5, 0.03 + 0.02 * k, v * 0.3, 'sine', 0, to);
    this.tone(c, f * 2.31, f * 2.28, 0.018, v * 0.16, 'sine', 0, to);
    // 두꺼운 나무판이 함께 울린다
    this.tone(c, 420, 300, 0.09, v * 0.28 * k, 'sine', 0.001, to);
  }

  /** 미끄러지는 소리. k = 빠르기 0~1 */
  slide(k: number, x: number): void {
    if (!this.ctx || !this.slideGain) return;
    this.slideGain.gain.setTargetAtTime(k * 0.075, this.ctx.currentTime, 0.02);
    this.slidePan!.pan.setTargetAtTime(Math.max(-0.6, Math.min(0.6, x * 2)), this.ctx.currentTime, 0.03);
  }

  /** 책상에 떨어짐 */
  thud(k: number, x: number): void {
    const c = this.ready('thud', 0.03);
    if (!c) return;
    const to = this.to(c, x);
    this.tone(c, 230, 105, 0.13, 0.2 + 0.45 * k, 'sine', 0, to);
    this.tone(c, 780, 610, 0.05, 0.07 + 0.16 * k, 'triangle', 0, to);
    this.hiss(c, 1800, 500, 0.05, 0.1 + 0.25 * k, 0.8, to);
  }

  shoot(k: number): void {
    const c = this.ready('shoot', 0.05);
    if (!c) return;
    this.hiss(c, 900, 2600, 0.09 + 0.05 * k, 0.12 + 0.22 * k, 1.1);
    this.tone(c, 460, 170, 0.09, 0.14 + 0.12 * k, 'triangle');
  }
  /** 바늘이 가운데일 때 놓음: 맑은 두 음 */
  exact(): void {
    const c = this.ready('exact', 0.05);
    if (!c) return;
    this.tone(c, 1319, 1319, 0.12, 0.13, 'triangle', 0.02);
    this.tone(c, 1976, 1976, 0.24, 0.12, 'sine', 0.08);
  }
  grab(): void {
    const c = this.ready('grab', 0.04);
    if (c) this.tone(c, 900, 1150, 0.035, 0.12, 'triangle');
  }
  /** 당길수록 높아지는 딸깍 */
  notch(k: number): void {
    const c = this.ready('notch', 0.03);
    if (c) this.tone(c, 380 + 520 * k, 400 + 540 * k, 0.03, 0.07, 'triangle');
  }
  cancel(): void {
    const c = this.ready('cancel', 0.05);
    if (c) this.tone(c, 420, 250, 0.12, 0.12);
  }
  button(): void {
    const c = this.ready('button', 0.05);
    if (!c) return;
    this.tone(c, 560, 560, 0.05, 0.16, 'triangle');
    this.tone(c, 840, 840, 0.08, 0.14, 'triangle', 0.05);
  }
  move(up: boolean): void {
    const c = this.ready('move', 0.05);
    if (c) this.tone(c, up ? 260 : 340, up ? 340 : 230, 0.1, 0.14, 'triangle');
  }
  myTurn(): void {
    const c = this.ready('turn', 0.2);
    if (!c) return;
    this.tone(c, 659, 659, 0.12, 0.1);
    this.tone(c, 880, 880, 0.2, 0.1, 'sine', 0.09);
  }
  win(): void {
    const c = this.ready('win', 0.5);
    if (!c) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this.tone(c, f, f, i === 4 ? 0.7 : 0.24, 0.2, 'triangle', i * 0.11);
      this.tone(c, f * 2, f * 2, 0.3, 0.05, 'sine', i * 0.11);
    });
  }
  lose(): void {
    const c = this.ready('lose', 0.5);
    if (!c) return;
    [440, 392, 330, 262].forEach((f, i) => this.tone(c, f, f * (i === 3 ? 0.94 : 1), i === 3 ? 0.7 : 0.26, 0.16, 'triangle', i * 0.19));
  }
  draw(): void {
    const c = this.ready('draw', 0.5);
    if (!c) return;
    [392, 392, 440].forEach((f, i) => this.tone(c, f, f, 0.26, 0.16, 'triangle', i * 0.17));
  }
}
