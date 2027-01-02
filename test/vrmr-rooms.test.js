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

    // 알까기는 둘까지만: 2:2로 바꾸어도 1:1로 남는다
    const duo = mine.catalog.games[0];
    assert.deepStrictEqual([duo.minPlayers, duo.maxPlayers, duo.en.recommended], [2, 2, '1 vs 1']);

    const second = state(b);
    assert.ok((await call(b, 'room:join', { code, name: 'Sam', token: 'site-test-token-b' })).ok);
    assert.strictEqual((await second).joinUrl, `https://vrmrgames.web.app/r/${code}`);

    // 셋이 들어와 2:2를 골라도 둘이서 두고, 나머지는 구경한다
    const c = join('https://vrmrgames.com');
    assert.ok((await call(c, 'room:join', { code, name: 'Kim', token: 'site-test-token-c' })).ok);
    assert.ok((await call(a, 'lobby:select', { gameKey: 'alkkagi' })).ok);
    await call(a, 'lobby:settings', { settings: { mode: 'two' } });
    const playing = new Promise(resolve => a.on('state', st => { if (st.game) resolve(st); }));
    assert.ok((await call(a, 'game:start', {})).ok);
    const { game } = await playing;
    assert.deepStrictEqual([game.seats.length, game.team], [2, false]);

    const ask = (url, headers) => fetch(AT + url, { headers, redirect: 'manual' });
    const room = await ask(`/api/room/${code}`, { origin: 'https://vrmrgames.com' });
    assert.strictEqual(room.headers.get('access-control-allow-origin'), 'https://vrmrgames.com');
    assert.strictEqual((await room.json()).gameKey, 'alkkagi');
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
