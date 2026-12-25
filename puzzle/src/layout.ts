// 화면 크기에 맞춰 판과 글의 자리를 정한다 (CSS 점). 판은 비스듬히 보이므로, 보이는 모양의 테두리(shape)로 맞춘다.
export interface Layout {
  /** 초점 거리(점)와, 판 가운데가 놓일 점 */
  f: number;
  cx: number;
  cy: number;
  /** 가로로 든 전화 */
  wide: boolean;
  info: { x: number; y: number; w: number };
  /** 시험판 자리 */
  test: { side: boolean; x: number; y: number; w: number; h: number };
}
/** 초점 거리가 1일 때 판의 테두리 (판 가운데에서, 아래가 +) */
export interface Shape {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** 화면이 아무리 커도 판의 너비는 여기까지 */
const MOST = 690; // 임시값

export function layout(w: number, h: number, safe: { top: number; bottom: number; left: number; right: number }, s: Shape): Layout {
  const top = 58 + safe.top;
  const wide = h < 480 && w > h;
  const [sw, sh] = [s.right - s.left, s.bottom - s.top];
  if (wide) {
    // 판은 가운데에 세로로 꽉, 글은 왼쪽
    const f = (h - safe.top - safe.bottom - 10) / sh;
    const cx = w / 2;
    const cy = safe.top + 5 - s.top * f;
    const left = 16 + safe.left;
    const right = cx + s.right * f + 16;
    return { f, cx, cy, wide, info: { x: left, y: top + 8, w: cx + s.left * f - left - 16 }, test: { side: true, x: right, y: top, w: w - right - safe.right - 12, h: h - top - 8 } };
  }
  const info = 58;
  const bottom = 10 + safe.bottom;
  const f = Math.min((w - 4) / sw, (h - top - info - bottom) / sh, MOST / sw);
  // 남는 자리는 위로: 겨루기가 생기면 상대와 체력이 들어갈 곳이고, 엄지는 아래가 편하다
  const spare = h - top - info - bottom - sh * f;
  const y = top + info + spare * (w > 700 ? 0.5 : 0.8);
  const cx = w / 2;
  const [x, width] = [cx + s.left * f, sw * f];
  const pad = Math.max(0, 14 - x);
  const side = x > 150;
  return {
    f,
    cx,
    cy: y - s.top * f,
    wide,
    info: { x: x + pad, y: y - info, w: width - pad * 2 },
    test: side ? { side, x: x + width + 24, y, w: 120, h: sh * f } : { side, x: 0, y: top + 2, w, h: 88 },
  };
}
