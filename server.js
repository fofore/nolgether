'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const GAMES = {
  chosung: require('./games/chosung'),
  liar: require('./games/liar'),
  mafia: require('./games/mafia'),
  whoami: require('./games/whoami'),
  balance: require('./games/balance'),
  majority: require('./games/majority'),
  image: require('./games/image'),
  nunchi: require('./games/nunchi'),
  society: require('./games/society'),
  ghost: require('./games/ghost'),
  telepathy: require('./games/telepathy'),
  weknow: require('./games/weknow'),
  alkkagi: require('./games/alkkagi'),
  puzzle: require('./games/puzzle'),
  nap: require('./games/nap'),
};

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 30;
const MAX_ROOMS = 2000;
const CREATE_WINDOW_MS = 10 * 60 * 1000;
const CREATE_MAX_PER_IP = 20;
const HOST_GRACE_MS = 15000;
// 연결이 끊겨도 이 시간 동안은 게임에 남아 있는 것으로 본다 (카톡에 잠깐 갔다 오기, 새로 고침).
const PRESENCE_GRACE_MS = Number(process.env.PRESENCE_GRACE_MS) || 20000;
const ROOM_TTL_MS = Number(process.env.ROOM_TTL_MS) || 3 * 60 * 60 * 1000;
// 저장하지 않고 바로 전하는 소식(game:signal)을 한 연결이 보낼 수 있는 양: 한꺼번에 burst개, 그 뒤로 1초에 rate개
const SIGNAL = { burst: 50, rate: 30 };
// 방의 종류(모여서 놀기, 멀리서 놀기, VR·MR)와 처음에 골라져 있는 게임. 대기실에는 그 종류의 게임만 보인다 (게임마다 info.kinds).
const KINDS = { meet: 'chosung', online: 'chosung', vr: 'alkkagi' };
// 참가자 색: 어두운 바탕에서 서로 잘 구분되는 차분한 색. 앞에서부터 차례로 쓴다.
const COLORS = [
  '#F0875F', '#6AAAF2', '#5FB04E', '#F3D46E', '#B07BE8', '#DC5A94',
  '#2B98A6', '#AD7F5A', '#6A6FDD', '#F2BFDA', '#B3C24A', '#CBD3DC',
];
const BANNED_WORDS = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '개새', 'fuck', 'shit'];

// 같은 Wi-Fi의 폰이 접속할 수 있도록 PC의 내부망 주소를 찾는다.
function lanAddresses() {
  const found = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal) found.push(a.address);
    }
  }
  const rank = ip => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return found.sort((a, b) => rank(a) - rank(b));
}

// 초대 링크와 QR에 쓸 주소. 직접 지정 > 호스팅 서비스가 알려주는 주소 > 내부망 주소 순.
const DEPLOYED_URL = process.env.PUBLIC_URL
  || process.env.RENDER_EXTERNAL_URL
  || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`)
  || null;
const PUBLIC_URL = (DEPLOYED_URL || `http://${lanAddresses()[0] || 'localhost'}:${PORT}`).replace(/\/$/, '');

// 같은 서버를 두 사이트가 함께 쓴다: 놀게더(한국어)와 VRMR Games(vrmrgames.com, 영어, VR·MR 게임). 누가 어느 주소로 왔는지로 안다.
// 링크와 QR은 보는 사람이 있는 사이트의 주소로 준다.
const NOLGETHER = { name: '놀게더', url: PUBLIC_URL, vrmr: false };
const VRMR = { name: 'VRMR Games', url: 'https://vrmrgames.com', vrmr: true };
function siteOf(host) {
  if (/^(www\.)?vrmrgames\.com$/.test(host)) return VRMR;
  if (/^vrmrgames\.localhost(:\d+)?$/.test(host)) return { ...VRMR, url: `http://${host}` }; // 이 컴퓨터에서 볼 때
  return NOLGETHER;
}
const siteOfSocket = socket => siteOf(socket && socket.handshake.headers.host);

