// 욕조: 움직이지 않는 그림이라 크기가 바뀔 때만 그린다. 뒤(안쪽 벽)와 앞(겉껍질) 두 장.
import { TUB } from '../numbers.js';
import { SHELL } from './layout.ts';

type C = CanvasRenderingContext2D;
const { w: W, h: H, corner: R } = TUB;

function hollow(c: C, grow: number, top: number): void {
  const r = R + grow;
  c.moveTo(-grow, top);
  c.lineTo(-grow, H + grow - r);
  c.arcTo(-grow, H + grow, r - grow, H + grow, r);
  c.lineTo(W + grow - r, H + grow);
  c.arcTo(W + grow, H + grow, W + grow, H + grow - r, r);
  c.lineTo(W + grow, top);
}

/** 오른쪽 테두리에 선 수도꼭지. 동물보다 뒤라 아무것도 막지 않는다 */
function tap(c: C): void {
  const g = c.createLinearGradient(W - 0.2, 0, W + 0.7, 0);
  g.addColorStop(0, '#8d5f2b');
  g.addColorStop(0.45, '#e3b569');
  g.addColorStop(1, '#8a5a26');
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = g;
  c.lineWidth = 0.36;
  c.beginPath();
  c.moveTo(W + 0.42, 0);
  c.lineTo(W + 0.42, -1.05);
  c.bezierCurveTo(W + 0.42, -1.75, W - 0.62, -1.75, W - 0.62, -1.1);
  c.stroke();
  c.fillStyle = '#c79146';
  c.beginPath();
  c.roundRect(W - 0.87, -1.14, 0.5, 0.2, 0.08);
  c.fill();
  // 손잡이
  c.beginPath();
  c.roundRect(W + 0.12, -0.78, 0.6, 0.17, 0.08);
  c.fill();
  c.strokeStyle = 'rgba(255,240,205,0.75)';
  c.lineWidth = 0.06;
  c.beginPath();
  c.moveTo(W + 0.34, -0.45);
  c.lineTo(W + 0.34, -1.05);
  c.bezierCurveTo(W + 0.34, -1.4, W + 0.1, -1.55, W - 0.1, -1.55);
  c.stroke();
}

/** 욕조 안쪽 (동물보다 뒤) */
export function drawInside(c: C): void {
  // 바닥에 비친 그림자
  const g0 = c.createRadialGradient(0, 0, 0.5, 0, 0, 1);
  g0.addColorStop(0, 'rgba(0,0,0,0.6)');
  g0.addColorStop(1, 'rgba(0,0,0,0)');
  c.save();
  c.translate(W / 2, H + SHELL.floor + SHELL.feet - 0.08);
  c.scale(6.6, 0.42);
  c.fillStyle = g0;
  c.beginPath();
  c.arc(0, 0, 1, 0, Math.PI * 2);
  c.fill();
  c.restore();

  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7b4a45');
  g.addColorStop(0.5, '#653b3a');
  g.addColorStop(1, '#4d2c30');
  c.beginPath();
  hollow(c, 0.05, 0);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  // 안쪽 벽의 둥근 그늘
  const side = c.createLinearGradient(0, 0, W, 0);
  side.addColorStop(0, 'rgba(20,8,12,0.42)');
  side.addColorStop(0.14, 'rgba(20,8,12,0)');
  side.addColorStop(0.86, 'rgba(20,8,12,0)');
  side.addColorStop(1, 'rgba(20,8,12,0.42)');
  c.fillStyle = side;
  c.fillRect(0, 0, W, H);
  // 위에서 드는 따뜻한 불빛
  const lamp = c.createRadialGradient(W / 2, 0.5, 0.5, W / 2, 0.5, 7.5);
  lamp.addColorStop(0, 'rgba(255,196,140,0.26)');
  lamp.addColorStop(1, 'rgba(255,196,140,0)');
  c.fillStyle = lamp;
  c.fillRect(0, 0, W, H);
  c.restore();
  tap(c);
  // 뒤쪽 테두리: 이 줄 위로 계속 나와 있으면 끝
  c.lineCap = 'round';
  c.lineWidth = 0.3;
  c.strokeStyle = '#c9a98c';
  c.beginPath();
  c.moveTo(-0.1, -0.02);
  c.lineTo(W + 0.1, -0.02);
  c.stroke();
  c.lineWidth = 0.1;
  c.strokeStyle = '#ead2b8';
  c.beginPath();
  c.moveTo(-0.1, -0.09);
  c.lineTo(W + 0.1, -0.09);
  c.stroke();
}

