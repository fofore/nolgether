'use strict';

// 한 서버, 두 사이트: nolgether.com은 한국어 그대로, vrmrgames.com으로 온 사람에게는 영어 미리보기와 그 사이트의 초대 링크를 준다.
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');

const PORT = 3993;
const HOME = 'https://nolgether.test';
const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
  env: { ...process.env, PORT: String(PORT), PUBLIC_URL: HOME },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const up = new Promise((resolve, reject) => {
  child.stdout.on('data', d => { if (String(d).includes('서버 실행 중')) resolve(); });
  child.on('exit', code => reject(new Error(`server exited ${code}`)));
});

const get = (url, host) => new Promise((resolve, reject) => {
  http.get({ port: PORT, path: url, headers: { host } }, res => {
    let text = '';
    res.on('data', d => { text += d; });
    res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
  }).on('error', reject);
});
const metas = text => [...text.matchAll(/<meta (?:property|name)="(?:og:[^"]+|twitter:[^"]+|description)" content="([^"]*)"/g)].map(m => m[1]).join('\n');
const call = (s, event, msg) => new Promise((resolve, reject) => s.timeout(4000).emit(event, msg, (err, a) => (err ? reject(new Error(event)) : resolve(a))));
const state = s => new Promise(resolve => s.once('state', resolve));

async function main() {
  await up;
  const sockets = [];
  try {
    for (const key of ['', 'alkkagi/', 'puzzle/', 'nap/']) {
      const [ko, en] = await Promise.all([get(`/${key}`, 'nolgether.com'), get(`/${key}`, 'vrmrgames.com')]);
      assert.match(metas(ko.text), /놀게더/);
      assert.ok(metas(ko.text).includes(`${HOME}/${key}`));
      assert.doesNotMatch(metas(en.text), /[가-힣]|nolgether/, `영어 미리보기 /${key}`);
      assert.match(metas(en.text), /VRMR Games/);
      assert.ok(metas(en.text).includes(`https://vrmrgames.com/${key}`));
    }
    // 첫 화면은 사이트마다 다르고, 방 만들기와 방은 같은 대기실을 쓴다
    const lobby = /<div id="app">/;
    const shelf = /id="shelf"/;
    assert.match((await get('/', 'nolgether.com')).text, lobby);
    assert.match((await get('/', 'vrmrgames.com')).text, shelf);
    for (const url of ['/make', '/r/1234']) assert.match((await get(url, 'vrmrgames.com')).text, lobby, url);
    // 놀게더 주소의 /vrmr/ 은 미리보기: 검색에 나오지 않는다
    const early = await get('/vrmr/', 'nolgether.com');
    assert.match(early.text, shelf);
    assert.strictEqual(early.headers['x-robots-tag'], 'noindex');
    assert.strictEqual((await get('/vrmr/', 'vrmrgames.com')).headers.location, '/');
    // 이름이 같은 그림과 앱 정보도 사이트마다 다르다
    assert.strictEqual(JSON.parse((await get('/manifest.webmanifest', 'vrmrgames.com')).text).name, 'VRMR Games');
    assert.strictEqual(JSON.parse((await get('/manifest.webmanifest', 'nolgether.com')).text).name, '놀게더');
    assert.notStrictEqual((await get('/icon-192.png', 'vrmrgames.com')).text, (await get('/icon-192.png', 'nolgether.com')).text);
    // 첫 화면이 부르는 파일과 게임이 모두 있다
    const home = (await get('/', 'vrmrgames.com')).text;
    const list = fs.readFileSync(path.join(__dirname, '..', 'public', 'vrmr', 'home.js'), 'utf8');
    const keys = [...list.matchAll(/\{ key: '([\w-]+)'/g)].map(m => m[1]);
    const arts = [...list.matchAll(/\{ art: '([\w-]+)'/g)].map(m => m[1]);
    assert.ok(keys.length >= 3);
    const files = [
      ...[...home.matchAll(/(?:href|src|srcset)="(\/[^"/][^"]*)"/g)].map(m => m[1]),
      ...keys.flatMap(k => [`/${k}/`, `/covers/${k}.webp`, `/covers/${k}-s.webp`]),
      ...arts.map(a => `/vrmr/img/${a}.webp`),
      '/vrmr/og-image.png',
    ];
    for (const url of files) assert.strictEqual((await get(url, 'vrmrgames.com')).status, 200, url);
    // 비슷하게 꾸민 주소는 놀게더로 본다: 남의 주소가 링크에 들어가지 않게
    for (const host of ['vrmrgames.com.evil.test', 'evil-vrmrgames.com', 'evil.test']) assert.doesNotMatch(metas((await get('/', host)).text), /evil/);

    const join = host => {
      const s = io(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true, extraHeaders: { host } });
      sockets.push(s);
      return s;
    };
    const [a, b] = [join('vrmrgames.com'), join('nolgether.com')];
    const first = state(a);
    const { code } = await call(a, 'room:create', { name: 'Mina', token: 'site-test-token-a', kind: 'vr', gameKey: 'puzzle' });
    const mine = await first;
    assert.strictEqual(mine.joinUrl, `https://vrmrgames.com/r/${code}`);
    assert.strictEqual(mine.screenUrl, `https://vrmrgames.com/screen/${code}`);
    // VR·MR 방의 게임에는 모두 영어가 있다
    for (const g of mine.catalog.games.filter(g => g.kinds.includes('vr'))) assert.ok(g.en && !/[가-힣]/.test(JSON.stringify(g.en)), g.key);

    const invited = await get(`/r/${code}`, 'vrmrgames.com');
    assert.match(metas(invited.text), /Mina invited you to play/);
    assert.ok(metas(invited.text).includes('https://vrmrgames.com/covers/puzzle.webp'));
    assert.match(metas((await get(`/r/${code}`, 'nolgether.com')).text), /Mina님이 놀게더에 초대했어요/);
    assert.strictEqual(JSON.parse((await get(`/api/room/${code}`, 'vrmrgames.com')).text).gameKey, 'puzzle');

    // 같은 방에 다른 사이트로 들어온 사람은 자기 사이트의 링크를 본다
    const second = state(b);
    assert.ok((await call(b, 'room:join', { code, name: '하나', token: 'site-test-token-b' })).ok);
    assert.strictEqual((await second).joinUrl, `${HOME}/r/${code}`);
    console.log('✓ 두 사이트: 미리보기, 초대 링크, 영어가 있는 게임, 첫 화면');
  } finally {
    for (const s of sockets) s.disconnect();
    child.removeAllListeners('exit');
    child.kill();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
