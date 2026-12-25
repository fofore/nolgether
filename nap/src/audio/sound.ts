// 소리는 모두 그 자리에서 만들어 낸다 (파일 없음). 폭신한 것이 내려앉는 소리, 작은 하품, 흐뭇한 콧소리, 오르골.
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
      soft.threshold.value = -18;
      this.out = ctx.createGain();
      this.out.gain.value = 0.62;
      // 모난 소리가 없게 위를 눌러 둔다
      const warm = ctx.createBiquadFilter();
      warm.type = 'lowpass';
      warm.frequency.value = 4200;
      this.out.connect(warm).connect(soft).connect(ctx.destination);
      const n = ctx.createBuffer(1, ctx.sampleRate >> 1, ctx.sampleRate);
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

  /** 부드럽게 시작해 스르르 사라지는 음 */
  private tone(c: AudioContext, f: readonly number[], sec: number, vol: number, o: { wave?: OscillatorType; wait?: number; attack?: number } = {}): void {
    const { wave = 'sine', wait = 0, attack = 0.012 } = o;
    const t = c.currentTime + wait;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(f[0]!, t);
    f.slice(1).forEach((v, i, l) => osc.frequency.exponentialRampToValueAtTime(Math.max(20, v), t + (sec * (i + 1)) / l.length));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(attack, sec * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    osc.connect(g).connect(this.out);
    osc.start(t);
    osc.stop(t + sec + 0.02);
  }

  /** 솜이 눌리고 이불이 스치는 소리 */
  private rustle(c: AudioContext, f0: number, f1: number, sec: number, vol: number, wait = 0): void {
    const t = c.currentTime + wait;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + sec);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + sec * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.4);
    s.stop(t + sec + 0.05);
  }

  /** 오르골 한 음 */
  private bell(c: AudioContext, f: number, vol: number, wait = 0): void {
    this.tone(c, [f, f], 0.7, vol, { wait, attack: 0.006 });
    this.tone(c, [f * 3.01, f * 3.01], 0.22, vol * 0.16, { wait, attack: 0.004 });
  }

  /** 구름 위의 동물을 살며시 집어 든다 (혼합현실) */
  pick(): void {
    const c = this.ready('pick', 0.08);
    if (!c) return;
    this.rustle(c, 600, 1500, 0.14, 0.08);
    this.tone(c, [330, 440], 0.12, 0.05, { attack: 0.03 });
  }

  /** 바구니의 밧줄을 쥐고 놓는다 (혼합현실): 짚이 살짝 바스락 */
  hold(on: boolean): void {
    const c = this.ready('hold', 0.05);
    if (!c) return;
    this.rustle(c, on ? 1200 : 1900, on ? 2100 : 700, 0.12, 0.09);
    this.tone(c, on ? [196, 220] : [220, 185], 0.1, 0.05, { attack: 0.02 });
  }
  /** 크기나 각도가 처음 자리에 걸린다 */
  notch(): void {
    const c = this.ready('notch', 0.05);
    if (c) this.tone(c, [494, 523], 0.06, 0.06, { wave: 'triangle' });
  }

  /** 솜구름이 흩어진다 */
  drop(): void {
    const c = this.ready('drop', 0.04);
    if (!c) return;
    this.rustle(c, 1900, 500, 0.2, 0.16);
    this.tone(c, [420, 330], 0.14, 0.05, { attack: 0.03 });
  }

  /** 폭신하게 폭. k = 세기 0~1, 클수록 낮다 */
  settle(k: number, r: number): void {
    const c = this.ready('settle', 0.06);
    if (!c) return;
    const f = 150 / Math.sqrt(r);
    this.tone(c, [f, f * 0.62], 0.16 + 0.06 * r, 0.1 + 0.28 * k, { attack: 0.016 });
    this.rustle(c, 700, 180, 0.16, 0.05 + 0.12 * k);
  }

  /** 아주 작은 하품: 올라갔다 내려온다. 작은 동물일수록 높다 */
  yawn(r: number): void {
    const c = this.ready('yawn', 0.7);
    if (!c) return;
    const f = 560 / Math.sqrt(r) + Math.random() * 40;
    this.tone(c, [f * 0.8, f * 1.28, f * 1.1, f * 0.62], 0.62, 0.045, { wave: 'triangle', attack: 0.16, wait: 0.35 });
    this.rustle(c, 1400, 600, 0.5, 0.018, 0.4);
  }

  /** 흐뭇한 콧소리와 오르골. 연달아일수록 한 음씩 올라간다 */
  merge(kind: number, chain: number): void {
    const c = this.ready('merge', 0.03);
    if (!c) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
    const up = Math.min(6, chain - 1);
    const hum = 330 / (1 + kind * 0.13);
    this.tone(c, [hum * 0.94, hum * 1.12, hum], 0.42, 0.15, { wave: 'triangle', attack: 0.05 });
    this.tone(c, [hum * 1.5, hum * 1.52], 0.34, 0.05, { attack: 0.07, wait: 0.05 });
    this.rustle(c, 1500, 350, 0.18, 0.1);
    const f = 392 * 2 ** (scale[Math.min(scale.length - 1, (kind >> 1) + up)]! / 12);
    this.bell(c, f, 0.15, 0.03);
    this.bell(c, f * 1.5, 0.09, 0.11);
    for (let i = 0; i < Math.min(3, up); i++) this.bell(c, f * 2 * 2 ** (scale[i + 1]! / 12), 0.06, 0.2 + i * 0.085);
  }

  /** 고래 둘이 꿈나라로 떠간다 */
  whales(): void {
    const c = this.ready('whales', 0.3);
    if (!c) return;
    this.tone(c, [98, 147, 131, 196], 2.2, 0.2, { attack: 0.5 });
    this.tone(c, [147, 220, 196, 294], 2.4, 0.1, { wave: 'triangle', attack: 0.6, wait: 0.35 });
    this.rustle(c, 500, 1600, 1.6, 0.05);
    [392, 494, 587, 740, 784, 988, 1175].forEach((f, i) => this.bell(c, f, 0.11, 0.2 + i * 0.2));
  }

  /** 방석에 폭 */
  cushion(): void {
    const c = this.ready('cushion', 0.3);
    if (!c) return;
    this.tone(c, [120, 70], 0.3, 0.3, { attack: 0.02 });
    this.rustle(c, 900, 200, 0.32, 0.14);
  }

  /** 모두 깨어난다: 창가에 햇살이 드는 듯한 네 음과 하품 */
  end(): void {
    const c = this.ready('end', 0.5);
    if (!c) return;
    this.rustle(c, 700, 300, 0.5, 0.08);
    [294, 370, 440, 587].forEach((f, i) => this.bell(c, f, 0.13, 1.5 + i * 0.24));
    this.tone(c, [294, 300], 1.6, 0.05, { wave: 'triangle', attack: 0.5, wait: 1.5 });
    [520, 410, 300].forEach((f, i) => this.tone(c, [f * 0.8, f * 1.25, f * 0.7], 0.7, 0.04, { wave: 'triangle', attack: 0.2, wait: 2.5 + i * 0.22 }));
  }

  /** 겨루기: 3, 2, 1, 시작 */
  count(n: number): void {
    const c = this.ready('count', 0.1);
    if (!c) return;
    if (n) return this.bell(c, 523, 0.13);
    [784, 1047].forEach((f, i) => this.bell(c, f, 0.13, i * 0.1));
  }
  /** 마지막 10초: 시계가 자장자장 */
  tick(left: number): void {
    const c = this.ready('tick', 0.2);
    if (!c) return;
    if (left === 10) [659, 784].forEach((f, i) => this.bell(c, f, 0.1, i * 0.14));
    else this.tone(c, left % 2 ? [440, 415] : [554, 523], 0.09, 0.09, { wave: 'triangle', attack: 0.008 });
  }
  /** 시간이 다 됐다 */
  chime(): void {
    const c = this.ready('chime', 0.5);
    if (c) [784, 659, 523].forEach((f, i) => this.bell(c, f, 0.13, i * 0.2));
  }
  /** 1등: 오르골이 신나게 */
  win(): void {
    const c = this.ready('win', 0.5);
    if (c) [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.bell(c, f, 0.12, 0.15 + i * 0.14));
  }

  button(): void {
    const c = this.ready('button', 0.05);
    if (!c) return;
    this.bell(c, 587, 0.1);
    this.bell(c, 880, 0.07, 0.07);
  }
}
