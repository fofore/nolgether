// 동물 열 마리의 임시 그림. 2단계에서 손그림으로 바꿀 자리: 이 파일(ART)만 갈아 끼우면 규칙과 움직임은 그대로다.
// 길이는 반지름이 1. 머리는 늘 반지름 1인 동그라미여야 한다: 그래야 닿아 보이는 곳이 진짜 닿은 곳이다.
import { ANIMALS } from '../numbers.js';

type C = CanvasRenderingContext2D;

/** 표정: 평소, 깜빡, 활짝, 질끈, 겁, 떨어지는 중 */
export const FACES = ['calm', 'blink', 'happy', 'ouch', 'scared', 'fall'] as const;
export type Face = (typeof FACES)[number];

/** 한 마리의 그림. 손그림이면 각 함수가 그림 파일을 한 번 그리면 된다 */
export interface Look {
  /** 터질 때와 물방울에 쓰는 색 */
  color: string;
  /** 귀, 지느러미처럼 동그라미 밖으로 나오는 것. 모든 동물의 머리보다 뒤에 그린다. 가로세로 ±SPAN 안 */
  back(c: C): void;
  /** 머리와 무늬 (표정이 바뀌어도 그대로인 것) */
  head(c: C): void;
  /** 눈·코·입. 쳐다보는 쪽으로 조금 움직인다. 눈동자는 빼고 */
  face(c: C, face: Face): void;
  /** 눈동자가 움직이는 자리 (뜬 눈일 때만 따로 그린다) */
  eyes: { x: number; y: number; r: number }[];
}
/** 귀까지 들어가는 그림 한 장의 반쪽 크기 */
export const SPAN = 1.95;
/** 눈을 떠서 눈동자가 보이는 표정과, 눈동자의 크기 */
export const PUPIL: Partial<Record<Face, number>> = { calm: 0.68, scared: 0.36, fall: 0.5 };

const DARK = '#2b2530';
const TAU = Math.PI * 2;

function dot(c: C, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, TAU);
}
function fill(c: C, color: string | CanvasGradient): void {
  c.fillStyle = color;
  c.fill();
}
function line(c: C, w: number, color: string): void {
  c.lineWidth = w;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = color;
  c.stroke();
}
function path(c: C, ...p: number[]): void {
  c.beginPath();
  c.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
}
/** 좌우 똑같이 두 번 */
function both(c: C, f: (side: number) => void): void {
  f(1);
  c.save();
  c.scale(-1, 1);
  f(-1);
  c.restore();
}

/** 통통한 머리: 위는 밝고 아래 가장자리는 어둡다 */
function ball(c: C, light: string, base: string, deep: string): void {
  const g = c.createRadialGradient(-0.3, -0.42, 0.1, 0, 0, 1);
  g.addColorStop(0, light);
  g.addColorStop(0.62, base);
  g.addColorStop(1, deep);
  dot(c, 0, 0, 1);
  fill(c, g);
}
/** 머리 안쪽에만 그리기 */
function inside(c: C, f: () => void): void {
  c.save();
  dot(c, 0, 0, 1);
  c.clip();
  f();
  c.restore();
}
/** 물기 어린 반짝임과 아래쪽 되비침 */
function shine(c: C): void {
  inside(c, () => {
    dot(c, 0, 0, 0.965);
    line(c, 0.07, 'rgba(255,255,255,0.13)');
  });
  c.save();
  c.rotate(-0.62);
  dot(c, 0, -0.8, 0.2, 0.07);
  fill(c, 'rgba(255,255,255,0.62)');
  dot(c, 0.33, -0.76, 0.055);
  fill(c, 'rgba(255,255,255,0.5)');
  c.restore();
}

interface Set {
  /** 눈: 가운데에서 옆으로, 높이, 크기 */
  ex: number;
  ey: number;
  er: number;
  /** 볼 */
  cx: number;
  cy: number;
  blush: string;
  /** 감은 눈과 눈썹의 색 (어두운 털 위에서는 밝게) */
  ink?: string;
  /** 코와 입. 표정마다 */
  mouth(c: C, face: Face): void;
}

