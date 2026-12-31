// 소리: 진짜 물건이 내는 것처럼 하나하나 셈해서 만들어 둔다 (파일 없음). 고무 풍선, 매트, 그물, 장갑, 종이, 나무.
// 물건마다 저마다의 울림(몇 개의 떨림이 빠르게 잦아든다)과 닿는 순간의 까슬한 소리를 더한 것이다. 가락이나 삐 소리는 없다.
// 들리는 자리는 그 물건이 있는 방의 자리다.

export interface At {
  x: number;
  y: number;
  z: number;
}

/** 울림 하나: 높이(Hz), 크기, 잦아드는 시간(초) */
type Mode = readonly [hz: number, loud: number, fade: number];

const { PI, abs, exp, max, min, random, sin, tanh } = Math;

/** 한 소리를 그린다 */
class Clay {
  readonly d: Float32Array;
  private readonly rate: number;
  constructor(rate: number, sec: number) {
    this.rate = rate;
    this.d = new Float32Array(Math.ceil(rate * sec));
  }
  /** 두드린 물건의 울림. bend = 처음에 높았다가 내려오는 정도 (팽팽한 고무) */
  ring(modes: readonly Mode[], at = 0, bend = 0, soft = 0.0006): this {
    const { d, rate } = this;
    const from = Math.round(at * rate);
    for (const [hz, loud, fade] of modes) {
      let turn = random() * 0.4;
      const end = min(d.length, from + Math.round(fade * 7 * rate));
      for (let i = from; i < end; i++) {
        const t = (i - from) / rate;
        turn += (2 * PI * hz * (1 + bend * exp(-t / 0.014))) / rate;
        d[i]! += sin(turn) * loud * exp(-t / fade) * (1 - exp(-t / soft));
      }
    }
    return this;
  }
  /** 까슬한 소리: low~high 사이만. shape = 크기의 모양 (0~1의 시간) */
  brush(at: number, sec: number, loud: number, low: number, high: number, shape: (k: number) => number): this {
    const { d, rate } = this;
    const from = Math.round(at * rate);
    const n = min(d.length - from, Math.round(sec * rate));
    const [a, b] = [1 - exp((-2 * PI * high) / rate), 1 - exp((-2 * PI * low) / rate)];
    let [p, q, r] = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      p += (random() * 2 - 1 - p) * a;
      q += (p - q) * a;
      r += (q - r) * b;
      d[from + i]! += (q - r) * loud * shape(i / n);
    }
    return this;
  }
  /** 가까운 벽과 책상에서 되돌아온 소리 */
  room(loud: number): this {
    const { d, rate } = this;
    const dry = d.slice();
    for (const [sec, k] of [[0.0041, 0.5], [0.0087, 0.36], [0.0139, 0.27], [0.0213, 0.2], [0.0307, 0.13]] as const) {
      const n = Math.round(sec * rate);
      let low = 0;
      for (let i = n; i < d.length; i++) {
        low += (dry[i - n]! - low) * 0.35;
        d[i]! += low * k * loud;
      }
    }
    return this;
  }
  done(loud: number): AudioBuffer {
    let top = 1e-6;
    for (const v of this.d) top = max(top, abs(v));
    const { d } = this;
    const tail = Math.round(0.006 * this.rate);
    for (let i = 0; i < d.length; i++) d[i] = tanh((d[i]! / top) * 1.25) * 0.85 * loud * min(1, (d.length - i) / tail);
    const b = new AudioBuffer({ length: d.length, sampleRate: this.rate });
    b.copyToChannel(d as Float32Array<ArrayBuffer>, 0);
    return b;
  }
}

const drop = (p: number) => (k: number) => exp(-k * p);
/** 고무가 바람을 한 번 때린다: 빨리 붙고 천천히 풀린다 */
const flap = (k: number): number => sin(min(1, k * 2.6) * PI * 0.5) * (1 - k) ** 1.6;
const swell = (k: number): number => sin(min(1, k * 1.4) * PI * 0.5) * (1 - k) ** 1.4 * 1.6;

