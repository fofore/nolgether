'use strict';

// 방: 만들기, 들어오기, 나가기, 게임의 시작과 끝. 놀게더(server.js)와 VRMR Games의 방 서버(vrmr-rooms.js)가 함께 쓴다.
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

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
// 참가자 색: 어두운 바탕에서 서로 잘 구분되는 차분한 색. 앞에서부터 차례로 쓴다.
const COLORS = [
  '#F0875F', '#6AAAF2', '#5FB04E', '#F3D46E', '#B07BE8', '#DC5A94',
  '#2B98A6', '#AD7F5A', '#6A6FDD', '#F2BFDA', '#B3C24A', '#CBD3DC',
];
const BANNED_WORDS = ['시발', '씨발', 'ㅅㅂ', '병신', 'ㅂㅅ', '좆', '개새', 'fuck', 'shit'];

/**
 * @param {object} o
 * @param o.app, o.server  express와 그 http 서버
 * @param o.games   { 게임: 모듈 }
 * @param o.hidden  대기실에 보이지 않을 게임 (Set)
 * @param o.kinds   { 방의 종류: 처음에 골라져 있는 게임 }. 첫째가 기본. 대기실에는 그 종류의 게임만 보인다 (게임마다 info.kinds)
 * @param o.urlFor  (요청의 headers) => 그 사람이 있는 사이트의 주소. 초대 링크와 QR에 쓴다
 * @param o.sockets socket.io에 더 줄 것 (화면이 다른 주소에 있을 때 받아 줄 주소들)
 */