/** 여러 동물이 함께 쓰는 눈·볼 */
function features(s: Set): Pick<Look, 'face' | 'eyes'> {
  const ink = s.ink ?? DARK;
  return {
    eyes: [-1, 1].map((k) => ({ x: s.ex * k, y: s.ey, r: s.er })),
    face(c, f) {
      if (f === 'scared') {
        // 이마가 새파래진다
        const g = c.createLinearGradient(0, -0.95, 0, 0.15);
        g.addColorStop(0, 'rgba(74,98,196,0.62)');
        g.addColorStop(1, 'rgba(74,98,196,0)');
        dot(c, 0, 0, 0.93);
        fill(c, g);
      }
      const warm = f === 'happy' ? 1.25 : 1;
      if (f !== 'scared') {
        for (const k of [-1, 1]) {
          dot(c, s.cx * k, s.cy, 0.17 * warm, 0.115 * warm);
          fill(c, s.blush);
        }
      }
      s.mouth(c, f);
      both(c, () => {
        const { ex: x, ey: y, er: r } = s;
        if (f === 'calm' || f === 'fall' || f === 'scared') {
          const big = f === 'calm' ? 1 : f === 'fall' ? 1.14 : 1.24;
          dot(c, x, y, r * big, r * big * 1.06);
          fill(c, '#fff');
          line(c, r * 0.17, ink === DARK ? 'rgba(43,37,48,0.55)' : 'rgba(16,18,30,0.5)');
          if (f === 'scared') {
            c.beginPath();
            c.moveTo(x - r * 0.95, y - r * 1.95);
            c.quadraticCurveTo(x, y - r * 1.95, x + r * 0.95, y - r * 1.3);
            line(c, r * 0.32, ink);
          }
        } else if (f === 'blink') {
          c.beginPath();
          c.arc(x, y - r * 0.25, r * 0.85, 0.2 * Math.PI, 0.8 * Math.PI);
          line(c, r * 0.36, ink);
        } else if (f === 'happy') {
          c.beginPath();
          c.arc(x, y + r * 0.5, r * 1.02, 1.14 * Math.PI, 1.86 * Math.PI);
          line(c, r * 0.46, ink);
        } else {
          path(c, x + r * 0.85, y - r * 0.85, x - r * 0.75, y, x + r * 0.85, y + r * 0.85);
          line(c, r * 0.44, ink);
        }
      });
      if (f === 'scared') {
        // 식은땀
        c.save();
        c.translate(0.74, -0.42);
        c.beginPath();
        c.moveTo(0, -0.24);
        c.bezierCurveTo(0.17, 0.02, 0.15, 0.19, 0, 0.19);
        c.bezierCurveTo(-0.15, 0.19, -0.17, 0.02, 0, -0.24);
        fill(c, '#bfeaff');
        line(c, 0.035, '#5aa6d6');
        c.restore();
      }
    },
  };
}

