// 화면 크기에 맞춰 판과 글의 자리를 정한다 (CSS 점).
import { H, W } from './sim/kinds.js';

export interface Layout {
  cell: number;
  /** 판의 왼쪽 위 */
  x: number;
  y: number;
  /** 가로로 든 전화 */
  wide: boolean;
  info: { x: number; y: number; w: number };
  /** 시험판 자리 */
  test: { side: boolean; x: number; y: number; w: number; h: number };
}

export function layout(w: number, h: number, safe: { top: number; bottom: number; left: number; right: number }): Layout {
  const top = 58 + safe.top;
  const wide = h < 480 && w > h;
  if (wide) {
    // 판은 가운데에 세로로 꽉, 글은 왼쪽
    const cell = Math.floor((h - safe.top - safe.bottom - 16) / (H + 0.28));
    const x = Math.round((w - cell * W) / 2);
    const y = Math.round(safe.top + (h - safe.top - safe.bottom - cell * H) / 2);
    const left = 16 + safe.left;
    const right = x + cell * W + 20;
    return { cell, x, y, wide, info: { x: left, y: top + 8, w: x - left - 20 }, test: { side: true, x: right, y: top, w: w - right - safe.right - 12, h: h - top - 8 } };
  }
  const info = 60;
  const bottom = 14 + safe.bottom;
  const cell = Math.floor(Math.min((w - 12) / (W + 0.28), (h - top - info - bottom) / (H + 0.28), 84));
  // 남는 자리는 위로: 겨루기가 생기면 상대와 체력이 들어갈 곳이고, 엄지는 아래가 편하다
  const spare = h - top - info - bottom - cell * (H + 0.28);
  const x = Math.round((w - cell * W) / 2);
  const y = Math.round(top + info + cell * 0.14 + spare * (w > 700 ? 0.5 : 0.74));
  const side = x > 150;
  return {
    cell,
    x,
    y,
    wide,
    info: { x: x - 2, y: y - info - cell * 0.14, w: cell * W + 4 },
    test: side ? { side, x: x + cell * W + 32, y: y, w: 120, h: cell * H } : { side, x: 0, y: top + 2, w, h: 88 },
  };
}
