'use strict';

// 알까기 "같이하기"의 방. 놀게더 서버(server.js)가 불러 쓴다.
// 심판은 서버다: 화면과 똑같은 규칙(src/sim)으로 계산하고, 친 수와 그 결과를 두 사람에게 보낸다.
// 보내는 것은 언제나 방 전체의 모습(alk:state) 하나라서, 끊겼다 돌아와도 그것만 받으면 이어진다.

const SEATS = 2;
/** 아무도 연결돼 있지 않은 방은 이만큼 뒤에 치운다 */
const EMPTY_MS = Number(process.env.ALKKAGI_EMPTY_MS) || 10 * 60 * 1000;
/** 연결돼 있어도 이만큼 아무 일이 없으면 치운다 (놀게더 방과 같다) */
const IDLE_MS = 3 * 60 * 60 * 1000;
/** 한 연결이 보낼 수 있는 양: 한꺼번에 BURST개, 그 뒤로 1초에 RATE개 */
const BURST = 50;
const RATE = 30;
/** 글의 방향을 뒤집거나 안 보이는 글자: 이름에서 뺀다 */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069]/g; // eslint-disable-line no-control-regex

/**
 * site = 놀게더 서버가 빌려주는 것들: 방 번호와 제한과 이름 규칙은 두 곳이 함께 쓴다.
 * { io, publicUrl, newCode, isFull, allowCreate(socket), siteHas(code), cleanName, nameError, cleanToken }
 */