/** 벌린 입: 활짝은 넓게, 떨어질 때는 동그랗게 */
function open(c: C, y: number, w: number, h: number): void {
  c.beginPath();
  c.moveTo(-w, y);
  c.quadraticCurveTo(0, y - h * 0.12, w, y);
  c.bezierCurveTo(w * 0.95, y + h * 1.25, -w * 0.95, y + h * 1.25, -w, y);
  c.closePath();
  fill(c, '#7a2437');
  c.save();
  c.clip();
  dot(c, 0, y + h * 0.95, w * 0.62, h * 0.45);
  fill(c, '#ff8fa0');
  c.restore();
}
function round(c: C, y: number, r: number): void {
  dot(c, 0, y, r * 0.82, r);
  fill(c, '#7a2437');
}
/** 덜덜 떨리는 입 */
function wavy(c: C, y: number, w: number, ink: string): void {
  c.beginPath();
  c.moveTo(-w, y);
  for (let i = 0; i < 4; i++) {
    const x = -w + (w * 2 * (i + 1)) / 4;
    c.quadraticCurveTo(x - w / 4, y + (i % 2 ? 0.1 : -0.1), x, y);
  }
  line(c, 0.065, ink);
}
/** ω 입 */
function omega(c: C, y: number, w: number, ink: string): void {
  c.beginPath();
  c.moveTo(-w, y);
  c.quadraticCurveTo(-w * 0.5, y + w * 0.75, 0, y);
  c.quadraticCurveTo(w * 0.5, y + w * 0.75, w, y);
  line(c, 0.06, ink);
}
/** 코 있는 동물들의 입 */
function snout(c: C, f: Face, ny: number, nose: string, wide: number, extra?: (y: number) => void): void {
  const y = ny + 0.13;
  if (f === 'happy') {
    open(c, y, wide * 1.15, wide * 1.1);
    extra?.(y);
  } else if (f === 'fall') round(c, y + wide * 0.55, wide * 0.55);
  else if (f === 'scared') wavy(c, y + 0.12, wide, DARK);
  else if (f === 'ouch') {
    path(c, -wide * 0.7, y + 0.15, 0, y + 0.05, wide * 0.7, y + 0.15);
    line(c, 0.065, DARK);
  } else {
    extra?.(y + 0.06);
    omega(c, y, wide, DARK);
  }
  dot(c, 0, ny, 0.115, 0.08);
  fill(c, nose);
}
/** 부리. gape = 벌린 정도 */
function beak(c: C, y: number, w: number, gape: number, color: string, deep: string): void {
  if (gape) {
    dot(c, 0, y + gape * 0.5, w * 0.72, gape);
    fill(c, '#7a2437');
    c.beginPath();
    c.moveTo(-w * 0.72, y + gape * 0.5);
    c.quadraticCurveTo(0, y + gape * 2.6, w * 0.72, y + gape * 0.5);
    c.quadraticCurveTo(0, y + gape * 1.7, -w * 0.72, y + gape * 0.5);
    fill(c, deep);
  } else {
    c.beginPath();
    c.moveTo(-w * 0.62, y + 0.03);
    c.quadraticCurveTo(0, y + w * 1.05, w * 0.62, y + 0.03);
    fill(c, deep);
  }
  c.beginPath();
  c.moveTo(-w, y);
  c.quadraticCurveTo(-w * 0.35, y - w * 0.85, 0, y - w * 0.8);
  c.quadraticCurveTo(w * 0.35, y - w * 0.85, w, y);
  c.quadraticCurveTo(0, y + w * 0.62, -w, y);
  fill(c, color);
}
const beaked = (y: number, w: number, color: string, deep: string) => (c: C, f: Face) => {
  beak(c, y, f === 'ouch' ? w * 0.8 : w, f === 'happy' ? 0.17 : f === 'fall' ? 0.13 : f === 'scared' ? 0.09 : 0, color, deep);
};

const chick: Look = {
  color: '#ffd84d',
  back(c) {
    for (const [a, l] of [[-0.42, 0.34], [0.06, 0.5], [0.5, 0.3]] as const) {
      c.save();
      c.translate(0, -0.9);
      c.rotate(a);
      dot(c, 0, -l * 0.5, 0.12, l * 0.62);
      fill(c, '#ffc22e');
      c.restore();
    }
    both(c, () => {
      c.beginPath();
      c.moveTo(0.8, 0.0);
      c.quadraticCurveTo(1.5, 0.12, 1.22, 0.52);
      c.quadraticCurveTo(1.02, 0.66, 0.7, 0.6);
      fill(c, '#f5b41f');
    });
  },
  head(c) {
    ball(c, '#fff08a', '#ffdb50', '#f3ad24');
    shine(c);
  },
  ...features({ ex: 0.42, ey: -0.12, er: 0.25, cx: 0.68, cy: 0.28, blush: 'rgba(255,120,80,0.55)', mouth: beaked(0.24, 0.27, '#ff8a2b', '#d9601a') }),
};

const hamster: Look = {
  color: '#d99455',
  back(c) {
    both(c, () => {
      dot(c, 0.66, -0.86, 0.34);
      fill(c, '#b06c35');
      dot(c, 0.67, -0.84, 0.2);
      fill(c, '#f4b9a6');
    });
  },
  head(c) {
    ball(c, '#f0b878', '#dc9753', '#a9622c');
    inside(c, () => {
      // 볼주머니와 이마의 흰 줄
      c.beginPath();
      c.moveTo(-0.13, -1);
      c.quadraticCurveTo(-0.05, -0.3, -0.28, -0.02);
      c.bezierCurveTo(-1.05, -0.12, -1.25, 0.85, -0.5, 1.2);
      c.lineTo(0.5, 1.2);
      c.bezierCurveTo(1.25, 0.85, 1.05, -0.12, 0.28, -0.02);
      c.quadraticCurveTo(0.05, -0.3, 0.13, -1);
      fill(c, '#fff3e2');
    });
    shine(c);
  },
  ...features({
    ex: 0.43, ey: -0.14, er: 0.215, cx: 0.66, cy: 0.33, blush: 'rgba(255,130,120,0.6)',
    mouth: (c, f) => snout(c, f, 0.14, '#e8747c', 0.2, (y) => {
      c.beginPath();
      c.roundRect(-0.1, y, 0.2, 0.2, 0.05);
      fill(c, '#fff');
      line(c, 0.025, '#b9a08c');
      path(c, 0, y + 0.03, 0, y + 0.17);
      line(c, 0.025, '#b9a08c');
    }),
  }),
};

