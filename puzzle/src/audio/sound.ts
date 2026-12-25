// 소리는 모두 그 자리에서 만들어 낸다 (파일 없음). 연쇄가 이어질수록 음이 한 계단씩 올라간다.
import type { Special } from '../sim/kinds.js';

type Wave = OscillatorType;
/** 다섯 음 계단: 겹쳐 울려도 어울린다 */
const STEPS = [0, 2, 4, 7, 9];
const note = (i: number, base = 392) => base * 2 ** ((STEPS[i % 5]! + 12 * Math.floor(i / 5)) / 12);

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private readonly last = new Map<string, number>();
  /** 시험할 때 어떤 소리가 났는지 보려고 (최근 것만) */
  readonly log: string[] = [];

  /** 화면을 처음 만진 순간에 불러야 소리가 켜진다 */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const soft = ctx.createDynamicsCompressor();
      soft.threshold.value = -16;
      soft.ratio.value = 6;
      this.out = ctx.createGain();
      this.out.gain.value = 1;
      this.out.connect(soft).connect(ctx.destination);
      const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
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
    if (this.log.length > 200) this.log.shift();
    const c = this.ctx;
    if (!c || c.state !== 'running') return null;
    if (c.currentTime - (this.last.get(name) ?? -9) < gap) return null;
    this.last.set(name, c.currentTime);
    return c;
  }

  private tone(c: AudioContext, f0: number, f1: number, sec: number, vol: number, wave: Wave = 'sine', wait = 0, rise = 0.005): void {
    const t = c.currentTime + wait;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + sec);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(rise, sec * 0.8));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + sec + 0.02);
  }

  private hiss(c: AudioContext, f0: number, f1: number, sec: number, vol: number, q: number, wait = 0, rise = 0.004, kind: BiquadFilterType = 'bandpass'): void {
    const t = c.currentTime + wait;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + sec);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(rise, sec * 0.8));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.4, sec + 0.05);
  }

  pick(): void {
    const c = this.ready('pick', 0.03);
    if (c) this.tone(c, 720, 860, 0.07, 0.2, 'triangle');
  }
  swap(): void {
    const c = this.ready('swap', 0.03);
    if (!c) return;
    this.hiss(c, 900, 2400, 0.11, 0.34, 1.2, 0, 0.03);
    this.tone(c, 340, 540, 0.1, 0.3, 'triangle');
  }
  /** 안 맞음: 낮게 두 번 */
  nope(): void {
    const c = this.ready('nope', 0.08);
    if (!c) return;
    this.tone(c, 240, 200, 0.09, 0.16, 'triangle');
    this.tone(c, 190, 150, 0.12, 0.16, 'triangle', 0.1);
  }
  /** 바닥에 닿음. k = 세기 0~1 */
  land(k: number, _x: number): void {
    const c = this.ready('land', 0.035);
    if (!c) return;
    this.tone(c, 190 + Math.random() * 40, 95, 0.08, 0.09 + 0.17 * k);
    this.hiss(c, 1400, 500, 0.03, 0.06 + 0.07 * k, 0.8);
  }
  /** 맞음. step = 몇 번째 연쇄 (1부터), n = 몇 마리 */
  match(step: number, n: number): void {
    const c = this.ready('match' + step, 0.03);
    if (!c) return;
    const i = Math.min(step - 1, 13);
    const v = 0.28 + Math.min(0.1, step * 0.014);
    // 보글 하고 터지는 소리 위에 맑은 음
    this.tone(c, 300 + i * 26, 760 + i * 50, 0.07, 0.16, 'sine');
    this.hiss(c, 2600, 1200, 0.05, 0.12, 0.9, 0.05);
    this.tone(c, note(i), note(i), 0.26, v, 'triangle', 0.045);
    this.tone(c, note(i + 2), note(i + 2), 0.3, v * 0.7, 'triangle', 0.085);
    this.tone(c, note(i) * 2, note(i) * 2, 0.4, v * 0.35, 'sine', 0.045);
    if (n > 3 || step > 2) this.tone(c, note(i + 4), note(i + 4), 0.34, v * 0.55, 'triangle', 0.125);
  }
  born(k: Special): void {
    const c = this.ready('born', 0.05);
    if (!c) return;
    const at = { tiger: 3, dragon: 4, phoenix: 5, fox: 7 }[k];
    [0, 2, 4, 5].forEach((d, i) => this.tone(c, note(at + d), note(at + d), 0.3, 0.12, 'triangle', i * 0.045));
    this.hiss(c, 3000, 8000, 0.3, 0.06, 1.5, 0, 0.1);
  }
  pair(): void {
    const c = this.ready('pair', 0.1);
    if (!c) return;
    this.tone(c, 110, 55, 0.4, 0.4);
    this.tone(c, 330, 990, 0.22, 0.14, 'sawtooth');
    this.hiss(c, 600, 5000, 0.24, 0.2, 0.8, 0, 0.12);
  }

  dragon(big: boolean): void {
    const c = this.ready('dragon', 0.05);
    if (!c) return;
    const k = big ? 1.4 : 1;
    // 으르렁 + 불길이 휩쓸고 지나감
    this.tone(c, 190, 62, 0.5 * k, 0.22, 'sawtooth', 0, 0.06);
    this.tone(c, 143, 48, 0.55 * k, 0.2, 'square', 0.02, 0.08);
    this.hiss(c, 400, 3200, 0.34 * k, 0.42, 0.7, 0.06, 0.16);
    this.hiss(c, 3000, 500, 0.4 * k, 0.24, 0.6, 0.34);
    this.tone(c, 90, 40, 0.35, 0.34 * k, 'sine', 0.14);
  }
  phoenixUp(sec: number): void {
    const c = this.ready('phoenixUp', 0.04);
    if (!c) return;
    this.tone(c, 520, 1560, sec, 0.12, 'triangle', 0, sec * 0.7);
    this.tone(c, 784, 2350, sec, 0.07, 'sine', 0, sec * 0.7);
    this.hiss(c, 500, 4200, sec, 0.16, 1, 0, sec * 0.9);
  }
  boom(big: boolean): void {
    const c = this.ready('boom', 0.04);
    if (!c) return;
    const k = big ? 1.5 : 1;
    this.tone(c, 150, 34, 0.55 * k, 0.75, 'sine');
    this.tone(c, 88, 28, 0.8 * k, 0.5, 'triangle', 0.02);
    this.hiss(c, 3800, 180, 0.6 * k, 0.6, 0.4, 0, 0.004, 'lowpass');
    this.hiss(c, 5200, 1600, 0.7 * k, 0.12, 0.8, 0.12, 0.1);
    // 새의 울음이 길게 남는다
    this.tone(c, 1760, 1175, 0.5, 0.07, 'triangle', 0.06, 0.06);
  }
  leap(): void {
    const c = this.ready('leap', 0.04);
    if (!c) return;
    this.tone(c, 170, 420, 0.2, 0.36, 'triangle', 0, 0.03);
    this.hiss(c, 500, 2400, 0.3, 0.42, 1, 0.03, 0.14);
  }
  claw(_x: number): void {
    const c = this.ready('claw', 0.04);
    if (!c) return;
    for (let i = 0; i < 3; i++) this.hiss(c, 6800 - i * 700, 1500, 0.095, 0.95, 1.3, i * 0.03);
    this.tone(c, 210, 60, 0.18, 0.45, 'sine', 0.01);
    this.tone(c, 150, 80, 0.24, 0.16, 'sawtooth', 0.02, 0.03);
  }
  foxUp(): void {
    const c = this.ready('foxUp', 0.05);
    if (!c) return;
    [0, 1, 2, 3, 4, 5, 6, 7, 8].forEach((i) => this.tone(c, note(i, 330), note(i, 330) * 1.01, 0.36, 0.1, 'triangle', i * 0.026));
    this.hiss(c, 700, 6000, 0.36, 0.09, 2, 0, 0.2);
  }
  morph(): void {
    const c = this.ready('morph', 0.05);
    if (!c) return;
    this.hiss(c, 5000, 900, 0.22, 0.22, 0.8);
    this.tone(c, 1320, 660, 0.18, 0.16, 'triangle');
    this.tone(c, 660, 1980, 0.22, 0.1, 'sine', 0.05);
  }
  /** 여우불이 i번째로 붙음 */
  orb(i: number): void {
    const c = this.ready('orb', 0.02);
    if (!c) return;
    const f = note(Math.min(i, 16), 523);
    this.tone(c, f, f, 0.24, 0.28, 'triangle');
    this.tone(c, f * 2, f * 2, 0.28, 0.11);
  }
  foxBurst(n: number): void {
    const c = this.ready('foxBurst', 0.05);
    if (!c) return;
    this.tone(c, 170, 42, 0.5, 0.5);
    this.hiss(c, 7000, 500, 0.5, 0.36, 0.6);
    for (let i = 0; i < Math.min(8, n); i++) this.tone(c, note(i + 4, 523), note(i + 4, 523), 0.4, 0.07, 'triangle', i * 0.028);
  }
  wipeUp(sec: number): void {
    const c = this.ready('wipeUp', 0.1);
    if (!c) return;
    this.tone(c, 110, 660, sec, 0.2, 'sawtooth', 0, sec * 0.9);
    this.tone(c, 165, 990, sec, 0.12, 'triangle', 0, sec * 0.9);
    this.hiss(c, 300, 7000, sec, 0.3, 0.8, 0, sec * 0.95);
  }
  wipe(): void {
    const c = this.ready('wipe', 0.1);
    if (!c) return;
    this.tone(c, 130, 26, 1.1, 0.8);
    this.hiss(c, 9000, 160, 1, 0.6, 0.4, 0, 0.004, 'lowpass');
    [0, 2, 4, 5, 7, 9, 10].forEach((d, i) => this.tone(c, note(d, 523), note(d, 523), 0.8, 0.09, 'triangle', 0.05 + i * 0.05));
  }
  shuffle(): void {
    const c = this.ready('shuffle', 0.2);
    if (!c) return;
    for (let i = 0; i < 6; i++) this.hiss(c, 1200 + i * 250, 2600, 0.07, 0.13, 1.4, i * 0.075);
    this.tone(c, 392, 784, 0.5, 0.08, 'triangle', 0.05, 0.3);
  }
}
