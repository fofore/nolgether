// 용 견본의 소리.
import { BEAT, SOUL } from './numbers.ts';
import type { Cue } from './show.ts';
import { Synth, note } from './synth.ts';

export class Sound extends Synth {
  play(cue: Cue, n: number, x: number): void {
    const c = this.ready(cue);
    if (c) this[cue](c, x, n);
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
  protected roar(c: AudioContext, x: number): void {
    this.growl(c, x);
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