// 잠시 숨긴 게임 (2026-12-19 사용자: 손볼 때까지 목록에서 뺌). 다시 보이려면 여기서 지우면 된다.
const HIDDEN_GAMES = new Set(['mafia', 'ghost']);

const CATALOG = {
  games: Object.entries(GAMES).filter(([key]) => !HIDDEN_GAMES.has(key)).map(([, g]) => g.info),
  ...Object.fromEntries(Object.entries(GAMES).map(([key, g]) => [key, g.catalog])),
};

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 16 * 1024 });
const PUBLIC_DIR = path.join(__dirname, 'public');

// 카톡 등 메신저는 스크립트를 실행하지 않고 HTML의 미리보기 태그만 읽으므로, 서버에서 넣어준다.
const INDEX_TEMPLATE = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
const DEFAULT_PREVIEW = {
  title: '놀게더 - 링크 하나로 다 같이 하는 파티게임',
  description: '초성 배틀, 라이어 게임, 나는 누구게?, 밸런스 게임, 대세를 따르라, 이미지 게임, 눈치 게임, 비밀결사, 텔레파시, 우리 얼마나 알까. 앱 설치 없이 링크로 바로 시작해요.',
};
const VRMR_PREVIEW = {
  title: 'VRMR Games - VR and MR games. Nothing to install',
  description: 'Type the address in your VR browser and play. Also on mobile and PC.',
  image: '/vrmr/og-image.png',
};

function escapeAttr(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function previewFor(site, reqPath, code) {
  const room = code && rooms.get(code);
  const host = room && room.players.find(p => p.id === room.hostId && !p.left);
  const url = `${site.url}${reqPath}`;
  if (!host) return { ...(site.vrmr ? VRMR_PREVIEW : DEFAULT_PREVIEW), url };
  if (site.vrmr) {
    return {
      title: `${host.name} invited you to play`,
      description: `Room code ${code}. Open the link and join. Nothing to install.`,
      image: `/covers/${GAMES[room.game ? room.game.key : room.gameKey].info.key}.webp`,
      url,
    };
  }
  return {
    title: `${host.name}님이 놀게더에 초대했어요`,
    description: `방 코드 ${code} · 링크를 누르면 설치 없이 바로 참여해요. 지금 함께 놀아요!`,
    url,
  };
}

function metaTags(site, p) {
  if (site.vrmr) return metaHtml(vrmrTags(site, p));
  const image = `${PUBLIC_URL}/og-image.png?v=2`; // 그림을 바꾸면 v도 올린다: 메신저가 예전 그림을 기억한다
  return metaHtml([
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', '놀게더'],
    ['property', 'og:locale', 'ko_KR'],
    ['property', 'og:title', p.title],
    ['property', 'og:description', p.description],
    ['property', 'og:url', p.url],
    ['property', 'og:image', image],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', '놀게더 - 링크 하나로 다 같이 하는 파티게임'],
    ['name', 'description', p.description],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', p.title],
    ['name', 'twitter:description', p.description],
    ['name', 'twitter:image', image],
  ]);
}

// 그림은 그 게임의 표지, 첫 화면은 사이트의 그림
function vrmrTags(site, p) {
  return [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', site.name],
    ['property', 'og:locale', 'en_US'],
    ['property', 'og:title', p.title],
    ['property', 'og:description', p.description],
    ['property', 'og:url', p.url],
    ...(p.image ? [['property', 'og:image', `${site.url}${p.image}`]] : []),
    ['name', 'description', p.description],
    ['name', 'twitter:card', p.image ? 'summary_large_image' : 'summary'],
  ];
}

function metaHtml(tags) {
  return tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeAttr(value)}">`).join('\n  ');
}

function renderIndex(req, res) {
  const code = /^\d{4}$/.test(req.params.code || '') ? req.params.code : null;
  const site = siteOf(req.headers.host);
  const tags = metaTags(site, previewFor(site, code ? `/r/${code}` : '/', code));
  res.set('Cache-Control', 'no-cache');
  // 홈페이지가 연결을 기다리지 않고 바로 게임을 보여줄 수 있게, 보이는 게임 목록을 함께 넣는다.
  const list = `<script type="application/json" id="game-list">${JSON.stringify(CATALOG.games).replace(/</g, '\\u003c')}</script>`;
  res.type('html').send(INDEX_TEMPLATE.replace('<!--META-->', () => `${tags}\n  ${list}`));
}

