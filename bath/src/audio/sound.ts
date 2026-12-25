// 소리는 모두 그 자리에서 만들어 낸다 (파일 없음). 퐁, 퐁당, 뽀글.
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private readonly last = new Map<string, number>();
  /** 시험할 때 어떤 소리가 났는지 보려고 (최근 것만) */
  readonly log: string[] = [];

  /** 손을 댄 순간에 불러야 소리가 켜진다 */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const soft = ctx.createDynamicsCompressor();
      soft.threshold.value = -16;
      this.out = ctx.createGain();
      this.out.gain.value = 0.6;
      this.out.connect(soft).connect(ctx.destination);
      const n = ctx.createBuffer(1, ctx.sampleRate >> 2, ctx.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      this.ctx = ctx;
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  sleep(on: boolean): void {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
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

  private tone(c: AudioContext, f0: number, f1: number, sec: number, vol: number, wave: OscillatorType = 'sine', wait = 0): void {
    const t = c.currentTime + wait;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + sec * 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.008, sec * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + sec + 0.02);
  }

  private hiss(c: AudioContext, f0: number, f1: number, sec: number, vol: number, q: number, wait = 0): void {
    const t = c.currentTime + wait;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + sec);
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.2);
    s.stop(t + sec + 0.05);
  }

  /** 비눗방울이 톡 */
  drop(): void {
    const c = this.ready('drop', 0.04);
    if (!c) return;
    this.tone(c, 620, 1250, 0.05, 0.16);
    this.hiss(c, 4200, 6000, 0.025, 0.08, 0.8);
  }

  /** 물에 퐁당. 클수록 낮고 굵다 */
  plop(power: number, r: number): void {
    const c = this.ready('plop', 0.05);
    if (!c) return;
    const f = 420 / Math.sqrt(r);
    this.tone(c, f * 0.7, f * 1.7, 0.13, 0.16 + power * 0.2);
    this.hiss(c, 900, 2600, 0.12 + power * 0.12, 0.05 + power * 0.12, 0.7);
  }

  /** 말랑하게 툭. k = 세기 0~1 */
  bump(k: number, r: number): void {
    const c = this.ready('bump', 0.045);
    if (!c) return;
    const f = 250 / Math.sqrt(r);
    this.tone(c, f, f * 0.55, 0.08 + 0.04 * k, 0.05 + 0.2 * k);
  }

  /** 뽁! 클수록, 연달아일수록 높은 음에 방울이 더 붙는다 */
  merge(kind: number, chain: number): void {
    const c = this.ready('merge', 0.03);
    if (!c) return;
    const step = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
    const f = 294 * 2 ** (step[Math.min(step.length - 1, kind - 1 + Math.min(5, chain - 1))]! / 12);
    this.tone(c, f * 0.52, f, 0.13, 0.34);
    this.tone(c, f * 2, f * 2, 0.22, 0.07, 'sine', 0.045);
    this.hiss(c, 1500, 3800, 0.06, 0.1, 0.9);
    // 큰 동물은 아래에서 묵직하게 받친다
    if (kind >= 4) this.tone(c, 150 - kind * 7, 62, 0.16 + kind * 0.02, 0.1 + kind * 0.025);
    for (let i = 0; i < Math.min(4, chain - 1 + (kind >> 2)); i++) this.tone(c, f * (1.5 + i * 0.35), f * (2.4 + i * 0.4), 0.05, 0.06, 'sine', 0.1 + i * 0.055);
  }

  /** 고래 둘이 물을 뿜으며 떠난다 */
  whales(): void {
    const c = this.ready('whales', 0.3);
    if (!c) return;
    this.hiss(c, 500, 5200, 0.9, 0.3, 0.6);
    this.tone(c, 90, 46, 0.6, 0.4);
    [392, 494, 587, 784, 988, 1175].forEach((f, i) => {
      this.tone(c, f * 0.6, f, 0.3, 0.2, 'sine', 0.12 + i * 0.09);
      this.tone(c, f * 2, f * 2, 0.4, 0.05, 'sine', 0.16 + i * 0.09);
    });
  }

  /** 물이 넘친다 */
  end(): void {
    const c = this.ready('end', 0.5);
    if (!c) return;
    this.hiss(c, 2400, 420, 1.1, 0.26, 0.6);
    [440, 370, 311, 247, 196].forEach((f, i) => this.tone(c, f * 0.72, f, 0.14, 0.2, 'sine', 0.08 + i * 0.13));
  }

  button(): void {
    const c = this.ready('button', 0.05);
    if (!c) return;
    this.tone(c, 500, 700, 0.07, 0.16);
    this.tone(c, 750, 1050, 0.09, 0.12, 'sine', 0.06);
  }
}
