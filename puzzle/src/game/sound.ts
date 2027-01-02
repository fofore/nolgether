// 게임의 소리: 바꾸기, 맞기, 연쇄, 네 신비한 동물. 모두 그 자리에서 짓는다. 연쇄가 이어질수록 음이 한 계단씩 오른다.
import { Synth, note } from '../dragon/synth.ts';

/** 같은 소리가 한꺼번에 겹치지 않게 두는 틈 (초) */
const GAP: Record<string, number> = { chime: 0.035, land: 0.05, foxTouch: 0.03, turn: 0.05, match: 0.05, swap: 0.03, tigerLand: 0.06, tigerUp: 0.12, tigerRoar: 0.16, tigerJump: 0.05, dragonUp: 0.1, dragonBurst: 0.1, dragonSweep: 0.12, dragonRoar: 0.18, phoenixUp: 0.1, phoenixBurst: 0.1, leafIn: 0.09, leafLand: 0.05, leafOff: 0.05, stuck: 0.15, tug: 0.25, boxShake: 0.15, boxLoose: 0.05, boxOpen: 0.045, lockOff: 0.05, rock: 0.15, snow: 0.05, hatch: 0.06, goal: 0.04, full: 0.1, choose: 0.05, gift: 0.3 };
/** 한꺼번에 울리는 음과 바람은 여기까지. 넘으면 작은 소리부터 쉰다 */
const MOST = 64; // 임시값
const SMALL = new Set(['land', 'chime', 'foxTouch', 'turn', 'pick', 'leafLand', 'leafOff', 'tug', 'goal']);

type Name = 'pick' | 'swap' | 'back' | 'match' | 'merge' | 'born' | 'chime' | 'turn' | 'land' | 'shuffle' | 'dragonUp' | 'dragonBurst' | 'dragonSweep' | 'dragonRoar' | 'tigerUp' | 'tigerJump' | 'tigerLand' | 'tigerRoar' | 'phoenixUp' | 'phoenixBurst' | 'foxUp' | 'foxLights' | 'foxTouch' | 'foxAway' | 'foxWave' | 'leafIn' | 'leafLand' | 'leafOff' | 'stuck' | 'tug' | 'count' | 'go' | 'win' | 'lose' | 'boxShake' | 'boxLoose' | 'boxOpen' | 'lockOff' | 'rock' | 'snow' | 'hatch' | 'goal' | 'full' | 'few' | 'clear' | 'almost' | 'choose' | 'gift';

export class Sounds extends Synth {
  private readonly last = new Map<string, number>();

  play(name: string, x: number, n = 0): void {
    const c = this.ready(name);
    if (!c) return;
    const t = c.currentTime;
    if (t - (this.last.get(name) ?? -9) < (GAP[name] ?? 0) || this.live > MOST * (SMALL.has(name) ? 0.6 : 1)) return;
    this.last.set(name, t);
    this[name as Name]?.(c, x, n);
  }