app.disable('x-powered-by');
app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size }));
// VRMR Games의 첫 화면은 따로 있다 (public/vrmr). 주소를 연결하기 전에는 놀게더 주소의 /vrmr/ 에서 미리 본다: 검색에는 나오지 않게.
const VRMR_HOME = fs.readFileSync(path.join(PUBLIC_DIR, 'vrmr', 'index.html'), 'utf8');
const vrmrOnly = fn => (req, res, next) => (siteOf(req.headers.host).vrmr ? fn(req, res) : next());
app.get(['/', '/index.html'], vrmrOnly((req, res) => {
  const site = siteOf(req.headers.host);
  sendPage(res, VRMR_HOME, site, previewFor(site, '/', null));
}));
app.get(['/vrmr', '/vrmr/index.html'], vrmrOnly((req, res) => res.redirect(302, '/')), (req, res) => {
  res.set('X-Robots-Tag', 'noindex');
  sendPage(res, VRMR_HOME, VRMR, previewFor(VRMR, '/', null));
});
// 어느 화면이나 같은 이름으로 부르는 그림을 VRMR Games의 것으로
app.get(['/favicon-32.png', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/og-image.png', '/manifest.webmanifest'],
  vrmrOnly((req, res) => res.sendFile(path.join(PUBLIC_DIR, 'vrmr', req.path))));
// /make 는 방 만들기 (VRMR Games의 / 에는 대기실 화면이 없어서 따로 연다)
app.get(['/', '/index.html', '/make', '/r/:code', '/screen/:code'], renderIndex);
// 초대 링크로 들어온 사람에게 보여줄 방 정보. 누구나 볼 수 있는 내용(방장 이름, 인원, 게임)만 준다.
app.get('/api/room/:code', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const room = rooms.get(req.params.code);
  if (!room) return res.status(404).json({ exists: false });
  const host = activePlayers(room).find(p => p.id === room.hostId);
  const game = GAMES[room.game ? room.game.key : room.gameKey];
  res.json({
    exists: true,
    hostName: host ? host.name : null,
    count: activePlayers(room).length,
    gameKey: game.info.key,
    gameTitle: game.info.title,
    playing: Boolean(room.game),
  });
});
// 자기 화면이 있는 게임(혼합현실·폰·PC). 저마다 자기 폴더에서 따로 만들어 public/ 에 넣어 둔 화면을 그대로 내보낸다.
const sendPage = (res, template, site, preview) => {
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(template.replace('<!--META-->', () => metaTags(site, preview)));
};
const readPage = file => fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
const OWN_PAGES = {
  alkkagi: { title: '알까기 - 놀게더', description: '돌을 튕겨 상대 돌을 모두 떨어뜨려요. 친구와 넷까지, 컴퓨터와도. VR·폰·PC에서 설치 없이 바로.', en: ['Alkkagi', 'Flick your stones and knock the others off the board. Up to 4 players, or play the computer.'] },
  puzzle: { title: '동물 퍼즐 깨기 - 놀게더', description: '동물을 셋씩 모아 서른 단계를 깨요. 백호, 용, 불사조, 구미호가 도와줘요. 친구와 1:1, 컴퓨터와도. VR·폰·PC에서 설치 없이 바로.', en: ['Animal Match', 'Match three animals and clear 30 levels with the tiger, dragon, phoenix and fox. Duel a friend or the computer.'] },
  nap: { title: '동물 쌓기 - 놀게더', description: '졸린 동물을 바구니에 눕히고, 같은 동물끼리 모아 더 큰 동물로 키워요. 혼자 바로 하고, 친구와 3분 대결도. VR·폰·PC에서 설치 없이 바로.', en: ['Animal Stack', 'Tuck sleepy animals into a basket and join two of a kind into a bigger one. Solo, or 3 minutes with friends.'] },
};
for (const [key, page] of Object.entries(OWN_PAGES)) {
  const template = readPage(`${key}/index.html`);
  app.get([`/${key}`, `/${key}/index.html`], (req, res) => {
    if (req.path === `/${key}`) return res.redirect(302, `/${key}/`); // 끝의 / 가 없으면 화면 속 파일을 못 찾는다
    const site = siteOf(req.headers.host);
    const [title, line] = page.en;
    sendPage(res, template, site, {
      ...(site.vrmr ? { title: `${title} - ${site.name}`, description: `${line} In MR, on mobile and PC. Nothing to install.`, image: `/covers/${key}.webp` } : page),
      url: `${site.url}/${key}/`,
    });
  });
  // 방에서 그 게임을 하는 동안의 판. 하고 있지 않은 방이면(예전 초대 링크도) 대기실로 보낸다.
  app.get(`/${key}/r/:code`, (req, res) => {
    const { code } = req.params;
    const room = rooms.get(code);
    if (!room || !room.game || room.game.key !== key) {
      return res.redirect(302, `/r/${encodeURIComponent(code)}${new URL(req.url, 'http://x').search}`);
    }
    const site = siteOf(req.headers.host);
    sendPage(res, template, site, previewFor(site, `/r/${code}`, code));
  });
}
const DRAGON_TEMPLATE = readPage('puzzle/dragon.html');
app.get('/puzzle/dragon.html', (req, res) => sendPage(res, DRAGON_TEMPLATE, NOLGETHER, {
  title: '용 미리보기 - 놀게더',
  description: '책상 위로 솟아오르는 용. 폰·PC로 보고, Quest에서는 내 책상 위에서.',
  url: `${PUBLIC_URL}/puzzle/dragon.html`,
}));
app.use(express.static(PUBLIC_DIR, { index: false }));
app.get('/qr/:code.svg', async (req, res) => {
  if (!/^\d{4}$/.test(req.params.code)) return res.sendStatus(404);
  const svg = await QRCode.toString(joinUrl(siteOf(req.headers.host), req.params.code), {
    type: 'svg',
    margin: 1,
    color: { dark: '#2B2118', light: '#FFFFFF' },
  });
  res.type('image/svg+xml').send(svg);
});

