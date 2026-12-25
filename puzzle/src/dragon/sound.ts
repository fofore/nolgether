// 용 견본의 소리. 파일 없이 그 자리에서 만들고, 사람이 화면을 한 번 만진 뒤에만 난다.
import { BEAT, SOUL, clamp } from './numbers.ts';
import type { Cue } from './show.ts';

/** 다섯 음 계단: 겹쳐 울려도 어울린다 */
const STEPS = [0, 2, 4, 7, 9];
const note = (i: number, base = 523): number => base * 2 ** ((STEPS[i % 5]! + 12 * Math.floor(i / 5)) / 12);

interface Voice {
  wait?: number;
  rise?: number;
  x?: number;
  /** 울림으로 보내는 만큼 */
  far?: number;
}

export class Sound {
  on = true;
  /** 느리게 볼 때는 소리도 그만큼 늘어난다 */
  pace = 1;
  /** 시험: 최근에 난 소리 */
  readonly log: string[] = [];
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private hall!: GainNode;
  private noise!: AudioBuffer;
  /** 한 번 나타나는 동안의 소리들이 지나는 곳. 다시 시작하면 통째로 내린다 */
  private bus: GainNode | null = null;
  private asleep = false;

  /** 사람의 손짓으로 켜졌나 */
  get awake(): boolean {
    return this.ctx !== null;
  }
  /** 반드시 사람이 만진 순간에 부른다 */
  wake(): void {
    if (!this.ctx) {
      const c = new AudioContext();
      const soft = c.createDynamicsCompressor();
      soft.threshold.value = -14;
      soft.ratio.value = 5;
      soft.connect(c.destination);
      this.out = c.createGain();
      this.out.connect(soft);
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      // 울림: 스러지는 잡음으로 만든 넓은 방
      const room = c.createBuffer(2, Math.floor(c.sampleRate * 1.6), c.sampleRate);
      for (let k = 0; k < 2; k++) {
        const r = room.getChannelData(k);
        for (let i = 0; i < r.length; i++) r[i] = (Math.random() * 2 - 1) * (1 - i / r.length) ** 3.2;
      }
      const wet = c.createConvolver();
      wet.buffer = room;
      this.hall = c.createGain();
      this.hall.gain.value = 0.5;
      this.hall.connect(wet).connect(this.out);
      this.ctx = c;
      this.set(this.on);
    }
    if (!this.asleep && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }
  set(on: boolean): void {
    this.on = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.02);
  }
  /** 화면이 가려지거나 안경을 벗으면 멈춘다 */
  sleep(on: boolean): void {
    if (on === this.asleep) return;
    this.asleep = on;
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }
  /** 다시 시작: 남은 소리를 짧게 내린다 */
  cut(): void {
    const { ctx: c, bus } = this;
    this.bus = null;
    if (!c || !bus) return;
    bus.gain.setTargetAtTime(0, c.currentTime, 0.03);
    setTimeout(() => bus.disconnect(), 400);
  }

  play(cue: Cue, n: number, x: number): void {
    this.log.push(cue);
    if (this.log.length > 60) this.log.shift();
    const c = this.ctx;
    if (!c || !this.on || c.state !== 'running') return;
    if (!this.bus) {
      this.bus = c.createGain();
      this.bus.connect(this.out);
    }
    this[cue](c, x, n);
  }