const frog: Look = {
  color: '#6cc24a',
  back(c) {
    both(c, () => {
      dot(c, 0.48, -0.74, 0.42);
      fill(c, '#4f9f37');
      dot(c, 0.48, -0.75, 0.375);
      fill(c, '#7fd05a');
    });
  },
  head(c) {
    ball(c, '#a5e27a', '#74c952', '#3f8f34');
    inside(c, () => {
      dot(c, 0, 1.05, 0.88, 0.58);
      fill(c, '#dff3b4');
      for (const [x, y, r] of [[-0.02, -0.72, 0.09], [0.17, -0.55, 0.055], [-0.18, -0.52, 0.05]] as const) {
        dot(c, x, y, r);
        fill(c, '#4f9f37');
      }
    });
    both(c, () => {
      dot(c, 0.48, -0.6, 0.35);
      fill(c, '#7fd05a');
    });
    shine(c);
  },
  ...features({
    ex: 0.48, ey: -0.62, er: 0.27, cx: 0.7, cy: 0.12, blush: 'rgba(255,140,110,0.5)',
    mouth(c, f) {
      for (const x of [-0.08, 0.08]) {
        dot(c, x, -0.08, 0.03);
        fill(c, '#2f6d28');
      }
      if (f === 'happy') open(c, 0.14, 0.56, 0.48);
      else if (f === 'fall') round(c, 0.38, 0.2);
      else if (f === 'scared') wavy(c, 0.32, 0.48, '#234f20');
      else {
        c.beginPath();
        if (f === 'ouch') {
          c.moveTo(-0.4, 0.36);
          c.quadraticCurveTo(0, 0.12, 0.4, 0.36);
        } else {
          c.moveTo(-0.6, 0.12);
          c.quadraticCurveTo(0, 0.6, 0.6, 0.12);
        }
        line(c, 0.075, '#234f20');
      }
    },
  }),
};

const rabbit: Look = {
  color: '#ffb3c4',
  back(c) {
    // 한쪽은 쫑긋, 한쪽은 접힌 귀
    c.save();
    c.translate(-0.42, -0.78);
    c.rotate(-0.16);
    dot(c, 0, -0.5, 0.27, 0.62);
    fill(c, '#f6a2b7');
    dot(c, 0, -0.45, 0.14, 0.45);
    fill(c, '#ff7f9d');
    c.restore();
    c.beginPath();
    c.moveTo(0.16, -0.86);
    c.bezierCurveTo(0.14, -1.5, 0.42, -1.72, 0.72, -1.6);
    c.bezierCurveTo(1.12, -1.46, 1.28, -1.0, 1.16, -0.72);
    c.bezierCurveTo(1.04, -0.56, 0.84, -0.72, 0.8, -0.98);
    c.bezierCurveTo(0.76, -1.12, 0.7, -1.0, 0.68, -0.7);
    fill(c, '#f6a2b7');
    c.beginPath();
    c.moveTo(0.34, -0.9);
    c.bezierCurveTo(0.32, -1.32, 0.44, -1.48, 0.6, -1.42);
    c.bezierCurveTo(0.62, -1.2, 0.54, -1.05, 0.54, -0.8);
    fill(c, '#ff7f9d');
  },
  head(c) {
    ball(c, '#fff0f3', '#ffc9d5', '#ee8ea6');
    inside(c, () => {
      dot(c, 0, 0.52, 0.5, 0.36);
      fill(c, '#fff6f7');
    });
    shine(c);
  },
  ...features({
    ex: 0.44, ey: -0.1, er: 0.2, cx: 0.7, cy: 0.25, blush: 'rgba(255,90,125,0.5)',
    mouth: (c, f) => snout(c, f, 0.2, '#e8527a', 0.18, (y) => {
      c.beginPath();
      c.roundRect(-0.115, y, 0.23, 0.24, 0.05);
      fill(c, '#fff');
      line(c, 0.024, '#d99aa8');
      path(c, 0, y + 0.04, 0, y + 0.21);
      line(c, 0.024, '#d99aa8');
    }),
  }),
};

