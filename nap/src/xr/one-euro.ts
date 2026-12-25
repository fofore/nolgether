// (알까기에서 옮겨 옴) 손 떨림을 고르는 거르개 (one-euro). 천천히 움직이면 많이, 빨리 움직이면 거의 안 거른다.
const TAU = Math.PI * 2;
const alpha = (cutoff: number, dt: number): number => {
  const k = TAU * cutoff * dt;
  return k / (k + 1);
};

export interface SmoothRules {
  readonly minCutoff: number;
  readonly beta: number;
  readonly dCutoff: number;
}

export class OneEuro3 {
  x = 0;
  y = 0;
  z = 0;
  rules: SmoothRules;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private t = 0;
  private started = false;

  constructor(rules: SmoothRules) {
    this.rules = rules;
  }

  reset(): void {
    this.started = false;
  }

  push(t: number, x: number, y: number, z: number): void {
    const dt = t - this.t;
    if (!this.started || dt > 0.25 || dt < 0) {
      this.started = true;
      this.t = t;
      this.x = x;
      this.y = y;
      this.z = z;
      this.vx = this.vy = this.vz = 0;
      return;
    }
    if (dt < 1e-4) return;
    this.t = t;
    const ad = alpha(this.rules.dCutoff, dt);
    this.vx += ad * ((x - this.x) / dt - this.vx);
    this.vy += ad * ((y - this.y) / dt - this.vy);
    this.vz += ad * ((z - this.z) / dt - this.vz);
    const a = alpha(this.rules.minCutoff + this.rules.beta * Math.hypot(this.vx, this.vy, this.vz), dt);
    this.x += a * (x - this.x);
    this.y += a * (y - this.y);
    this.z += a * (z - this.z);
  }
}
