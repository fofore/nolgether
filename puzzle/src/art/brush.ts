// 그림 붓. 그림 하나는 200x200 자리에 그린다: 판의 한 칸은 그 가운데 160, 둘레 20은 귀나 날개가 삐져나오는 자리.
export type Pen = CanvasRenderingContext2D;
export type Draw = (c: Pen) => void;

export const TAU = Math.PI * 2;

export function oval(c: Pen, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.ellipse(x, y, rx, ry, turn, 0, TAU);
}

/** 점들을 부드럽게 이은 닫힌 모양 */
export function blob(c: Pen, pts: readonly (readonly [number, number])[], tight = 0.5): void {
  const n = pts.length;
  c.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pts[(i + n - 1) % n]!, pts[i]!, pts[(i + 1) % n]!, pts[(i + 2) % n]!];
    const k = tight / 3;
    c.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k, p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k, p2[0], p2[1]);
  }
  c.closePath();
}

/** 한 덩어리: 위가 밝고 아래가 어두운 바탕, 같은 색의 짙은 테두리, 위쪽의 옅은 윤기 */
export function lump(c: Pen, shape: (c: Pen) => void, light: string, dark: string, line: string, wide = 7): void {
  c.save();
  c.beginPath();
  shape(c);
  c.lineJoin = 'round';
  c.strokeStyle = line;
  c.lineWidth = wide * 2;
  c.stroke();
  const g = c.createRadialGradient(82, 62, 10, 100, 100, 112);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.fill();
  c.clip();
  // 가장자리 안쪽의 빛: 어두운 바탕에서 또렷하게
  c.strokeStyle = 'rgba(255,255,255,0.28)';
  c.lineWidth = 7;
  c.translate(0, 3);
  c.stroke();
  c.restore();
}

export function fill(c: Pen, color: string, shape: (c: Pen) => void): void {
  c.beginPath();
  shape(c);
  c.fillStyle = color;
  c.fill();
}

export function line(c: Pen, color: string, wide: number, shape: (c: Pen) => void): void {
  c.beginPath();
  shape(c);
  c.strokeStyle = color;
  c.lineWidth = wide;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}

/** 표정: 보통, 맞아서 신남, 깜짝 놀람 */
export type Face = '' | 'happy' | 'shock';

/** 눈 한 쌍 */
export function eyes(c: Pen, face: Face, x1: number, x2: number, y: number, r: number, ink: string, shine = '#fff'): void {
  for (const [x, side] of [[x1, -1], [x2, 1]] as const) {
    if (face === 'happy') {
      line(c, ink, r * 0.52, (p) => {
        p.moveTo(x - r * 0.95, y + r * 0.4);
        p.quadraticCurveTo(x, y - r * 1.15, x + r * 0.95, y + r * 0.4);
      });
    } else if (face === 'shock') {
      line(c, ink, r * 0.5, (p) => {
        p.moveTo(x + side * r * 0.8, y - r * 0.8);
        p.lineTo(x - side * r * 0.6, y);
        p.lineTo(x + side * r * 0.8, y + r * 0.8);
      });
    } else {
      fill(c, ink, (p) => oval(p, x, y, r, r * 1.12));
      fill(c, shine, (p) => oval(p, x - r * 0.28, y - r * 0.42, r * 0.38));
      fill(c, 'rgba(255,255,255,0.55)', (p) => oval(p, x + r * 0.34, y + r * 0.42, r * 0.19));
    }
  }
}

export function blush(c: Pen, x1: number, x2: number, y: number, color: string, r = 12): void {
  fill(c, color, (p) => {
    oval(p, x1, y, r, r * 0.66);
    p.closePath();
    p.moveTo(x2 + r, y);
    oval(p, x2, y, r, r * 0.66);
  });
}

export function smile(c: Pen, face: Face, x: number, y: number, w: number, ink: string, inside = '#7c1f35'): void {
  if (face === 'happy') {
    fill(c, inside, (p) => {
      p.moveTo(x - w, y - w * 0.2);
      p.quadraticCurveTo(x, y + w * 0.12, x + w, y - w * 0.2);
      p.quadraticCurveTo(x + w * 0.8, y + w * 1.25, x, y + w * 1.25);
      p.quadraticCurveTo(x - w * 0.8, y + w * 1.25, x - w, y - w * 0.2);
    });
    fill(c, '#ff8a9a', (p) => oval(p, x, y + w * 0.92, w * 0.42, w * 0.28));
  } else if (face === 'shock') {
    fill(c, inside, (p) => oval(p, x, y + w * 0.45, w * 0.45, w * 0.6));
  } else {
    line(c, ink, 5, (p) => {
      p.moveTo(x - w, y);
      p.quadraticCurveTo(x, y + w * 0.9, x + w, y);
    });
  }
}