// ---------------------------------------------------------------- rooms

const rooms = new Map(); // code -> room
const bindings = new Map(); // socket.id -> { code, playerId } | { code, screen: true }
const createLog = new Map(); // ip -> 최근 방 생성 시각들

function isFull() {
  return rooms.size >= MAX_ROOMS;
}

// 호스팅 서비스의 프록시가 맨 뒤에 실제 접속 IP를 붙인다. 앞쪽 값은 사용자가 꾸며낼 수 있다.
function clientIp(socket) {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',').pop().trim();
  return socket.handshake.address;
}

function allowCreate(ip) {
  const now = Date.now();
  const recent = (createLog.get(ip) || []).filter(t => now - t < CREATE_WINDOW_MS);
  const allowed = recent.length < CREATE_MAX_PER_IP;
  if (allowed) recent.push(now);
  createLog.set(ip, recent);
  return allowed;
}

function joinUrl(site, code) {
  return `${site.url}/r/${code}`;
}

function newCode() {
  let code;
  do code = String(1000 + Math.floor(Math.random() * 9000));
  while (rooms.has(code));
  return code;
}

function createRoom(kind, gameKey) {
  const room = {
    code: newCode(),
    players: [],
    hostId: null,
    kind,
    gameKey: inKind(gameKey, kind) ? gameKey : KINDS[kind],
    settings: Object.fromEntries(Object.entries(GAMES).map(([k, g]) => [k, { ...g.defaultSettings }])),
    game: null,
    screens: new Set(),
    hostTimer: null,
    lastActive: Date.now(),
  };
  rooms.set(room.code, room);
  return room;
}

function inKind(gameKey, kind) {
  return Object.hasOwn(GAMES, gameKey) && GAMES[gameKey].info.kinds.includes(kind);
}