function whiskers(c: C, color: string): void {
  both(c, () => {
    for (const [a, b] of [[0.16, 0.08], [0.3, 0.32]] as const) {
      path(c, 0.62, a, 0.93, b);
      line(c, 0.032, color);
    }
  });
}

const cat: Look = {
  color: '#b9a5e0',
  back(c) {
    both(c, () => {
      c.beginPath();
      c.moveTo(0.12, -0.9);
      c.quadraticCurveTo(0.62, -1.5, 0.86, -1.36);
      c.quadraticCurveTo(1.04, -1.2, 0.96, -0.35);
      fill(c, '#8f7cbd');
      c.beginPath();
      c.moveTo(0.42, -0.9);
      c.quadraticCurveTo(0.7, -1.28, 0.79, -1.2);
      c.quadraticCurveTo(0.88, -1.08, 0.84, -0.6);
      fill(c, '#ffb6c0');
    });
  },
  head(c) {
    ball(c, '#ded2f5', '#b7a5de', '#7c68b0');
    inside(c, () => {
      for (const x of [-0.24, 0, 0.24]) {
        path(c, x, -1, x * 0.72, x ? -0.66 : -0.55);
        line(c, 0.12, '#8a75bf');
      }
      both(c, () => {
        path(c, 1.02, -0.12, 0.8, -0.1);
        line(c, 0.1, '#8a75bf');
      });
      dot(c, -0.2, 0.42, 0.29, 0.23);
      fill(c, '#f7f1ff');
      dot(c, 0.2, 0.42, 0.29, 0.23);
      fill(c, '#f7f1ff');
      dot(c, 0, 0.62, 0.2, 0.17);
      fill(c, '#f7f1ff');
    });
    shine(c);
  },
  ...features({
    ex: 0.42, ey: -0.12, er: 0.215, cx: 0.7, cy: 0.2, blush: 'rgba(255,110,150,0.45)',
    mouth(c, f) {
      whiskers(c, '#6d5a9c');
      snout(c, f, 0.22, '#f0688c', 0.21);
    },
  }),
};

const penguin: Look = {
  color: '#4c6fc4',
  back(c) {
    both(c, () => {
      c.beginPath();
      c.moveTo(0.72, -0.25);
      c.quadraticCurveTo(1.5, 0.05, 1.38, 0.62);
      c.quadraticCurveTo(1.18, 0.72, 0.68, 0.62);
      fill(c, '#2c4690');
    });
    c.save();
    c.translate(0, -0.92);
    for (const a of [-0.5, 0.1]) {
      c.save();
      c.rotate(a);
      dot(c, 0, -0.14, 0.09, 0.24);
      fill(c, '#3a56a4');
      c.restore();
    }
    c.restore();
  },
  head(c) {
    ball(c, '#6d8ddb', '#3f5cae', '#243a7c');
    inside(c, () => {
      dot(c, -0.38, -0.02, 0.5, 0.58);
      fill(c, '#fbfdff');
      dot(c, 0.38, -0.02, 0.5, 0.58);
      fill(c, '#fbfdff');
      dot(c, 0, 0.62, 0.72, 0.6);
      fill(c, '#fbfdff');
    });
    shine(c);
  },
  ...features({ ex: 0.4, ey: -0.08, er: 0.18, cx: 0.62, cy: 0.27, blush: 'rgba(255,120,130,0.55)', mouth: beaked(0.18, 0.2, '#ffa62b', '#e07412') }),
};