  private send(c: AudioContext, from: AudioNode, x: number, far: number): void {
    const p = c.createStereoPanner();
    p.pan.value = clamp(x * 3.2, -0.7, 0.7);
    from.connect(p).connect(this.bus!);
    if (far > 0) {
      const g = c.createGain();
      g.gain.value = far;
      p.connect(g).connect(this.hall);
    }
  }
  private env(c: AudioContext, t: number, sec: number, vol: number, rise: number): GainNode {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(rise, sec * 0.9));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    return g;
  }
  private tone(c: AudioContext, wave: OscillatorType, f0: number, f1: number, sec: number, vol: number, v: Voice = {}): void {
    const { wait = 0, rise = 0.006, x = 0, far = 0 } = v;
    const t = c.currentTime + wait * this.pace;
    const s = sec * this.pace;
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + s);
    const g = this.env(c, t, s, vol, rise * this.pace);
    this.send(c, o.connect(g), x, far);
    o.start(t);
    o.stop(t + s + 0.03);
  }
  private air(c: AudioContext, kind: BiquadFilterType, q: number, sweep: readonly number[], sec: number, vol: number, v: Voice = {}): void {
    const { wait = 0, rise = 0.01, x = 0, far = 0 } = v;
    const t = c.currentTime + wait * this.pace;
    const s = sec * this.pace;
    const b = c.createBufferSource();
    b.buffer = this.noise;
    b.loop = true;
    const f = c.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    sweep.forEach((hz, i) => (i ? f.frequency.exponentialRampToValueAtTime(hz, t + (s * i) / (sweep.length - 1)) : f.frequency.setValueAtTime(hz, t)));
    const g = this.env(c, t, s, vol, rise * this.pace);
    b.connect(f);
    this.send(c, f.connect(g), x, far);
    b.start(t, Math.random());
    b.stop(t + s + 0.03);
  }

  /** 땅이 웅 하고 울리며 차오른다 */
  protected stir(c: AudioContext, x: number): void {
    const s = BEAT.burst;
    this.tone(c, 'sine', 42, 78, s + 0.06, 0.5, { rise: s * 0.92, x });
    this.tone(c, 'triangle', 63, 118, s + 0.04, 0.2, { rise: s * 0.92, x });
    this.air(c, 'lowpass', 1.2, [120, 520], s + 0.04, 0.5, { rise: s * 0.92, x });
    this.tone(c, 'sine', 392, 1046, s, 0.045, { rise: s * 0.95, x, far: 0.6 });
  }
  /** 판을 뚫고 솟는다: 묵직한 한 방 + 흩어지는 빛 */
  protected burst(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 150, 36, 0.6, 0.85, { x });
    this.tone(c, 'triangle', 92, 40, 0.45, 0.4, { x });
    this.air(c, 'lowpass', 0.5, [4200, 260], 0.5, 0.55, { x, far: 0.3 });
    for (let i = 0; i < 6; i++) this.tone(c, 'sine', note(i * 2, 784), note(i * 2, 784), 0.35, 0.04, { wait: 0.03 + i * 0.026, x, far: 0.8 });
  }
  /** 으르렁. 무섭지 않게 끝이 위로 열린다 */
  protected roar(c: AudioContext, x: number): void {
    const t = c.currentTime;
    const s = 0.62 * this.pace;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + s * 0.14);
    g.gain.setValueAtTime(1, t + s * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    const mouth = c.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.Q.value = 0.9;
    mouth.frequency.setValueAtTime(260, t);
    mouth.frequency.linearRampToValueAtTime(900, t + s * 0.35);
    mouth.frequency.linearRampToValueAtTime(380, t + s);
    mouth.connect(g);
    this.send(c, g, x, 0.55);
    // 목청이 떨리는 낮은 소리 셋
    const shake = c.createOscillator();
    shake.type = 'sawtooth';
    shake.frequency.value = 27 / this.pace;
    const deep = c.createGain();
    deep.gain.value = 16;
    shake.connect(deep);
    for (const [f, v] of [[74, 0.7], [111.5, 0.5], [149, 0.34]] as const) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.9, t);
      o.frequency.linearRampToValueAtTime(f * 1.5, t + s * 0.3);
      o.frequency.linearRampToValueAtTime(f, t + s);
      deep.connect(o.frequency);
      const k = c.createGain();
      k.gain.value = v;
      o.connect(k).connect(mouth);
      o.start(t);
      o.stop(t + s + 0.03);
    }
    shake.start(t);
    shake.stop(t + s + 0.03);
    this.air(c, 'bandpass', 1.1, [420, 1300, 500], 0.6, 0.5, { rise: 0.1, x, far: 0.4 });
  }
  /** 줄을 훑는 빛: 바람이 왼쪽에서 오른쪽으로 */
  protected sweep(c: AudioContext): void {
    const s = BEAT.shone - BEAT.shine + 0.3;
    this.air(c, 'bandpass', 0.9, [500, 1700, 3400], s, 0.36, { rise: s * 0.45, x: -0.1, far: 0.3 });
    this.air(c, 'highpass', 0.7, [5200, 8200], s + 0.15, 0.07, { rise: s * 0.6, wait: 0.05, x: 0.1, far: 0.6 });
    for (const [f, v] of [[196, 0.09], [294, 0.07], [392, 0.05]] as const) this.tone(c, 'triangle', f, f * 1.5, s + 0.35, v, { rise: s * 0.7, far: 0.7 });
  }
  /** 동물 하나가 빛이 된다: 종소리가 한 계단씩 오른다 */
  protected chime(c: AudioContext, x: number, n: number): void {
    const f = note(n);
    this.tone(c, 'triangle', f, f, 0.6, 0.3, { x, far: 0.5 });
    this.tone(c, 'sine', f * 2, f * 2, 0.8, 0.15, { x, far: 0.7 });
    this.tone(c, 'sine', f * 3.01, f * 3.01, 0.3, 0.045, { x, far: 0.7 });
    this.tone(c, 'sine', f * 1.0, f * 2, SOUL.shrink, 0.06, { x, wait: 0.03, rise: 0.08 });
  }
  /** 용이 빛이 되어 흩어진다: 맑은 화음과 떨어지는 빛가루 */
  protected fade(c: AudioContext, x: number): void {
    const s = BEAT.gone - BEAT.fade;
    [0, 2, 4, 5, 7].forEach((d, i) => this.tone(c, 'sine', note(d), note(d), 1.1, 0.075, { wait: i * 0.05, rise: 0.05, far: 0.9 }));
    for (let i = 0; i < 9; i++) this.tone(c, 'sine', note(14 - i, 784), note(14 - i, 784), 0.22, 0.028, { wait: 0.05 + (i / 9) * s * 1.2, x: x + (i % 3) * 0.1 - 0.1, far: 0.9 });
    this.air(c, 'highpass', 0.6, [3000, 8500], s + 0.3, 0.09, { rise: 0.15, x, far: 0.6 });
  }
  /** 새 동물이 통통 내려앉는다 */
  protected land(c: AudioContext, x: number): void {
    const f = 260 + Math.random() * 70;
    this.tone(c, 'sine', f, f * 0.55, 0.09, 0.13, { x });
  }
}