/** 이름마다 만드는 법. 같은 것을 두세 가지로 만들어 번갈아 낸다 */
const MAKE = {
  /** 고무 풍선을 톡: 속이 빈 통 */
  tong: (r: number, v: number) => new Clay(r, 0.3).ring([[196 + v * 9, 1, 0.05], [318 + v * 13, 0.42, 0.032], [441 + v * 8, 0.28, 0.02], [640, 0.18, 0.012], [925, 0.09, 0.008]], 0, 0.22).brush(0, 0.022, 2.4, 600, 3200, drop(6)).room(0.3), // prettier-ignore
  /** 세게 팡: 손바닥이 고무에 찰싹 붙는다 */
  pang: (r: number, v: number) => new Clay(r, 0.42).ring([[142 + v * 7, 1, 0.07], [231 + v * 9, 0.62, 0.045], [352, 0.34, 0.03], [523 + v * 15, 0.24, 0.018], [905, 0.14, 0.011]], 0, 0.38).brush(0, 0.05, 4.4, 800, 5200, drop(7)).brush(0.001, 0.09, 0.9, 200, 1300, drop(5)).room(0.55), // prettier-ignore
  /** 매트에 퉁, 작게 한 번 더 */
  tung: (r: number, v: number) => new Clay(r, 0.55).ring([[104 + v * 5, 1, 0.075], [168, 0.5, 0.05], [262, 0.16, 0.024]], 0, 0.14).brush(0, 0.04, 1.1, 150, 900, drop(5)).ring([[126, 0.24, 0.05], [204, 0.12, 0.03]], 0.27, 0.1).room(0.3), // prettier-ignore
  /** 그물이 사르륵 */
  net: (r: number) => {
    const c = new Clay(r, 0.34).brush(0, 0.3, 1.2, 1500, 5200, swell);
    for (let i = 0; i < 9; i++) c.brush(0.02 + i * 0.024 + random() * 0.012, 0.012, 1.4 * (1 - i / 11), 900, 3600, drop(6));
    return c.ring([[150, 0.1, 0.04]], 0.01);
  },
  /** 장갑이 바람을 가른다 */
  whoosh: (r: number) => new Clay(r, 0.24).brush(0, 0.24, 1, 350, 1500, swell),
  /**
   * 도는 풍선이 바람을 가르는 휘리릭: 얇은 고무와 매듭이 한 바퀴에 몇 번씩 바람을 때린다. 1초짜리를 이어서 되풀이한다.
   * 한 번 한 번이 조금씩 다르고, 끝을 넘어가는 것은 없어서 이은 자리가 들리지 않는다
   */
  whirl: (r: number) => {
    const c = new Clay(r, 1);
    const n = 19;
    for (let i = 0; i < n; i++) {
      const at = (i + 0.12 * random()) / n;
      const k = 0.7 + 0.5 * random();
      c.brush(at, 0.047, 1.5 * k, 420, 2300, flap).brush(at, 0.05, 1.7 * k, 130, 420, flap).brush(at + 0.012, 0.018, 0.5 * k, 2200, 6000, flap);
    }
    return c;
  },
  /** 풍선이 펑 */
  pop: (r: number) => new Clay(r, 0.6).brush(0, 0.007, 9, 900, 9000, drop(2)).brush(0.0015, 0.1, 4.5, 250, 4200, drop(8)).ring([[88, 1.1, 0.05], [143, 0.6, 0.035]], 0, 0.6).brush(0.02, 0.4, 0.5, 200, 1500, drop(6)).room(1), // prettier-ignore
  /** 색종이가 바스락바스락 내려앉는다 */
  paper: (r: number) => {
    const c = new Clay(r, 1.9);
    for (let i = 0; i < 95; i++) c.brush(random() ** 1.5 * 1.8, 0.006 + random() * 0.014, 0.25 + random() * 0.8, 1800, 6500, drop(5));
    return c;
  },
  /** 장갑 낀 손뼉 */
  clap: (r: number, v: number) => new Clay(r, 0.14).brush(0, 0.03, 2, 450, 2100, drop(6)).ring([[260 + v * 24, 0.35, 0.014], [410, 0.2, 0.009]]).room(0.35), // prettier-ignore
  /** 나무 단추 딱 */
  wood: (r: number) => new Clay(r, 0.09).ring([[780, 1, 0.011], [1660, 0.5, 0.006], [2710, 0.25, 0.004]]).brush(0, 0.004, 1.2, 1500, 6000, drop(3)),
  /** 나무 판을 잡고 놓을 때 */
  knock: (r: number) => new Clay(r, 0.16).ring([[236, 1, 0.024], [408, 0.6, 0.016], [905, 0.2, 0.007]]).brush(0, 0.012, 0.7, 300, 2000, drop(5)).room(0.25),
} satisfies Record<string, (rate: number, v: number) => Clay>;
type Name = keyof typeof MAKE;
const LOUD: Record<Name, number> = { tong: 0.62, pang: 1, tung: 0.72, net: 0.4, whoosh: 0.26, whirl: 0.5, pop: 1, paper: 0.34, clap: 0.42, wood: 0.4, knock: 0.42 }; // 임시값
const KINDS: Partial<Record<Name, number>> = { tong: 3, pang: 3, tung: 2, clap: 3 };
const RATE = 48000;

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private readonly all = new Map<Name, AudioBuffer[]>();
  private readonly last = new Map<Name, number>();
  private turn = 0;
  /** 도는 풍선의 소리: 켜 둔 채 크기만 바꾼다 */
  private air: { source: AudioBufferSourceNode; gain: GainNode; pan: PannerNode } | null = null;
  private airy = 0;
  /** 두 귀로 듣는 안경에서는 앞뒤까지 */
  deep = false;
  /** 시험할 때 어떤 소리가 났는지 보려고 (최근 것만) */
  readonly log: string[] = [];

  private readonly left = Object.keys(MAKE) as Name[];

  /** 아직 안 만든 소리 하나. 다 만들었으면 거짓 */
  private bake(): boolean {
    const name = this.left.shift();
    if (name) this.all.set(name, Array.from({ length: KINDS[name] ?? 1 }, (_, i) => MAKE[name](RATE, i).done(LOUD[name])));
    return this.left.length > 0;
  }
  /** 시작 화면이 떠 있는 동안 하나씩 만들어 둔다: 단추를 눌렀을 때 멈칫하지 않게 */
  prepare(): void {
    if (this.left.length) setTimeout(() => this.bake() && this.prepare(), 60);
  }

  /** 단추를 누른 순간에 불러야 소리가 켜진다 */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      const soft = ctx.createDynamicsCompressor();
      soft.threshold.value = -10;
      soft.ratio.value = 5;
      soft.attack.value = 0.002;
      soft.release.value = 0.12;
      this.out = ctx.createGain();
      this.out.gain.value = 0.9;
      this.out.connect(soft).connect(ctx.destination);
      this.ctx = ctx;
      while (this.bake());
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  sleep(on: boolean): void {
    if (on && this.air) {
      this.air.gain.gain.cancelScheduledValues(0);
      this.air.gain.gain.value = this.airy = 0;
    }
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  /** 듣는 사람의 자리와 보는 쪽 */
  listen(p: At, dx: number, dy: number, dz: number): void {
    const l = this.ctx?.listener;
    if (!l) return;
    // 갈수록 보는 쪽이 바로 위나 아래면 위쪽을 정할 수 없다
    const flat = max(0.001, Math.hypot(dx, dz));
    const [ux, uy, uz] = [(-dx / flat) * dy, flat, (-dz / flat) * dy];
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = dx;
      l.forwardY.value = dy;
      l.forwardZ.value = dz;
      l.upX.value = ux;
      l.upY.value = uy;
      l.upZ.value = uz;
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(dx, dy, dz, ux, uy, uz);
    }
  }

  private play(name: Name, at: At | null, loud = 1, rate = 1, wait = 0, gap = 0.02): void {
    this.log.push(name);
    if (this.log.length > 80) this.log.shift();
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (c.currentTime + wait - (this.last.get(name) ?? -9) < gap) return;
    this.last.set(name, c.currentTime + wait);
    const kinds = this.all.get(name)!;
    const s = c.createBufferSource();
    s.buffer = kinds[this.turn++ % kinds.length]!;
    s.playbackRate.value = rate * (0.97 + random() * 0.06);
    const g = c.createGain();
    g.gain.value = loud;
    s.connect(g);
    if (at) {
      const p = c.createPanner();
      p.panningModel = this.deep ? 'HRTF' : 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = 0.9;
      p.rolloffFactor = 0.6;
      p.positionX.value = at.x;
      p.positionY.value = at.y;
      p.positionZ.value = at.z;
      g.connect(p).connect(this.out);
    } else g.connect(this.out);
    s.start(c.currentTime + wait);
  }

  /** 도는 풍선을 따라다니는 휘리릭. 장면마다 부른다. k = 도는 정도 0~1, 0이면 조용 */
  whirl(at: At, k: number): void {
    if (k > 0 && !this.airy) {
      this.log.push('whirl');
      if (this.log.length > 80) this.log.shift();
    }
    if (!k && !this.airy) return;
    const was = this.airy;
    this.airy = k;
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (!this.air) {
      const [source, gain, pan] = [c.createBufferSource(), c.createGain(), c.createPanner()];
      source.buffer = this.all.get('whirl')![0]!;
      source.loop = true;
      gain.gain.value = 0;
      pan.distanceModel = 'inverse';
      pan.refDistance = 0.9;
      pan.rolloffFactor = 0.6;
      source.connect(gain).connect(pan).connect(this.out);
      source.start();
      this.air = { source, gain, pan };
    }
    const { source, gain, pan } = this.air;
    pan.panningModel = this.deep ? 'HRTF' : 'equalpower';
    pan.positionX.value = at.x;
    pan.positionY.value = at.y;
    pan.positionZ.value = at.z;
    if (abs(k - was) < 0.004 && k) return;
    gain.gain.setTargetAtTime(k * k * (3 - 2 * k), c.currentTime, k > was ? 0.03 : 0.07);
    source.playbackRate.setTargetAtTime(0.62 + 0.55 * k, c.currentTime, 0.05);
  }

  /** 풍선을 쳤다. k = 세기 0~1 */
  hit(at: At, k: number, smash: boolean): void {
    if (smash) {
      this.play('pang', at, 0.72 + 0.28 * k, 0.94 + 0.1 * k);
      this.play('whoosh', at, 1, 1, 0.01);
    } else this.play('tong', at, 0.55 + 0.55 * k, 1 + 0.12 * k);
  }
  /** 손에 살짝 얹혔다 */
  rest(at: At): void {
    this.play('tong', at, 0.22, 0.9);
  }
  land(at: At, k: number): void {
    this.play('tung', at, 0.6 + 0.4 * k, 0.96 + 0.08 * k);
  }
  net(at: At): void {
    this.play('net', at);
  }
  pop(at: At): void {
    this.play('pop', at);
  }
  paper(at: At): void {
    this.play('paper', at, 1, 1, 0.35);
  }
  /** 장갑이 손뼉을 친다. n번 */
  clap(at: At, n: number, loud: number): void {
    for (let i = 0; i < n; i++) this.play('clap', at, loud * (0.8 + random() * 0.3), 1, 0.12 + i * 0.17 + random() * 0.02, 0.05);
  }
  button(): void {
    this.play('wood', null);
  }
  /** 판을 잡고 놓음 */
  move(up: boolean): void {
    this.play('knock', null, 1, up ? 1.08 : 0.92);
  }
  notch(): void {
    this.play('wood', null, 0.5, 0.8);
  }
}