function deleteRoom(room) {
  if (room.game) GAMES[room.game.key].dispose(room.game);
  clearTimeout(room.hostTimer);
  rooms.delete(room.code);
}

function activePlayers(room) {
  return room.players.filter(p => !p.left);
}

// 글의 방향을 뒤집거나 안 보이는 글자는 이름에서 뺀다.
const HIDDEN_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069]/g; // eslint-disable-line no-control-regex

function cleanName(raw) {
  const name = (typeof raw === 'string' ? raw : '').replace(/\s+/g, ' ').replace(HIDDEN_CHARS, '').trim().slice(0, 10);
  return name.replace(/[\uD800-\uDBFF]$/, '').trim(); // 열 글자에서 그림 글자가 반으로 잘렸으면
}

function nameError(room, name) {
  if (!name) return '닉네임을 입력해 주세요.';
  const compact = name.toLowerCase().replace(/\s/g, '');
  if (BANNED_WORDS.some(w => compact.includes(w))) return '사용할 수 없는 닉네임이에요.';
  if (activePlayers(room).some(p => p.name === name)) return '이미 같은 닉네임이 있어요.';
  return null;
}

function cleanToken(raw) {
  const token = String(raw || '').slice(0, 64);
  return /^[\w-]{8,64}$/.test(token) ? token : null;
}

function addPlayer(room, name, token, socket) {
  const used = new Set(activePlayers(room).map(p => p.color));
  const player = {
    id: crypto.randomBytes(4).toString('hex'),
    token,
    name,
    color: COLORS.find(c => !used.has(c)) || COLORS[room.players.length % COLORS.length],
    socketId: null,
    connected: false,
    left: false,
  };
  room.players.push(player);
  if (!room.hostId) room.hostId = player.id;
  attach(socket, room, player);
  return player;
}

function attach(socket, room, player) {
  unbind(socket);
  const previous = player.socketId && io.sockets.sockets.get(player.socketId);
  if (previous && previous.id !== socket.id) {
    bindings.delete(previous.id);
    previous.leave(room.code);
    previous.emit('replaced');
  }
  player.socketId = socket.id;
  player.connected = true;
  clearTimeout(player.awayTimer);
  player.awayTimer = null;
  player.awayAt = null;
  bindings.set(socket.id, { code: room.code, playerId: player.id });
  socket.join(room.code);
  if (room.hostId === player.id && room.hostTimer) {
    clearTimeout(room.hostTimer);
    room.hostTimer = null;
  }
}

// 소켓이 다른 방으로 옮겨갈 때 이전 방과의 연결을 정리한다.
function unbind(socket) {
  const b = bindings.get(socket.id);
  if (!b) return;
  bindings.delete(socket.id);
  socket.leave(b.code);
  const room = rooms.get(b.code);
  if (!room) return;
  if (b.screen) {
    room.screens.delete(socket.id);
    return;
  }
  const player = room.players.find(p => p.id === b.playerId);
  if (player && player.socketId === socket.id) {
    player.connected = false;
    if (room.hostId === player.id) scheduleHostTransfer(room);
    // 게임에서는 바로 빼지 않고 잠깐 기다린다. 그 안에 돌아오면 아무 일도 없던 것처럼 이어간다.
    player.awayAt = Date.now();
    clearTimeout(player.awayTimer);
    player.awayTimer = setTimeout(() => {
      player.awayTimer = null;
      if (player.connected || !rooms.has(room.code)) return;
      notifyPresence(room);
      sync(room);
    }, PRESENCE_GRACE_MS);
    sync(room);
  }
}

function removePlayer(room, player) {
  player.connected = false;
  player.socketId = null;
  clearTimeout(player.awayTimer);
  player.awayTimer = null;
  player.awayAt = null;
  if (room.game) player.left = true; // 진행 중인 게임 기록(이름, 점수)은 남겨둔다
  else room.players = room.players.filter(p => p !== player);
  if (room.hostId === player.id) transferHost(room);
  if (activePlayers(room).length === 0 && room.screens.size === 0) return deleteRoom(room);
  notifyPresence(room);
}