module.exports = function createAlkkagi(site) {
  const rooms = new Map(); // code -> room
  const seats = new Map(); // socket.id -> { room, seat }
  let sim = null;
  // sim은 화면과 함께 쓰는 ES 모듈이라 import()로만 부를 수 있다. 못 불러와도 놀게더의 다른 게임은 돌아가야 한다.
  const ready = import('../src/sim/index.js').then(m => { sim = m; }, err => console.error('[알까기] 규칙을 불러오지 못함', err));

  const url = code => `${site.publicUrl}/alkkagi/r/${code}`;
  const open = code => {
    const room = rooms.get(code);
    return room && !room.closed ? room : null;
  };
  const isHere = p => p.socketId !== null && !p.hidden;

  function view(room, seat) {
    const now = Date.now();
    const m = room.match;
    return {
      code: room.code,
      url: url(room.code),
      seat,
      // away = 자리를 비운 지 몇 ms인지. 있으면 null
      players: room.players.map(p => ({ name: p.name, away: isHere(p) ? null : now - p.awayAt })),
      game: room.game,
      again: room.again,
      match: m && {
        first: m.first,
        turn: m.turn,
        shots: m.shots,
        winner: m.winner,
        stones: m.stones.map(s => [s.x, s.z, s.on ? 1 : 0]),
      },
      last: room.last,
    };
  }

  function sync(room) {
    room.lastActive = Date.now();
    room.players.forEach((p, seat) => {
      if (p.socketId) site.io.to(p.socketId).emit('alk:state', view(room, seat));
    });
  }

  function deal(room) {
    room.game++;
    // 첫 판은 방을 만든 사람부터, 그다음은 번갈아
    room.match = sim.createMatch(sim.CLASSIC, (room.game - 1) % SEATS);
    room.last = null;
    room.again = [false, false];
  }

  function sit(socket, room, seat) {
    const at = seats.get(socket.id);
    if (at && at.room !== room) leave(socket);
    const p = room.players[seat];
    const before = p.socketId && site.io.sockets.sockets.get(p.socketId);
    if (before && before.id !== socket.id) {
      seats.delete(before.id);
      before.emit('alk:replaced');
    }
    p.socketId = socket.id;
    p.hidden = false;
    p.awayAt = null;
    room.emptyAt = null;
    seats.set(socket.id, { room, seat });
  }

  /** 연결이 끊김: 자리는 그대로 두고 기다린다 */
  function lose(socket) {
    const at = seats.get(socket.id);
    if (!at) return;
    seats.delete(socket.id);
    const { room, seat } = at;
    const p = room.players[seat];
    if (p.awayAt === null) p.awayAt = Date.now();
    p.socketId = null;
    if (room.players.every(x => !x.socketId)) room.emptyAt = Date.now();
    sync(room);
  }

  /** 스스로 나감: 방이 끝난다 */
  function leave(socket) {
    const at = seats.get(socket.id);
    if (!at) return;
    seats.delete(socket.id);
    const { room, seat } = at;
    const other = room.players[1 - seat];
    const there = other && isHere(other);
    if (other && other.socketId) {
      seats.delete(other.socketId);
      site.io.to(other.socketId).emit('alk:left');
    }
    if (!other || there) rooms.delete(room.code);
    else {
      // 지금 자리에 없는 친구가 돌아오면 알려 줄 수 있게 잠깐 남겨 둔다.
      // 화면만 가려진 친구도: 연결이 살아 있는 듯해도 방금 보낸 말을 못 받을 때가 있다
      other.socketId = null;
      room.closed = true;
      room.leaver = seat;
      room.emptyAt = Date.now();
    }
  }

  function readName(raw, players) {
    let name = site.cleanName(typeof raw === 'string' ? raw.slice(0, 200).replace(HIDDEN, '') : '');
    name = name.replace(/[\uD800-\uDBFF]$/, '').trim(); // 열 글자에서 그림 글자가 반으로 잘렸으면
    if (!name) return { name: '' };
    return { name, error: site.nameError({ players }, name) };
  }

  const newPlayer = (name, token) => ({ name, token, socketId: null, hidden: false, awayAt: Date.now() });

  const actions = {
    create(socket, msg) {
      const token = site.cleanToken(msg.token);
      if (!token) return { ok: false, error: '잘못된 요청이에요.' };
      if (!sim) return { ok: false, error: '지금은 할 수 없어요. 잠시 후 다시 해 주세요.' };
      const { name, error } = readName(msg.name, []);
      if (error) return { ok: false, error };
      if (site.isFull()) return { ok: false, error: '지금은 방을 더 만들 수 없어요. 잠시 후 다시 시도해 주세요.' };
      if (!site.allowCreate(socket)) return { ok: false, error: '방을 너무 많이 만들었어요. 잠시 후 다시 시도해 주세요.' };
      const room = {
        code: site.newCode(),
        players: [newPlayer(name, token)],
        game: 0,
        match: null,
        last: null,
        again: [false, false],
        closed: false,
        leaver: -1,
        emptyAt: null,
        lastActive: Date.now(),
      };
      rooms.set(room.code, room);
      sit(socket, room, 0);
      return { ok: true, state: view(room, 0) };
    },

    join(socket, msg) {
      const token = site.cleanToken(msg.token);
      if (!token) return { ok: false, error: '잘못된 요청이에요.' };
      const code = typeof msg.code === 'string' ? msg.code : '';
      const room = open(code);
      if (!room) return { ok: false, site: site.siteHas(code), error: '방을 찾을 수 없어요. 코드를 확인해 주세요.' };
      const mine = room.players.findIndex(p => p.token === token);
      if (mine >= 0) return back(socket, room, mine);
      if (room.players.length >= SEATS) return { ok: false, error: '방이 가득 찼어요.' };
      const { name, error } = readName(msg.name, room.players);
      if (error) return { ok: false, error };
      room.players.push(newPlayer(name, token));
      sit(socket, room, room.players.length - 1);
      if (room.players.length === SEATS) deal(room);
      sync(room);
      return { ok: true, state: view(room, room.players.length - 1) };
    },

    resume(socket, msg) {
      const token = site.cleanToken(msg.token);
      const room = typeof msg.code === 'string' ? rooms.get(msg.code) : null;
      const seat = room && token ? room.players.findIndex(p => p.token === token) : -1;
      if (seat < 0) return { ok: false };
      if (!room.closed) return back(socket, room, seat);
      if (seat === room.leaver) return { ok: false };
      rooms.delete(room.code);
      return { ok: false, left: true };
    },

    leave(socket) {
      leave(socket);
    },

    /** 화면이 가려졌는지 (전화가 잠김, 다른 앱, 안경을 벗음) */
    here(socket, msg, room, seat) {
      const p = room.players[seat];
      const hidden = msg.on === false;
      if (hidden === p.hidden) return undefined;
      p.hidden = hidden;
      p.awayAt = hidden ? Date.now() : null;
      sync(room);
      return undefined;
    },

    /** 겨누는 모습을 친구에게. 멈추면 stone 없이 */
    aim(socket, msg, room, seat) {
      const other = room.players[1 - seat];
      const to = other && other.socketId && site.io.sockets.sockets.get(other.socketId);
      const m = room.match;
      if (!to || !m || msg.n !== m.shots || m.turn !== seat) return { ok: false };
      if (msg.stone === undefined) {
        to.emit('alk:aim', { n: m.shots });
        return undefined;
      }
      if (sim.refuse(m, msg.stone, msg.dx, msg.dz, msg.power, seat)) return { ok: false };
      const len = Math.sqrt(msg.dx * msg.dx + msg.dz * msg.dz);
      const cut = x => Math.round(x * 1e4) / 1e4;
      // 늦으면 버려도 되는 소식
      to.volatile.emit('alk:aim', { n: m.shots, stone: msg.stone, dx: cut(msg.dx / len), dz: cut(msg.dz / len), power: cut(msg.power), ready: msg.ready === true });
      return undefined;
    },

    shot(socket, msg, room, seat) {
      const m = room.match;
      if (!m) return { ok: false };
      const { last } = room;
      // 답을 못 받아 다시 보낸 같은 수는 이미 된 것
      if (last && last.by === seat && msg.n === last.n && msg.stone === last.stone && msg.dx === last.dx && msg.dz === last.dz && msg.power === last.power) return { ok: true };
      if (msg.n !== m.shots) return { ok: false, error: '지난 수예요.' };
      const r = sim.shoot(m, msg.stone, msg.dx, msg.dz, msg.power, seat);
      if (!r.ok) return { ok: false, error: r.reason === 'turn' ? '내 차례가 아니에요.' : '둘 수 없는 수예요.' };
      room.last = { n: m.shots, by: seat, stone: msg.stone, dx: msg.dx, dz: msg.dz, power: msg.power };
      room.match = r.state;
      sync(room);
      return { ok: true };
    },

    again(socket, msg, room, seat) {
      if (!room.match || room.match.winner === null) return { ok: false };
      if (room.again[seat]) return undefined;
      room.again[seat] = true;
      if (room.again.every(Boolean)) deal(room);
      sync(room);
      return undefined;
    },
  };

  function back(socket, room, seat) {
    sit(socket, room, seat);
    sync(room);
    return { ok: true, state: view(room, seat) };
  }

  function connect(socket) {
    let left = BURST;
    let at = Date.now();
    for (const [name, act] of Object.entries(actions)) {
      const inside = act.length > 2; // 방 안에 있는 사람만 할 수 있는 일
      socket.on(`alk:${name}`, (msg, ack) => {
        const now = Date.now();
        left = Math.min(BURST, left + ((now - at) / 1000) * RATE);
        at = now;
        let result = { ok: false };
        if (left >= 1) {
          left--;
          const seat = seats.get(socket.id);
          try {
            if (!inside || seat) result = act(socket, msg && typeof msg === 'object' ? msg : {}, seat && seat.room, seat && seat.seat) || { ok: true };
          } catch (err) {
            console.error(`[alk:${name}]`, err);
            result = { ok: false, error: '문제가 생겼어요. 다시 시도해 주세요.' };
          }
        }
        if (typeof ack === 'function') ack(result);
      });
    }
    socket.on('disconnect', () => lose(socket));
  }

  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if ((room.emptyAt === null || now - room.emptyAt < EMPTY_MS) && now - room.lastActive < IDLE_MS) continue;
      rooms.delete(room.code);
      for (const p of room.players) {
        if (!p.socketId) continue;
        seats.delete(p.socketId);
        site.io.to(p.socketId).emit('alk:gone');
      }
    }
  }, Math.min(60 * 1000, EMPTY_MS / 2)).unref();

  return {
    ready,
    connect,
    url,
    /** 번호가 쓰이고 있는지 (끝난 방도 치우기 전까지는) */
    has: code => rooms.has(code),
    /** 지금 열려 있는 방의 수 */
    count: () => [...rooms.values()].filter(r => !r.closed).length,
    /** 누구나 볼 수 있는 방 정보. 없는 방이면 null */
    info(code) {
      const room = open(code);
      return room && { hostName: room.players[0].name, count: room.players.length, full: room.players.length >= SEATS };
    },
  };
};
