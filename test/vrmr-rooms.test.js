'use strict';

// VRMR Games(따로 된 사이트)의 방 서버: 우리 사이트에서 온 사람만 받고, 초대 링크는 그 사이트의 주소로 준다.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');

const PORT = 3992;
const AT = `http://localhost:${PORT}`;
const child = spawn(process.execPath, [path.join(__dirname, '..', 'vrmr-rooms.js')], {
  env: { ...process.env, PORT: String(PORT), RENDER: 'true' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const up = new Promise((resolve, reject) => {
  child.stdout.on('data', d => { if (String(d).includes('방 서버 실행 중')) resolve(); });
  child.on('exit', code => reject(new Error(`server exited ${code}`)));
});
const call = (s, event, msg) => new Promise((resolve, reject) => s.timeout(4000).emit(event, msg, (err, a) => (err ? reject(new Error(event)) : resolve(a))));
const state = s => new Promise(resolve => s.once('state', resolve));

async function main() {
  await up;
  const sockets = [];
  const join = (origin, options) => {
    const s = io(AT, { transports: ['websocket'], forceNew: true, extraHeaders: { origin }, ...options });
    sockets.push(s);
    return s;
  };
  try {
    const [a, b] = [join('https://vrmrgames.com'), join('https://vrmrgames.web.app')];
    const first = state(a);
    const { code } = await call(a, 'room:create', { name: 'Mina', token: 'site-test-token-a', gameKey: 'puzzle' });
    const mine = await first;
    assert.strictEqual(mine.joinUrl, `https://vrmrgames.com/r/${code}`);
    assert.strictEqual(mine.screenUrl, `https://vrmrgames.com/screen/${code}`);
    assert.strictEqual(mine.kind, 'vr');
    assert.deepStrictEqual(mine.catalog.games.map(g => g.key), ['alkkagi', 'puzzle', 'nap']);
    for (const g of mine.catalog.games) assert.ok(g.en && !/[가-힣]/.test(JSON.stringify(g.en)), g.key);

    const second = state(b);
    assert.ok((await call(b, 'room:join', { code, name: 'Sam', token: 'site-test-token-b' })).ok);
    assert.strictEqual((await second).joinUrl, `https://vrmrgames.web.app/r/${code}`);

    const ask = (url, headers) => fetch(AT + url, { headers, redirect: 'manual' });
    const room = await ask(`/api/room/${code}`, { origin: 'https://vrmrgames.com' });
    assert.strictEqual(room.headers.get('access-control-allow-origin'), 'https://vrmrgames.com');
    assert.strictEqual((await room.json()).gameKey, 'puzzle');
    const qr = await ask(`/qr/${code}.svg`, { referer: 'https://vrmrgames.com/r/1' });
    assert.match(qr.headers.get('content-type'), /svg/);
    assert.strictEqual((await (await ask('/healthz')).json()).rooms, 1);

    // 비슷하게 꾸민 주소는 받지 않는다
    for (const origin of ['https://evil.test', 'https://vrmrgames.com.evil.test', 'https://evil-vrmrgames.com', 'http://vrmrgames.com', 'http://localhost:5300']) {
      assert.strictEqual((await ask(`/api/room/${code}`, { origin })).headers.get('access-control-allow-origin'), null, origin);
      const s = join(origin, { reconnection: false });
      await assert.rejects(new Promise((resolve, reject) => { s.on('connect', resolve); s.on('connect_error', reject); }), undefined, origin);
    }
    console.log('✓ VRMR Games 방 서버: 받아 주는 주소, 초대 링크, 게임 셋');
  } finally {
    for (const s of sockets) s.disconnect();
    child.removeAllListeners('exit');
    child.kill();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