function transferHost(room) {
  const next = activePlayers(room).find(p => p.connected) || activePlayers(room)[0];
  room.hostId = next ? next.id : null;
}

function scheduleHostTransfer(room) {
  clearTimeout(room.hostTimer);
  room.hostTimer = setTimeout(() => {
    room.hostTimer = null;
    const host = room.players.find(p => p.id === room.hostId);
    if (!host || !host.connected) {
      transferHost(room);
      sync(room);
    }
  }, HOST_GRACE_MS);
}

function purgeLeft(room) {
  room.players = room.players.filter(p => !p.left);
}

function notifyPresence(room) {
  if (room.game) GAMES[room.game.key].onPresence(room.game, ctxFor(room));
}

function startGame(room) {
  purgeLeft(room);
  const mod = GAMES[room.gameKey];
  room.game = mod.create(ctxFor(room), room.settings[room.gameKey]);
  room.game.key = room.gameKey;
}

function endGame(room) {
  if (!room.game) return;
  GAMES[room.game.key].dispose(room.game);
  room.game = null;
  purgeLeft(room);
}

// 연결돼 있거나, 끊긴 지 얼마 안 돼서 돌아올 수 있는 사람
function isPresent(p) {
  return p.connected || (p.awayAt !== null && p.awayAt !== undefined && Date.now() - p.awayAt < PRESENCE_GRACE_MS);
}

function ctxFor(room) {
  return {
    room,
    connected: () => activePlayers(room).filter(isPresent),
    isConnected: id => activePlayers(room).some(p => p.id === id && isPresent(p)),
    isAway: id => activePlayers(room).some(p => p.id === id && !p.connected && isPresent(p)),
    sync: () => sync(room),
    end: () => endGame(room),
  };
}

function viewFor(room, playerId, site) {
  const me = playerId ? room.players.find(p => p.id === playerId) : null;
  return {
    now: Date.now(),
    code: room.code,
    joinUrl: joinUrl(site, room.code),
    screenUrl: `${site.url}/screen/${room.code}`,
    me: me ? { id: me.id, name: me.name, isHost: room.hostId === me.id } : null,
    hostId: room.hostId,
    kind: room.kind,
    players: activePlayers(room).map(p => ({ id: p.id, name: p.name, color: p.color, connected: p.connected })),
    roster: Object.fromEntries(room.players.map(p => [p.id, { name: p.name, color: p.color }])),
    gameKey: room.gameKey,
    settings: room.settings[room.gameKey],
    // 대기실에서 자리를 미리 보여 주는 게임(알까기, 동물 퍼즐 깨기)
    seating: !room.game && GAMES[room.gameKey].seating ? GAMES[room.gameKey].seating(ctxFor(room), room.settings[room.gameKey]) : null,
    catalog: CATALOG,
    game: room.game ? { key: room.game.key, ...GAMES[room.game.key].view(room.game, ctxFor(room), playerId) } : null,
  };
}

function sync(room) {
  if (!rooms.has(room.code)) return;
  room.lastActive = Date.now();
  for (const p of room.players) {
    if (p.connected && p.socketId) io.to(p.socketId).emit('state', viewFor(room, p.id, siteOfSocket(io.sockets.sockets.get(p.socketId))));
  }
  if (room.screens.size) {
    for (const id of room.screens) io.to(id).emit('state', viewFor(room, null, siteOfSocket(io.sockets.sockets.get(id))));
  }
}

// ---------------------------------------------------------------- sockets