const panda: Look = {
  color: '#f4f4f8',
  back(c) {
    both(c, () => {
      dot(c, 0.72, -0.82, 0.38);
      fill(c, '#5c5a6b');
      dot(c, 0.72, -0.82, 0.335);
      fill(c, '#3b3947');
    });
  },
  head(c) {
    ball(c, '#ffffff', '#f4f3f8', '#bdbccb');
    both(c, () => {
      dot(c, 0.42, -0.06, 0.25, 0.33, 0.5);
      fill(c, '#3b3947');
    });
    shine(c);
  },
  ...features({ ex: 0.38, ey: -0.1, er: 0.155, cx: 0.7, cy: 0.3, blush: 'rgba(255,130,150,0.5)', ink: '#f7f4ff', mouth: (c, f) => snout(c, f, 0.22, '#3b3947', 0.17) }),
};

const tiger: Look = {
  color: '#ff9d3c',
  back(c) {
    both(c, () => {
      dot(c, 0.7, -0.82, 0.34);
      fill(c, '#c25f12');
      dot(c, 0.7, -0.81, 0.29);
      fill(c, '#f58a26');
      dot(c, 0.69, -0.78, 0.17);
      fill(c, '#ffe9cf');
    });
  },
  head(c) {
    ball(c, '#ffc46a', '#ff9d3a', '#d1650f');
    inside(c, () => {
      dot(c, 0, 0.62, 0.66, 0.46);
      fill(c, '#fff4e2');
      both(c, () => {
        dot(c, 0.4, -0.42, 0.17, 0.09, -0.2);
        fill(c, '#fff4e2');
      });
      c.fillStyle = '#3a2620';
      // 이마의 줄 셋
      for (const [y, w] of [[-0.86, 0.3], [-0.68, 0.22], [-0.51, 0.13]] as const) {
        c.beginPath();
        c.moveTo(-w, y - 0.03);
        c.quadraticCurveTo(0, y + 0.13, w, y - 0.03);
        c.quadraticCurveTo(0, y + 0.02, -w, y - 0.03);
        c.fill();
      }
      both(c, () => {
        for (const [y, l, t] of [[-0.12, 0.66, 0.02], [0.16, 0.72, 0.0], [0.42, 0.76, -0.04]] as const) {
          c.beginPath();
          c.moveTo(1.05, y - 0.09);
          c.quadraticCurveTo(0.85, y - 0.03, l, y + t);
          c.quadraticCurveTo(0.85, y + 0.09, 1.05, y + 0.08);
          c.fill();
        }
      });
    });
    shine(c);
  },
  ...features({
    ex: 0.38, ey: -0.13, er: 0.165, cx: 0.58, cy: 0.22, blush: 'rgba(255,90,60,0.4)',
    mouth(c, f) {
      snout(c, f, 0.27, '#d9505c', 0.2, (y) => {
        if (f !== 'happy') return;
        both(c, () => {
          path(c, 0.17, y, 0.13, y + 0.13, 0.07, y);
          fill(c, '#fff');
        });
      });
    },
  }),
};

const elephant: Look = {
  color: '#8fb0c9',
  back(c) {
    both(c, () => {
      c.beginPath();
      c.moveTo(0.55, -0.75);
      c.bezierCurveTo(1.05, -1.3, 1.8, -0.95, 1.72, -0.15);
      c.bezierCurveTo(1.66, 0.5, 1.2, 0.8, 0.75, 0.4);
      fill(c, '#6f91ad');
      c.beginPath();
      c.moveTo(0.75, -0.6);
      c.bezierCurveTo(1.1, -0.98, 1.58, -0.72, 1.53, -0.12);
      c.bezierCurveTo(1.48, 0.36, 1.18, 0.5, 0.85, 0.25);
      fill(c, '#eab6c0');
    });
  },
  head(c) {
    ball(c, '#d3e6f5', '#9cc0dc', '#5f88ab');
    inside(c, () => {
      for (const y of [-0.8, -0.66]) {
        c.beginPath();
        c.moveTo(-0.2, y);
        c.quadraticCurveTo(0, y + 0.06, 0.2, y);
        line(c, 0.03, '#7597b2');
      }
    });
    shine(c);
  },
  ...features({
    ex: 0.45, ey: -0.16, er: 0.15, cx: 0.68, cy: 0.16, blush: 'rgba(255,120,150,0.42)',
    mouth(c, f) {
      if (f === 'happy') open(c, 0.42, 0.36, 0.4);
      if (f === 'fall') round(c, 0.56, 0.14);
      both(c, () => {
        c.beginPath();
        c.moveTo(0.24, 0.36);
        c.quadraticCurveTo(0.3, 0.62, 0.5, 0.62);
        c.quadraticCurveTo(0.44, 0.44, 0.42, 0.3);
        fill(c, '#fffaf0');
      });
      // 코: 평소에는 늘어뜨리고, 기쁘면 치켜든다
      c.beginPath();
      c.moveTo(0, 0.02);
      if (f === 'happy') c.bezierCurveTo(0, 0.4, 0.4, 0.56, 0.6, 0.2);
      else if (f === 'ouch') c.bezierCurveTo(-0.06, 0.3, 0.3, 0.42, 0.16, 0.6);
      else if (f === 'scared') c.bezierCurveTo(-0.14, 0.25, 0.14, 0.45, 0, 0.78);
      else c.bezierCurveTo(0, 0.4, -0.02, 0.72, 0.2, 0.72);
      line(c, 0.3, '#6c8da9');
      line(c, 0.25, '#a9c5da');
      if (f === 'calm' || f === 'blink') {
        for (const y of [0.24, 0.38, 0.52]) {
          path(c, -0.08, y, 0.08, y + 0.01);
          line(c, 0.026, '#7b9cb6');
        }
      }
    },
  }),
};

