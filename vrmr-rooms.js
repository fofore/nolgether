'use strict';

// VRMR Games(vrmrgames.com)의 방 서버. 화면은 다른 곳(Firebase, ../vrmrgames)에 있고, 여기는 친구와 하는 방만 맡는다.
// 놀게더와는 따로 돌아서 두 사이트의 방은 섞이지 않는다. 실행: node vrmr-rooms.js
const http = require('http');
const express = require('express');
const openRooms = require('./rooms');

const PORT = Number(process.env.PORT) || 3100;
const HOME = process.env.SITE_URL || 'https://vrmrgames.com';
const OURS = /^https:\/\/((www\.)?vrmrgames\.com|vrmrgames\.(web\.app|firebaseapp\.com))$/;
const HERE = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/; // 이 컴퓨터에서 시험할 때만
const allowed = origin => OURS.test(origin) || (!process.env.RENDER && HERE.test(origin));

// 초대 링크와 QR은 그 사람이 보고 있는 사이트의 주소로. 모르는 곳이면 우리 사이트로.
function urlFor(headers) {
  let from = headers.origin;
  if (!from && headers.referer) try { from = new URL(headers.referer).origin; } catch { /* 이상한 주소 */ }
  return from && allowed(from) ? from : HOME;
}

const app = express();
const server = http.createServer(app);
app.disable('x-powered-by');
app.use((req, res, next) => {
  const { origin } = req.headers;
  res.vary('Origin');
  if (origin && allowed(origin)) res.set('Access-Control-Allow-Origin', origin);
  next();
});
app.get('/', (req, res) => res.redirect(302, HOME));

const { io } = openRooms({
  app,
  server,
  games: {
    alkkagi: require('./games/alkkagi').duo, // 둘까지만
    puzzle: require('./games/puzzle'),
    nap: require('./games/nap'),
  },
  kinds: { vr: 'alkkagi' },
  urlFor,
  sockets: {
    cors: { origin: (origin, done) => done(null, !origin || allowed(origin)) },
    allowRequest: (req, done) => done(null, !req.headers.origin || allowed(req.headers.origin)), // cors만으로는 웹소켓이 걸러지지 않는다
  },
});

process.on('SIGTERM', () => {
  io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});

server.listen(PORT, '0.0.0.0', () => console.log(`VRMR Games 방 서버 실행 중: http://localhost:${PORT}`));