  // ── 손놀림
  protected pick(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 640, 800, 0.08, 0.2, { x });
    this.tone(c, 'triangle', 1280, 1600, 0.05, 0.05, { x });
  }
  protected swap(c: AudioContext, x: number): void {
    this.air(c, 'bandpass', 1.1, [800, 2200], 0.13, 0.3, { rise: 0.04, x });
    this.tone(c, 'sine', 330, 560, 0.12, 0.24, { x });
  }
  /** 안 맞음: 도리도리, 낮게 두 번 */
  protected back(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 300, 250, 0.1, 0.2, { x, wait: 0.05 });
    this.tone(c, 'sine', 250, 200, 0.14, 0.2, { x, wait: 0.17 });
  }
  protected land(c: AudioContext, x: number, k: number): void {
    const f = 230 + Math.random() * 80;
    this.tone(c, 'sine', f, f * 0.5, 0.09, 0.07 + 0.12 * k, { x });
  }
  /** 맞음: 보글 하고 부푼 뒤 맑은 종이 겹친다 */
  protected match(c: AudioContext, x: number, ch: number): void {
    const i = Math.min(ch - 1, 12);
    const v = 0.2 + Math.min(0.08, ch * 0.012);
    this.tone(c, 'sine', 280 + i * 22, 640 + i * 40, 0.09, 0.2, { x });
    for (const [d, wait, k] of [[0, 0.05, 1], [2, 0.09, 0.75], [4, 0.13, ch > 1 ? 0.6 : 0.35]] as const) {
      const f = note(i + d, 392);
      this.tone(c, 'triangle', f, f, 0.34, v * k, { wait, x, far: 0.35 });
      this.tone(c, 'sine', f * 2, f * 2, 0.45, v * k * 0.4, { wait, x, far: 0.6 });
    }
  }
  /** 넷이 모이면: 한곳으로 빨려 드는 소리 */
  protected merge(c: AudioContext, x: number, ch: number): void {
    this.match(c, x, ch);
    this.air(c, 'bandpass', 1.4, [700, 3600], 0.26, 0.26, { rise: 0.22, x, far: 0.3 });
  }
  /** 신비한 동물이 태어난다 */
  protected born(c: AudioContext, x: number): void {
    [0, 2, 4, 7].forEach((d, i) => this.tone(c, 'triangle', note(d + 3), note(d + 3), 0.5, 0.15, { wait: i * 0.045, x, far: 0.7 }));
    this.tone(c, 'sine', 140, 70, 0.2, 0.3, { x });
    this.air(c, 'highpass', 0.8, [3500, 8500], 0.4, 0.08, { rise: 0.08, x, far: 0.6 });
  }
  /** 동물 하나가 빛이 된다 */
  protected chime(c: AudioContext, x: number, n: number): void {
    const f = note(n % 11);
    this.tone(c, 'triangle', f, f, 0.5, 0.18, { x, far: 0.5 });
    this.tone(c, 'sine', f * 2, f * 2, 0.7, 0.09, { x, far: 0.7 });
  }
  protected turn(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 520, 1560, 0.16, 0.13, { x, far: 0.4 });
    this.tone(c, 'triangle', 1568, 1568, 0.3, 0.06, { x, wait: 0.08, far: 0.7 });
  }
  protected shuffle(c: AudioContext): void {
    for (let i = 0; i < 6; i++) this.air(c, 'bandpass', 1.3, [900 + i * 220, 2400], 0.09, 0.14, { wait: i * 0.06, x: (i % 3) * 0.08 - 0.08 });
    [0, 2, 4, 5].forEach((d, i) => this.tone(c, 'sine', note(d, 392), note(d, 392), 0.3, 0.09, { wait: 0.05 + i * 0.07, far: 0.5 }));
  }

  // ── 겨루기: 낙엽이 바람에 실려 오고, 내려앉고, 털려 나간다
  protected leafIn(c: AudioContext, x: number): void {
    this.air(c, 'bandpass', 0.9, [500, 1500, 700], 0.75, 0.2, { rise: 0.35, x, far: 0.3 });
  }
  protected leafLand(c: AudioContext, x: number): void {
    this.air(c, 'bandpass', 1.6, [1900, 700], 0.12, 0.2, { x });
    this.tone(c, 'sine', 240, 150, 0.12, 0.12, { x });
  }
  protected leafOff(c: AudioContext, x: number): void {
    this.air(c, 'bandpass', 1.2, [1200, 3400], 0.24, 0.17, { rise: 0.06, x, far: 0.3 });
    this.tone(c, 'sine', 620, 930, 0.12, 0.08, { x, wait: 0.03 });
  }
  /** 낙엽을 덮어 못 옮긴다: 부스럭 */
  protected stuck(c: AudioContext, x: number): void {
    for (const wait of [0, 0.08]) this.air(c, 'bandpass', 2, [1500, 900], 0.07, 0.26, { x, wait });
    this.tone(c, 'sine', 230, 190, 0.12, 0.16, { x });
  }
  /** 밧줄이 팽팽해진다 */
  protected tug(c: AudioContext, x: number, k: number): void {
    this.tone(c, 'triangle', 120, 170 + 60 * k, 0.16, 0.1 + 0.08 * k, { x, rise: 0.05 });
    this.air(c, 'bandpass', 3, [380, 620], 0.14, 0.12 + 0.1 * k, { x, rise: 0.04 });
  }
  protected count(c: AudioContext): void {
    this.tone(c, 'triangle', 523, 523, 0.2, 0.26);
    this.tone(c, 'sine', 1046, 1046, 0.16, 0.1);
  }
  protected go(c: AudioContext): void {
    for (const f of [784, 1046, 1568]) this.tone(c, 'triangle', f, f, 0.5, 0.15, { far: 0.4 });
  }
  protected win(c: AudioContext): void {
    [0, 2, 4, 7, 9, 12].forEach((d, i) => this.tone(c, 'triangle', note(d), note(d), 0.6, 0.17, { wait: i * 0.085, x: (i % 3) * 0.1 - 0.1, far: 0.7 }));
    for (const d of [0, 4, 7]) this.tone(c, 'sine', note(d + 5), note(d + 5), 1.2, 0.08, { wait: 0.56, far: 0.9 });
  }
  /** 졌어도 다정하게: 내려왔다가 다시 오른다 */
  protected lose(c: AudioContext): void {
    [5, 4, 2, 4, 5].forEach((d, i) => this.tone(c, 'triangle', note(d, 392), note(d, 392), 0.5, 0.15, { wait: i * 0.13, far: 0.6 }));
  }

  // ── 단계 깨기: 나무 상자
  /** 나무를 톡톡 두드리는 소리 하나 */
  private wood(c: AudioContext, x: number, f: number, v: number, wait = 0): void {
    this.tone(c, 'triangle', f, f * 0.72, 0.075, v, { x, wait });
    this.tone(c, 'sine', f * 2.4, f * 1.9, 0.04, v * 0.45, { x, wait });
    this.air(c, 'bandpass', 2.4, [f * 3.2, f * 2], 0.035, v * 0.5, { x, wait });
  }
  /** 손으로 밀어 봐도 꿈쩍 않는다: 덜컹 */
  protected boxShake(c: AudioContext, x: number): void {
    this.wood(c, x, 250, 0.17);
    this.wood(c, x, 205, 0.13, 0.09);
  }
  /** 옆에서 맞아 덜컹하고, 리본이 스르르 풀린다 */
  protected boxLoose(c: AudioContext, x: number): void {
    this.wood(c, x, 270, 0.32);
    this.wood(c, x, 220, 0.24, 0.07);
    this.air(c, 'bandpass', 1.6, [1400, 4200], 0.28, 0.13, { x, rise: 0.12, wait: 0.03, far: 0.3 });
    [2, 5].forEach((d, i) => this.tone(c, 'sine', note(d, 784), note(d, 784), 0.35, 0.07, { x, wait: 0.08 + i * 0.07, far: 0.6 }));
  }
  /** 뚜껑이 톡 열리고 빛이 나온다 */
  protected boxOpen(c: AudioContext, x: number): void {
    this.wood(c, x, 300, 0.34);
    this.tone(c, 'sine', 240, 720, 0.1, 0.26, { x, wait: 0.03 });
    this.wood(c, x, 390, 0.18, 0.1);
    [0, 4, 7, 9].forEach((d, i) => this.tone(c, 'triangle', note(d, 659), note(d, 659), 0.5, 0.085, { x, wait: 0.05 + i * 0.04, far: 0.7 }));
    this.air(c, 'highpass', 0.8, [3000, 7600], 0.32, 0.06, { x, rise: 0.07, wait: 0.04, far: 0.6 });
  }
  /** 자물쇠가 철컥 풀리고 쇠띠가 나무 위로 떨어진다 */
  protected lockOff(c: AudioContext, x: number): void {
    this.air(c, 'bandpass', 5, [2600, 1900], 0.03, 0.34, { x });
    for (const [f, v, wait] of [[1870, 0.09, 0], [2790, 0.06, 0], [4130, 0.035, 0], [1540, 0.07, 0.075], [2310, 0.045, 0.075]] as const) this.tone(c, 'sine', f, f * 0.995, 0.11, v, { x, wait });
    this.air(c, 'bandpass', 4, [3300, 2200], 0.04, 0.24, { x, wait: 0.075 });
    this.wood(c, x, 230, 0.26, 0.1);
    this.air(c, 'bandpass', 6, [3900, 3000], 0.05, 0.1, { x, wait: 0.17 });
  }
  /** 바위를 밀어 봤다: 묵직하게 툭, 잔돌이 바스락 */
  protected rock(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 128, 84, 0.09, 0.34, { x });
    this.air(c, 'lowpass', 1, [900, 340], 0.07, 0.3, { x });
    for (const wait of [0.06, 0.1]) this.air(c, 'bandpass', 3, [1900, 1300], 0.025, 0.1, { x, wait });
  }
  /** 눈이 뽀드득 눌리고 스르르 흩날린다. 더 남았으면 낮고 짧게 */
  protected snow(c: AudioContext, x: number, left: number): void {
    const k = left ? 0.78 : 1;
    for (let i = 0; i < 4; i++) this.air(c, 'bandpass', 3.2, [(2100 + 260 * (i % 2)) * k, 1500 * k], 0.034, 0.2, { x, wait: i * 0.032 });
    if (!left) this.air(c, 'highpass', 0.7, [3200, 6800], 0.34, 0.075, { x, rise: 0.06, wait: 0.1, far: 0.35 });
  }
  /** 알이 달그락거리다가 톡 깨지고, 깃털이 파닥인다 */
  protected hatch(c: AudioContext, x: number): void {
    for (const wait of [0, 0.055, 0.11]) {
      this.tone(c, 'sine', 1250, 900, 0.03, 0.12, { x, wait });
      this.air(c, 'bandpass', 4, [2500, 1700], 0.02, 0.15, { x, wait });
    }
    for (const [wait, f] of [[0.16, 3400], [0.175, 2500], [0.2, 4200], [0.235, 3000]] as const) this.air(c, 'bandpass', 4.5, [f, f * 0.7], 0.024, 0.34, { x, wait });
    this.tone(c, 'sine', 720, 380, 0.05, 0.16, { x, wait: 0.16 });
    for (let i = 0; i < 4; i++) this.air(c, 'bandpass', 1.1, [620, 1300], 0.05, 0.17, { x, wait: 0.27 + i * 0.062, rise: 0.018, far: 0.2 });
  }
  /** 빛 하나가 목표의 그림에 닿았다 */
  protected goal(c: AudioContext): void {
    this.tone(c, 'sine', 1175, 1568, 0.1, 0.17, { far: 0.3 });
  }
  /** 목표 하나가 다 찼다 */
  protected full(c: AudioContext): void {
    [4, 7, 9].forEach((d, i) => this.tone(c, 'triangle', note(d, 659), note(d, 659), 0.5, 0.15, { wait: i * 0.07, far: 0.6 }));
    this.tone(c, 'sine', note(12, 659), note(12, 659), 0.8, 0.06, { wait: 0.2, far: 0.9 });
  }
  /** 아이템을 골랐다: 통, 하고 두 음이 오른다 */
  protected choose(c: AudioContext, x: number): void {
    this.tone(c, 'triangle', 784, 784, 0.16, 0.2, { x });
    this.tone(c, 'triangle', 1175, 1175, 0.3, 0.17, { x, wait: 0.07, far: 0.5 });
    this.tone(c, 'sine', 392, 520, 0.09, 0.16, { x });
  }
  /** 아이템 상자: 움찔, 뚜껑이 뽕 하고 날아가고, 반짝이는 음이 쏟아지고, 동물이 톡 내려선다 */
  protected gift(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 300, 190, 0.1, 0.22, { x });
    this.tone(c, 'sine', 260, 980, 0.13, 0.34, { x, wait: 0.12 });
    this.air(c, 'bandpass', 0.9, [900, 4200], 0.3, 0.2, { x, wait: 0.12, rise: 0.05, far: 0.4 });
    [0, 2, 4, 7, 9, 11].forEach((d, i) => this.tone(c, 'triangle', note(d, 784), note(d, 784), 0.6, 0.12, { wait: 0.18 + i * 0.05, x: x + (i % 3) * 0.08 - 0.08, far: 0.8 }));
    this.tone(c, 'sine', 180, 120, 0.12, 0.24, { x, wait: 0.54 });
    for (const d of [5, 9]) this.tone(c, 'triangle', note(d, 784), note(d, 784), 0.9, 0.08, { wait: 0.56, far: 0.9 });
  }
  /** 다섯 번 남았다: 다정하게 톡톡 */
  protected few(c: AudioContext): void {
    for (const [f, wait] of [[659, 0], [523, 0.16]] as const) {
      this.tone(c, 'triangle', f, f, 0.24, 0.2, { wait });
      this.tone(c, 'sine', f * 2, f * 2, 0.2, 0.06, { wait });
    }
  }
  /** 단계를 깼다 */
  protected clear(c: AudioContext): void {
    [0, 2, 4, 5, 7, 9].forEach((d, i) => this.tone(c, 'triangle', note(d), note(d), 0.5, 0.13, { wait: i * 0.06, x: (i % 3) * 0.1 - 0.1, far: 0.6 }));
    for (const [d, wait] of [[5, 0.42], [7, 0.42], [9, 0.42], [12, 0.62]] as const) this.tone(c, 'triangle', note(d), note(d), 0.9, 0.075, { wait, far: 0.7 });
    this.tone(c, 'sine', 131, 131, 0.7, 0.14, { wait: 0.42 });
    this.air(c, 'highpass', 0.8, [3500, 8500], 0.7, 0.045, { wait: 0.4, rise: 0.1, far: 0.7 });
  }
  /** 조금만 더: 갸웃하고 묻는 듯이 끝을 올린다 */
  protected almost(c: AudioContext): void {
    [4, 2, 3, 5].forEach((d, i) => this.tone(c, 'triangle', note(d, 392), note(d, 392), 0.45, 0.15, { wait: [0, 0.2, 0.42, 0.58][i]!, far: 0.6 }));
    this.tone(c, 'sine', 196, 196, 0.6, 0.12, { wait: 0.42, far: 0.5 });
  }

  // ── 용: 땅이 웅 하고 울리며 솟아, 바람을 끌고 줄을 훑고, 기쁘게 으르렁
  protected dragonUp(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 46, 92, 0.16, 0.5, { rise: 0.13, x });
    this.air(c, 'lowpass', 1.1, [150, 700], 0.15, 0.4, { rise: 0.12, x });
  }
  protected dragonBurst(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 150, 38, 0.5, 0.75, { x });
    this.air(c, 'lowpass', 0.5, [3800, 260], 0.42, 0.45, { x, far: 0.3 });
    for (let i = 0; i < 4; i++) this.tone(c, 'sine', note(i * 2, 784), note(i * 2, 784), 0.3, 0.04, { wait: 0.03 + i * 0.026, x, far: 0.8 });
  }
  protected dragonSweep(c: AudioContext, x: number): void {
    this.air(c, 'bandpass', 0.9, [480, 1700, 3200], 0.7, 0.32, { rise: 0.3, x, far: 0.3 });
    for (const [f, v] of [[196, 0.09], [294, 0.07], [392, 0.05]] as const) this.tone(c, 'triangle', f, f * 1.5, 0.95, v, { rise: 0.5, far: 0.7 });
  }
  protected dragonRoar(c: AudioContext, x: number): void {
    this.growl(c, x, 1, 0.7);
    [0, 2, 4, 5, 7].forEach((d, i) => this.tone(c, 'sine', note(d), note(d), 1, 0.055, { wait: 0.1 + i * 0.05, rise: 0.05, far: 0.9 }));
  }

  // ── 백호: 가볍게 차고 올라 쿵. 나무 울림과 잎이 스치는 소리
  protected tigerUp(c: AudioContext, x: number): void {
    this.growl(c, x, 1.7, 0.16, 0.24);
  }
  protected tigerJump(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 150, 380, 0.2, 0.3, { rise: 0.03, x });
    this.air(c, 'bandpass', 0.8, [420, 2100, 900], 0.42, 0.34, { rise: 0.12, x, far: 0.2 });
  }
  protected tigerLand(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 135, 34, 0.5, 0.9, { x });
    this.tone(c, 'triangle', 210, 92, 0.16, 0.36, { x });
    this.air(c, 'lowpass', 0.6, [3000, 220], 0.34, 0.5, { x, far: 0.25 });
    this.air(c, 'highpass', 0.7, [2600, 5600], 0.6, 0.1, { wait: 0.05, rise: 0.12, x, far: 0.4 });
    this.tone(c, 'sine', 1174, 1174, 0.7, 0.07, { x, far: 0.9 });
    this.tone(c, 'sine', 1760, 1760, 0.8, 0.045, { x, far: 0.9 });
  }
  protected tigerRoar(c: AudioContext, x: number): void {
    this.growl(c, x, 1.4, 0.62, 0.5);
  }

  // ── 불사조: 치솟는 노래, 활짝 펴는 순간의 큰 바람
  protected phoenixUp(c: AudioContext, x: number, big: number): void {
    const s = big ? 0.66 : 0.46;
    this.tone(c, 'sine', 440, 1320, s, 0.12, { rise: s * 0.7, x, far: 0.6 });
    this.tone(c, 'triangle', 660, 1980, s, 0.05, { rise: s * 0.7, x, far: 0.6 });
    if (big) this.tone(c, 'sine', 660, 1760, s, 0.1, { rise: s * 0.7, x: -x, far: 0.6 });
    this.air(c, 'bandpass', 0.9, [400, 2400], s, 0.2, { rise: s * 0.85, x });
  }
  protected phoenixBurst(c: AudioContext, x: number, big: number): void {
    const k = big ? 1.4 : 1;
    this.tone(c, 'sine', 120, 40, 0.6 * k, 0.6, { x });
    this.air(c, 'bandpass', 0.5, [700, 2600, 900], 0.8 * k, 0.55, { rise: 0.05, x, far: 0.4 });
    this.air(c, 'highpass', 0.6, [4200, 8200], 0.9 * k, 0.09, { rise: 0.16, x, far: 0.7 });
    [0, 2, 4, 5, 7, 9].forEach((d, i) => this.tone(c, 'triangle', note(d, big ? 392 : 523), note(d, big ? 392 : 523), 0.9, 0.09, { wait: i * 0.03, x, far: 0.8 }));
    // 새의 노래: 두 마디
    this.tone(c, 'sine', 1568, 2093, 0.16, 0.09, { wait: 0.1, rise: 0.03, x, far: 0.8 });
    this.tone(c, 'sine', 2093, 1568, 0.32, 0.09, { wait: 0.25, rise: 0.03, x, far: 0.8 });
  }

  // ── 구미호: 꼬리마다 한 음, 여우불마다 종소리
  protected foxUp(c: AudioContext, x: number, all: number): void {
    for (let i = 0; i < 9; i++) this.tone(c, 'triangle', note(i, 330), note(i, 330) * 1.01, 0.5, 0.075, { wait: 0.12 + i * 0.032, x: x + (i - 4) * 0.02, far: 0.7 });
    this.air(c, 'bandpass', 1.8, [600, 4200], 0.5, 0.1, { rise: 0.3, x, far: 0.5 });
    if (all) for (let i = 0; i < 9; i++) this.tone(c, 'sine', note(i + 4, 330), note(i + 4, 330), 0.5, 0.06, { wait: 0.3 + i * 0.032, x: -x, far: 0.8 });
  }
  protected foxLights(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 880, 1760, 0.3, 0.08, { rise: 0.1, x, far: 0.8 });
    this.air(c, 'highpass', 0.8, [2400, 7000], 0.4, 0.1, { rise: 0.12, x, far: 0.6 });
  }
  protected foxTouch(c: AudioContext, x: number, i: number): void {
    const f = note(Math.min(i, 14), 587);
    this.tone(c, 'sine', f, f, 0.45, 0.13, { x, far: 0.7 });
    this.tone(c, 'triangle', f * 2, f * 2, 0.25, 0.04, { x, far: 0.7 });
  }
  protected foxAway(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 130, 60, 0.4, 0.3, { x });
    [0, 2, 4, 7, 9].forEach((d, i) => this.tone(c, 'sine', note(d, 587), note(d, 587) * 1.5, 0.8, 0.07, { wait: i * 0.04, rise: 0.1, x, far: 0.9 }));
    this.air(c, 'bandpass', 0.8, [800, 3800], 0.7, 0.2, { rise: 0.35, x, far: 0.5 });
  }
  protected foxWave(c: AudioContext, x: number): void {
    this.tone(c, 'sine', 110, 32, 1, 0.85, { x });
    this.air(c, 'lowpass', 0.5, [6500, 240], 1, 0.5, { x, far: 0.4 });
    [0, 2, 4, 5, 7, 9, 11, 12].forEach((d, i) => this.tone(c, 'triangle', note(d, 392), note(d, 392), 1.1, 0.075, { wait: 0.04 + i * 0.045, far: 0.9 }));
  }
}