const whale: Look = {
  color: '#4fa3ff',
  back(c) {
    // 뒤로 치켜든 꼬리
    c.save();
    c.translate(0.72, -0.78);
    c.rotate(0.62);
    c.beginPath();
    c.moveTo(-0.2, 0.2);
    c.quadraticCurveTo(-0.12, -0.2, -0.1, -0.32);
    c.bezierCurveTo(-0.5, -0.3, -0.68, -0.62, -0.62, -0.82);
    c.bezierCurveTo(-0.35, -0.86, -0.08, -0.72, 0, -0.56);
    c.bezierCurveTo(0.08, -0.72, 0.35, -0.86, 0.62, -0.82);
    c.bezierCurveTo(0.68, -0.62, 0.5, -0.3, 0.1, -0.32);
    c.quadraticCurveTo(0.12, -0.2, 0.2, 0.2);
    fill(c, '#2f78d6');
    c.restore();
    both(c, () => {
      c.beginPath();
      c.moveTo(0.82, 0.28);
      c.quadraticCurveTo(1.45, 0.42, 1.3, 0.86);
      c.quadraticCurveTo(0.98, 0.9, 0.66, 0.7);
      fill(c, '#2f78d6');
    });
  },
  head(c) {
    ball(c, '#93cbff', '#4a9bf2', '#1f5fb8');
    inside(c, () => {
      dot(c, 0, 1.02, 1.05, 0.74);
      fill(c, '#eef8ff');
      for (const x of [-0.56, -0.28, 0, 0.28, 0.56]) {
        path(c, x, 0.62 + Math.abs(x) * 0.1, x * 0.86, 1);
        line(c, 0.035, '#a9cdec');
      }
      // 물 뿜는 구멍
      dot(c, 0, -0.84, 0.12, 0.04);
      fill(c, '#1f5fb8');
    });
    shine(c);
  },
  ...features({
    ex: 0.6, ey: -0.06, er: 0.135, cx: 0.74, cy: 0.2, blush: 'rgba(255,120,160,0.55)',
    mouth(c, f) {
      if (f === 'happy') open(c, 0.1, 0.42, 0.42);
      else if (f === 'fall') round(c, 0.3, 0.16);
      else if (f === 'scared') wavy(c, 0.24, 0.36, '#173f7d');
      else {
        c.beginPath();
        if (f === 'ouch') {
          c.moveTo(-0.26, 0.3);
          c.quadraticCurveTo(0, 0.12, 0.26, 0.3);
        } else {
          c.moveTo(-0.44, 0.08);
          c.quadraticCurveTo(0, 0.44, 0.44, 0.08);
        }
        line(c, 0.06, '#173f7d');
      }
    },
  }),
};

const BY_ID: Record<string, Look> = { chick, hamster, frog, rabbit, cat, penguin, panda, tiger, elephant, whale };
export const ART: Look[] = ANIMALS.map((a) => BY_ID[a.id]!);
