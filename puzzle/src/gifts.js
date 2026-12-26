// 아이템: 단계를 처음 깨면 상자 셋 가운데 하나에서 나오고, 다음 판에 끼워 넣을 수 있는 신비한 동물. 무엇이 얼마나 자주 나오나만 안다: 화면도, 어디에 적어 두는지도 모른다.

/** @typedef {import('./sim/kinds.js').Special} Special */

/** 흔한 것부터 @type {readonly Special[]} */
export const ITEMS = ['tiger', 'dragon', 'phoenix', 'fox'];
/** 한 판에 많아야 이만큼 쓴다 (종류마다 하나) */
export const MOST = 3;

/** 이 단계부터(from) 나올 확률(%), ITEMS의 차례대로. 뒤로 갈수록 좋은 것이 잦아진다. 합은 100. 늦은 단계부터 적는다 */
const ODDS = [
  { from: 26, of: [20, 32, 30, 18] }, // 임시값
  { from: 21, of: [35, 32, 23, 10] }, // 임시값
  { from: 16, of: [50, 30, 15, 5] }, // 임시값
  { from: 11, of: [65, 25, 10, 0] }, // 임시값
  { from: 6, of: [85, 15, 0, 0] }, // 임시값
];

/** 이 단계를 깨면 무엇이 얼마나 자주(%) 나오나. 처음 다섯 단계는 아이템이 없다: null @param {number} no 1부터 @returns {Record<Special, number> | null} */
export function oddsOf(no) {
  const row = ODDS.find((o) => no >= o.from);
  if (!row) return null;
  const [tiger, dragon, phoenix, fox] = row.of;
  return { tiger, dragon, phoenix, fox };
}

/** 하나 뽑는다. 상자마다 따로 부른다 @param {number} no 깬 단계 @param {number} roll 0 이상 1 미만 @returns {Special | null} */
export function draw(no, roll) {
  const odds = oddsOf(no);
  if (!odds) return null;
  let left = roll * 100;
  return ITEMS.find((k) => (left -= odds[k]) < 0) ?? 'tiger';
}