/** 욕조 겉껍질: 벽, 바닥, 말린 테두리, 발 (동물보다 앞) */
export function drawShell(c: C): void {
  const { wall, lip, floor, feet } = SHELL;
  // 발
  for (const k of [1, -1]) {
    c.save();
    c.translate(W / 2, 0);
    c.scale(k, 1);
    const x = W / 2 - 1.35;
    const g = c.createLinearGradient(x - 0.6, 0, x + 0.7, 0);
    g.addColorStop(0, '#a8763a');
    g.addColorStop(0.5, '#e8bd72');
    g.addColorStop(1, '#96642c');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - 0.62, H + 0.2);
    c.quadraticCurveTo(x - 0.1, H + 0.72, x + 0.02, H + floor + feet - 0.24);
    c.arc(x + 0.26, H + floor + feet - 0.25, 0.26, Math.PI, 0.35 * Math.PI, true);
    c.quadraticCurveTo(x + 0.86, H + 0.9, x + 0.95, H - 0.1);
    c.closePath();
    c.fill();
    c.restore();
  }
  // 껍질
  const g = c.createLinearGradient(-wall, 0, W + wall, 0);
  g.addColorStop(0, '#d9c6ad');
  g.addColorStop(0.1, '#fdf3e3');
  g.addColorStop(0.5, '#f6e8d3');
  g.addColorStop(0.92, '#efdcc2');
  g.addColorStop(1, '#c6ae92');
  c.beginPath();
  hollow(c, 0, 0);
  c.lineTo(W + wall + 0.22, 0);
  c.bezierCurveTo(W + wall + 0.02, H * 0.22, W + wall, H * 0.4, W + wall, H - R - 0.5);
  c.bezierCurveTo(W + wall, H - 0.35, W - 0.75, H + floor, W - R - 0.35, H + floor);
  c.lineTo(R + 0.35, H + floor);
  c.bezierCurveTo(0.75, H + floor, -wall, H - 0.35, -wall, H - R - 0.5);
  c.bezierCurveTo(-wall, H * 0.4, -wall - 0.02, H * 0.22, -wall - 0.22, 0);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  // 안쪽 모서리의 그늘
  c.beginPath();
  hollow(c, 0.03, 0);
  c.lineWidth = 0.07;
  c.strokeStyle = 'rgba(94,58,44,0.55)';
  c.stroke();
  // 바닥 쪽 그늘
  c.beginPath();
  c.moveTo(R * 0.7, H + floor - 0.09);
  c.lineTo(W - R * 0.7, H + floor - 0.09);
  c.lineWidth = 0.12;
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(140,104,76,0.35)';
  c.stroke();
  // 말린 테두리 (양옆)
  for (const k of [1, -1]) {
    c.save();
    c.translate(W / 2, 0);
    c.scale(k, 1);
    const x0 = W / 2 - 0.02;
    const x1 = W / 2 + wall + lip;
    const t = c.createLinearGradient(0, -0.3, 0, 0.36);
    t.addColorStop(0, '#fffaf0');
    t.addColorStop(0.55, '#f3e2ca');
    t.addColorStop(1, '#b89a7c');
    c.fillStyle = t;
    c.beginPath();
    c.roundRect(x0, -0.27, x1 - x0, 0.58, 0.29);
    c.fill();
    c.beginPath();
    c.roundRect(x0 + 0.14, -0.19, x1 - x0 - 0.36, 0.1, 0.05);
    c.fillStyle = 'rgba(255,255,255,0.8)';
    c.fill();
    c.restore();
  }
}