module.exports = function openRooms({ app, server, games, hidden = new Set(), kinds, urlFor, sockets }) {
  const io = new Server(server, { maxHttpBufferSize: 16 * 1024, ...sockets });
  const catalog = {
    games: Object.entries(games).filter(([key]) => !hidden.has(key)).map(([, g]) => g.info),
    ...Object.fromEntries(Object.entries(games).map(([key, g]) => [key, g.catalog])),
  };
  // 시험 중인 게임(info.test)은 그 게임의 화면에서 만든 방에서만, 골라져 있는 동안 목록에 있다
  const catalogFor = room => ({ ...catalog, games: catalog.games.filter(g => !g.test || g.key === room.gameKey) });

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
      gameKey: inKind(gameKey, kind) ? gameKey : kinds[kind],
      settings: Object.fromEntries(Object.entries(games).map(([k, g]) => [k, { ...g.defaultSettings }])),
      game: null,
      screens: new Set(),
      hostTimer: null,
      lastActive: Date.now(),
    };
    rooms.set(room.code, room);
    return room;
  }

  function inKind(gameKey, kind) {
    return Object.hasOwn(games, gameKey) && games[gameKey].info.kinds.includes(kind);
  }

  function deleteRoom(room) {
    if (room.game) games[room.game.key].dispose(room.game);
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
    if (room.game) games[room.game.key].onPresence(room.game, ctxFor(room));
  }

  function startGame(room) {
    purgeLeft(room);
    const mod = games[room.gameKey];
    room.game = mod.create(ctxFor(room), room.settings[room.gameKey]);
    room.game.key = room.gameKey;
  }

  function endGame(room) {
    if (!room.game) return;
    games[room.game.key].dispose(room.game);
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

  // 링크는 보는 사람이 있는 사이트의 주소로 준다
  function viewFor(room, playerId, socket) {
    const site = urlFor(socket.handshake.headers);
    const me = playerId ? room.players.find(p => p.id === playerId) : null;
    return {
      now: Date.now(),
      code: room.code,
      joinUrl: `${site}/r/${room.code}`,
      screenUrl: `${site}/screen/${room.code}`,
      me: me ? { id: me.id, name: me.name, isHost: room.hostId === me.id } : null,
      hostId: room.hostId,
      kind: room.kind,
      players: activePlayers(room).map(p => ({ id: p.id, name: p.name, color: p.color, connected: p.connected })),
      roster: Object.fromEntries(room.players.map(p => [p.id, { name: p.name, color: p.color }])),
      gameKey: room.gameKey,
      settings: room.settings[room.gameKey],
      // 대기실에서 자리를 미리 보여 주는 게임(알까기, 동물 퍼즐 깨기)
      seating: !room.game && games[room.gameKey].seating ? games[room.gameKey].seating(ctxFor(room), room.settings[room.gameKey]) : null,
      catalog: catalogFor(room),
      game: room.game ? { key: room.game.key, ...games[room.game.key].view(room.game, ctxFor(room), playerId) } : null,
    };
  }

  function sync(room) {
    if (!rooms.has(room.code)) return;
    room.lastActive = Date.now();
    for (const p of room.players) {
      const socket = p.connected && io.sockets.sockets.get(p.socketId);
      if (socket) socket.emit('state', viewFor(room, p.id, socket));
    }
    for (const id of room.screens) {
      const socket = io.sockets.sockets.get(id);
      if (socket) socket.emit('state', viewFor(room, null, socket));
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
      const kind = Object.hasOwn(kinds, msg.kind) ? msg.kind : Object.keys(kinds)[0];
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
      socket.emit('state', viewFor(room, null, socket));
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
      const mod = games[room.gameKey];
      room.settings[room.gameKey] = mod.normalizeSettings({ ...room.settings[room.gameKey], ...(msg.settings || {}) });
    }));

    on('game:start', hostOnly(room => {
      if (room.game) return { ok: false, error: '이미 게임이 진행 중이에요.' };
      const { info } = games[room.gameKey];
      const count = activePlayers(room).filter(p => p.connected).length;
      if (count < info.minPlayers) return { ok: false, error: `${info.title}은(는) 최소 ${info.minPlayers}명이 필요해요.` };
      if (info.maxPlayers && !info.watch && count > info.maxPlayers) return { ok: false, error: `${info.title}은(는) ${info.maxPlayers}명만 할 수 있어요.` };
      // 설정에 따라 인원 조건이 달라지는 게임(예: 유령 받아쓰기 팀전)
      const mod = games[room.gameKey];
      const settingError = mod.startError && mod.startError(mod.normalizeSettings(room.settings[room.gameKey] || {}), count);
      if (settingError) return { ok: false, error: settingError };
      startGame(room);
    }));

    on('game:restart', hostOnly(room => {
      if (!room.game || games[room.game.key].info.page) return { ok: false }; // 자기 화면이 있는 게임은 거기서 다시 한다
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
      const result = games[room.game.key].action(room.game, ctxFor(room), player.id, msg, room.hostId === player.id);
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
      const mod = room && room.game && games[room.game.key];
      if (budget < 1 || !player || !mod || !mod.signal) return { ok: false };
      budget -= 1;
      // msg = 다른 사람들에게 전할 것 (없으면 알겠다고만), late = 늦으면 버려도 된다, sync = 이어서 판 전체도 모두에게
      const out = mod.signal(room.game, player.id, msg, ctxFor(room));
      if (!out) return { ok: false };
      if (out.msg) (out.late ? socket.volatile : socket).to(room.code).emit('game:signal', out.msg);
      if (out.sync) sync(room);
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

  app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size }));
  // 초대 링크로 들어온 사람에게 보여줄 방 정보. 누구나 볼 수 있는 내용(방장 이름, 인원, 게임)만 준다.
  app.get('/api/room/:code', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const room = rooms.get(req.params.code);
    if (!room) return res.status(404).json({ exists: false });
    const host = activePlayers(room).find(p => p.id === room.hostId);
    const game = games[room.game ? room.game.key : room.gameKey];
    res.json({
      exists: true,
      hostName: host ? host.name : null,
      count: activePlayers(room).length,
      gameKey: game.info.key,
      gameTitle: game.info.title,
      playing: Boolean(room.game),
    });
  });
  app.get('/qr/:code.svg', async (req, res) => {
    if (!/^\d{4}$/.test(req.params.code)) return res.sendStatus(404);
    const svg = await QRCode.toString(`${urlFor(req.headers)}/r/${req.params.code}`, {
      type: 'svg',
      margin: 1,
      color: { dark: '#2B2118', light: '#FFFFFF' },
    });
    res.type('image/svg+xml').send(svg);
  });

  return { io, rooms, catalog, gameOf: room => games[room.game ? room.game.key : room.gameKey] };
};
