// 영어 화면: 글을 부르기 전에 말을 먼저 정해야 하므로 파일을 따로 둔다 (시험은 파일마다 새 프로세스).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.LANG = { lang: 'en', vrmr: true, brand: 'VRMR Games' };
const { ANIMALS } = await import('../src/numbers.js');
const { NEW } = await import('../src/best.ts');
const { others } = await import('../src/duel/board.ts');
const { points, rank, verdict } = await import('../src/duel/rank.ts');

const KOREAN = /[ㄱ-ㅎ가-힣]/;

test('동물 이름과 겨루기의 글에 한글이 남지 않는다', () => {
  for (const { id, name } of ANIMALS) assert.ok(name && !KOREAN.test(name), `${id}: ${name}`);
  for (const s of [NEW, points(1234567), ...[0, 1, 2].map(others)]) assert.doesNotMatch(s, KOREAN);
});

test('결과의 한마디: 나의 등수, 함께 1등, 구경하는 사람에게는 이긴 사람', () => {
  const says = (/** @type {number[]} */ scores, me = -1) => verdict(rank(scores.map((score, i) => ({ id: String(i), name: 'Mina', color: '', score, me: i === me }))));
  assert.equal(says([5, 3], 0), '1st place!');
  assert.deepEqual([1, 2, 3, 9].map((me) => says([10, 9, 8, 7, 6, 5, 4, 3, 2, 1], me)), ['2nd place', '3rd place', '4th place', '10th place']);
  assert.equal(says([5, 5], 0), 'Tied for 1st!');
  assert.equal(says([5, 3]), 'Mina wins!');
  assert.equal(says([5, 5]), '2 tied for 1st!');
  assert.doesNotMatch(says([]), KOREAN);
});

test('index.html의 글에는 모두 영어가 붙어 있다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const [, tag, has, text] of html.matchAll(/<(\w+)([^>]*)>([^<]*)/g)) {
    if (KOREAN.test(text)) assert.match(has, /data-(en|brand)\b/, `<${tag}> ${text}`);
    if (/aria-label="[^"]*[가-힣]/.test(has)) assert.match(has, /data-en-label=/, tag);
    if (/placeholder="[^"]*[가-힣]/.test(has)) assert.match(has, /data-en-hint=/, tag);
  }
});
