// 화면의 말. 어느 말인지는 public/lang.js가 먼저 정해 둔다. 없으면(시험, 서버) 한국어.
/** @type {{ lang: 'ko' | 'en', vrmr: boolean, brand: string, rooms: string }} */
const now = /** @type {any} */ (globalThis).LANG ?? { lang: 'ko', vrmr: false, brand: '놀게더', rooms: '' };

export const EN = now.lang === 'en';
/** 사이트 이름: 놀게더 또는 VRMR Games */
export const BRAND = now.brand;
/** 방 서버의 주소. 사이트와 같은 곳이면 undefined */
export const ROOMS = now.rooms || undefined;
/** 수를 쓰는 법 (1,234) */
export const LOCALE = EN ? 'en-US' : 'ko-KR';

/**
 * 한국어와 영어를 나란히 적고, 이 화면의 말을 돌려받는다.
 * @template T
 * @param {T} ko
 * @param {T} en
 * @returns {T}
 */
export const tr = (ko, en) => (EN ? en : ko);