io.on('connection', socket => {
  const current = () => {
    const b = bindings.get(socket.id);
    const room = b && rooms.get(b.code);
    if (!room) return {};
    const player = b.playerId ? activePlayers(room).find(p => p.id === b.playerId) : null;
    return { room, player };
  };

  // 모든 요청은 결과 객체를 ack로 돌려준다. 핸들러가 아무것도 반환하지 않으면 성공.
  const on = (event, handler) => {
    socket.on(event, (msg, ack) => {
      let result;
      try {
        result = handler(msg && typeof msg === 'object' ? msg : {});
      } catch (err) {
        console.error(`[${event}]`, err);
        result = { ok: false, error: '문제가 생겼어요. 다시 시도해 주세요.' };
      }
      if (typeof ack === 'function') ack(result || { ok: true });
    });
  };

  const hostOnly = handler => msg => {
    const { room, player } = current();
    if (!player || room.hostId !== player.id) return { ok: false, error: '방장만 할 수 있어요.' };
    const result = handler(room, player, msg);
    sync(room);
    return result;
  };

  on('room:create', msg => {
    const token = cleanToken(msg.token);
    if (!token) return { ok: false, error: '잘못된 요청이에요.' };
    if (isFull()) return { ok: false, error: '지금은 방을 더 만들 수 없어요. 잠시 후 다시 시도해 주세요.' };
    if (!allowCreate(clientIp(socket))) return { ok: false, error: '방을 너무 많이 만들었어요. 잠시 후 다시 시도해 주세요.' };
    const kind = Object.hasOwn(KINDS, msg.kind) ? msg.kind : 'meet';
    const room = createRoom(kind, msg.gameKey);
    const name = cleanName(msg.name);
    const error = nameError(room, name);
    if (error) {
      deleteRoom(room);
      return { ok: false, error };
    }
    addPlayer(room, name, token, socket);
    sync(room);
    return { ok: true, code: room.code };
  });

  on('room:join', msg => {
    const room = rooms.get(String(msg.code || ''));
    if (!room) return { ok: false, error: '방을 찾을 수 없어요. 코드를 확인해 주세요.' };
    const token = cleanToken(msg.token);
    if (!token) return { ok: false, error: '잘못된 요청이에요.' };
    const existing = activePlayers(room).find(p => p.token === token);
    if (existing) {
      attach(socket, room, existing);
    } else {
      if (activePlayers(room).length >= MAX_PLAYERS) return { ok: false, error: '방이 가득 찼어요.' };
      const name = cleanName(msg.name);
      const error = nameError(room, name);
      if (error) return { ok: false, error };
      addPlayer(room, name, token, socket);
    }
    notifyPresence(room);
    sync(room);
    return { ok: true, code: room.code };
  });

  on('room:resume', msg => {
    const room = rooms.get(String(msg.code || ''));
    const token = cleanToken(msg.token);
    const existing = room && token && activePlayers(room).find(p => p.token === token);
    if (!existing) return { ok: false };
    attach(socket, room, existing);
    notifyPresence(room);
    sync(room);
    return { ok: true, code: room.code };
  });

  on('room:screen', msg => {
    const room = rooms.get(String(msg.code || ''));
    if (!room) return { ok: false, error: '방을 찾을 수 없어요.' };
    unbind(socket);
    room.screens.add(socket.id);
    bindings.set(socket.id, { code: room.code, screen: true });
    socket.join(room.code);
    socket.emit('state', viewFor(room, null, siteOfSocket(socket)));
    return { ok: true };
  });

  on('room:leave', () => {
    const { room, player } = current();
    if (!player) return;
    bindings.delete(socket.id);
    socket.leave(room.code);
    removePlayer(room, player);
    sync(room);
  });

  on('lobby:select', hostOnly((room, host, msg) => {
    if (room.game || !inKind(msg.gameKey, room.kind)) return { ok: false };
    room.gameKey = msg.gameKey;
  }));

  on('lobby:settings', hostOnly((room, host, msg) => {
    if (room.game) return { ok: false };
    const mod = GAMES[room.gameKey];
    room.settings[room.gameKey] = mod.normalizeSettings({ ...room.settings[room.gameKey], ...(msg.settings || {}) });
  }));

  on('game:start', hostOnly(room => {
    if (room.game) return { ok: false, error: '이미 게임이 진행 중이에요.' };
    const { info } = GAMES[room.gameKey];
    const count = activePlayers(room).filter(p => p.connected).length;
    if (count < info.minPlayers) return { ok: false, error: `${info.title}은(는) 최소 ${info.minPlayers}명이 필요해요.` };
    if (info.maxPlayers && !info.watch && count > info.maxPlayers) return { ok: false, error: `${info.title}은(는) ${info.maxPlayers}명만 할 수 있어요.` };
    // 설정에 따라 인원 조건이 달라지는 게임(예: 유령 받아쓰기 팀전)
    const mod = GAMES[room.gameKey];
    const settingError = mod.startError && mod.startError(mod.normalizeSettings(room.settings[room.gameKey] || {}), count);
    if (settingError) return { ok: false, error: settingError };
    startGame(room);
  }));

  on('game:restart', hostOnly(room => {
    if (!room.game || GAMES[room.game.key].info.page) return { ok: false }; // 자기 화면이 있는 게임은 거기서 다시 한다
    const key = room.game.key;
    endGame(room);
    room.gameKey = key;
    startGame(room);
  }));

  on('game:end', hostOnly(room => endGame(room)));

  on('player:kick', hostOnly((room, host, msg) => {
    const target = activePlayers(room).find(p => p.id === msg.playerId);
    if (!target || target.id === host.id) return { ok: false };
    const targetSocket = target.socketId && io.sockets.sockets.get(target.socketId);
    if (targetSocket) {
      bindings.delete(targetSocket.id);
      targetSocket.leave(room.code);
      targetSocket.emit('kicked');
    }
    removePlayer(room, target);
  }));

  on('game:action', msg => {
    const { room, player } = current();
    if (!room || !room.game || !player) return { ok: false };
    const result = GAMES[room.game.key].action(room.game, ctxFor(room), player.id, msg, room.hostId === player.id);
    sync(room);
    return result;
  });

  // 서버의 시각. 화면이 물어본 때와 답을 받은 때로 두 시계의 차이를 안다 (shared/room/link.ts)
  on('clock', () => ({ ok: true, now: Date.now() }));

  // 판 전체를 다시 보내지 않는 소식(알까기의 겨누는 모습, 겨루기의 지금 점수)을 방의 다른 사람들에게 바로 전한다. 너무 잦으면 버린다.
  let budget = SIGNAL.burst;
  let budgetAt = Date.now();
  on('game:signal', msg => {
    const now = Date.now();
    budget = Math.min(SIGNAL.burst, budget + ((now - budgetAt) / 1000) * SIGNAL.rate);
    budgetAt = now;
    const { room, player } = current();
    const mod = room && room.game && GAMES[room.game.key];
    if (budget < 1 || !player || !mod || !mod.signal) return { ok: false };
    budget -= 1;
    const out = mod.signal(room.game, player.id, msg, ctxFor(room));
    if (!out) return { ok: false };
    (out.late ? socket.volatile : socket).to(room.code).emit('game:signal', out.msg);
  });

  socket.on('disconnect', () => unbind(socket));
});

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (now - room.lastActive <= ROOM_TTL_MS) continue;
    deleteRoom(room);
    // 아직 열어 둔 화면은 연결을 끊는다: 스스로 다시 이으면서 방이 없어진 것을 안다
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) io.sockets.sockets.get(id)?.conn.close();
  }
  for (const [ip, times] of createLog) {
    if (!times.some(t => now - t < CREATE_WINDOW_MS)) createLog.delete(ip);
  }
}, Math.min(10 * 60 * 1000, ROOM_TTL_MS / 2)).unref();

// 재배포할 때 호스팅 서비스가 SIGTERM을 보낸다. 열린 연결을 정리하고 종료한다.
process.on('SIGTERM', () => {
  io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`놀게더 서버 실행 중: http://localhost:${PORT}`);
  if (DEPLOYED_URL) {
    console.log(`공개 주소: ${PUBLIC_URL}`);
  } else {
    console.log(`같은 Wi-Fi의 폰에서 접속: ${PUBLIC_URL}`);
    const others = lanAddresses().slice(1);
    if (others.length) console.log(`(다른 네트워크 주소: ${others.map(ip => `http://${ip}:${PORT}`).join(', ')})`);
  }
});
