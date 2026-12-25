import { RULES, TUB } from '../numbers.js';

/** 욕조 벽의 두께, 테두리가 옆으로 나온 정도, 바닥과 발 (욕조 칸) */
export const SHELL = { wall: 0.42, lip: 0.36, floor: 0.5, feet: 0.75 };
/** 테두리 위로 들고 있는 동물의 귀까지 */
const ABOVE = RULES.dropFrom + 1.75;

export interface Layout {
  /** 욕조 한 칸이 화면에서 몇 px */
  unit: number;
  /** 욕조 안쪽 왼쪽 위(테두리 높이)의 자리, 그림판의 왼쪽 위에서부터 px */
  x: number;
  y: number;
  /** 그림판의 크기와 화면 안에서의 왼쪽 자리 */
  w: number;
  h: number;
  left: number;
  /** 옆으로 넓은 화면: 점수와 다음 동물을 욕조 옆에 둔다 */
  wide: boolean;
}

/** 욕조 전체가 언제나 화면에 다 들어오게 */
export function fit(width: number, height: number, wide: boolean): Layout {
  const across = TUB.w + 2 * (SHELL.wall + SHELL.lip) + 0.16;
  const down = ABOVE + TUB.h + SHELL.floor + SHELL.feet + 0.1;
  const unit = Math.min(width / across, height / down, 56);
  // 물방울이 튈 자리를 양옆에 남기되, 넓은 화면을 다 덮지는 않는다
  const w = Math.min(width, Math.ceil(unit * (across + 7)));
  const spare = Math.max(0, height - down * unit);
  return { unit, x: (w - TUB.w * unit) / 2, y: ABOVE * unit + spare * (wide ? 0.5 : 0.62), w, h: height, left: (width - w) / 2, wide };
}
