// 잡고 움직일 것의 모양. 길이는 놀이가 쓰는 길이 그대로 (미터가 아니어도 된다: Table의 base가 바꿔 준다).
// 가운데의 바닥이 (0, 0, 0), 위가 +y, 플레이어 쪽이 +z.

export interface TableShape {
  /** 잡는 테두리를 한 바퀴 두른 점들. (x, y, z)가 이어져 있고, 끝은 처음으로 이어진다 */
  readonly rim: Float32Array;
  /** 테두리에서 아래로 이만큼까지도 테두리로 잡힌다: 두꺼운 판의 옆면. 밧줄이면 0 */
  readonly drop: number;
  /** 겉모양에서 바깥으로 튀어나온 점들. 어느 쪽으로든 얼마나 튀어나왔는지 잰다 */
  readonly body: Float32Array;
}

type Point = readonly [x: number, y: number, z: number];

/** 이은 점들을 한 바퀴에 약 n개로 고르게 나눈다. 준 점들은 그대로 남는다 (모서리가 깎이지 않는다) */
export function loop(points: readonly Point[], n = 72): Float32Array {
  const sides = points.map((a, i) => {
    const b = points[(i + 1) % points.length]!;
    return { a, b, long: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) };
  });
  const all = sides.reduce((sum, s) => sum + s.long, 0);
  const out: number[] = [];
  for (const { a, b, long } of sides) {
    const cuts = Math.max(1, Math.round((long / all) * n));
    for (let i = 0; i < cuts; i++) for (const k of [0, 1, 2] as const) out.push(a[k] + ((b[k] - a[k]) * i) / cuts);
  }
  return new Float32Array(out);
}

/** 네모난 판: 가로 w, 앞뒤 d, 두께 h. 윗면의 가장자리와 옆면을 잡는다 */
export function board(w: number, d: number, h: number): TableShape {
  const at = (y: number): Point[] => [[-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2], [-w / 2, y, -d / 2]]; // prettier-ignore
  return { rim: loop(at(h)), drop: h, body: new Float32Array([...at(0), ...at(h)].flat()) };
}

/** 둥근 통이나 바구니: 테두리의 가로 반지름 rx와 앞뒤 반지름 rz, 테두리의 높이 h. foot = 바닥이 테두리보다 좁거나 넓은 비율 */
export function round(rx: number, rz: number, h: number, foot = 1): TableShape {
  const at = (y: number, k: number): Point[] => Array.from({ length: 72 }, (_, i) => [Math.sin((i / 36) * Math.PI) * rx * k, y, Math.cos((i / 36) * Math.PI) * rz * k]);
  return { rim: loop(at(h, 1)), drop: 0, body: new Float32Array([...at(0, foot), ...at(h, 1)].flat()) };
}
