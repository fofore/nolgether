// 소리를 그 자리에서 짓는 도구. 파일이 없고, 사람이 화면을 한 번 만진 뒤에만 난다.
import { clamp } from './numbers.ts';

/** 다섯 음 계단: 겹쳐 울려도 어울린다 */
const STEPS = [0, 2, 4, 7, 9];
export const note = (i: number, base = 523): number => base * 2 ** ((STEPS[((i % 5) + 5) % 5]! + 12 * Math.floor(i / 5)) / 12);

export interface Voice {
  wait?: number;
  rise?: number;
  x?: number;
  /** 울림으로 보내는 만큼 */
  far?: number;
}

/** 소리를 짓는 도구: 켜고 끄기, 울림, 음 하나, 바람 하나, 으르렁 */
export class Synth {
  on = true;
  /** 느리게 볼 때는 소리도 그만큼 늘어난다 */
  pace = 1;
  /** 지금 울리는 음과 바람의 수 */
  protected live = 0;
  /** 시험: 최근에 난 소리 */
  readonly log: string[] = [];
  protected ctx: AudioContext | null = null;
  private out!: GainNode;
  private hall!: GainNode;
  private noise!: AudioBuffer;
  /** 한 번 나타나는 동안의 소리들이 지나는 곳. 다시 시작하면 통째로 내린다 */
  protected bus: GainNode | null = null;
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

  /** 이 소리를 낼 수 있나. 소리들이 지날 길도 놓는다 */
  protected ready(name: string): AudioContext | null {
    this.log.push(name);
    if (this.log.length > 60) this.log.shift();
    const c = this.ctx;
    if (!c || !this.on || c.state !== 'running') return null;
    if (!this.bus) {
      this.bus = c.createGain();
      this.bus.connect(this.out);
    }
    return c;
  }
  protected send(c: AudioContext, from: AudioNode, x: number, far: number): void {
    const p = c.createStereoPanner();
    p.pan.value = clamp(x * 3.2, -0.7, 0.7);
    from.connect(p).connect(this.bus!);
    if (far > 0) {
      const g = c.createGain();
      g.gain.value = far;
      p.connect(g).connect(this.hall);
    }
  }
  protected env(c: AudioContext, t: number, sec: number, vol: number, rise: number): GainNode {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(rise, sec * 0.9));
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    return g;
  }
  protected tone(c: AudioContext, wave: OscillatorType, f0: number, f1: number, sec: number, vol: number, v: Voice = {}): void {
    const { wait = 0, rise = 0.006, x = 0, far = 0 } = v;
    const t = c.currentTime + wait * this.pace;
    const s = sec * this.pace;
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + s);
    const g = this.env(c, t, s, vol, rise * this.pace);
    this.send(c, o.connect(g), x, far);
    this.run(o, t, s);
  }
  /** 울리고, 다 울리면 치운다 */
  private run(o: AudioScheduledSourceNode, t: number, s: number): void {
    this.live++;
    o.onended = () => void this.live--;
    if (o instanceof AudioBufferSourceNode) o.start(t, Math.random());
    else o.start(t);
    o.stop(t + s + 0.03);
  }
  protected air(c: AudioContext, kind: BiquadFilterType, q: number, sweep: readonly number[], sec: number, vol: number, v: Voice = {}): void {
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
    this.run(b, t, s);
  }

  /** 으르렁. 무섭지 않게 끝이 위로 열린다. high = 목소리의 높이 */
  protected growl(c: AudioContext, x: number, high = 1, vol = 1, sec = 0.62): void {
    const t = c.currentTime;
    const s = sec * this.pace;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + s * 0.14);
    g.gain.setValueAtTime(vol, t + s * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + s);
    const mouth = c.createBiquadFilter();
    mouth.type = 'bandpass';
    mouth.Q.value = 0.9;
    mouth.frequency.setValueAtTime(260 * high, t);
    mouth.frequency.linearRampToValueAtTime(900 * high, t + s * 0.35);
    mouth.frequency.linearRampToValueAtTime(380 * high, t + s);
    mouth.connect(g);
    this.send(c, g, x, 0.55);
    // 목청이 떨리는 낮은 소리 셋
    const shake = c.createOscillator();
    shake.type = 'sawtooth';
    shake.frequency.value = 27 / this.pace;
    const deep = c.createGain();
    deep.gain.value = 16;
    shake.connect(deep);
    for (const [f0, v] of [[74, 0.7], [111.5, 0.5], [149, 0.34]] as const) {
      const f = f0 * high;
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
    this.air(c, 'bandpass', 1.1, [420 * high, 1300 * high, 500 * high], sec, 0.5 * vol, { rise: 0.1, x, far: 0.4 });
  }
}
