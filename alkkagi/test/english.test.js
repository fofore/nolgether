// 영어 화면: 글을 부르기 전에 말을 먼저 정해야 하므로 파일을 따로 둔다 (시험은 파일마다 새 프로세스).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './three-here.mjs';

globalThis.LANG = { lang: 'en', vrmr: true, brand: 'VRMR Games' };
globalThis.location = { search: '' }; // saved.ts가 주소를 본다
const { LEVELS, MAPS } = await import('../src/sim/index.js');
const { END } = await import('../src/online.ts');
const { SIDES } = await import('../src/game.ts');

const KOREAN = /[ㄱ-ㅎ가-힣]/;

test('솜씨, 맵, 편, 끝난 까닭의 이름에 한글이 남지 않는다', () => {
  const names = [...Object.values(LEVELS), ...Object.values(MAPS)].map((x) => x.name);
  for (const s of [...names, ...Object.values(END), ...SIDES]) assert.ok(s && !KOREAN.test(s), s);
});

test('index.html과 저작권 표시의 글에는 모두 영어가 붙어 있다', () => {
  for (const file of ['../index.html', '../public/credits.html']) {
    const html = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    for (const [, tag, has, text] of html.matchAll(/<(\w+)([^>]*)>([^<]*)/g)) {
      if (tag === 'script') continue;
      if (KOREAN.test(text)) assert.match(has, /data-(en|brand)\b/, `${file} <${tag}> ${text}`);
      if (/aria-label="[^"]*[가-힣]/.test(has)) assert.match(has, /data-en-label=/, tag);
      if (/placeholder="[^"]*[가-힣]/.test(has)) assert.match(has, /data-en-hint=/, tag);
    }
  }
});
