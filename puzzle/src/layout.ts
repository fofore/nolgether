// 화면 크기에 맞춰 판과 글의 자리를 정한다 (CSS 점). 판은 비스듬히 보이므로, 보이는 모양의 테두리(shape)로 맞춘다.
export interface Layout {
  /** 초점 거리(점)와, 판 가운데가 놓일 점 */
  f: number;
  cx: number;
  cy: number;
  /** 가로로 든 전화 */
  wide: boolean;
  info: { x: number; y: number; w: number };
  /** 겨루기: 이름과 상대의 작은 판이 놓이는 곳. tall = 판 위에 한 줄로, 아니면 판 왼쪽에 세로로. cell = 작은 판의 한 칸, big = 글자를 키우는 만큼 */
  duel?: { tall: boolean; x: number; y: number; w: number; h: number; cell: number; big: number };
  /** 단계 깨기: row = 판 위에 한 줄, rows = 두 줄, side = 판 왼쪽에 세로로. pic = 목표 그림의 크기, tip = 도움말의 높이 */
  climb?: { form: 'row' | 'rows' | 'side'; x: number; y: number; w: number; h: number; pic: number; tip: number };
  /** 튜토리얼: row = 판 위에 한 줄, rows = 두 줄(아랫줄이 할 말), side = 판 왼쪽에 세로로, 할 말은 판 아래에 */
  tour?: { form: 'row' | 'rows' | 'side'; x: number; y: number; w: number; say: { x: number; y: number; w: number; h: number } };
  /** 시험판 자리 */
  test: { side: boolean; x: number; y: number; w: number; h: number };
}
/** 초점 거리가 1일 때 판의 테두리 (판 가운데에서, 아래가 +) */
export interface Shape {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** 겨루기의 밧줄까지 넣은 테두리: 판 뒤에 놓을 때의 위와, 왼쪽에 놓을 때의 왼쪽 */
  back: number;
  side: number;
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
  // 센 수와 판을 남는 자리의 가운데에. 겨루기가 생기면 판을 내리고 위에 상대를 둔다
  const spare = h - top - info - bottom - sh * f;
  const y = top + info + spare * 0.5;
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

/** 단계 깨기: 판이 이만큼 넓으면 한 줄에 다 들어간다. 한 줄일 때와 두 줄일 때의 높이 (판과의 사이 8까지) */
const ROOMY = 580; // 임시값
const ONE = 80; // 임시값
const TWO = 124; // 임시값
/** 도움말의 키 */
const TIP = 50;

/** 판 위에 글(high)이 들어가게 판을 내리고, 모자라면 조금 줄인다 */
function under(high: number, free: Layout, h: number, safe: { top: number; bottom: number }, s: Shape): Layout {
  const [sw, sh] = [s.right - s.left, s.bottom - s.top];
  const [top, bottom] = [58 + safe.top, 10 + safe.bottom];
  const f = Math.min(free.f, (h - top - bottom - high) / sh);
  const y = top + high + (h - top - bottom - high - sh * f) * 0.5;
  const x = free.cx + s.left * f;
  const pad = Math.max(0, 8 - x);
  return { ...free, f, cy: y - s.top * f, info: { x: x + pad, y: y - high, w: sw * f - pad * 2 } };
}

/** 단계 깨기: 판의 크기는 끝없이와 같게 두고, 글을 놓을 자리가 모자랄 때만 조금 줄인다 */
export function layoutClimb(w: number, h: number, safe: { top: number; bottom: number; left: number; right: number }, s: Shape): Layout {
  const free = layout(w, h, safe, s);
  // 도움말은 판 바로 아래에. 자리가 없으면 맨 아랫줄에 걸친다: 배울 것(상자, 낙엽)을 가리지 않게
  const tip = (at: Layout): number => Math.min(at.cy + s.bottom * at.f + 12, h - safe.bottom - TIP - 8) + TIP / 2;
  // 옆에 세울 때는 로고가 없으니 맨 위부터
  const y = safe.top + 14;
  if (free.wide) return { ...free, climb: { form: 'side', x: free.info.x, y, w: free.info.w, h: h - y - safe.bottom - 8, pic: h < 350 ? 30 : 36, tip: tip(free) } };
  if ((s.right - s.left) * free.f >= ROOMY) {
    const at = under(ONE, free, h, safe, s);
    return { ...at, climb: { form: 'row', ...at.info, h: ONE - 8, pic: 42, tip: tip(at) } };
  }
  const at = under(TWO, free, h, safe, s);
  return { ...at, climb: { form: 'rows', ...at.info, h: TWO - 8, pic: 38, tip: tip(at) } };
}

/** 튜토리얼: 할 말까지 한 줄에 들어가는 너비, 가로로 든 전화에서 판 아래의 할 말 */
const TOLD = { wide: 640, low: 48 } as const; // 임시값

/** 튜토리얼: 전화를 세로로 들었을 때와 넓은 화면에서는 판이 단계 깨기와 똑같이 놓인다(끝나고 1단계로 넘어갈 때 안 움직인다). 그 사이와 가로로 든 전화에서만 할 말의 자리만큼 줄인다 */
export function layoutTour(w: number, h: number, safe: { top: number; bottom: number; left: number; right: number }, s: Shape): Layout {
  const free = layout(w, h, safe, s);
  if (free.wide) {
    const f = (h - safe.top - safe.bottom - 14 - TOLD.low) / (s.bottom - s.top);
    const cy = safe.top + 5 - s.top * f;
    return { ...free, f, cy, tour: { form: 'side', x: free.info.x, y: free.info.y, w: free.cx + s.left * f - free.info.x - 12, say: { x: free.cx - 170, y: cy + s.bottom * f + 4, w: 340, h: TOLD.low - 4 } } };
  }
  const one = free.info.w >= TOLD.wide;
  const at = under(one ? ONE : TWO, free, h, safe, s);
  const { x, w: long } = at.info;
  const y = at.info.y + (one ? ONE - 60 : 0);
  return { ...at, tour: { form: one ? 'row' : 'rows', x, y, w: long, say: one ? { x: x + 254, y, w: long - 350, h: 52 } : { x, y: y + 48, w: long, h: TWO - 56 } } };
}

/** 작은 판의 한 칸: 이 사이에서 자리가 되는 만큼 크게 */
const CELLS = [7, 14, 24] as const; // 임시값

/** 겨루기: 판의 크기는 혼자 할 때 그대로 두고, 남는 자리에 이름과 밧줄을 놓는다. 위가 비면 위에, 옆이 비면 왼쪽에 */
export function layoutDuel(w: number, h: number, safe: { top: number; bottom: number; left: number; right: number }, s: Shape): Layout {
  const free = layout(w, h, safe, s);
  const top = 58 + safe.top;
  const bottom = 10 + safe.bottom;
  const [sw, sh] = [s.right - s.left, s.bottom - s.top];
  const rope = s.top - s.back;
  const row = 8 * CELLS[0] + 8;
  const { f, cx } = free;
  const column = cx + s.side * f - 22 - safe.left;
  if (!free.wide && h - top - bottom - (sh + rope) * f >= row) return tall(f);
  if (column >= 92) {
    const cell = Math.max(CELLS[0], Math.min(CELLS[2], Math.floor(h / 24), Math.floor((column - 4) / 7)));
    const [y, high] = [free.cy + s.top * f, sh * f];
    return { ...free, wide: true, duel: { tall: false, x: 16 + safe.left, y: y + 6, w: column, h: high - 12, cell, big: Math.max(1, Math.min(1.5, h / 560, column / 130)) } };
  }
  // 어느 쪽도 좁다: 판을 조금 줄인다
  return tall(Math.min(f, (h - top - bottom - row) / (sh + rope)));

  function tall(k: number): Layout {
    const spare = h - top - bottom - (sh + rope) * k;
    const cell = Math.max(CELLS[0], Math.min(CELLS[1], Math.floor((spare - 9) / 8), Math.floor((sw * k) / 30)));
    const high = 8 * cell + 6;
    // 남는 자리는 위아래로 나눈다
    const y = top + (spare - high) * 0.4;
    const cy = h - bottom - (spare - high) * 0.3 - s.bottom * k;
    const [x, width] = [cx + s.left * k, sw * k];
    const pad = Math.max(0, 14 - x);
    return { ...free, f: k, cy, wide: false, info: { x: x + pad, y, w: width - pad * 2 }, duel: { tall: true, x: x + pad, y, w: width - pad * 2, h: high, cell, big: Math.max(1, Math.min(1.35, width / 340)) } };
  }
}
