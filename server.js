'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const openRooms = require('./rooms');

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
// 방의 종류(모여서 놀기, 멀리서 놀기, VR·MR)와 처음에 골라져 있는 게임. 대기실에는 그 종류의 게임만 보인다 (게임마다 info.kinds).
const KINDS = { meet: 'chosung', online: 'chosung', vr: 'alkkagi' };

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

// 잠시 숨긴 게임 (2026-12-19 사용자: 손볼 때까지 목록에서 뺌). 다시 보이려면 여기서 지우면 된다.
const HIDDEN_GAMES = new Set(['mafia', 'ghost']);

const app = express();
const server = http.createServer(app);
const { io, rooms, catalog } = openRooms({ app, server, games: GAMES, hidden: HIDDEN_GAMES, kinds: KINDS, urlFor: () => PUBLIC_URL });
const PUBLIC_DIR = path.join(__dirname, 'public');

// 카톡 등 메신저는 스크립트를 실행하지 않고 HTML의 미리보기 태그만 읽으므로, 서버에서 넣어준다.
const INDEX_TEMPLATE = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
const DEFAULT_PREVIEW = {
  title: '놀게더 - 링크 하나로 다 같이 하는 파티게임',
  description: '초성 배틀, 라이어 게임, 나는 누구게?, 밸런스 게임, 대세를 따르라, 이미지 게임, 눈치 게임, 비밀결사, 텔레파시, 우리 얼마나 알까. 앱 설치 없이 링크로 바로 시작해요.',
};

function escapeAttr(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function previewFor(reqPath, code) {
  const room = code && rooms.get(code);
  const host = room && room.players.find(p => p.id === room.hostId && !p.left);
  const url = `${PUBLIC_URL}${reqPath}`;
  if (!host) return { ...DEFAULT_PREVIEW, url };
  return {
    title: `${host.name}님이 놀게더에 초대했어요`,
    description: `방 코드 ${code} · 링크를 누르면 설치 없이 바로 참여해요. 지금 함께 놀아요!`,
    url,
  };
}

function metaTags(p) {
  const image = `${PUBLIC_URL}/og-image.png?v=2`; // 그림을 바꾸면 v도 올린다: 메신저가 예전 그림을 기억한다
  return [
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
  ].map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeAttr(value)}">`).join('\n  ');
}

function renderIndex(req, res) {
  const code = /^\d{4}$/.test(req.params.code || '') ? req.params.code : null;
  const tags = metaTags(previewFor(code ? `/r/${code}` : '/', code));
  res.set('Cache-Control', 'no-cache');
  // 홈페이지가 연결을 기다리지 않고 바로 게임을 보여줄 수 있게, 보이는 게임 목록을 함께 넣는다.
  const list = `<script type="application/json" id="game-list">${JSON.stringify(catalog.games).replace(/</g, '\\u003c')}</script>`;
  res.type('html').send(INDEX_TEMPLATE.replace('<!--META-->', () => `${tags}\n  ${list}`));
}

app.disable('x-powered-by');
// VRMR Games(vrmrgames.com)는 따로 된 사이트다 (../vrmrgames). 미리 보던 주소로 온 사람을 보내 준다.
app.get('/vrmr', (req, res) => res.redirect(302, 'https://vrmrgames.web.app/'));
app.get(['/', '/index.html', '/r/:code', '/screen/:code'], renderIndex);
// 자기 화면이 있는 게임(혼합현실·폰·PC). 저마다 자기 폴더에서 따로 만들어 public/ 에 넣어 둔 화면을 그대로 내보낸다.
const sendPage = (res, template, preview) => {
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(template.replace('<!--META-->', () => metaTags(preview)));
};
const readPage = file => fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
const OWN_PAGES = {
  alkkagi: { title: '알까기 - 놀게더', description: '돌을 튕겨 상대 돌을 모두 떨어뜨려요. 친구와 넷까지, 컴퓨터와도. VR·폰·PC에서 설치 없이 바로.' },
  puzzle: { title: '동물 퍼즐 깨기 - 놀게더', description: '동물을 셋씩 모아 서른 단계를 깨요. 백호, 용, 불사조, 구미호가 도와줘요. 친구와 1:1, 컴퓨터와도. VR·폰·PC에서 설치 없이 바로.' },
  nap: { title: '동물 쌓기 - 놀게더', description: '졸린 동물을 바구니에 눕히고, 같은 동물끼리 모아 더 큰 동물로 키워요. 혼자 바로 하고, 친구와 3분 대결도. VR·폰·PC에서 설치 없이 바로.' },
};
for (const [key, page] of Object.entries(OWN_PAGES)) {
  const template = readPage(`${key}/index.html`);
  app.get([`/${key}`, `/${key}/index.html`], (req, res) => {
    if (req.path === `/${key}`) return res.redirect(302, `/${key}/`); // 끝의 / 가 없으면 화면 속 파일을 못 찾는다
    sendPage(res, template, { ...page, url: `${PUBLIC_URL}/${key}/` });
  });
  // 방에서 그 게임을 하는 동안의 판. 하고 있지 않은 방이면(예전 초대 링크도) 대기실로 보낸다.
  app.get(`/${key}/r/:code`, (req, res) => {
    const { code } = req.params;
    const room = rooms.get(code);
    if (!room || !room.game || room.game.key !== key) {
      return res.redirect(302, `/r/${encodeURIComponent(code)}${new URL(req.url, 'http://x').search}`);
    }
    sendPage(res, template, previewFor(`/r/${code}`, code));
  });
}
// 시험 중인 놀이: 첫 화면에는 안 걸고 주소로만 열린다 (화면에 noindex). 정식으로 걸 때 OWN_PAGES로 옮긴다.
const BALLOON_TEMPLATE = readPage('balloon/index.html');
app.get(['/balloon', '/balloon/index.html'], (req, res) => {
  if (req.path === '/balloon') return res.redirect(302, '/balloon/');
  sendPage(res, BALLOON_TEMPLATE, {});
});
const DRAGON_TEMPLATE = readPage('puzzle/dragon.html');
app.get('/puzzle/dragon.html', (req, res) => sendPage(res, DRAGON_TEMPLATE, {
  title: '용 미리보기 - 놀게더',
  description: '책상 위로 솟아오르는 용. 폰·PC로 보고, Quest에서는 내 책상 위에서.',
  url: `${PUBLIC_URL}/puzzle/dragon.html`,
}));
app.use(express.static(PUBLIC_DIR, { index: false }));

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
