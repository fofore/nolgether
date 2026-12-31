// 영어 화면: 글을 부르기 전에 말을 먼저 정해야 하므로 파일을 따로 둔다 (시험은 파일마다 새 프로세스).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './three-here.mjs';

globalThis.LANG = { lang: 'en', vrmr: true, brand: 'VRMR Games' };
globalThis.location = { search: '' }; // saved.ts가 주소를 본다
const { LEVELS } = await import('../src/sim/index.js');
const { HOW, NAMES } = await import('../src/game.ts');

const KOREAN = /[ㄱ-ㅎ가-힣]/;

test('솜씨, 편, 도움말에 한글이 남지 않는다', () => {
  for (const s of [...Object.values(LEVELS).map((x) => x.name), ...NAMES, ...Object.values(HOW).flat()]) assert.ok(s && !KOREAN.test(s), s);
});

test('index.html의 글에는 모두 영어가 붙어 있다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const [, tag, has, text] of html.matchAll(/<(\w+)([^>]*)>([^<]*)/g)) {
    if (tag === 'script') continue;
    if (KOREAN.test(text)) assert.match(has, /data-(en|brand)\b/, `<${tag}> ${text}`);
    if (/aria-label="[^"]*[가-힣]/.test(has)) assert.match(has, /data-en-label=/, tag);
  }
});

test('src의 한글 글은 모두 tr()을 지난다', async () => {
  const { readdirSync } = await import('node:fs');
  const root = new URL('../src/', import.meta.url);
  for (const f of readdirSync(root, { recursive: true }).map((x) => String(x).replaceAll('\\', '/'))) {
    if (!/\.(ts|js)$/.test(f) || f.startsWith('dev/')) continue;
    const code = readFileSync(new URL(f, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    // tr(한국어, 영어)와 (EN ? 영어 : 한국어)를 지운 뒤에 남은 한글
    const rest = code.replace(/tr\(\s*(['"`])[^'"`]*\1/g, '').replace(/\(EN \? .*? : '[^']*'\)/g, '');
    const left = rest.split('\n').filter((l) => KOREAN.test(l));
    assert.deepEqual(left, [], f);
    assert.ok(!/겨루기/.test(code), f);
  }
});

test('숨은 시험 주소다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.ok(html.includes('<!--META-->')); // 초대한 사람의 이름을 서버가 넣는다
});
