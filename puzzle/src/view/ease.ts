export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
/** a~b 사이의 어디쯤인가 0~1 */
export const part = (x: number, a: number, b: number) => clamp((x - a) / (b - a));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const out3 = (t: number) => 1 - (1 - t) ** 3;
export const in2 = (t: number) => t * t;
/** 끝에서 살짝 넘쳤다가 돌아온다 */
export const back = (t: number, s = 1.9) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
