// 영어 화면: 글에 한글이 남지 않고, 한 줄에 들어갈 만큼 짧다. 말은 처음 한 번만 정해지므로(shared/lang.js) 이 파일 혼자 영어로 연다.
import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(globalThis, { LANG: { lang: 'en', vrmr: true, brand: 'VRMR Games' } });
const { LESSONS } = await import('../src/lessons.js');
const { STAGES } = await import('../src/stages.js');
const { LEVELS } = await import('../src/numbers.js');
const { NAME } = await import('../src/climb/climb.ts');
const { Prize } = await import('../src/climb/pack.ts');
const { DEEDS, PAIRS } = await import('../src/help/deeds.ts');

/** @param {string} where @param {(string | undefined)[]} list @param {number} most */
function fine(where, list, most) {
  assert.ok(list.length > 0, where);
  for (const t of list) {
    assert.ok(t && !/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(t), `${where}: 한글이 남았다: ${t}`);
    assert.ok(t.length <= most && !/[.\n]$/.test(t), `${where}: 너무 길거나 마침표가 있다: ${t}`);
    assert.ok(/^[A-Z0-9]/.test(t), `${where}: 첫 글자는 대문자: ${t}`);
  }
}

test('영어: 튜토리얼, 단계의 안내, 도움말, 이름에 한글이 없고 짧다', () => {
  fine('튜토리얼', LESSONS.flatMap((l) => l.acts.flatMap((a) => [a.say, a.then])), 26);
  fine('단계의 안내', STAGES.flatMap((s) => (s.tip ? [s.tip] : [])), 26);
  fine('컴퓨터의 솜씨', Object.values(LEVELS).map((l) => l.name), 8);
  fine('이름', Object.values(NAME), 8);
  fine('도움말', DEEDS.flatMap((d) => [d.make, d.does]), 15);
  fine('둘을 합치면', PAIRS.map((p) => p.does), 16);
  const prize = new Prize();
  fine('상자', [prize.say, ...['tiger', 'dragon', 'phoenix', 'fox'].map((k) => Object.assign(prize, { k }).say)], 20);
});
