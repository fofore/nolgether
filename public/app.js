(() => {
  'use strict';

  // 화면의 말과 사이트 이름은 lang.js가 정한다. 영어는 VR·MR 게임을 하는 길(방 만들기, 초대, 대기실, 구경)에만 있다.
  const { lang, vrmr, brand, rooms, dress } = window.LANG;
  const EN = lang === 'en';
  const tr = (ko, en) => (EN ? en : ko);
  dress();

  const socket = io(rooms || undefined);
  const root = document.getElementById('app');
  const dock = document.getElementById('dock');
  const toastEl = document.getElementById('toast');

  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* 저장 불가 환경 */ } },
    del(key) { try { localStorage.removeItem(key); } catch { /* 저장 불가 환경 */ } },
  };

  // ?p=2 처럼 붙이면 같은 브라우저에서 다른 참가자로 테스트할 수 있다.
  const params = new URLSearchParams(location.search);
  const suffix = params.get('p') ? `.${params.get('p')}` : '';
  const KEY = { token: `nolgether.token${suffix}`, room: `nolgether.room${suffix}`, name: `nolgether.name${suffix}` };

  // 예전 이름(놀이상)으로 저장된 접속 정보를 옮겨서, 이미 방에 있던 사람이 끊기지 않게 한다.
  for (const field of ['token', 'room', 'name']) {
    const legacy = `nolisang.${field}${suffix}`;
    const old = store.get(legacy);
    if (old !== null && store.get(KEY[field]) === null) store.set(KEY[field], old);
    store.del(legacy);
  }

  function makeToken() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  let token = store.get(KEY.token);
  if (!token) {
    token = makeToken();
    store.set(KEY.token, token);
  }

  const route = parseRoute();
  if (route.view === 'screen') document.body.classList.add('screen');

  // 홈페이지 탭. 주소 뒤의 #이름으로도 연다 (#online 은 예전부터 쓰던 링크).
  const HOME_TABS = [
    { key: 'all', name: '전체', lead: '지금 할 수 있는 게임 모두' },
    { key: 'meet', name: '모여서 놀기', lead: '한자리에서 각자 폰으로' },
    { key: 'online', name: '멀리서 놀기', lead: '온라인으로 친구와' },
    { key: 'solo', name: '혼자 놀기', lead: '방 없이 바로 시작' },
    { key: 'vr', name: 'VR·MR', lead: 'VR 기기, PC, 모바일 모두 돼요' },
  ];
  // 방의 종류. 방을 만들 때 고르고, 대기실에는 그 종류의 게임만 보인다 (어느 게임이 어디에 드는지는 games/*.js의 info.kinds).
  const KINDS = [
    { key: 'meet', name: '모여서 놀기', line: '한자리에서 각자 폰으로' },
    { key: 'online', name: '멀리서 놀기', line: '온라인으로' },
    { key: 'vr', name: 'VR·MR', line: 'VR 기기, PC, 모바일' },
  ];
  // VRMR Games에는 VR·MR 방만 있다
  const kindOr = key => (vrmr ? 'vr' : KINDS.some(k => k.key === key) ? key : 'meet');
  const ARROW = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  function tabOfHash() {
    const tab = HOME_TABS.find(t => `#${t.key}` === location.hash);
    return tab ? tab.key : null;
  }

  let state = null;
  let drawn = ''; // 지금 그려져 있는 홈페이지·방 만들기·초대 화면
  let clockOffset = 0;
  let offline = false;
  let connecting = true;
  let waking = false; // 방 서버가 쉬다가 깨는 중
  const ui = {
    values: { name: store.get(KEY.name) || '', code: '' },
    holding: false,
    mjFrom: null, // 대세를 따르라: 방장이 합치려고 먼저 누른 답 묶음
    error: '',
    confirm: null, // { message, okLabel, onOk }
    homeMode: null, // 홈페이지: null(둘러보기) | 'create'(방 만들기)
    homeTab: tabOfHash() || 'all', // 홈페이지 탭: 'all' | 'meet' | 'online' | 'solo' | 'vr'
    homeGenre: '', // 고른 장르. 비어 있으면 모든 장르
    slide: 0, // 홈페이지 맨 위 큰 그림: 몇 번째
    slideHeld: false, // 직접 넘겼으면 true: 더는 저절로 넘기지 않는다
    homeGame: null, // 홈페이지에서 고른 게임 (방을 만들면 그 게임이 골라져 있다)
    seat: null, // 자리를 바꾸려고 먼저 누른 사람 (알까기, 동물 퍼즐 깨기)
    homeKind: null, // 그 게임을 누른 탭에 맞는 방의 종류
    roomInfo: null, // 초대 링크 화면: { code, status: 'loading'|'ok'|'missing'|'error', data }
    showQr: false, // 대기실: QR 크게 보기
  };

  // 자기 화면이 있는 게임(알까기, 동물 퍼즐 깨기, 동물 쌓기)의 [방 만들기]가 여는 주소: /#make/게임/종류
  const making = location.hash.match(/^#make\/(\w+)(?:\/(\w+))?$/);
  if (making && route.view === 'home') {
    ui.homeMode = 'create';
    ui.homeGame = making[1];
    ui.homeKind = kindOr(making[2]);
    if (!vrmr) history.replaceState(null, '', `/${location.search}`);
  }
  // VRMR Games의 첫 화면은 다른 페이지다 (../vrmrgames). 할 말이 있으면 남겨서 거기서 보여준다.
  function goVrmrHome(note) {
    if (note) try { sessionStorage.setItem('nolgether.note', note); } catch { /* 저장 불가 환경 */ }
    location.replace(`/${location.search}`);
  }

  // 카카오톡 인앱 브라우저 등에서는 window.confirm이 막혀 있어서 화면 안에 직접 띄운다.
  function askConfirm(message, okLabel, onOk) {
    ui.confirm = { message, okLabel, onOk };
    render();
  }

  function parseRoute() {
    const m = location.pathname.match(/^\/(r|screen)\/(\d{4})\/?$/);
    if (!m) return { view: 'home', code: null };
    return { view: m[1] === 'r' ? 'join' : 'screen', code: m[2] };
  }

  // ------------------------------------------------------------ helpers

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isHost = () => Boolean(state && state.me && state.me.isHost);
  const meId = () => (state && state.me ? state.me.id : null);
  const person = id => (state.roster && state.roster[id]) || { name: tr('(나간 사람)', '(left)'), color: '#ccc' };
  const pchip = (id, extra = '') => {
    const p = person(id);
    return `<span class="pchip ${extra}"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</span>`;
  };
  const names = ids => ids.map(id => esc(person(id).name)).join(', ');
  const timer = deadline => (deadline ? `<div class="timer" data-deadline="${deadline}"></div>` : '');
  const hostBtn = (label, attrs, cls = 'primary big') => (isHost() ? `<button class="btn ${cls}" ${attrs}>${label}</button>` : '');
  const gameAct = (type, extra = '') => `data-act="game" data-type="${type}" ${extra}`;
  const waitingHost = text => (isHost() || !state.me ? '' : `<div class="waiting">${text || tr('방장이 진행하길 기다리는 중...', 'Waiting for the host...')}</div>`);

  // 서버가 보낸 까닭. 서버는 한국어로만 말한다
  const SERVER_SAYS = {
    '방장만 할 수 있어요.': 'Only the host can do that',
    '지금은 방을 더 만들 수 없어요. 잠시 후 다시 시도해 주세요.': 'No more rooms right now. Try again soon',
    '방을 너무 많이 만들었어요. 잠시 후 다시 시도해 주세요.': 'Too many rooms. Try again in a while',
    '방을 찾을 수 없어요. 코드를 확인해 주세요.': 'Room not found. Check the code',
    '방을 찾을 수 없어요.': 'Room not found',
    '방이 가득 찼어요.': 'This room is full',
    '이미 게임이 진행 중이에요.': 'A game is already on',
    '닉네임을 입력해 주세요.': 'Enter a nickname',
    '사용할 수 없는 닉네임이에요.': 'Please pick another nickname',
    '이미 같은 닉네임이 있어요.': 'That nickname is taken',
    '지금은 할 수 없어요. 잠시 후 다시 해 주세요.': 'Not ready yet. Try again soon',
    '2:2는 최소 3명이 필요해요.': '2 vs 2 needs at least 3 players',
  };
  const said = text => (EN && /[가-힣]/.test(text) ? SERVER_SAYS[text] || 'Something went wrong. Try again' : text);

  function toast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }

  // 방 서버가 따로 있는 사이트(VRMR Games)에서는 쉬던 서버가 깨는 데 1분쯤 걸린다. 이어질 때까지 기다렸다가 보낸다.
  const WAKE_MS = 90000;
  const linked = () => new Promise(resolve => {
    if (socket.connected) return resolve();
    const done = () => {
      clearTimeout(late);
      socket.off('connect', done);
      resolve();
    };
    const late = setTimeout(done, WAKE_MS);
    socket.on('connect', done);
  });
  if (rooms) setTimeout(() => {
    if (socket.connected || !connecting) return;
    waking = true;
    render();
  }, 2500);

  async function emit(event, payload = {}) {
    if (rooms) await linked();
    return new Promise(resolve => {
      socket.timeout(8000).emit(event, payload, (err, res) => {
        if (err) resolve({ ok: false, error: tr('서버 응답이 없어요. 연결을 확인해 주세요.', 'No answer. Check your connection') });
        else resolve(res || { ok: true });
      });
    });
  }

  async function request(event, payload) {
    const res = await emit(event, payload);
    if (!res.ok && res.error) toast(said(res.error));
    return res;
  }

  function enterRoom(code) {
    store.set(KEY.room, code);
    const path = `/r/${code}${location.search}`;
    if (location.pathname + location.search !== path) history.replaceState(null, '', path);
    route.view = 'join';
    route.code = code;
  }

  function leaveRoom(note) {
    store.del(KEY.room);
    if (vrmr) return goVrmrHome(note);
    state = null;
    ui.homeMode = null;
    ui.homeGame = null;
    ui.showQr = false;
    history.replaceState(null, '', `/${location.search}`);
    route.view = 'home';
    route.code = null;
    render();
  }

  // 초대 링크 화면에서 보여줄 방 정보(방장 이름, 인원, 고른 게임)를 서버에서 한 번 받아 온다.
  function loadRoomInfo(code) {
    ui.roomInfo = { code, status: 'loading', data: null };
    fetch(`${rooms}/api/room/${code}`, { cache: 'no-store' })
      .then(async res => {
        if (res.status === 404) return { status: 'missing', data: null };
        if (!res.ok) throw new Error(String(res.status));
        return { status: 'ok', data: await res.json() };
      })
      .catch(() => ({ status: 'error', data: null }))
      .then(result => {
        if (!ui.roomInfo || ui.roomInfo.code !== code) return;
        ui.roomInfo = { code, ...result };
        render();
      });
  }

  // 카카오톡 공유 버튼을 붙일 자리.
  // 나중에 카카오 SDK(Kakao.Share.sendDefault)를 넣으면 여기서 보내고 true를 돌려준다.
  // 지금은 SDK가 없어서 항상 false (아래의 기본 공유를 쓴다).
  function shareKakao(/* url */) {
    return false;
  }

  async function share() {
    const url = state.joinUrl;
    if (shareKakao(url)) return;
    if (navigator.share) {
      try {
        // 글(text)을 같이 보내면 카카오톡이 미리보기 카드 없이 주소만 보여줘서, 주소만 보낸다.
        await navigator.share({ title: brand, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    copyText(url);
  }

  function copyText(text) {
    const done = () => toast(tr('링크를 복사했어요. 단톡방에 붙여넣으세요!', 'Link copied. Send it to your friends'));
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, () => legacyCopy(text) && done());
    } else if (legacyCopy(text)) {
      done();
    } else {
      toast(text);
    }
  }

  function legacyCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }

  function parseValue(raw) {
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (/^\d+$/.test(raw)) return Number(raw);
    return raw;
  }

  // 벌칙 글(이미지 게임, 눈치 게임). 입력 중에는 ui.values 에만 두고(다시 그려도 글자·커서 유지),
  // 다 쓰면(blur·엔터·게임 시작) 서버에 보낸다. 서버가 다듬은 값이 대기실 모두에게 간다.
  const PENALTY_INPUT = 'img-penalty';
  const PENALTY_GAMES = ['image', 'nunchi', 'society'];
  let savingPenalty = null;
  async function savePenaltyText() {
    const text = ui.values[PENALTY_INPUT];
    if (text === undefined || !state || state.game || !PENALTY_GAMES.includes(state.gameKey) || !isHost()) return null;
    if (text.trim() === (state.settings.penaltyText || '')) return null;
    if (savingPenalty) await savingPenalty; // 같은 글을 두 번 보내지 않게
    if (text.trim() === (state.settings.penaltyText || '')) return null;
    savingPenalty = request('lobby:settings', { settings: { penaltyText: text } });
    const res = await savingPenalty;
    savingPenalty = null;
    // 다시 쓰는 중이 아니면 서버가 다듬은 값(20글자·공백 정리)을 그대로 보여준다.
    if (res.ok && (!document.activeElement || document.activeElement.id !== PENALTY_INPUT)) delete ui.values[PENALTY_INPUT];
    return res;
  }

  // ------------------------------------------------------------ actions

  async function handle(act, data) {
    switch (act) {
      case 'create': {
        // 게임을 골라 왔으면 바로, 아니면 종류 단추를 눌러야 만든다 (이름을 쓰고 엔터만 치면 자판만 닫는다).
        const kind = data.kind || (homeGame(ui.homeGame) && ui.homeKind) || (vrmr && 'vr');
        if (!kind) return document.activeElement.blur();
        const name = (ui.values.name || '').trim();
        if (!name) {
          document.getElementById('name').focus();
          return toast(tr('닉네임을 입력해 주세요.', 'Enter a nickname'));
        }
        if (ui.creating) return;
        store.set(KEY.name, name);
        ui.creating = true;
        const res = await request('room:create', { name, token, kind, gameKey: ui.homeGame });
        ui.creating = false;
        if (!res.ok) return;
        enterRoom(res.code);
        ui.homeGame = null;
        return;
      }
      case 'join': {
        const code = route.code || (ui.values.code || '').trim();
        const name = (ui.values.name || '').trim();
        if (!/^\d{4}$/.test(code)) return toast(tr('4자리 방 코드를 입력해 주세요.', 'Enter the 4-digit code'));
        if (!name) return toast(tr('닉네임을 입력해 주세요.', 'Enter a nickname'));
        store.set(KEY.name, name);
        const res = await request('room:join', { code, name, token });
        if (res.ok) enterRoom(res.code);
        return;
      }
      case 'home-tab':
        showTab(data.tab);
        history.replaceState(null, '', `/${location.search}#${ui.homeTab}`);
        return;
      case 'home-genre':
        showGenre(data.genre);
        return;
      case 'home-slide':
        return showSlide(data.to === undefined ? ui.slide + Number(data.step) : Number(data.to), true);
      case 'home-mode': {
        if (vrmr && !data.mode) return goVrmrHome();
        if (data.mode && !ui.homeMode) ui.homeScroll = window.scrollY; // 뒤로 오면 보던 자리로
        ui.homeMode = data.mode || null;
        ui.homeGame = data.game || null;
        ui.homeKind = data.kind || null;
        render();
        window.scrollTo(0, ui.homeMode ? 0 : ui.homeScroll || 0);
        const input = ui.homeMode && document.getElementById('name');
        if (input && !input.value) input.focus(); // 비어 있으면 바로 입력할 수 있게
        return;
      }
      // 방 코드만 먼저 받고, 초대 링크로 온 것과 같은 화면(방 정보 + 닉네임)으로 간다.
      case 'home-code': {
        const code = (ui.values.code || '').trim();
        if (!/^\d{4}$/.test(code)) return toast(tr('4자리 방 코드를 입력해 주세요.', 'Enter the 4-digit code'));
        ui.values.code = '';
        ui.roomInfo = null;
        history.replaceState(null, '', `/r/${code}${location.search}`);
        route.view = 'join';
        route.code = code;
        render();
        return window.scrollTo(0, 0);
      }
      case 'go-home':
        return leaveRoom();
      case 'toggle-qr':
        ui.showQr = !ui.showQr;
        return render();
      case 'scroll-to': {
        const target = document.getElementById(data.target);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      case 'confirm-ok': {
        const pending = ui.confirm;
        ui.confirm = null;
        render();
        return pending && pending.onOk();
      }
      case 'confirm-cancel':
        ui.confirm = null;
        return render();
      case 'leave':
        return askConfirm(
          state.game ? tr('게임 중에 나가면 지금까지의 점수가 사라져요. 나갈까요?', 'Leave now and lose your score?') : tr('방에서 나갈까요?', 'Leave the room?'),
          tr('나가기', 'Leave'),
          async () => {
            await emit('room:leave');
            leaveRoom();
          },
        );
      case 'share':
        return share();
      case 'copy':
        return copyText(state.joinUrl);
      case 'select-game':
        return request('lobby:select', { gameKey: data.game });
      case 'setting':
        return request('lobby:settings', { settings: { [data.key]: parseValue(data.value) } });
      case 'seat': {
        // 자리: 두 사람을 차례로 누르면 맞바꾼다
        const from = ui.seat;
        ui.seat = from ? null : data.id;
        if (!from || from === data.id) return render();
        const swap = { [from]: data.id, [data.id]: from };
        return request('lobby:settings', { settings: { order: state.seating.order.map(id => swap[id] || id) } });
      }
      case 'penalty-text':
        if (document.activeElement) document.activeElement.blur(); // 엔터 = 다 썼어요 (키보드 닫기)
        return savePenaltyText();
      case 'start':
        await savePenaltyText(); // 벌칙 글을 쓰다가 바로 시작을 눌러도 반영
        return request('game:start');
      case 'restart':
        return request('game:restart');
      case 'end':
        return askConfirm(tr('게임을 끝내고 모두 대기실로 돌아갈까요?', 'End the game and bring everyone back to the lobby?'), tr('게임 끝내기', 'End game'), () => request('game:end'));
      case 'to-lobby':
        return request('game:end');
      case 'kick': {
        const id = data.id;
        return askConfirm(tr(`${person(id).name}님을 내보낼까요?`, `Remove ${person(id).name}?`), tr('내보내기', 'Remove'), () => request('player:kick', { playerId: id }));
      }
      case 'game': {
        const payload = { type: data.type };
        if (data.target) payload.target = data.target;
        if (data.side) payload.side = data.side;
        if (data.option !== undefined) payload.option = Number(data.option);
        if (data.index !== undefined) payload.index = Number(data.index);
        if (data.value !== undefined) payload.value = data.value;
        if (data.text !== undefined) payload.text = data.text;
        return request('game:action', payload);
      }
      case 'guess': {
        const text = (ui.values.guess || '').trim();
        if (!text) return toast('제시어를 입력해 주세요.');
        const res = await request('game:action', { type: 'guess', text });
        if (res.ok) ui.values.guess = '';
        return;
      }
      case 'whoami-ask': {
        const text = (ui.values['wa-ask'] || '').trim();
        if (!text) return toast('질문을 써 주세요.');
        const res = await request('game:action', { type: 'ask', text });
        if (res.ok) ui.values['wa-ask'] = '';
        return;
      }
      case 'ghost-guess': {
        const text = (ui.values['gh-guess'] || '').trim();
        if (!text) return toast('정답을 써 주세요.');
        const res = await request('game:action', { type: 'guess', text });
        if (!res.ok) return;
        ui.values['gh-guess'] = '';
        render();
        return toast(res.verdict === 'correct' ? '정답!' : `땡! "${text}" 아니에요`);
      }
      case 'majority-answer': {
        const text = (ui.values['mj-answer'] || '').trim();
        if (!text) return toast('답을 써 주세요.');
        const res = await request('game:action', { type: 'answer', text });
        if (res.ok) {
          ui.values['mj-answer'] = '';
          render();
        }
        return;
      }
      // 방장: 비슷한 답 묶음을 두 개 차례로 누르면 하나로 합친다.
      case 'mj-group': {
        if (!isHost()) return;
        const index = Number(data.index);
        if (ui.mjFrom === undefined || ui.mjFrom === null) {
          ui.mjFrom = index;
          return render();
        }
        const from = ui.mjFrom;
        ui.mjFrom = null;
        if (from === index) return render();
        await request('game:action', { type: 'merge', from, into: index });
        return render();
      }
      // 비밀결사: 버릴 법안·지목·처형할 사람을 먼저 고르고(다시 누르면 취소) 아래 버튼으로 확정
      case 'sc-sel': {
        const g = state && state.game;
        if (!g || g.key !== 'society') return;
        const key = scSelKey(g);
        const current = ui.scSel && ui.scSel.key === key ? ui.scSel.value : null;
        ui.scSel = { key, value: current === data.value ? null : data.value };
        return render();
      }
      case 'whoami-pick':
      case 'whoami-guess': {
        const text = act === 'whoami-pick' ? data.text : (ui.values['wa-guess'] || '').trim();
        if (!text) return toast('내 단어를 입력해 주세요.');
        const res = await request('game:action', { type: 'guess', text });
        if (!res.ok) return;
        ui.values['wa-guess'] = '';
        render();
        return toast(res.verdict === 'correct' ? `정답! ${res.rank}등으로 탈출!` : `땡! "${text}" 말고 다른 거예요`);
      }
      default:
    }
  }

  root.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled || el.tagName === 'FORM') return;
    e.preventDefault();
    handle(el.dataset.act, el.dataset);
  });

  root.addEventListener('submit', e => {
    e.preventDefault();
    handle(e.target.dataset.act, e.target.dataset);
  });

  root.addEventListener('input', e => {
    if (e.target.id) ui.values[e.target.id] = e.target.value;
  });

  // 벌칙 글: 글자마다 보내지 않고, 다 쓰고 나갈 때(blur) 한 번 보낸다.
  root.addEventListener('change', e => {
    if (e.target.id === PENALTY_INPUT) savePenaltyText();
  });

  // 라이어 제시어: 꾹 누르고 있는 동안만 보인다.
  const setHolding = on => {
    ui.holding = on;
    const card = root.querySelector('[data-hold]');
    if (card) card.classList.toggle('revealed', on);
  };
  root.addEventListener('pointerdown', e => { if (e.target.closest('[data-hold]')) setHolding(true); });
  window.addEventListener('pointerup', () => ui.holding && setHolding(false));
  window.addEventListener('pointercancel', () => ui.holding && setHolding(false));
  root.addEventListener('contextmenu', e => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

  // 비밀결사 역할 카드: [꾹 눌러서 보기] 버튼을 누르고 있는 동안만 보인다.
  // 손 떼기·버튼 밖으로 나가기·취소·키 떼기·다른 창/앱으로 가면 바로 숨긴다.
  function scShow(on) {
    if (Boolean(ui.scHold) === on) return;
    ui.scHold = on;
    const card = root.querySelector('.sc-rolecard');
    if (card) card.classList.toggle('show', on);
    const btn = root.querySelector('[data-sc-hold]');
    if (btn) btn.classList.toggle('on', on);
  }
  const SC_KEYS = [' ', 'Enter', 'Spacebar'];
  root.addEventListener('pointerdown', e => {
    if (e.button > 0 || !e.target.closest('[data-sc-hold]')) return;
    e.preventDefault();
    scShow(true);
  });
  window.addEventListener('pointerup', () => scShow(false));
  window.addEventListener('pointercancel', () => scShow(false));
  root.addEventListener('pointerout', e => {
    const btn = e.target.closest && e.target.closest('[data-sc-hold]');
    if (btn && btn.isConnected && !(e.relatedTarget && btn.contains(e.relatedTarget))) scShow(false);
  });
  root.addEventListener('keydown', e => {
    if (!SC_KEYS.includes(e.key) || !e.target.closest('[data-sc-hold]')) return;
    e.preventDefault();
    scShow(true);
  });
  window.addEventListener('keyup', e => { if (SC_KEYS.includes(e.key)) scShow(false); });
  window.addEventListener('blur', () => scShow(false));
  document.addEventListener('visibilitychange', () => scShow(false));
  root.addEventListener('contextmenu', e => { if (e.target.closest('[data-sc-hold]')) e.preventDefault(); });

  // 눈치 게임 [일어나기]: click(손을 뗄 때)까지 기다리지 않고 손가락이 닿는 순간(pointerdown) 보낸다.
  // 서버 확인 전에 내 버튼·캐릭터를 바로 일어난 모습으로 바꾼다. 키보드(Enter·Space)는 click으로 들어온다.
  function nunchiPress() {
    const g = state && state.game;
    if (!g || g.key !== 'nunchi' || (g.phase !== 'count' && g.phase !== 'go') || !g.me || !g.me.inRound) return;
    const key = nunchiKey(g);
    if (ui.ncSent === key) return;
    ui.ncSent = key;
    render();
    request('game:action', { type: 'press' }).then(res => {
      if (!res.ok && ui.ncSent === key) {
        ui.ncSent = null;
        render();
      }
    });
  }
  root.addEventListener('pointerdown', e => {
    if (e.button > 0 || !e.target.closest('[data-nunchi]')) return;
    e.preventDefault();
    nunchiPress();
  });
  root.addEventListener('click', e => { if (e.target.closest('[data-nunchi]')) nunchiPress(); });

  // ------------------------------------------------------------ socket

  socket.on('connect', async () => {
    offline = false;
    waking = false;
    if (route.view === 'screen') {
      const res = await emit('room:screen', { code: route.code });
      ui.error = res.ok ? '' : said(res.error || '방을 찾을 수 없어요.');
    } else {
      const code = route.code || store.get(KEY.room);
      if (code) {
        const res = await emit('room:resume', { code, token });
        if (res.ok) {
          enterRoom(code);
        } else {
          store.del(KEY.room);
          state = null;
          if (route.view === 'home') history.replaceState(null, '', `/${location.search}${location.hash}`);
        }
      }
    }
    connecting = false;
    render();
  });

  socket.on('disconnect', () => {
    offline = true;
    render();
  });

  socket.on('state', next => {
    const before = state;
    state = next;
    state.catalog.games = state.catalog.games.map(inLang);
    clockOffset = next.now - Date.now();
    goToBoard(before);
    render();
  });

  // 겨루기(동물 쌓기, 동물 퍼즐 깨기)의 지금 점수. 화면 전체를 다시 그리지 않고 숫자와 자리만 고친다.
  // type이 있는 것(풍선 배구의 친 것, 손의 자리)은 판끼리만 쓴다: 그 점수는 state로 온다.
  socket.on('game:signal', ({ from, round, type, ...now }) => {
    const g = state && state.game;
    const seat = from && !type && g && g.round === round && g.seats.find(s => s.id === from);
    if (!seat) return;
    Object.assign(seat, now);
    versusLive();
  });

  socket.on('kicked', () => {
    const note = tr('방장이 방에서 내보냈어요.', 'The host removed you from the room');
    toast(note);
    leaveRoom(note);
  });

  socket.on('replaced', () => {
    state = null;
    ui.error = tr('다른 창에서 같은 참가자로 접속했어요.', 'You opened this room in another window');
    render();
  });

  // ------------------------------------------------------------ render

  const wholeHtml = () => (offline ? `<div class="offline">${tr('연결이 끊겼어요. 다시 연결하는 중...', 'Connection lost. Reconnecting...')}</div>` : '') + (waking ? `<div class="offline waking">${tr('방 서버를 여는 중이에요. 1분까지 걸려요', 'Opening the room server. Up to a minute')}</div>` : '') + page() + confirmDialog();

  function render() {
    const active = document.activeElement;
    const focusId = active && root.contains(active) ? active.id : null;
    const caret = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;

    const html = wholeHtml();
    // 홈페이지 쪽 화면은 달라진 것이 없으면 다시 그리지 않는다 (그림이 깜빡이지 않게).
    const outside = isOutside();
    if (outside && html === drawn) return;
    drawn = outside ? html : '';
    root.innerHTML = html;

    for (const input of root.querySelectorAll('input[id]')) {
      if (ui.values[input.id] !== undefined) input.value = ui.values[input.id];
    }
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) {
        el.focus();
        if (caret && el.setSelectionRange) {
          try { el.setSelectionRange(caret[0], caret[1]); } catch { /* 일부 입력 타입은 지원 안 함 */ }
        }
      }
    }
    versusLive();
    tick();
    tickCount();
    renderDock();
    // 대기실의 [게임 시작] 버튼이 화면 아래에 붙어 있으면 알림(toast)을 그 위로 올린다.
    document.body.classList.toggle('has-startbar', Boolean(root.querySelector('.start-bar')));
  }

  // 초성 배틀 입력창은 화면 아래에 고정하고, 다시 그리지 않는다.
  // 다시 그리면 휴대폰 키보드가 닫혀서 빠르게 입력할 수 없기 때문이다.
  function renderDock() {
    const g = state && state.game;
    const show = route.view !== 'screen' && g && g.key === 'chosung' && g.phase === 'question' && g.me && !g.me.solved;
    document.body.classList.toggle('has-dock', Boolean(show));
    if (!show) {
      if (!dock.hidden) {
        dock.hidden = true;
        dock.innerHTML = '';
        delete dock.dataset.q;
      }
      return;
    }
    if (dock.hidden || dock.dataset.q !== String(g.index)) {
      dock.dataset.q = String(g.index);
      dock.innerHTML = `
        <form class="dock-form" id="cs-form">
          <input id="cs-guess" maxlength="30" placeholder="정답 입력" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send">
          <button class="btn primary" type="submit">제출</button>
        </form>
        <div class="dock-msg" id="cs-msg" aria-live="polite"></div>`;
      dock.hidden = false;
    }
  }

  const DOCK_MESSAGES = {
    mismatch: '초성이 달라요',
    near: '초성은 맞는데 아쉬워요! 방장이 인정해 줄 수도 있어요',
    limit: '이번 문제는 더 입력할 수 없어요',
  };

  // 제출 버튼을 눌러도 입력창 포커스(키보드)가 유지되게 한다.
  dock.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) e.preventDefault();
  });

  dock.addEventListener('submit', async e => {
    e.preventDefault();
    const input = dock.querySelector('#cs-guess');
    const msg = dock.querySelector('#cs-msg');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    input.focus();
    const res = await request('game:action', { type: 'guess', text });
    if (!res.ok || !msg) return;
    if (res.verdict === 'correct') return toast(`정답! ${res.rank}등`);
    const message = DOCK_MESSAGES[res.verdict];
    if (!message) return;
    msg.textContent = `"${text}" · ${message}`;
    msg.classList.remove('shake');
    void msg.offsetWidth; // 같은 애니메이션을 다시 재생하기 위해 스타일을 다시 계산시킨다
    msg.classList.add('shake');
  });

  function tick() {
    const now = Date.now() + clockOffset;
    for (const el of root.querySelectorAll('[data-deadline]')) {
      const left = Math.max(0, Math.ceil((Number(el.dataset.deadline) - now) / 1000));
      el.textContent = `${left}${tr('초', 's')}`;
      el.classList.toggle('urgent', left <= 5);
    }
    for (const el of root.querySelectorAll('[data-from]')) {
      const left = Math.max(0, Math.ceil((Number(el.dataset.to) - now) / 1000));
      el.textContent = now < Number(el.dataset.from) ? tr('곧 시작해요', 'Starting soon') : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    }
  }
  setInterval(tick, 250);

  // 눈치 게임 카운트다운 숫자 3 → 2 → 1. 서버가 정한 시작 시각(goAt)까지 남은 시간으로 계산한다.
  function tickCount() {
    const el = root.querySelector('[data-go-at]');
    if (!el) return;
    const left = Number(el.dataset.goAt) - (Date.now() + clockOffset);
    const n = String(Math.min(3, Math.max(1, Math.ceil(left / Number(el.dataset.step)))));
    if (el.textContent === n) return;
    el.textContent = n;
    el.classList.remove('pop');
    void el.offsetWidth; // 같은 애니메이션을 다시 재생하기 위해 스타일을 다시 계산시킨다
    el.classList.add('pop');
  }
  setInterval(tickCount, 50);

  function confirmDialog() {
    if (!ui.confirm) return '';
    return `
      <div class="modal-backdrop" data-act="confirm-cancel">
        <div class="modal" role="dialog" aria-modal="true" data-act="none">
          <p class="modal-text">${esc(ui.confirm.message)}</p>
          <div class="modal-actions">
            <button class="btn" data-act="confirm-cancel">${tr('취소', 'Cancel')}</button>
            <button class="btn primary" data-act="confirm-ok">${esc(ui.confirm.okLabel)}</button>
          </div>
        </div>
      </div>`;
  }

  // 방 밖의 화면: 홈페이지·방 만들기·초대 링크
  function isOutside() {
    if (route.view === 'screen' || (state && state.me)) return false;
    return !(connecting && store.get(KEY.room));
  }

  function page() {
    if (route.view === 'screen') {
      if (!state) return `<main class="page"><div class="card center"><p class="big-text">${tr('큰 화면 연결 중...', 'Connecting...')}</p>${ui.error ? `<p class="error">${esc(ui.error)}</p>` : ''}</div></main>`;
      return state.game ? gamePage() : screenLobby();
    }
    // 홈페이지는 연결을 기다리지 않고 바로 보여준다 (들어가 있던 방이 있으면 그 방으로 돌아가는 중).
    if (connecting && (route.view !== 'home' || store.get(KEY.room))) return `<main class="page"><div class="waiting">${tr('연결 중...', 'Connecting...')}</div></main>`;
    if (!state || !state.me) return route.view === 'join' ? joinPage() : homePage();
    if (going || seatedAt(state.game)) return `<main class="page"><div class="waiting">${tr('판으로 가는 중...', 'Going to the game...')}</div></main>`;
    return state.game ? gamePage() : lobbyPage();
  }

  // 자기 화면(info.page)이 있는 게임은 거기서 한다 (예: /alkkagi/r/코드). 자리가 있는 사람은 그리로 가고, 끝나면 그 화면이 이리로 돌려보낸다.
  // 게임의 이름과 소개를 이 화면의 말로 (영어가 있는 게임만, games/*.js의 info.en)
  function inLang(g) {
    return EN && g.en ? { ...g, ...g.en } : g;
  }
  const infoOf = g => (g && state.catalog.games.find(x => x.key === g.key)) || {};
  const seatedAt = g => Boolean(g && g.me && infoOf(g).page);
  let going = false;
  function goToBoard(before) {
    const g = state.game;
    const { page: board, scores } = infoOf(g);
    if (going || route.view === 'screen' || !board) return;
    // 알까기: 자리가 없는 사람은 대기실에 있다가 시작할 때만 같이 가서 구경한다. 판에서 나왔거나 늦게 왔으면 여기 있는다.
    // 겨루기(scores)는 언제나 여기서 점수를 본다.
    if (!g.me && (scores || !(before && before.code === state.code && !before.game))) return;
    going = true;
    location.replace(`${board}r/${state.code}${location.search}`);
  }

  // ------------------------------------------------------------ 홈페이지

  const GAME_LIST = (() => {
    try { return JSON.parse(document.getElementById('game-list').textContent); } catch { return []; }
  })().map(inLang);

  // 홈페이지에 보일 한 줄 소개. 그림은 public/covers/<key>.webp (1200x675)와 작은 <key>-s.webp (600x338).
  const HOME_LINE = {
    chosung: '초성 보고 먼저 맞히기',
    liar: '숨은 라이어 찾기',
    whoami: '나만 모르는 내 단어',
    balance: '둘 중 하나, 다수 맞히기',
    majority: '남들과 같은 답 쓰기',
    image: '제일 그럴 것 같은 사람',
    nunchi: '겹치지 않게 일어나기',
    society: '숨은 수장 찾아내기',
    telepathy: '둘이 얼마나 통할까',
    weknow: '주인공의 답 맞히기',
    alkkagi: '책상 위 돌 튕기기',
    puzzle: '셋씩 모아 특수 동물 부르기',
    nap: '같은 동물끼리 모아 재우기',
    balloon: '그물 너머로 풍선 넘기기',
  };

  // 장르로 고르기. 보이는 순서이고, 그 탭에 게임이 있는 장르만 보인다. 게임 하나에 여러 개를 달 수 있다.
  const GENRES = ['추리', '단어', '심리', '친해지기', '보드게임', '퍼즐', '모험'];
  const HOME_GENRE = {
    liar: ['추리'],
    chosung: ['단어'],
    whoami: ['추리', '단어'],
    society: ['추리'],
    balance: ['심리'],
    majority: ['심리'],
    nunchi: ['심리'],
    telepathy: ['심리', '친해지기'],
    image: ['친해지기'],
    weknow: ['친해지기'],
    alkkagi: ['보드게임'],
    puzzle: ['퍼즐'],
    nap: ['퍼즐'],
    palm: ['모험'],
  };

  // 맨 위 큰 그림에 차례로 나오는 게임 (앞 셋의 순서는 사용자가 정함). 아래 게임 목록도 이 순서로 시작한다. tint = 그림이 스며드는 바탕색, pc·phone = 그림에서 보일 자리(object-position).
  const FEATURED = [
    { key: 'liar', tint: '#160f1e', pc: '50% 40%', phone: '100% 50%' },
    { key: 'chosung', tint: '#1a0f08', pc: '50% 30%', phone: '100% 50%' },
    { key: 'alkkagi', tint: '#1d1510', pc: '50% 45%', phone: '60% 50%' },
    { key: 'balance', tint: '#270f15', pc: '50% 30%', phone: '100% 50%' },
  ];
  const SLIDE_MS = 7000;

  // 인원수는 홈페이지와 대기실이 같게: 실제로 시작할 수 있는 인원. 추천 인원은 다를 때만 '추천'을 붙여 따로 보여준다.
  const peopleText = g => {
    if (EN) return `${g.minPlayers === g.maxPlayers ? g.minPlayers : g.maxPlayers ? `${g.minPlayers}–${g.maxPlayers}` : `${g.minPlayers}+`} players`;
    return g.minPlayers === g.maxPlayers ? `${g.minPlayers}명` : g.maxPlayers ? `${g.minPlayers}~${g.maxPlayers}명` : `${g.minPlayers}명부터`;
  };
  const adviceText = g => (g.maxPlayers || g.recommended === `${g.minPlayers}명 이상` ? '' : tr(`추천 ${g.recommended}`, `Best with ${g.recommended}`));

  // 홈페이지의 게임 모두. 추천 게임(FEATURED)이 그 순서대로 먼저 오고, 그다음이 혼자서도 할 수 있는 게임(info.page, 방 만들기가 아니라 자기 시작 화면으로 간다)이다.
  const ALONE = { alkkagi: ['1~4명', '컴퓨터와도'], puzzle: ['1~2명', '혼자서도'], nap: ['1~10명', '혼자서도'], balloon: ['1~2명', '컴퓨터와도'] };
  const homeRank = g => {
    const i = FEATURED.findIndex(f => f.key === g.key);
    return i >= 0 ? i : FEATURED.length + (g.page ? 0 : 1);
  };
  // 다른 곳에 올라가 있는 게임: 방이 없고, 누르면 그 주소로 간다. (VRMR Games는 자기 첫 화면에 따로 적는다)
  const ELSEWHERE = vrmr ? [] : [
    { key: 'palm', title: '손바닥 용병단', line: '내 탁자 위의 작은 모험', kinds: ['vr'], page: 'https://palm-mercs.web.app/', away: true, devices: ['폰', 'PC', 'VR'], meta: ['1명', '이야기 모험'] },
  ];
  const HOME_GAMES = [...GAME_LIST.map(g => ({
    ...g,
    line: HOME_LINE[g.key] || g.tagline,
    ...(g.page ? { devices: ['폰', 'PC', 'VR'], meta: ALONE[g.key] } : { devices: ['폰', 'PC'], meta: [peopleText(g), g.minutes] }),
  })), ...ELSEWHERE].map(g => ({
    ...g,
    kinds: g.page ? [...g.kinds, 'solo'] : g.kinds, // 자기 화면이 있는 게임은 모두 혼자서도 한다
    genres: HOME_GENRE[g.key] || [],
  })).sort((a, b) => homeRank(a) - homeRank(b));
  const homeGame = key => HOME_GAMES.find(g => g.key === key);
  const gamesOf = (list, kind) => list.filter(g => g.kinds.includes(kind));

  const deviceText = g => g.devices.map(d => (d === 'VR' ? '<b>VR</b>' : d)).join(' · ');
  const wordmark = tag => `<${tag} class="hm-logo">${brand}</${tag}>`;
  // 나가는 단추는 어느 화면에서나 오른쪽 위 (대기실, 게임, 알까기도 같다).
  const topWithExit = attrs => `<header class="hm-top">${wordmark('div')}<button type="button" class="hm-exit" ${attrs}>${tr('나가기', 'Exit')}</button></header>`;
  // 게임을 여는 단추: 자기 화면이 있으면 링크, 나머지는 그 게임이 골라진 방 만들기. kind = 만들 방의 종류 (링크는 주소 끝에 달아 보낸다)
  const gameOpen = (g, cls, inner, kind = 'meet') => (g.page
    ? `<a class="${cls}" href="${g.page}${g.away ? '' : esc(location.search) + (kind === 'meet' ? '' : `#${kind}`)}">${inner}</a>`
    : `<button type="button" class="${cls}" data-act="home-mode" data-mode="create" data-game="${esc(g.key)}" data-kind="${kind}">${inner}</button>`);
  const cover = (key, sizes, attrs = '') => `<img src="/covers/${esc(key)}-s.webp" srcset="/covers/${esc(key)}-s.webp 600w, /covers/${esc(key)}.webp 1200w" sizes="${sizes}" width="1200" height="675" alt="" decoding="async" ${attrs}>`;

  // 대기실에서 쓰는 작은 그림. 방 상태가 올 때마다 다시 그려도 깜빡이지 않게 바로 푼다(sync).
  const smallCover = (key, cls = '') => `<img class="${cls}" src="/covers/${esc(key)}-s.webp" width="600" height="338" alt="" decoding="sync" onerror="this.remove()">`;

  function homePage() {
    if (ui.homeMode === 'create' || vrmr) return createPage();
    return `
      <main class="hm">
        <header class="hm-top">${wordmark('h1')}</header>
        ${homeFeatured()}
        <section class="hm-start" aria-label="방 만들기와 입장">
          <button type="button" class="hm-btn accent" data-act="home-mode" data-mode="create">방 만들기</button>
          <p class="hm-slogan">설치 없이 링크 하나로 다 같이</p>
          <form class="hm-code" data-act="home-code">
            <label for="code">초대받았어요</label>
            <input class="hm-input" id="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="방 코드 4자리" autocomplete="off" enterkeyhint="go">
            <button class="hm-btn" type="submit">입장</button>
          </form>
        </section>
        <div class="hm-tabs" role="tablist" aria-label="게임 모아 보기">
          ${HOME_TABS.map(t => `<button type="button" class="hm-tab" role="tab" id="tab-${t.key}" aria-controls="hm-panel" ${tabState(t.key)} data-act="home-tab" data-tab="${t.key}">${t.name}</button>`).join('')}
        </div>
        <section class="hm-panel" id="hm-panel" role="tabpanel" aria-labelledby="tab-${ui.homeTab}">${homePanel()}</section>
        ${ui.error ? `<p class="hm-error">${esc(ui.error)}</p>` : ''}
      </main>`;
  }

  // ---- 맨 위 큰 그림

  const slideState = i => (i === ui.slide ? '' : 'inert');

  function homeFeatured() {
    const slides = FEATURED.map(f => ({ ...f, g: homeGame(f.key) })).filter(f => f.g);
    return `
      <section class="hm-feat" id="hm-feat" aria-roledescription="carousel" aria-label="추천 게임">
        ${slides.map((f, i) => `
        <div class="hm-slide ${i === ui.slide ? 'on' : ''}" role="group" aria-roledescription="slide" aria-label="${i + 1}/${slides.length}" ${slideState(i)} style="--tint:${f.tint};--pc:${f.pc};--phone:${f.phone}">
          ${cover(f.key, '(min-width: 760px) 800px, 100vw', i ? 'fetchpriority="low"' : 'fetchpriority="high"')}
          <div class="hm-say">
            <h2>${esc(f.g.title)}</h2>
            <p class="hm-line">${esc(f.g.line)}</p>
            <p class="meta"><span>${deviceText(f.g)}</span>${f.g.meta.map(m => `<span>${esc(m)}</span>`).join('')}</p>
            ${gameOpen(f.g, 'hm-btn light', '게임하기')}
          </div>
        </div>`).join('')}
        <div class="hm-nav">
          <button type="button" class="hm-arrow" data-act="home-slide" data-step="-1" aria-label="이전 게임">${ARROW('M15 5l-7 7 7 7')}</button>
          <span class="hm-dots" aria-hidden="true">${slides.map((f, i) => `<i class="${i === ui.slide ? 'on' : ''}" data-act="home-slide" data-to="${i}"></i>`).join('')}</span>
          <button type="button" class="hm-arrow" data-act="home-slide" data-step="1" aria-label="다음 게임">${ARROW('M9 5l7 7-7 7')}</button>
        </div>
      </section>`;
  }

  // 화면 전체를 다시 그리지 않고 보이는 장만 바꾼다. 직접 넘기면(byHand) 그 뒤로는 저절로 넘어가지 않는다.
  function showSlide(next, byHand) {
    const box = document.getElementById('hm-feat');
    if (!box) return;
    const slides = [...box.querySelectorAll('.hm-slide')];
    ui.slide = (next + slides.length) % slides.length;
    if (byHand) {
      ui.slideHeld = true;
      box.setAttribute('aria-live', 'polite');
    }
    slides.forEach((el, i) => {
      el.classList.toggle('on', i === ui.slide);
      el.inert = i !== ui.slide;
    });
    box.querySelectorAll('.hm-dots i').forEach((el, i) => el.classList.toggle('on', i === ui.slide));
    drawn = wholeHtml();
  }

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  setInterval(() => {
    const box = document.getElementById('hm-feat');
    if (!box || ui.slideHeld || calm.matches || document.hidden) return;
    const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (typing || box.matches(':hover, :focus-within') || box.getBoundingClientRect().bottom < 120) return;
    showSlide(ui.slide + 1, false);
  }, SLIDE_MS);

  // 옆으로 밀기: 40px 넘게, 위아래보다 옆으로 더 많이 움직였을 때.
  let swipe = null;
  root.addEventListener('pointerdown', e => {
    swipe = e.isPrimary && e.target.closest('#hm-feat') && !e.target.closest('.hm-nav') ? { x: e.clientX, y: e.clientY } : null;
  });
  window.addEventListener('pointercancel', () => { swipe = null; });
  window.addEventListener('pointerup', e => {
    if (!swipe || !e.isPrimary) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    showSlide(ui.slide + (dx < 0 ? 1 : -1), true);
    // 단추 위에서 밀었으면 뒤따라오는 눌림은 버린다.
    const drop = ev => { ev.preventDefault(); ev.stopPropagation(); };
    window.addEventListener('click', drop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', drop, { capture: true }), 60);
  });
  root.addEventListener('dragstart', e => { if (e.target.closest('#hm-feat')) e.preventDefault(); });

  // ---- 탭

  const tabState = key => {
    const on = ui.homeTab === key;
    return `aria-selected="${on}" tabindex="${on ? 0 : -1}"`;
  };

  const tabGames = () => (ui.homeTab === 'all' ? HOME_GAMES : gamesOf(HOME_GAMES, ui.homeTab)).filter(g => !g.test); // 시험 중인 게임(games/*.js의 info.test)은 안 보인다
  const tabGenres = () => GENRES.filter(name => tabGames().some(g => g.genres.includes(name)));

  // 장르 단추와 게임만 바꾼다: 옆으로 밀어 둔 장르 줄이 제자리에 있게.
  function showGenre(name) {
    ui.homeGenre = name === ui.homeGenre ? '' : name;
    for (const el of root.querySelectorAll('.hm-genre')) el.setAttribute('aria-pressed', String(el.dataset.genre === ui.homeGenre));
    document.getElementById('hm-games').innerHTML = homeGames();
    root.querySelector('.hm-genre[aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
    drawn = wholeHtml();
  }

  function showTab(key) {
    ui.homeTab = key;
    if (!tabGenres().includes(ui.homeGenre)) ui.homeGenre = ''; // 이 탭에 없는 장르였으면 모두 보인다
    const panel = document.getElementById('hm-panel');
    if (!panel) return;
    for (const t of HOME_TABS) {
      const el = document.getElementById(`tab-${t.key}`);
      el.setAttribute('aria-selected', String(t.key === key));
      el.tabIndex = t.key === key ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `tab-${key}`);
    panel.innerHTML = homePanel();
    drawn = wholeHtml();
  }

  // 탭은 화살표 키로도 옮겨 다닌다.
  root.addEventListener('keydown', e => {
    const at = e.target.closest('.hm-tab');
    if (!at) return;
    const i = HOME_TABS.findIndex(t => t.key === at.dataset.tab);
    const n = HOME_TABS.length;
    const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    handle('home-tab', { tab: HOME_TABS[to].key });
    document.getElementById(`tab-${HOME_TABS[to].key}`).focus();
  });

  window.addEventListener('hashchange', () => {
    const key = tabOfHash();
    if (route.view === 'home' && key && key !== ui.homeTab) showTab(key);
  });

  function gameCard(g) {
    return gameOpen(g, 'hm-card', `
      <span class="pic">${cover(g.key, '(min-width: 1100px) 275px, (min-width: 700px) 32vw, 47vw', 'loading="lazy"')}<span class="badge">${deviceText(g)}</span></span>
      <span class="name">${esc(g.title)}</span>
      <span class="hm-line">${esc(g.line)}</span>
      <span class="meta">${g.meta.map(esc).join(' · ')}</span>`, kindOr(ui.homeTab));
  }
  const gameGrid = games => `<div class="hm-grid">${games.map(gameCard).join('')}</div>`;

  function homePanel() {
    const genre = (name, text) => `<button type="button" class="hm-genre" aria-pressed="${name === ui.homeGenre}" data-act="home-genre" data-genre="${name}">${text}</button>`;
    return `
      <div class="hm-genres" role="group" aria-label="장르로 고르기">${genre('', '모든 장르')}${tabGenres().map(name => genre(name, name)).join('')}</div>
      <p class="hm-lead">${HOME_TABS.find(t => t.key === ui.homeTab).lead}</p>
      <div id="hm-games">${homeGames()}</div>`;
  }

  function homeGames() {
    const games = tabGames().filter(g => !ui.homeGenre || g.genres.includes(ui.homeGenre));
    if (ui.homeTab !== 'online') return gameGrid(games);
    const part = (list, title) => (list.length ? `<h2 class="hm-h">${title}</h2>${gameGrid(list)}` : '');
    return part(games.filter(g => !g.call), '바로 하는 게임')
      + part(games.filter(g => g.call), '통화하며 하는 게임<small>카톡이나 디스코드 통화를 켜고</small>');
  }

  // 방 만들기. 게임을 골라 왔으면 그 게임을 보여주고 바로 만들고, 아니면 어떻게 놀지 고르는 것이 곧 만들기다.
  function createPage() {
    const g = homeGame(ui.homeGame);
    return `
      <main class="hm">
        <div class="hm-narrow">
          ${topWithExit('data-act="home-mode" data-mode=""')}
          <form class="hm-form" data-act="create">
            ${g ? `
            <div class="pic">${cover(g.key, '(min-width: 480px) 440px, 100vw')}</div>
            <div class="head">
              <h1>${esc(g.title)}</h1>
              <p class="meta">${[peopleText(g), g.minutes].map(esc).join(' · ')}</p>
              <p class="about">${esc(g.tagline)}</p>
            </div>` : `<div class="head"><h1>${tr('방 만들기', 'Create room')}</h1></div>`}
            <label for="name">${tr('내 닉네임', 'Your nickname')}</label>
            <input class="hm-input" id="name" maxlength="10" placeholder="${tr('예) 김대리', 'e.g. Alex')}" autocomplete="off" enterkeyhint="${g || vrmr ? 'go' : 'done'}">
            ${g || vrmr ? `
            <button class="hm-btn accent" type="submit">${g ? tr('이 게임으로 방 만들기', 'Create room') : tr('방 만들기', 'Create room')}</button>
            <p class="hint">${g ? tr('게임은 방에서도 바꿀 수 있어요', 'You can change the game later') : tr('게임은 방에서 골라요', 'Pick the game in the room')}</p>` : `
            <div class="hm-kinds" role="group" aria-labelledby="kind-ask">
              <p class="ask" id="kind-ask">어떻게 놀까요?</p>
              ${KINDS.map(k => `<button type="button" class="hm-kind" data-act="create" data-kind="${k.key}"><span><b>${k.name}</b><small>${k.line}</small></span>${ARROW('M9 5l7 7-7 7')}</button>`).join('')}
            </div>
            <p class="hint">게임은 방에서 골라요</p>`}
          </form>
          ${ui.error ? `<p class="hm-error">${esc(ui.error)}</p>` : ''}
        </div>
      </main>`;
  }

  // 초대 링크(/r/코드)로 들어왔지만 아직 방에 없는 사람이 보는 화면.
  function joinPage() {
    if (!ui.roomInfo || ui.roomInfo.code !== route.code) loadRoomInfo(route.code);
    const info = ui.roomInfo;
    const shell = inner => `
      <main class="hm">
        <div class="hm-narrow">
          ${topWithExit('data-act="go-home"')}
          ${inner}
          ${ui.error ? `<p class="hm-error">${esc(ui.error)}</p>` : ''}
        </div>
      </main>`;
    if (info.status === 'missing') {
      return shell(`
          <section class="hm-form">
            <div class="head">
              <h1>${tr('방을 찾을 수 없어요', 'Room not found')}</h1>
              <p class="about">${tr('방이 끝났거나 링크가 틀렸어요', 'It has ended, or the link is wrong')}<br>${tr('방 코드', 'Room code')} ${esc(route.code)}</p>
            </div>
            <button type="button" class="hm-btn accent" data-act="go-home">${tr('처음 화면으로', 'Go home')}</button>
          </section>`);
    }
    let about = '';
    if (info.status === 'loading') about = tr('방 정보를 불러오는 중...', 'Loading the room...');
    if (info.status === 'ok') {
      const d = info.data;
      about = [
        d.hostName ? `<b>${esc(d.hostName)}</b>${tr('님의 방', '’s room')}` : `${tr('방', 'Room')} ${esc(route.code)}`,
        tr(`지금 ${Number(d.count) || 0}명`, `${Number(d.count) || 0} here`),
        `${d.playing ? tr('하는 게임', 'Playing') : tr('고른 게임', 'Game')}: ${esc((homeGame(d.gameKey) || {}).title || d.gameTitle)}`,
      ].join(' · ');
    }
    return shell(`
          <form class="hm-form" data-act="join">
            <div class="head">
              <h1>${tr(`방 <b>${esc(route.code)}</b>에 초대받았어요`, `Invited to room <b>${esc(route.code)}</b>`)}</h1>
              ${about ? `<p class="about">${about}</p>` : ''}
            </div>
            <label for="name">${tr('내 닉네임', 'Your nickname')}</label>
            <input class="hm-input" id="name" maxlength="10" placeholder="${tr('다른 사람에게 보일 이름', 'Shown to other players')}" autocomplete="off" enterkeyhint="go">
            <button class="hm-btn accent" type="submit">${tr('들어가기', 'Join')}</button>
          </form>`);
  }

  function playersBlock(allowKick) {
    return `<div class="players">${state.players.map(p => `
      <span class="pchip ${p.connected ? '' : 'off'}">
        <span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}
        ${p.id === state.hostId ? `<span class="crown" title="${tr('방장', 'Host')}">👑</span>` : ''}
        ${allowKick && p.id !== meId() ? `<button class="kick" data-act="kick" data-id="${p.id}" aria-label="${esc(tr(`${p.name} 내보내기`, `Remove ${p.name}`))}">×</button>` : ''}
      </span>`).join('')}</div>`;
  }

  function lobbyPage() {
    const selected = state.catalog.games.find(g => g.key === state.gameKey);
    const topbar = `
        <div class="topbar">
          <div><div class="title">${tr('대기실', 'Lobby')}</div><div class="sub">${esc(tr(`${state.me.name}님으로 참여 중`, `Joined as ${state.me.name}`))}</div></div>
          <button class="btn ghost small" data-act="leave">${tr('나가기', 'Leave')}</button>
        </div>`;
    const gameAbout = `
          <div class="picked-name">${esc(selected.title)}</div>
          <p class="hint">${esc(selected.tagline)}</p>
          <div class="picked-meta">${[peopleText(selected), adviceText(selected), tr(`약 ${selected.minutes}`, `About ${selected.minutes}`)].filter(Boolean).map(esc).join(' · ')}</div>`;

    // 참가자: 방장이 고른 게임, 참가자, 기다리는 중. 게임 목록은 보여주지 않는다.
    if (!isHost()) {
      const s = state.settings || {};
      const penaltyNote = PENALTY_GAMES.includes(state.gameKey) && s.penalty === 'set'
        ? `<div class="picked-penalty">🍺 벌칙: ${s.penaltyText ? esc(s.penaltyText) : '있음'}</div>`
        : '';
      return `
      <main class="page">
        ${topbar}
        <section class="card picked">
          ${smallCover(selected.key, 'picked-pic')}
          <div class="label">${tr('방장이 고른 게임', 'The host picked')}</div>
          ${gameAbout}
          ${penaltyNote}
          ${seatingBlock(false)}
        </section>
        <section class="card">
          <div class="label">${tr(`참가자 ${state.players.length}명`, `Players ${state.players.length}`)}</div>
          ${playersBlock(false)}
          <button class="btn ghost small invite-more" data-act="share">${tr('친구 더 부르기', 'Invite more friends')}</button>
        </section>
        <div class="waiting">${tr('방장이 게임을 시작하길 기다리는 중...', 'Waiting for the host to start...')}</div>
      </main>`;
    }

    // 방장: ① 친구 부르기 → ② 게임 고르기 → ③ 시작. [게임 시작]은 화면 아래에 붙어 있다.
    const connected = state.players.filter(p => p.connected).length;
    // 2:2는 셋부터 (그러면 2:1)
    const pairs = state.gameKey === 'alkkagi' && state.settings.mode === 'two';
    const least = pairs ? 3 : selected.minPlayers;
    const tooFew = connected < least;
    const tooMany = Boolean(selected.maxPlayers) && !selected.watch && connected > selected.maxPlayers;
    const enough = !tooFew && !tooMany;
    let startLabel = tr('게임 시작', 'Start game');
    if (tooFew) startLabel = tr(`${least - connected}명 더 필요해요`, `Need ${least - connected} more`);
    else if (pairs && connected === 3) startLabel = tr('2:1로 시작', 'Start 2 vs 1');
    else if (tooMany) startLabel = tr(`${selected.maxPlayers}명까지 할 수 있어요`, `Up to ${selected.maxPlayers} players`);
    let notice = '';
    if (state.gameKey === 'balance' && connected === 2) notice = '2명이면 텔레파시가 더 재밌어요!';
    if (state.gameKey === 'image' && connected === 3) notice = '4명 이상이면 더 재밌어요!';

    const current = tooFew ? 1 : tooMany ? 2 : 3;
    const step = (n, label, target) => {
      const cls = n === current ? 'on' : n < current ? 'done' : '';
      const mark = n < current ? '✓' : ['①', '②', '③'][n - 1];
      return target
        ? `<button class="step ${cls}" type="button" data-act="scroll-to" data-target="${target}">${mark} ${label}</button>`
        : `<span class="step ${cls}">${mark} ${label}</span>`;
    };

    return `
      <main class="page has-startbar">
        ${topbar}

        <nav class="steps" aria-label="${tr('진행 순서', 'Steps')}">
          ${step(1, tr('친구 부르기', 'Invite'), 'invite')}<span class="arrow">→</span>${step(2, tr('게임 고르기', 'Pick a game'), 'games')}<span class="arrow">→</span>${step(3, tr('시작', 'Start'))}
        </nav>

        <section class="card center invite" id="invite">
          <div class="invite-code"><span class="label">${tr('방 코드', 'Room code')}</span><span class="room-code">${esc(state.code)}</span></div>
          <div class="row" style="width:100%">
            <button class="btn primary" style="flex:1" data-act="share">${tr('초대 링크 보내기', 'Send invite link')}</button>
            <button class="btn" data-act="copy">${tr('복사', 'Copy')}</button>
          </div>
          ${ui.showQr ? `
          <img class="qr" src="${rooms}/qr/${esc(state.code)}.svg" alt="${tr('입장 QR 코드', 'QR code to join')}">
          <div class="link-text">${esc(state.joinUrl)}</div>` : ''}
          <div class="invite-links">
            <button class="btn ghost small" data-act="toggle-qr">${ui.showQr ? tr('QR 접기', 'Hide QR') : tr('QR 크게 보기', 'Show QR')}</button>
            <a class="hint" href="${esc(state.screenUrl)}" target="_blank" rel="noopener">📺 ${tr('TV 화면', 'TV screen')}</a>
          </div>
        </section>

        <section class="card">
          <div class="label">${tr(`참가자 ${state.players.length}명`, `Players ${state.players.length}`)}</div>
          ${playersBlock(true)}
          ${state.players.length === 1 ? `<p class="hint">${tr('초대 링크를 보내면 친구가 바로 들어와요.', 'Friends join right from the link')}</p>` : ''}
        </section>

        <section class="card" id="games">
          <div class="label">${tr('게임 고르기', 'Pick a game')}</div>
          <div class="games">${gamesOf(state.catalog.games, state.kind).map(g => `
            <button class="game-tile ${g.key === state.gameKey ? 'on' : ''}" data-act="select-game" data-game="${g.key}" aria-pressed="${g.key === state.gameKey}">
              ${smallCover(g.key)}
              <span class="name">${esc(g.title)}</span>
              <span class="meta">${peopleText(g)}</span>
            </button>`).join('')}</div>
          <div class="picked">${gameAbout}</div>
          ${settingsBlock(state.gameKey, state.settings, true)}
          ${seatingBlock(true)}
          ${notice ? `<p class="hint">${notice}</p>` : ''}
        </section>

        <div class="start-bar">
          <button class="btn primary big" data-act="start" ${enough ? '' : 'disabled'}>${startLabel}</button>
        </div>
      </main>`;
  }

  function chips(key, label, options, current, enabled, hint) {
    return `
      <div class="setting">
        <div class="setting-label">${label}</div>
        <div class="chips">${options.map(([value, text]) => `
          <button class="chip ${String(value) === String(current) ? 'on' : ''}" data-act="setting" data-key="${key}" data-value="${esc(value)}" ${enabled ? '' : 'disabled'}>${esc(text)}</button>`).join('')}
        </div>
        ${hint ? `<p class="hint">${hint}</p>` : ''}
      </div>`;
  }

  // 벌칙 [정하기]/[없음] + 정하기면 방장이 쓰는 벌칙 글 (이미지 게임, 눈치 게임)
  function penaltySetting(s, enabled, noneHint) {
    return chips('penalty', '벌칙', [['set', '정하기'], ['none', '없음']], s.penalty, enabled, s.penalty === 'set' ? '' : noneHint) + (s.penalty === 'set' ? `
      <form class="setting-text" data-act="penalty-text">
        <input id="${PENALTY_INPUT}" maxlength="20" placeholder="예) 원샷, 노래 한 곡" value="${esc(s.penaltyText)}" autocomplete="off" enterkeyhint="done" aria-label="벌칙" ${enabled ? '' : 'disabled'}>
        <p class="hint">비우면 그냥 "벌칙!"이에요.</p>
      </form>` : '');
  }

  // 누가 어디에 앉는지. 둘뿐이면 정할 것이 없어서 안 보인다. 알까기는 짝수째가 검은 돌, 홀수째가 흰 돌 (games/alkkagi.js의 seating),
  // 동물 퍼즐 깨기와 풍선 배구는 앞의 두 사람이 겨룬다 (games/versus.js, games/balloon.js의 seating).
  function seatingBlock(enabled) {
    if (!state.seating || state.seating.order.length < 3) return '';
    const { order, seats } = state.seating;
    const chip = id => (enabled
      ? `<button type="button" class="chip ${ui.seat === id ? 'on' : ''}" data-act="seat" data-id="${id}" aria-pressed="${ui.seat === id}">${esc(person(id).name)}</button>`
      : `<span class="chip">${esc(person(id).name)}</span>`);
    const row = (label, ids) => (ids.length ? `<div class="ak-side"><b>${label}</b><div class="chips">${ids.map(chip).join('')}</div></div>` : '');
    const playing = order.slice(0, seats);
    return `
      <div class="setting">
        <div class="setting-label">${tr('자리', 'Seats')}</div>
        ${state.gameKey === 'alkkagi'
          ? row(`<i class="ak-dot"></i>${tr('검은 돌', 'Black')}`, playing.filter((id, i) => i % 2 === 0)) + row(`<i class="ak-dot white"></i>${tr('흰 돌', 'White')}`, playing.filter((id, i) => i % 2 === 1))
          : row(tr('대결', 'Duel'), playing)}
        ${row(tr('구경', 'Watching'), order.slice(seats))}
        ${enabled ? `<p class="hint">${tr('두 사람을 차례로 누르면 자리를 바꿔요.', 'Tap two players to swap seats')}</p>` : ''}
      </div>`;
  }

  function settingsBlock(key, s, enabled) {
    if (key === 'alkkagi') return chips('mode', tr('인원', 'Teams'), [['one', tr('1:1', '1 vs 1')], ['two', tr('2:2', '2 vs 2')]], s.mode, enabled);
    if (key === 'whoami') {
      return [
        chips('category', '주제', [['random', '랜덤 (사람마다 다른 주제)'], ...state.catalog.whoami.categories.map(c => [c, c])], s.category, enabled, '랜덤이면 내 단어의 주제만 힌트로 보여줘요.'),
        chips('turnSeconds', '한 차례 시간', [[0, '무제한'], [30, '30초'], [60, '60초']], s.turnSeconds, enabled),
        chips('penalty', '틀리면', [['none', '그냥 다음 사람'], ['skip', '한 번 쉬기']], s.penalty, enabled),
        chips('level', '맞히는 방법', [['normal', '직접 쓰기'], ['easy', '보기 4개 (쉬움)']], s.level, enabled, '쉬움이면 내 단어가 든 보기 4개 중에서 골라요.'),
      ].join('');
    }
    if (key === 'chosung') {
      return [
        chips('count', '문제 수', [[5, '5문제'], [10, '10문제'], [15, '15문제']], s.count, enabled),
        chips('category', '주제', [['random', '랜덤'], ...state.catalog.chosung.categories.map(c => [c, c])], s.category, enabled),
        chips('seconds', '제한 시간', [[20, '20초'], [30, '30초'], [45, '45초']], s.seconds, enabled, '시간이 절반 지나면 첫 글자를 힌트로 보여줘요.'),
      ].join('');
    }
    if (key === 'telepathy') {
      return [
        chips('count', '문제 수', [[5, '5문제'], [7, '7문제'], [10, '10문제']], s.count, enabled),
        chips('category', '주제', [['all', '전체'], ...state.catalog.telepathy.categories.map(c => [c, c])], s.category, enabled),
      ].join('');
    }
    if (key === 'weknow') {
      return [
        chips('count', '문제 수', [[6, '6문제'], [10, '10문제'], [14, '14문제']], s.count, enabled, '참가자가 돌아가며 주인공이 돼요.'),
        chips('category', '주제', [['all', '전체'], ...state.catalog.weknow.categories.map(c => [c, c])], s.category, enabled),
      ].join('');
    }
    if (key === 'liar') {
      return [
        chips('rounds', '라운드', [[1, '1판'], [3, '3판'], [5, '5판'], [7, '7판']], s.rounds, enabled),
        chips('category', '카테고리', [['random', '랜덤'], ...state.catalog.liar.categories.map(c => [c, c])], s.category, enabled),
        chips('fool', '바보 모드', [[false, '끄기'], [true, '켜기']], s.fool, enabled, '켜면 라이어도 비슷한 다른 단어를 받아서, 자기가 라이어인지 모르고 시작해요.'),
      ].join('');
    }
    if (key === 'ghost') {
      return [
        chips('mode', '방식', [['solo', '개인전'], ['team', '팀전 (6명 이상 추천)']], s.mode, enabled, s.mode === 'team' ? '두 팀이 번갈아 물어요. 상대 팀은 질문은 모르고 획만 봐요.' : ''),
        chips('level', '난이도', [['easy', '쉬움 (주제 알려 줌)'], ['normal', '일반 (주제 비밀)']], s.level, enabled),
        chips('rounds', '판 수', [[1, '1판'], [3, '3판'], [5, '5판']], s.rounds, enabled, '판마다 한 명씩 돌아가며 유령이 돼요. 맞힌 사람 +2, 유령 +1.'),
      ].join('');
    }
    if (key === 'majority') {
      return [
        chips('count', '문제 수', [[5, '5문제'], [8, '8문제'], [12, '12문제']], s.count, enabled),
        chips('category', '주제', [['random', '랜덤'], ...state.catalog.majority.categories.map(c => [c, c])], s.category, enabled),
        chips('seconds', '쓰는 시간', [[20, '20초'], [30, '30초'], [45, '45초']], s.seconds, enabled, '혼자만 다른 답을 쓰면 짝짝이 양말 🧦을 받아요. 끝날 때 양말을 가진 사람이 벌칙!'),
      ].join('');
    }
    if (key === 'image') {
      return [
        chips('rounds', '질문 수', [[5, '5개'], [10, '10개'], [15, '15개']], s.rounds, enabled),
        chips('spice', '맛', [['mild', '순한맛'], ['spicy', '매운맛']], s.spice, enabled, s.spice === 'spicy' ? '연애·술·흑역사·돈 질문이 나와요.' : '성격·습관 같은 가벼운 질문이 나와요.'),
        penaltySetting(s, enabled, '많이 뽑힌 횟수만 세요.'),
      ].join('');
    }
    if (key === 'nunchi') {
      return [
        chips('rounds', '판 수', [[5, '5판'], [10, '10판'], [15, '15판']], s.rounds, enabled),
        penaltySetting(s, enabled, '많이 걸린 횟수만 세요.'),
      ].join('');
    }
    if (key === 'society') {
      return [
        penaltySetting(s, enabled, '이긴 편·진 편만 보여줘요.'),
        '<p class="hint">5~6명 결사원 1·수장 1 · 7~8명 결사원 2·수장 1 · 9~10명 결사원 3·수장 1 · 나머지는 시민</p>',
      ].join('');
    }
    if (key === 'mafia') {
      return [
        chips('rounds', '판 수', [[1, '1판'], [3, '3판'], [5, '5판']], s.rounds, enabled),
        chips('talkSeconds', '토론 시간', [[120, '2분'], [180, '3분'], [300, '5분']], s.talkSeconds, enabled, '4~5명은 마피아 1·경찰 1, 6명부터 마피아 2·경찰 1·의사 1이에요.'),
      ].join('');
    }
    if (key === 'balance') {
      return [
        chips('count', '문제 수', [[5, '5문제'], [7, '7문제'], [10, '10문제']], s.count, enabled),
        chips('category', '주제', [['all', '전체'], ...state.catalog.balance.categories.map(c => [c, c])], s.category, enabled),
        chips('anonymous', '공개 방식', [[false, '누가 골랐는지 공개'], [true, '익명']], s.anonymous, enabled),
      ].join('');
    }
    return '';
  }

  function screenLobby() {
    const selected = state.catalog.games.find(g => g.key === state.gameKey);
    return `
      <main class="page">
        <section class="card">
          <div class="screen-lobby">
            <img class="qr" src="${rooms}/qr/${esc(state.code)}.svg" alt="${tr('입장 QR 코드', 'QR code to join')}">
            <div>
              ${wordmark('div')}
              <p class="join-hint">${tr('폰 카메라로 QR을 찍거나, 아래 코드로 들어오세요', 'Scan the QR with your phone, or enter the code')}</p>
              <div class="room-code">${esc(state.code)}</div>
              <p class="link-text" style="font-size:18px">${esc(state.joinUrl)}</p>
            </div>
          </div>
        </section>
        <section class="card screen-next">
          <div>
            <div class="label" style="font-size:20px">${tr(`참가자 ${state.players.length}명 · 다음 게임`, `Players ${state.players.length} · Next game`)}: ${esc(selected.title)}</div>
            ${state.players.length ? seatingBlock(false) || playersBlock(false) : `<p class="hint" style="font-size:20px">${tr('아직 아무도 없어요.', 'No one here yet')}</p>`}
          </div>
          ${smallCover(selected.key)}
        </section>
      </main>`;
  }

  function gamePage() {
    const g = state.game;
    const info = state.catalog.games.find(x => x.key === g.key);
    const pages = { liar: liarPage, mafia: mafiaPage, majority: majorityPage, image: imagePage, nunchi: nunchiPage, society: societyPage, ghost: ghostPage, balance: balancePage, chosung: chosungPage, telepathy: telepathyPage, weknow: weknowPage, whoami: whoamiPage, alkkagi: alkkagiPage };
    const body = info.scores ? versusPage(g) : pages[g.key](g);
    const screen = route.view === 'screen';
    return `
      <main class="page">
        <div class="topbar">
          <div><div class="title">${esc(info.title)}</div><div class="sub">${screen ? `${tr('방 코드', 'Room code')} ${esc(state.code)}` : `${esc(state.me.name)}${tr('님', '')}`}</div></div>
          ${isHost() ? `<button class="btn ghost small" data-act="end">${tr('게임 끝내기', 'End game')}</button>` : ''}
          ${state.me && !isHost() ? `<button class="btn ghost small" data-act="leave">${tr('나가기', 'Leave')}</button>` : ''}
        </div>
        ${body}
      </main>`;
  }

  function rankingBlock(rows, points = {}) {
    const medal = rank => ({ 1: '🥇', 2: '🥈', 3: '🥉' })[rank] || rank;
    return `<ol class="rank-list">${rows.map(row => {
      const p = person(row.id);
      const plus = points[row.id] ? `<span class="plus">+${points[row.id]}</span>` : '';
      return `<li><span class="pos">${medal(row.rank)}</span><span class="who"><span class="dot" style="background:${esc(p.color)}"></span><span>${esc(p.name)}</span></span><span class="pts">${row.score}점${plus}</span></li>`;
    }).join('')}</ol>`;
  }

  function finalBlock(g, againLabel, extra = '') {
    const titles = g.titles || [];
    return `
      <div class="banner end">최종 결과</div>
      ${extra}
      ${g.ranking ? `<section class="card">${rankingBlock(g.ranking)}</section>` : ''}
      ${titles.length ? `<section class="card"><div class="label">오늘의 칭호</div><div class="titles">${g.titles.map(t => `
        <div class="title-card"><div class="t">${esc(t.title)}</div><div>${names(t.ids)}</div><div class="d">${esc(t.desc)}</div></div>`).join('')}</div></section>` : ''}
      ${isHost() ? `<div class="actions">
        <button class="btn primary big" data-act="restart">${againLabel}</button>
        <button class="btn big" data-act="to-lobby">다른 게임 고르기</button>
      </div>` : waitingHost('방장이 다음 게임을 고르는 중...')}`;
  }

  // ------------------------------------------------------------ liar

  function liarPage(g) {
    const head = `<div class="phase-head"><div class="step">라운드 ${g.round}/${g.rounds} · 카테고리 ${esc(g.category)}</div>`;
    const me = g.me;

    if (g.phase === 'talk') {
      return `
        ${head}<h2>제시어를 확인하세요</h2></div>
        ${me ? wordCard(g) : '<section class="card center"><p class="big-text">폰에서 꾹 눌러 제시어를 확인하세요</p></section>'}
        <section class="card">
          <div class="label">설명 순서</div>
          <ol class="order">${g.order.map(id => `<li>${pchip(id)}</li>`).join('')}</ol>
          <p class="hint">순서대로 제시어를 한 문장씩 설명하세요. 라이어는 들키지 않게! 다 돌면 투표해요.</p>
        </section>
        ${hostBtn('투표 시작', gameAct('startVote'))}
        ${waitingHost('설명이 끝나면 방장이 투표를 시작해요.')}`;
    }

    if (g.phase === 'vote') {
      const canVote = me && me.inRound;
      return `
        ${head}<h2>${g.revote ? '재투표! 동표자 중에서 골라주세요' : '라이어는 누구일까?'}</h2></div>
        ${timer(g.deadline)}
        ${canVote
          ? `<div class="vote-grid">${g.candidates.filter(id => id !== meId()).map(id => {
              const p = person(id);
              return `<button class="vote-btn ${me.vote === id ? 'on' : ''}" ${gameAct('vote', `data-target="${id}"`)}><span class="dot" style="background:${esc(p.color)}"></span><span class="n">${esc(p.name)}</span></button>`;
            }).join('')}</div>
            <p class="hint" style="text-align:center">${me.vote ? '마감 전까지는 다시 고를 수 있어요.' : '라이어라고 생각하는 사람을 눌러주세요.'}</p>`
          : `<section class="card center"><div class="players" style="justify-content:center">${g.candidates.map(id => pchip(id)).join('')}</div>${me ? '<p class="hint">이번 라운드는 구경해요.</p>' : ''}</section>`}
        <div class="progress">${g.votedCount}/${g.voterCount}명 투표 완료</div>
        ${hostBtn('투표 마감', gameAct('closeVote'), 'big')}`;
    }

    if (g.phase === 'tie') {
      return `
        ${head}<h2>동표가 나왔어요!</h2></div>
        <section class="card center">
          <div class="players" style="justify-content:center">${g.tied.map(id => pchip(id)).join('')}</div>
          <p class="hint">동표인 사람끼리 한 번 더 설명한 뒤 재투표해요. 또 동표면 라이어 승리!</p>
        </section>
        ${hostBtn('재투표 시작', gameAct('startVote'))}
        ${waitingHost()}`;
    }

    if (g.phase === 'guess') {
      const iAmLiar = meId() === g.liarId;
      return `
        <div class="banner">라이어 발견!<small>${esc(person(g.liarId).name)}님이 라이어였어요</small></div>
        ${timer(g.deadline)}
        ${iAmLiar
          ? `<form class="card" data-act="guess">
              <div class="label">${g.fool ? `사실 당신이 라이어였어요! 당신이 받은 단어는 "${esc(me.word)}"였어요.` : '마지막 기회!'}</div>
              <p class="big-text">시민들의 제시어는?</p>
              <input id="guess" maxlength="20" placeholder="카테고리: ${esc(g.category)}" autocomplete="off">
              <button class="btn primary big" type="submit">정답 제출</button>
            </form>`
          : `<section class="card center"><p class="big-text">라이어가 제시어를 맞히는 중...</p><p class="hint">맞히면 라이어 승리, 틀리면 시민 승리!</p></section>`}
        ${hostBtn('건너뛰기 (오답 처리)', gameAct('skipGuess'), 'ghost')}`;
    }

    if (g.phase === 'result') return liarResult(g);
    return finalBlock(g, '라이어 게임 한 번 더');
  }

  function wordCard(g) {
    const me = g.me;
    if (!me.inRound) {
      return '<section class="card center"><p class="big-text">이번 라운드는 구경해요</p><p class="hint">다음 라운드부터 함께할 수 있어요.</p></section>';
    }
    const inner = me.isLiar
      ? `<div class="liar">당신은 라이어!</div><div class="sub">카테고리는 "${esc(g.category)}"<br>다른 사람 설명을 듣고 들키지 않게 설명하세요</div>`
      : `<div class="sub">제시어</div><div class="word">${esc(me.word)}</div><div class="sub">라이어에게 들키지 않게 돌려서 설명하세요</div>`;
    return `
      <div class="word-card ${ui.holding ? 'revealed' : ''}" data-hold>
        <div class="cover">👆 꾹 누르고 있으면<br>제시어가 보여요</div>
        <div class="inner">${inner}</div>
      </div>`;
  }

  function liarResult(g) {
    const liarWon = g.winner === 'liar';
    let reason;
    if (!g.accusedId) reason = '라이어를 찾지 못했어요';
    else if (g.accusedId !== g.liarId) reason = `${esc(person(g.accusedId).name)}님은 시민이었어요!`;
    else if (g.guessCorrect) reason = `라이어가 제시어 "${esc(g.guess)}"를 맞혔어요!`;
    else if (g.guess) reason = `라이어의 답 "${esc(g.guess)}"는 틀렸어요`;
    else reason = '라이어가 제시어를 맞히지 못했어요';

    const votersFor = id => Object.keys(g.votes).filter(v => g.votes[v] === id);
    const max = Math.max(1, ...g.tally.map(t => t.votes));

    return `
      <div class="banner ${liarWon ? '' : 'blue'}">${liarWon ? '라이어 승리!' : '시민 승리!'}<small>${reason}</small></div>
      <section class="card">
        <dl class="kv">
          <dt>라이어</dt><dd>${pchip(g.liarId)}</dd>
          <dt>제시어</dt><dd>${esc(g.word)}</dd>
          ${g.fool ? `<dt>라이어의 단어</dt><dd>${esc(g.liarWord)}</dd>` : ''}
        </dl>
      </section>
      ${g.tally ? `<section class="card">
        <div class="label">${g.revote ? '재투표 결과' : '투표 결과'}</div>
        <div class="tally">${g.tally.map(t => {
          const p = person(t.id);
          const who = votersFor(t.id);
          return `<div class="tally-row" title="${who.length ? names(who) : ''}">
            <span class="who"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</span>
            <span class="bar"><i style="width:${(t.votes / max) * 100}%"></i></span>
            <span class="n">${t.votes}</span>
          </div>`;
        }).join('')}</div>
      </section>` : ''}
      <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking, g.points)}</section>
      ${isHost() ? `<div class="actions">
        <button class="btn primary big" ${gameAct('next')}>${g.lastRound ? '최종 결과 보기' : '다음 라운드'}</button>
        ${g.guess ? `<button class="btn ghost" ${gameAct('flipJudge')}>판정 바꾸기 (${g.guessCorrect ? '오답으로' : '정답으로'})</button>` : ''}
      </div>` : waitingHost()}`;
  }

  // ------------------------------------------------------------ ghost

  const GHOST_CONSONANTS = ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ', 'ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ'];
  const GHOST_VOWELS = ['ㅏ', 'ㅑ', 'ㅓ', 'ㅕ', 'ㅗ', 'ㅛ', 'ㅜ', 'ㅠ', 'ㅡ', 'ㅣ', 'ㅐ', 'ㅒ', 'ㅔ', 'ㅖ'];

  // 유령 자판: 자음·모음을 한 개씩 누르면 바로 모두에게 보인다.
  function ghostKeypad() {
    const key = j => `<button class="gk ${GHOST_VOWELS.includes(j) ? 'v' : ''}" ${gameAct('jamo', `data-text="${j}"`)}>${j}</button>`;
    return `
      <div class="ghost-keys">${GHOST_CONSONANTS.map(key).join('')}</div>
      <div class="ghost-keys">${GHOST_VOWELS.map(key).join('')}</div>
      <div class="row">
        <button class="btn" style="flex:1" ${gameAct('jamo', 'data-text=" "')}>띄어쓰기</button>
        <button class="btn primary" style="flex:1" ${gameAct('done')}>다 썼어요</button>
      </div>`;
  }

  function ghostAsked(g) {
    if (!g.asked.length) return '';
    return `
      <section class="card">
        <div class="label">지난 질문</div>
        ${g.asked.map(a => `<div class="line"><span class="muted">${esc(a.question)}</span><span class="quote">${a.shown ? esc(a.shown) : '(답 없음)'}</span></div>`).join('')}
      </section>`;
  }

  // 팀전 화면 ------------------------------------------------------
  const TEAM_NAME = { A: '🟠팀', B: '🔵팀' };

  function teamColumns(g) {
    return `<div class="team-cols">${['A', 'B'].map(t => `
      <div class="team-col team-${t}">
        <div class="team-name">${TEAM_NAME[t]}${g.wins ? ` · ${g.wins[t]}승` : ''}</div>
        ${g.teams[t].map(id => `<div>${pchip(id)}${g.ghosts && g.ghosts[t] === id ? ' 👻' : ''}</div>`).join('')}
      </div>`).join('')}</div>`;
  }

  // 지난 차례들: 상대 팀 질문은 🔒, 획은 모두 보인다.
  function teamAsked(g) {
    if (!g.asked || !g.asked.length) return '';
    return `<div class="team-cols">${['A', 'B'].map(t => `
      <div class="team-col team-${t}">
        <div class="team-name">${TEAM_NAME[t]} 기록</div>
        ${g.asked.filter(a => a.team === t).map(a => `
          <div class="team-log">
            <div class="muted">${a.question ? esc(a.question) : '🔒 비밀 질문'}</div>
            <div class="quote">${a.shown ? esc(a.shown) : '(답 없음)'}</div>
            ${a.guess ? `<div class="muted">답: "${esc(a.guess)}"</div>` : ''}
          </div>`).join('') || '<div class="muted">아직 없음</div>'}
      </div>`).join('')}</div>`;
  }

  function ghostTeamPage(g) {
    const me = g.me || {};
    if (g.phase === 'final') {
      const w = g.wins;
      const extra = `<section class="card center"><div class="big-text">${TEAM_NAME.A} ${w.A}승 · ${TEAM_NAME.B} ${w.B}승</div></section>`;
      return finalBlock(g, '유령 받아쓰기 한 번 더', extra);
    }
    if (g.phase === 'teams') {
      return `
        <div class="phase-head"><div class="step">팀전 · ${g.rounds}판</div><h2>팀을 확인하세요</h2></div>
        ${teamColumns(g)}
        <p class="hint" style="text-align:center">판마다 팀에서 한 명씩 돌아가며 유령(👻)이 돼요</p>
        ${isHost() ? `<div class="actions"><button class="btn primary big" ${gameAct('begin')}>시작</button><button class="btn" ${gameAct('shuffle')}>팀 섞기</button></div>` : waitingHost('방장이 팀을 확인하는 중...')}`;
    }
    if (g.phase === 'result') {
      const banner = g.winnerTeam
        ? `<div class="banner ${g.winnerTeam === 'B' ? 'blue' : ''}">${TEAM_NAME[g.winnerTeam]} 정답!<small>비밀 단어는 "${esc(g.word)}"(${esc(g.category)})</small></div>`
        : `<div class="banner">무승부<small>비밀 단어는 "${esc(g.word)}"(${esc(g.category)})</small></div>`;
      return `
        ${banner}
        ${teamAsked(g)}
        <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking, g.points)}</section>
        ${isHost() ? `<button class="btn primary big" ${gameAct('next')}>${g.lastRound ? '최종 결과 보기' : '다음 판'}</button>` : waitingHost()}`;
    }

    const turnName = TEAM_NAME[g.qTeam];
    const myTurn = me.team === g.qTeam;
    const head = `<div class="phase-head"><div class="step">${g.round}/${g.rounds}판 · ${g.category ? `주제 ${esc(g.category)}` : '주제 비밀'} · 🟠 ${g.turns.A}/${g.maxTurns} · 🔵 ${g.turns.B}/${g.maxTurns}</div>`;
    const secret = me.isGhost ? `<div class="ghost-secret">👻 비밀 단어 <b>${esc(me.word)}</b> · 유령만 보여요</div>` : '';

    if (g.phase === 'vote') {
      const body = me.isActive
        ? `<div class="option-list">${g.cards.map((c, i) => `<button class="option-btn ${me.vote === i ? 'on' : ''}" ${gameAct('vote', `data-index="${i}"`)}>${esc(c)}</button>`).join('')}</div>`
        : `<section class="card center"><p class="big-text">${turnName}이 질문을 고르는 중</p><p class="hint">${myTurn ? '우리 팀 유령에게 물을 질문이에요' : '상대 팀 질문은 비밀이에요. 획만 볼 수 있어요'}</p></section>`;
      return `
        ${head}<h2>${turnName} 차례</h2></div>
        ${timer(g.deadline)}
        ${secret}
        ${body}
        <div class="progress">${g.votedCount}/${g.voterCount}명 투표</div>
        ${teamAsked(g)}
        ${hostBtn('바로 정하기', gameAct('skip'), 'ghost')}`;
    }

    let status;
    if (g.writing) status = `${turnName} 유령이 쓰는 중…`;
    else if (g.stopped) status = `${esc(person(g.stoppedBy).name)}님이 그만! ${turnName}이 15초 안에 맞혀요`;
    else status = `${turnName}이 15초 안에 맞혀요`;

    let action = '';
    if (me.isActiveGhost) {
      action = g.writing
        ? `<section class="card"><div class="label">자음·모음을 한 개씩 누르세요 · 상대 팀도 획을 봐요</div>${ghostKeypad()}</section>`
        : '<div class="waiting">우리 팀이 맞히는 중이에요</div>';
    } else if (me.isActive) {
      const stopBtn = g.writing && g.strokes > 0 ? `<button class="btn big ghost-stop" ${gameAct('stop')}>그만!</button>` : '';
      action = stopBtn + `
        <form class="card" data-act="ghost-guess">
          <div class="label">팀 정답은 이번 차례에 한 번! 상의해서 쓰세요</div>
          <div class="row"><input id="gh-guess" maxlength="20" placeholder="비밀 단어는?" autocomplete="off"><button class="btn primary" type="submit">맞히기</button></div>
        </form>`;
    } else if (me.team) {
      action = `<div class="waiting">${myTurn ? '우리 팀이 맞히는 중' : `${turnName} 차례 · 획을 보고 추리해 두세요`}</div>`;
    }

    return `
      ${head}<h2>${g.question ? esc(g.question) : `🔒 ${turnName}의 비밀 질문`}</h2></div>
      ${timer(g.deadline)}
      ${secret}
      <section class="card center ink-card team-${g.qTeam}">
        <div class="ink">${g.ink ? esc(g.ink) : '<span class="muted">…</span>'}</div>
        <div class="hint">${status}</div>
      </section>
      ${action}
      ${teamAsked(g)}
      ${hostBtn('이 차례 넘기기', gameAct('skip'), 'ghost')}`;
  }

  function ghostPage(g) {
    if (g.mode === 'team') return ghostTeamPage(g);
    const me = g.me;
    const ghostName = esc(person(g.ghost).name);
    if (g.phase === 'final') return finalBlock(g, '유령 받아쓰기 한 번 더');
    if (g.phase === 'result') {
      const banner = g.winner
        ? `<div class="banner blue">${esc(person(g.winner).name)}님 정답!<small>비밀 단어는 "${esc(g.word)}"(${esc(g.category)}) · 유령 ${ghostName}님도 +1</small></div>`
        : `<div class="banner">아무도 못 맞혔어요<small>비밀 단어는 "${esc(g.word)}"(${esc(g.category)})</small></div>`;
      return `
        ${banner}
        ${ghostAsked(g)}
        <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking, g.points)}</section>
        ${isHost() ? `<button class="btn primary big" ${gameAct('next')}>${g.lastRound ? '최종 결과 보기' : '다음 판'}</button>` : waitingHost()}`;
    }

    const head = `<div class="phase-head"><div class="step">${g.round}/${g.rounds}판 · 유령 ${ghostName} · ${g.category ? `주제 ${esc(g.category)}` : '주제 비밀'} · 질문 ${g.qNumber}/${g.qMax}</div>`;
    const secret = me && me.isGhost ? `<div class="ghost-secret">🤫 비밀 단어 <b>${esc(me.word)}</b> · 나만 보여요${g.level === 'normal' ? ' · 주제도 비밀' : ''}</div>` : '';

    if (g.phase === 'vote') {
      const canVote = me && me.isGuesser;
      return `
        ${head}<h2>유령에게 물을 질문을 골라요</h2></div>
        ${timer(g.deadline)}
        ${secret}
        <div class="option-list">${g.cards.map((c, i) => `<button class="option-btn ${me && me.vote === i ? 'on' : ''}" ${canVote ? gameAct('vote', `data-index="${i}"`) : 'disabled'}>${esc(c)}</button>`).join('')}</div>
        ${me && me.isGhost ? '<p class="hint" style="text-align:center">다른 사람들이 질문을 고르는 중이에요</p>' : ''}
        <div class="progress">${g.votedCount}/${g.voterCount}명 투표</div>
        ${ghostAsked(g)}
        ${hostBtn('바로 정하기', gameAct('skip'), 'ghost')}`;
    }

    // ink: 유령이 쓰는 중이거나, 멈춘 뒤 정답 쓸 시간
    let status;
    if (g.writing) status = `${ghostName}님이 쓰는 중…`;
    else if (g.stopped) status = `${esc(person(g.stoppedBy).name)}님이 그만! 15초 안에 맞혀요`;
    else if (g.finished) status = '유령이 다 썼어요! 15초 안에 맞혀요';
    else status = '시간 끝! 15초 안에 맞혀요';

    const guessesLine = Object.keys(g.guessed).length
      ? `<p class="hint">땡: ${Object.entries(g.guessed).map(([id, t]) => `${esc(person(id).name)} "${esc(t)}"`).join(', ')}</p>`
      : '';

    let action = '';
    if (me && me.isGhost) {
      action = g.writing
        ? `<section class="card"><div class="label">자음·모음을 한 개씩 누르세요 · 지울 수 없어요</div>${ghostKeypad()}</section>`
        : '<div class="waiting">다들 맞히는 중이에요</div>';
    } else if (me && me.isGuesser) {
      const stopBtn = g.writing && g.strokes > 0 ? `<button class="btn big ghost-stop" ${gameAct('stop')}>그만!</button>` : '';
      const guessForm = me.guess === null
        ? `<form class="card" data-act="ghost-guess">
            <div class="label">정답은 질문마다 한 번만 쓸 수 있어요</div>
            <div class="row"><input id="gh-guess" maxlength="20" placeholder="비밀 단어는?" autocomplete="off"><button class="btn primary" type="submit">맞히기</button></div>
          </form>`
        : `<div class="waiting">"${esc(me.guess)}" 땡! 다음 질문에서 다시 맞혀요</div>`;
      action = stopBtn + guessForm;
    }

    return `
      ${head}<h2>${esc(g.question)}</h2></div>
      ${timer(g.deadline)}
      ${secret}
      <section class="card center ink-card">
        <div class="ink">${g.ink ? esc(g.ink) : '<span class="muted">…</span>'}</div>
        <div class="hint">${status}</div>
      </section>
      ${action}
      ${guessesLine}
      ${ghostAsked(g)}
      ${hostBtn('이 질문 넘기기', gameAct('skip'), 'ghost')}`;
  }

  // ------------------------------------------------------------ majority

  function majorityPage(g) {
    if (g.phase === 'final') {
      const sock = g.sock ? `<div class="banner">벌칙 당첨! 🧦<small>${esc(person(g.sock).name)}님이 짝짝이 양말을 들고 끝났어요</small></div>` : '';
      return finalBlock(g, '대세를 따르라 한 번 더', sock);
    }
    const me = g.me;
    const sockNow = g.sock ? ` · 🧦 ${esc(person(g.sock).name)}` : '';
    const head = `<div class="phase-head"><div class="step">${g.index + 1}/${g.total}번째 문제 · ${esc(g.category)}${sockNow}</div><h2>${esc(g.question)}</h2></div>`;

    if (g.phase === 'answer') {
      ui.mjFrom = null;
      let body;
      if (me && me.inRound) {
        body = `
          <form class="card" data-act="majority-answer">
            <div class="label">다들 쓸 것 같은 답을 쓰세요</div>
            <div class="row">
              <input id="mj-answer" maxlength="15" placeholder="${me.answer ? '바꾸려면 다시 쓰기' : '내 답'}" autocomplete="off">
              <button class="btn primary" type="submit">${me.answer ? '바꾸기' : '내기'}</button>
            </div>
            ${me.answer ? `<p class="hint">내 답: <b>${esc(me.answer)}</b> · 시간 안에는 바꿀 수 있어요</p>` : ''}
          </form>`;
      } else if (me) {
        body = '<section class="card center"><p class="big-text">이번 문제는 구경해요</p></section>';
      } else {
        body = '<section class="card center"><p class="big-text">폰에 답을 쓰는 중이에요</p><p class="hint">다들 쓸 것 같은 답을 맞혀야 점수!</p></section>';
      }
      return `
        ${head}
        ${timer(g.deadline)}
        ${body}
        <div class="progress">${g.answeredCount}/${g.answerTotal}명 답 완료</div>
        ${hostBtn('바로 공개', gameAct('close'), 'ghost')}`;
    }

    // 공개: 같은 답끼리 묶어서, 대세 묶음을 강조한다.
    const host = isHost();
    const groups = g.groups.map(gr => `
      <button class="mj-group ${gr.majority ? 'majority' : ''} ${ui.mjFrom === gr.index ? 'picked' : ''}" data-act="mj-group" data-index="${gr.index}" ${host ? '' : 'disabled'}>
        <span class="mj-label">${esc(gr.label)}${gr.merged.length ? `<small> + ${gr.merged.map(esc).join(', ')}</small>` : ''}</span>
        <span class="mj-count">${gr.ids.length}명${gr.majority ? ' · 대세!' : ''}</span>
        <span class="players">${gr.ids.map(id => pchip(id)).join('')}</span>
      </button>`).join('');
    const sockBanner = g.sockTo
      ? `<div class="banner">🧦 짝짝이 양말!<small>${esc(person(g.sockTo).name)}님만 혼자 다른 답을 썼어요</small></div>`
      : '';
    const noMajority = g.groups.every(gr => !gr.majority) ? '<p class="hint" style="text-align:center">겹친 답이 없어서 이번 문제는 점수가 없어요</p>' : '';
    return `
      ${head}
      ${sockBanner}
      <section class="card">
        <div class="label">모두의 답</div>
        <div class="mj-groups">${groups}</div>
        ${noMajority}
        ${g.noAnswer.length ? `<p class="hint">답 안 씀: ${names(g.noAnswer)}</p>` : ''}
        ${host ? `<p class="hint">${ui.mjFrom !== null && ui.mjFrom !== undefined ? '합칠 묶음을 하나 더 누르세요 (같은 걸 다시 누르면 취소)' : '같은 뜻의 답은 두 묶음을 차례로 눌러 합칠 수 있어요'}</p>` : ''}
      </section>
      <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking, g.points)}</section>
      ${host ? `<button class="btn primary big" ${gameAct('next')}>${g.last ? '최종 결과 보기' : '다음 문제'}</button>` : waitingHost()}`;
  }

  // ------------------------------------------------------------ image

  // 질문은 "제일 ~할 것 같은 사람" 꼴로 저장돼 있다.
  const nims = ids => ids.map(id => `${esc(person(id).name)}님`).join(', ');
  const imageQuestion = text => `이 중에 ${esc(text)}은?`;

  // 벌칙 모드(g.penalty 가 글자, 비어 있어도)면 벌칙 말투, 없음(null)이면 "뽑힘" 말투.
  const imageHasPenalty = g => typeof g.penalty === 'string';
  const imageCount = (g, n) => (imageHasPenalty(g) ? `🍺 벌칙 ${n}번` : `${n}번 뽑힘`);

  function imagePenalties(g, rows) {
    return `<ol class="rank-list">${rows.map(row => {
      const p = person(row.id);
      const zero = imageHasPenalty(g) ? '벌칙 없음' : '안 뽑힘';
      return `<li><span class="pos">${row.count ? row.rank : '-'}</span><span class="who"><span class="dot" style="background:${esc(p.color)}"></span><span>${esc(p.name)}</span></span><span class="pts">${row.count ? imageCount(g, row.count) : zero}</span></li>`;
    }).join('')}</ol>`;
  }

  function imagePage(g) {
    const penalty = imageHasPenalty(g);
    if (g.phase === 'final') {
      const top = g.penalties.find(r => r.count);
      const king = g.kings.length
        ? `<div class="banner">👑 오늘의 이미지왕<small>${nims(g.kings)} · ${penalty ? `벌칙 ${top.count}번` : `${top.count}번 뽑힘`}</small></div>`
        : `<div class="banner blue">오늘은 이미지왕이 없어요<small>${penalty ? '아무도 벌칙을 받지 않았어요' : '아무도 뽑히지 않았어요'}</small></div>`;
      const tally = `<section class="card"><div class="label">${penalty ? '벌칙 횟수 (많을수록 이미지왕)' : '많이 뽑힌 순'}</div>${imagePenalties(g, g.penalties)}</section>`;
      return finalBlock(g, '이미지 게임 한 번 더', king + tally);
    }
    const me = g.me;
    const head = `<div class="phase-head"><div class="step">${g.index + 1}/${g.total}번째 질문 · ${g.spice === 'spicy' ? '🌶️ 매운맛' : '순한맛'}</div><h2>${imageQuestion(g.question)}</h2></div>`;

    if (g.phase === 'pick') {
      let body;
      if (me && me.inRound) {
        const buttons = g.candidates.map(id => {
          const p = person(id);
          const on = me.pick === id;
          return `<button class="img-pick ${on ? 'on' : ''}" ${gameAct('pick', `data-target="${id}"`)} aria-pressed="${on}"><span class="dot" style="background:${esc(p.color)}"></span><span class="n">${esc(p.name)}</span>${id === meId() ? '<small>나</small>' : ''}</button>`;
        }).join('');
        body = `
          <section class="card">
            <div class="label">한 명을 지목하세요 · 나를 골라도 돼요</div>
            <div class="img-grid">${buttons}</div>
            <p class="hint">${me.pick ? `내 선택: <b>${esc(person(me.pick).name)}</b> · 다 고르기 전까지 바꿀 수 있어요` : '누가 누구를 골랐는지는 공개 때 다 나와요'}</p>
          </section>`;
      } else if (me) {
        body = '<section class="card center"><p class="big-text">이번 질문은 구경해요</p></section>';
      } else {
        const rule = penalty ? `제일 많이 뽑히면 🍺 벌칙${g.penalty ? `: ${esc(g.penalty)}` : ''}` : '누가 제일 많이 뽑힐까요?';
        body = `<section class="card center"><p class="big-text">폰으로 지목하는 중이에요</p><p class="hint">${rule}</p></section>`;
      }
      return `
        ${head}
        ${timer(g.deadline)}
        ${body}
        <div class="progress">${g.pickedCount}/${g.pickTotal}명 골랐어요</div>
        ${hostBtn('바로 공개', gameAct('close'), 'ghost')}`;
    }

    // 공개: 표 막대 + 누가 누구를 골랐는지 전부
    const max = Math.max(1, ...g.votes.map(v => v.votes));
    const hit = new Set(g.penalized);
    const top = g.votes[0] ? g.votes[0].votes : 0;
    const tie = g.penalized.length > 1 ? ' 동점' : '';
    let banner;
    if (!g.penalized.length) {
      banner = penalty
        ? '<div class="banner blue">벌칙 없음<small>아무도 지목하지 않았어요</small></div>'
        : '<div class="banner blue">아무도 안 골랐어요</div>';
    } else if (penalty) {
      banner = `<div class="banner img-banner">${g.penalty ? `🍺 벌칙: ${esc(g.penalty)}` : '🍺 벌칙!'}<small>${nims(g.penalized)} · ${top}표${tie}</small></div>`;
    } else {
      banner = g.penalized.length > 1
        ? `<div class="banner img-banner ${g.penalized.length > 2 ? 'many' : ''}">👉 ${nims(g.penalized)}<small>${top}표씩 동점</small></div>`
        : `<div class="banner img-banner">👉 ${nims(g.penalized)} · ${top}표</div>`;
    }
    const bars = g.votes.map(v => {
      const p = person(v.id);
      return `<div class="img-row ${hit.has(v.id) ? 'hit' : ''} ${v.votes ? '' : 'zero'}">
        <div class="bar-label"><span class="who"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}${hit.has(v.id) ? (penalty ? ' 🍺' : ' 👉') : ''}</span><span>${v.votes}표</span></div>
        <div class="bar img-bar"><i style="width:${(v.votes / max) * 100}%"></i></div>
      </div>`;
    }).join('');
    const picks = g.picks.map(x => `<div class="img-arrow">${pchip(x.from)}<span class="to">→</span>${pchip(x.to)}${x.from === x.to ? '<span class="tag">셀프</span>' : ''}</div>`).join('');
    return `
      ${head}
      ${banner}
      <section class="card"><div class="label">받은 표</div><div class="bars">${bars}</div></section>
      <section class="card">
        <div class="label">누가 누구를?</div>
        ${picks || '<p class="hint">아무도 고르지 않았어요</p>'}
        ${g.noPick.length ? `<p class="hint">기권: ${names(g.noPick)}</p>` : ''}
      </section>
      ${g.penalties.some(r => r.count) ? `<section class="card"><div class="label">${penalty ? '지금까지 벌칙' : '지금까지 많이 뽑힌 순'}</div>${imagePenalties(g, g.penalties.filter(r => r.count))}</section>` : ''}
      ${isHost() ? `<button class="btn primary big" ${gameAct('next')}>${g.last ? '최종 결과 보기' : '다음 질문'}</button>` : waitingHost()}`;
  }

  // ------------------------------------------------------------ nunchi

  const nunchiKey = g => `${g.index}:${g.goAt}`;
  const ncNames = ids => ids.map(id => esc(person(id).name)).join('·');
  // 벌칙 모드(g.penalty 가 글자, 비어 있어도)면 벌칙 말투, 없음(null)이면 "걸림" 말투. 이미지 게임과 같다.
  const ncHasPenalty = g => typeof g.penalty === 'string';
  const ncCount = (g, n) => (ncHasPenalty(g) ? `🍺 벌칙 ${n}번` : `${n}번 걸림`);

  // 캐릭터 모습: sit(앉음) stand(일어남) crash(동시) last(꼴찌) false(부정 출발) away(자리 비움)
  function ncPoses(g) {
    const poses = {};
    const badges = {};
    for (const id of g.players) poses[id] = 'sit';
    for (const o of g.order) {
      for (const id of o.ids) {
        poses[id] = o.crash ? 'crash' : 'stand';
        badges[id] = { n: o.n, pending: o.pending && !o.crash };
      }
    }
    for (const id of g.falseStarts) poses[id] = 'false';
    for (const id of g.last) poses[id] = 'last';
    for (const id of g.away) poses[id] = 'away';
    // 내가 방금 누름: 서버 확인 전에 바로 일어난다.
    const me = meId();
    if (me && poses[me] === 'sit' && ui.ncSent === nunchiKey(g) && g.phase !== 'reveal') {
      poses[me] = 'stand';
      badges[me] = { n: null, pending: true };
    }
    return { poses, badges };
  }

  // 다시 그려도(innerHTML) 애니메이션이 처음부터 다시 돌지 않도록, 모습이 바뀐 시각을 기억해 두고
  // 그 뒤 다시 그릴 때는 지난 시간만큼 앞으로 당겨서(음수 delay) 이어서 재생한다.
  const ncSeen = { key: null, at: {} };
  function ncAnim(g, id, pose) {
    const key = nunchiKey(g);
    if (ncSeen.key !== key) {
      ncSeen.key = key;
      ncSeen.at = {};
    }
    const now = Date.now();
    const prev = ncSeen.at[id];
    // 처음 본 모습(새로 고침 등)은 애니메이션 없이 그 모습으로 바로 보여준다.
    if (!prev) ncSeen.at[id] = { pose, at: 0 };
    else if (prev.pose !== pose) ncSeen.at[id] = { pose, at: now };
    const at = ncSeen.at[id].at;
    const elapsed = now - at;
    return at && elapsed < 900 ? { cls: 'anim', style: `--t:-${elapsed}ms;` } : { cls: '', style: '' };
  }

  function ncFace(pose) {
    const ink = '#2B2118';
    const eyes = (y = 44) => `<circle cx="25" cy="${y}" r="3.3" fill="${ink}"/><circle cx="39" cy="${y}" r="3.3" fill="${ink}"/>`;
    const xEye = (x, y) => `<path d="M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;
    const sadBrows = `<path d="M21 39l6-3M43 39l-6-3" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`;
    const frown = `<path d="M27 58q5-5 10 0" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    switch (pose) {
      case 'stand':
        return `${eyes()}<path d="M26 52q6 8 12 0z" fill="${ink}"/>`;
      case 'crash':
        return `${xEye(25, 44)}${xEye(39, 44)}<path d="M25 56q3.5-3 7 0t7 0" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
      case 'last':
        return `${eyes(45)}${sadBrows}${frown}<path class="nc-sweat" d="M49 30q5 7 0 10q-5-3 0-10z" fill="#6EC1F0" stroke="#fff" stroke-width="1"/>`;
      case 'false':
        return `${eyes(45)}${sadBrows}${frown}`;
      case 'away':
        return `<path d="M22 45h6M36 45h6" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/><path d="M29 55h6" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`;
      default:
        return `${eyes()}<path d="M28 53q4 4 8 0" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    }
  }

  // 위쪽 무대: 참가자마다 의자에 앉은 젤리빈 캐릭터 (한 줄, 10명까지)
  function ncStage(g) {
    const { poses, badges } = ncPoses(g);
    const seatOf = Object.fromEntries(g.players.map((id, i) => [id, i]));
    // 동시에 누른 사람끼리는 서로 쪽으로 머리를 부딪친다.
    const dir = {};
    for (const o of g.order.filter(x => x.crash)) {
      const mid = o.ids.reduce((sum, id) => sum + seatOf[id], 0) / o.ids.length;
      for (const id of o.ids) dir[id] = Math.sign(mid - seatOf[id]);
    }
    const seats = g.players.map(id => {
      const p = person(id);
      const pose = poses[id];
      const anim = ncAnim(g, id, pose);
      const badge = badges[id];
      const badgeHtml = badge && pose === 'stand'
        ? `<span class="nc-badge ${badge.pending ? 'pending' : ''}">${badge.n || '!'}</span>`
        : '';
      return `<div class="nc-seat pose-${pose} ${anim.cls} ${id === meId() ? 'me' : ''}" style="--c:${esc(p.color)};--dir:${dir[id] || 0};${anim.style}">
        ${badgeHtml}${pose === 'crash' ? '<span class="nc-burst">💥</span>' : ''}
        <svg viewBox="0 -26 64 122" aria-hidden="true">
          <g class="nc-chair"><rect x="14" y="76" width="5" height="19" rx="2"/><rect x="45" y="76" width="5" height="19" rx="2"/><rect x="10" y="71" width="44" height="7" rx="3.5" class="top"/></g>
          <g class="nc-bean">
            <rect x="12" y="24" width="40" height="50" rx="20" fill="${esc(p.color)}"/>
            <ellipse cx="22" cy="34" rx="5" ry="7" fill="#fff" opacity=".35"/>
            <circle cx="19" cy="51" r="3.2" fill="#fff" opacity=".25"/><circle cx="45" cy="51" r="3.2" fill="#fff" opacity=".25"/>
            ${ncFace(pose)}
          </g>
        </svg>
        <span class="nc-name">${esc(p.name)}</span>
      </div>`;
    }).join('');
    return `<section class="card nc-stage-card"><div class="nc-stage ${g.phase === 'count' ? 'idle' : ''}">${seats}</div></section>`;
  }

  // "1 가람 / 2 현우 / 3 💥 민수·지은 동시! / 꼴찌 수진 / 🚫 부정 출발"
  function ncOrder(g) {
    const who = ids => `<span class="who">${ids.map(id => `<span class="dot" style="background:${esc(person(id).color)}"></span>`).join('')}<span>${ncNames(ids)}</span></span>`;
    const rows = g.order.map(o => `<li class="${o.crash ? 'bad' : ''} ${o.pending ? 'pending' : ''}"><span class="pos">${o.n}</span>${o.crash ? '<span>💥</span>' : ''}${who(o.ids)}<span class="pts">${o.crash ? '동시!' : o.pending ? '…' : ''}</span></li>`);
    if (g.last.length) rows.push(`<li class="bad"><span class="pos">꼴찌</span>${who(g.last)}<span class="pts">😓</span></li>`);
    if (g.falseStarts.length) rows.push(`<li class="bad"><span class="pos">🚫</span>${who(g.falseStarts)}<span class="pts">부정 출발</span></li>`);
    if (!rows.length) return '';
    return `<section class="card"><div class="label">일어난 순서</div><ol class="rank-list nc-order">${rows.join('')}</ol>
      ${g.away.length ? `<p class="hint">자리 비움: ${ncNames(g.away)}</p>` : ''}</section>`;
  }

  function ncTally(g, rows) {
    return `<ol class="rank-list">${rows.map(row => {
      const p = person(row.id);
      const zero = ncHasPenalty(g) ? '벌칙 없음' : '안 걸림';
      return `<li><span class="pos">${row.count ? row.rank : '-'}</span><span class="who"><span class="dot" style="background:${esc(p.color)}"></span><span>${esc(p.name)}</span></span><span class="pts">${row.count ? ncCount(g, row.count) : zero}</span></li>`;
    }).join('')}</ol>`;
  }

  // 큰 [일어나기] 버튼, 누른 뒤에는 같은 자리에 내 결과
  function ncButton(g) {
    const me = g.me;
    if (!me) return '';
    if (!me.inRound) return '<section class="card center"><p class="big-text">이번 판은 구경해요</p></section>';
    const done = (big, small, cls) => `<div class="nc-btn done ${cls}" role="status"><b>${big}</b><small>${small}</small></div>`;
    let body;
    if (me.caught === 'falseStart') body = done('🚫', '부정 출발! 걸렸어요', 'bad');
    else if (me.caught === 'crash') body = done('💥', '동시! 걸렸어요', 'bad');
    else if (me.number && me.pending) body = done(me.number, '동시인지 보는 중…', 'wait');
    else if (me.number) body = done(me.number, '성공! 살았어요', 'safe');
    else if (ui.ncSent === nunchiKey(g)) body = done('!', '일어나는 중…', 'wait');
    else body = '<button type="button" class="nc-btn" data-nunchi>일어나기</button>';
    return `<div class="nc-btn-wrap">${body}</div>`;
  }

  function nunchiPage(g) {
    const penalty = ncHasPenalty(g);
    if (g.phase === 'final') {
      const top = g.tally.find(r => r.count);
      const king = g.kings.length
        ? `<div class="banner">👑 오늘의 눈치 꽝<small>${nims(g.kings)} · ${penalty ? `벌칙 ${top.count}번` : `${top.count}번 걸림`}</small></div>`
        : `<div class="banner blue">오늘은 눈치 꽝이 없어요<small>${penalty ? '아무도 벌칙을 받지 않았어요' : '아무도 안 걸렸어요'}</small></div>`;
      const tally = `<section class="card"><div class="label">${penalty ? '벌칙 횟수 (많을수록 눈치 꽝)' : '많이 걸린 순'}</div>${ncTally(g, g.tally)}</section>`;
      return finalBlock(g, '눈치 게임 한 번 더', king + tally);
    }
    const head = `<div class="phase-head"><div class="step">${g.index + 1}/${g.total}판${g.phase === 'go' && g.deadline ? ` · ⏱ <span data-deadline="${g.deadline}"></span>` : ''}</div></div>`;

    if (g.phase === 'count' || g.phase === 'go') {
      const count = g.phase === 'count'
        ? `<div class="nc-count" data-go-at="${g.goAt}" data-step="${g.stepMs}">${Math.min(3, Math.max(1, Math.ceil((g.goAt - Date.now() - clockOffset) / g.stepMs)))}</div>`
        : '<div class="nc-count go">시작!</div>';
      const hint = g.phase === 'count'
        ? '시작! 전에 누르면 부정 출발이에요'
        : '0.5초 안에 같이 누르면 동시! 끝까지 남으면 꼴찌';
      return `
        ${head}
        ${ncStage(g)}
        ${count}
        ${ncButton(g)}
        <p class="hint nc-hint">${hint}</p>
        ${ncOrder(g)}`;
    }

    // 판 결과
    let banner;
    if (!g.caught.length) {
      banner = '<div class="banner blue">아무도 안 걸렸어요</div>';
    } else if (penalty) {
      banner = `<div class="banner img-banner">${g.penalty ? `🍺 벌칙: ${esc(g.penalty)}` : '🍺 벌칙!'}<small>${ncNames(g.caught)}</small></div>`;
    } else {
      banner = `<div class="banner img-banner">걸린 사람<small>${ncNames(g.caught)}</small></div>`;
    }
    return `
      ${head}
      ${ncStage(g)}
      ${banner}
      ${ncOrder(g)}
      ${g.tally.some(r => r.count) ? `<section class="card"><div class="label">${penalty ? '지금까지 벌칙' : '지금까지 많이 걸린 순'}</div>${ncTally(g, g.tally.filter(r => r.count))}</section>` : ''}
      ${isHost() ? `<button class="btn primary big" ${gameAct('next')}>${g.lastRound ? '최종 결과 보기' : '다음 판'}</button>` : waitingHost()}`;
  }

  // ------------------------------------------------------------ 비밀결사

  const SC_CARD = { peace: '평화 법안', society: '결사 법안' };
  const SC_ICON = { peace: '🔵', society: '🔴' };
  const SC_ROLE = { citizen: '시민', member: '결사원', leader: '결사 수장' };
  const scName = id => esc(person(id).name);
  const scHasPenalty = g => typeof g.penalty === 'string';
  // 고르기(버릴 법안, 처형할 사람)는 누르고 [확인]까지 두 번. 단계가 바뀌면 고른 것도 지운다.
  const scSelKey = g => `${g.phase}:${g.log.length}`;
  const scSel = g => (ui.scSel && ui.scSel.key === scSelKey(g) ? ui.scSel.value : null);

  // 두건 쓴 젤리빈. 끝나면 두건 색으로 편을 보여준다(결사원·수장 = 붉은 두건).
  function scBean(color, face, hood = '') {
    const ink = '#2B2118';
    const eyes = face === 'dead'
      ? ['M23 32l6 6M29 32l-6 6', 'M35 32l6 6M41 32l-6 6'].map(d => `<path d="${d}" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`).join('')
      : `<circle cx="26" cy="35" r="3.1" fill="${ink}"/><circle cx="38" cy="35" r="3.1" fill="${ink}"/>`;
    const mouth = face === 'dead'
      ? `<path d="M28 44h8" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`
      : `<path d="M28 42q4 3.5 8 0" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    return `<svg viewBox="0 -12 64 90" aria-hidden="true">
      <g class="sc-bean">
        <rect x="12" y="22" width="40" height="54" rx="20" fill="${esc(color)}"/>
        <circle cx="19" cy="66" r="3" fill="#fff" opacity=".22"/><circle cx="45" cy="66" r="3" fill="#fff" opacity=".22"/>
        <path class="sc-hood ${hood}" d="M8 64C6 32 17 5 32-8C47 5 58 32 56 64C50 55 42 52 32 52S14 55 8 64Z"/>
        <ellipse cx="32" cy="36" rx="14" ry="13" fill="${esc(color)}"/>
        <ellipse cx="25" cy="30" rx="3.5" ry="4.5" fill="#fff" opacity=".35"/>
        ${eyes}${mouth}
      </g>
    </svg>`;
  }

  // 참가자 줄: 대표 📜, 부대표 ✒️, 처형 💀, 투표함 ✓. 7명부터 두 줄.
  function scStage(g, tags = {}) {
    const seats = g.seats.map(id => {
      const p = person(id);
      const dead = g.dead.includes(id);
      let badge = '';
      if (dead) badge = '💀';
      else if (id === g.president && g.phase !== 'end') badge = '📜';
      else if (id === g.nominee && g.phase !== 'end') badge = '✒️';
      const voted = g.phase === 'vote' && g.votedIds.includes(id);
      const hood = g.roles ? (g.roles[id] === 'citizen' ? 'citizen' : 'society') : '';
      const tag = tags[id] ? `<span class="sc-tag ${tags[id].cls}">${tags[id].text}</span>` : '';
      return `<div class="sc-seat ${dead ? 'dead' : ''} ${g.away.includes(id) && !dead ? 'away' : ''} ${id === meId() ? 'me' : ''}">
        ${badge ? `<span class="sc-badge">${badge}</span>` : ''}
        ${voted ? '<span class="sc-voted" title="투표함">✓</span>' : ''}
        ${scBean(p.color, dead ? 'dead' : '', hood)}
        <span class="sc-name">${esc(p.name)}</span>${tag}
      </div>`;
    }).join('');
    const cols = g.seats.length > 6 ? Math.ceil(g.seats.length / 2) : g.seats.length; // 큰 화면(TV)은 한 줄
    return `<section class="card sc-stage-card"><div class="sc-stage" style="--cols:${cols};--n:${g.seats.length}">${seats}</div>
      <div class="sc-legend">📜 대표 · ✒️ 부대표 · 💀 처형</div></section>`;
  }

  // 법안 판: 🔵 5칸, 🔴 6칸(4·5번째 칸 🗡️ 처형), 연속 부결 3칸, 더미·버린 법안 수
  function scBoard(g) {
    const slots = (kind, total) => Array.from({ length: total }, (_, i) => {
      const n = i + 1;
      const on = n <= g.board[kind];
      let mark = '';
      if (kind === 'society' && g.goals.execute.includes(n)) mark = '<i class="sc-mark">🗡️</i>';
      if (n === total) mark = '<i class="sc-mark win">승</i>';
      const danger = kind === 'society' && n >= g.goals.danger && n < total ? 'danger' : '';
      return `<span class="sc-slot ${kind} ${on ? 'on' : ''} ${danger}">${on ? `<b class="sc-seal ${kind}"></b>` : `<em>${n}</em>`}${mark}</span>`;
    }).join('');
    const fails = Array.from({ length: g.goals.fails }, (_, i) => `<i class="${i < g.tracker ? 'on' : ''}"></i>`).join('');
    return `
      <section class="card sc-board">
        <div class="sc-track">
          <div class="sc-track-head"><span>🔵 평화 법안</span><b>${g.board.peace}/${g.goals.peace}</b></div>
          <div class="sc-slots">${slots('peace', g.goals.peace)}</div>
        </div>
        <div class="sc-track">
          <div class="sc-track-head"><span>🔴 결사 법안</span><b>${g.board.society}/${g.goals.society}</b></div>
          <div class="sc-slots">${slots('society', g.goals.society)}</div>
          <p class="sc-warn ${g.board.society >= g.goals.danger ? 'hot' : ''}">⚠️ ${g.goals.danger}장부터: 수장이 부대표 되면 결사 승 · 🗡️ 처형</p>
        </div>
        <div class="sc-meta">
          <span class="sc-fails">부결 ${fails}</span>
          <span>더미 ${g.deckCount} · 버린 법안 ${g.discardCount}</span>
        </div>
      </section>`;
  }

  // 내 역할 카드. 시민·결사원·수장 모두 같은 크기·같은 줄 수 (흘끗 봐서 티 나지 않게).
  function scRoleCard(g) {
    const s = g.me.secret;
    let line1;
    let line2;
    let goal;
    if (s.role === 'citizen') {
      line1 = '평화를 지키는 편이에요';
      line2 = '누가 결사원인지는 몰라요';
      goal = '목표: 평화 법안 5장 · 또는 수장 처형';
    } else if (s.role === 'member') {
      line1 = `동료: ${s.mates.map(m => `${scName(m.id)}${m.leader ? '(👑수장)' : ''}`).join(', ')}`;
      line2 = '수장은 동료가 누군지 몰라요';
      goal = '목표: 결사 법안 6장 · 또는 수장을 부대표로';
    } else {
      line1 = '같은 편이 누군지 모르지만';
      line2 = '그들은 당신을 알아요';
      goal = '목표: 결사 법안 6장 · 또는 수장을 부대표로';
    }
    return `
      <div class="sc-rolecard ${ui.scHold ? 'show' : ''}" aria-hidden="true">
        <div class="sc-rc-kicker">내 역할</div>
        <div class="sc-rc-title">${s.role === 'leader' ? '👑 ' : ''}${SC_ROLE[s.role]}</div>
        <div class="sc-rc-line">${line1}</div>
        <div class="sc-rc-line">${line2}</div>
        <div class="sc-rc-goal">${goal}</div>
      </div>`;
  }

  function scRoleBar(g) {
    if (!g.me || !g.me.inGame || g.phase === 'end') return '';
    return `
      <div class="sc-rolebar">
        <button type="button" id="sc-hold" class="sc-hold ${ui.scHold ? 'on' : ''}" data-sc-hold>🔒 내 역할 · 꾹 눌러서 보기</button>
        ${g.me.alive ? '' : '<span class="sc-deadnote">💀 처형됨 · 구경 중</span>'}
      </div>
      ${scRoleCard(g)}`;
  }

  // 방금 일어난 일 (공개 정보만)
  function scNews(g) {
    const lines = g.news.map(n => {
      switch (n.type) {
        case 'pass': return `<div class="sc-news ok">✅ 통과! 찬성 ${n.yes}/${n.total} · 📜${scName(n.president)} ✒️${scName(n.deputy)}</div>`;
        case 'fail': return `<div class="sc-news">❌ 부결 (찬성 ${n.yes}/${n.total}) · 연속 부결 ${n.tracker}/${g.goals.fails}</div>`;
        case 'auto': return `<div class="sc-news ${n.card}">3번 연속 부결! 맨 위 법안이 그냥 붙었어요: ${SC_ICON[n.card]} ${SC_CARD[n.card]}</div>`;
        case 'enact': return `<div class="sc-news ${n.card}">${SC_ICON[n.card]} ${SC_CARD[n.card]}이 붙었어요 · 📜${scName(n.president)} ✒️${scName(n.deputy)}</div>`;
        case 'execute': return `<div class="sc-news dead">💀 ${scName(n.id)}님이 처형됐어요${n.timedOut ? ' (시간 끝, 무작위)' : ''} · 역할은 비밀</div>`;
        case 'skip': return `<div class="sc-news">💤 ${scName(n.id)}님이 자리를 비워서 대표를 넘겨요</div>`;
        case 'reshuffle': return '<div class="sc-news">🔄 더미가 모자라 버린 법안을 다시 섞었어요</div>';
        default: return '';
      }
    }).join('');
    return lines ? `<div class="sc-news-list">${lines}</div>` : '';
  }

  function scLastVote(g) {
    const lv = g.lastVote;
    if (!lv) return '';
    const rows = lv.voters.map(id => {
      const v = lv.votes[id];
      const text = v === 'yes' ? '찬성' : v === 'no' ? '반대' : '기권';
      return `<span class="sc-vote-chip ${v || 'none'}">${pchip(id)}<b>${text}</b></span>`;
    }).join('');
    return `
      <section class="card sc-lastvote">
        <div class="label">지난 투표 · 📜${scName(lv.president)} ✒️${scName(lv.nominee)} → <span class="${lv.passed ? 'sc-pass' : 'sc-fail'}">${lv.passed ? '통과' : '부결'}</span> (찬성 ${lv.yes}/${lv.voters.length})</div>
        <div class="sc-vote-chips">${rows}</div>
      </section>`;
  }

  // 사람 고르기(부대표 지목, 처형): 누르고 [확인]
  function scPeopleGrid(g, ids, actType, labelOf, emptyLabel) {
    const sel = scSel(g);
    return `<div class="vote-grid ${ids.length > 6 ? 'sc-many' : ''}">${ids.map(id => {
      const p = person(id);
      return `<button class="vote-btn ${sel === id ? 'on' : ''}" data-act="sc-sel" data-value="${id}" aria-pressed="${sel === id}"><span class="dot" style="background:${esc(p.color)}"></span><span class="n">${esc(p.name)}</span></button>`;
    }).join('')}</div>
    <button class="btn primary big" ${sel ? gameAct(actType, `data-target="${sel}"`) : 'disabled'}>${sel ? labelOf(scName(sel)) : emptyLabel}</button>`;
  }

  // 법안 고르기: 버릴 1장을 누르고 [버리기]
  function scHand(g, who) {
    const sel = scSel(g);
    const cards = g.me.hand.map((card, i) => `
      <button class="sc-card ${card} ${sel === String(i) ? 'on' : ''}" data-act="sc-sel" data-value="${i}" aria-pressed="${sel === String(i)}">
        <b class="sc-seal ${card}"></b><span>${SC_CARD[card]}</span>${sel === String(i) ? '<em>버림</em>' : ''}
      </button>`).join('');
    const label = who === 'pres' ? '버릴 1장을 누르세요 · 남은 2장은 부대표에게' : '버릴 1장을 누르세요 · 남은 1장이 붙어요';
    const btn = who === 'pres' ? '버리고 부대표에게 넘기기' : '버리고 남은 1장 붙이기';
    return `
      <section class="card sc-handcard">
        <div class="label">${label}</div>
        <div class="sc-hand n${g.me.hand.length}">${cards}</div>
        <button class="btn primary big" ${sel !== null ? gameAct('discard', `data-index="${sel}"`) : 'disabled'}>${sel !== null ? btn : '버릴 카드를 누르세요'}</button>
        <p class="hint">고른 법안은 아무에게도 공개되지 않아요. 말은 자유!</p>
      </section>`;
  }

  const scWait = (big, small = '') => `<section class="card center sc-wait"><p class="big-text">${big}</p>${small ? `<p class="hint">${small}</p>` : ''}</section>`;

  function scEnd(g) {
    const citizensWon = g.winner === 'citizens';
    const leader = g.seats.find(id => g.roles[id] === 'leader');
    const reason = {
      peace: '🔵 평화 법안 5장이 붙었어요',
      society: '🔴 결사 법안 6장이 붙었어요',
      leaderExecuted: `결사 수장 ${scName(leader)}님을 처형했어요`,
      leaderElected: `결사 수장 ${scName(leader)}님이 부대표로 뽑혔어요`,
    }[g.reason];
    const tags = Object.fromEntries(g.seats.map(id => [id, { cls: g.roles[id], text: g.roles[id] === 'leader' ? '👑수장' : SC_ROLE[g.roles[id]] }]));
    const byRole = role => g.seats.filter(id => g.roles[id] === role).map(id => pchip(id, g.dead.includes(id) ? 'off' : '')).join('');
    const penalty = scHasPenalty(g) && g.losers.length
      ? `<div class="banner img-banner sc-penalty">${g.penalty ? `🍺 벌칙: ${esc(g.penalty)}` : '🍺 벌칙!'}<small>${citizensWon ? '결사' : '시민'} 편 · ${nims(g.losers)}</small></div>`
      : '';
    return `
      <div class="banner sc-win ${citizensWon ? 'citizens' : 'society'}">${citizensWon ? '🔵 시민 승리!' : '🔴 결사 승리!'}<small>${reason}</small></div>
      ${penalty}
      ${scStage(g, tags)}
      <section class="card sc-roles">
        <div class="label">모든 역할 공개</div>
        <dl class="kv">
          <dt>👑 수장</dt><dd>${byRole('leader')}</dd>
          <dt>결사원</dt><dd>${byRole('member')}</dd>
          <dt>시민</dt><dd>${byRole('citizen')}</dd>
        </dl>
      </section>
      ${scBoard(g)}
      ${scLastVote(g)}
      ${isHost() ? `<div class="actions">
        <button class="btn primary big" data-act="restart">비밀결사 한 번 더</button>
        <button class="btn big" data-act="to-lobby">다른 게임 고르기</button>
      </div>` : waitingHost('방장이 다음 게임을 고르는 중...')}`;
  }

  function societyPage(g) {
    if (g.phase === 'end') return scEnd(g);
    const me = g.me;
    const playing = me && me.inGame && me.alive;
    const pres = scName(g.president);
    const head = (h2, extra = '') => `<div class="phase-head sc-head"><div class="step">${g.seats.length}명 · 결사원 ${g.memberCount}명 + 수장 1명</div><h2>${h2}</h2>${extra}</div>`;
    const watching = me && !me.inGame ? '<p class="hint" style="text-align:center">이번 게임은 구경해요. 다음 게임부터 함께할 수 있어요.</p>' : '';
    let body;

    if (g.phase === 'nominate') {
      const blocked = g.lastDeputy && g.lastDeputy !== g.president && !g.dead.includes(g.lastDeputy) ? `직전 부대표 ${scName(g.lastDeputy)}님은 못 골라요` : '';
      const danger = g.board.society >= g.goals.danger ? '<p class="sc-warn hot sc-alert">⚠️ 지금 수장이 부대표로 통과하면 결사 승리!</p>' : '';
      body = meId() === g.president
        ? `${head('부대표를 지목하세요')}
          <section class="card">
            <div class="label">📜 내가 대표예요 · 함께할 ✒️ 부대표 한 명</div>
            ${scPeopleGrid(g, g.eligible, 'nominate', n => `${n}님 지목하기`, '부대표로 지목할 사람을 누르세요')}
            ${blocked ? `<p class="hint">${blocked}</p>` : ''}
            ${danger}
          </section>`
        : `${head(`📜 ${pres}님이 부대표를 고르는 중…`)}
          ${scWait('누가 좋을까요?', `말로 추천하고 의심해 보세요.${blocked ? ` ${blocked}.` : ''}`)}
          ${danger}`;
    } else if (g.phase === 'vote') {
      const canVote = playing;
      body = `${head(`📜 ${pres} · ✒️ ${scName(g.nominee)}`, '<div class="sc-sub">이 둘에게 법안을 맡길까요?</div>')}
        ${timer(g.deadline)}
        ${canVote
          ? `<div class="sc-vote-btns">
              <button class="sc-vote yes ${me.vote === 'yes' ? 'on' : ''}" ${gameAct('vote', 'data-value="yes"')} aria-pressed="${me.vote === 'yes'}">👍 찬성</button>
              <button class="sc-vote no ${me.vote === 'no' ? 'on' : ''}" ${gameAct('vote', 'data-value="no"')} aria-pressed="${me.vote === 'no'}">👎 반대</button>
            </div>
            <p class="hint" style="text-align:center">${me.vote ? '모두 투표하면 누가 뭘 골랐는지 공개돼요. 그 전엔 바꿀 수 있어요.' : '살아 있는 사람 과반이 찬성하면 통과. 안 하면 기권(찬성 아님).'}</p>`
          : scWait('투표 중이에요', me && me.inGame ? '처형된 사람은 투표할 수 없어요.' : '살아 있는 사람 과반이 찬성하면 통과')}
        ${g.board.society >= g.goals.danger ? '<p class="sc-warn hot sc-alert">⚠️ 부대표가 수장이면 통과 즉시 결사 승리!</p>' : ''}
        <div class="progress">${g.votedIds.length}/${g.voterCount}명 투표</div>`;
    } else if (g.phase === 'pres' || g.phase === 'deputy') {
      const holder = g.phase === 'pres' ? g.president : g.nominee;
      const icon = g.phase === 'pres' ? '📜' : '✒️';
      const role = g.phase === 'pres' ? '대표' : '부대표';
      body = me && me.hand
        ? `${head(`${icon} ${me.hand.length}장 중 1장 버리기`)}${timer(g.deadline)}${scHand(g, g.phase)}`
        : `${head(`${icon} ${role}가 고르는 중…`)}${timer(g.deadline)}
          ${scWait(`${scName(holder)}님이 법안을 고르는 중…`, g.phase === 'pres' ? '대표가 3장 중 1장을 버리고 2장을 부대표에게 넘겨요.' : '부대표가 2장 중 1장을 버리고 남은 1장이 붙어요.')}`;
    } else if (g.phase === 'execute') {
      body = meId() === g.president
        ? `${head('🗡️ 처형할 사람을 고르세요')}${timer(g.deadline)}
          <section class="card">
            <div class="label">역할은 비밀 · 수장이면 시민 승리</div>
            ${scPeopleGrid(g, g.seats.filter(id => id !== g.president && !g.dead.includes(id)), 'execute', n => `${n}님 처형하기`, '처형할 사람을 누르세요')}
            <p class="hint">시간이 끝나면 무작위로 한 명이 처형돼요.</p>
          </section>`
        : `${head(`🗡️ ${pres}님이 처형할 사람을 고르는 중…`)}${timer(g.deadline)}
          ${scWait('결사 법안의 대가', '대표가 한 명을 처형해요. 역할은 공개되지 않아요.')}`;
    }

    return `
      ${scRoleBar(g)}
      ${scNews(g)}
      ${body}
      ${watching}
      ${scStage(g)}
      ${scBoard(g)}
      ${scLastVote(g)}`;
  }

  // ------------------------------------------------------------ mafia

  const ROLE_NAMES = { mafia: '마피아', police: '경찰', doctor: '의사', citizen: '시민' };
  // 받침이 있으면 '이었어요'(경찰이었어요), 없으면 '였어요'(마피아였어요)
  const wasRole = role => {
    const word = ROLE_NAMES[role];
    return word + ((word.charCodeAt(word.length - 1) - 0xac00) % 28 ? '이었어요' : '였어요');
  };

  // 내 역할 카드: 꾹 누를 때만 보인다. 밤에 할 일과 비밀 정보(동료, 확인 결과)도 여기에만 나온다.
  function mafiaCard(g) {
    const s = g.me.secret;
    const night = g.phase === 'night';
    const nameOf = id => esc(person(id).name);
    const lines = [];
    if (s.role === 'mafia') {
      lines.push(s.mates.length ? `동료 마피아: ${s.mates.map(nameOf).join(', ')}` : '마피아는 나 혼자예요');
      if (night) {
        lines.push('오늘 밤 쫓아낼 사람을 고르세요');
        for (const id of s.mates) if (s.matePicks[id]) lines.push(`${nameOf(id)}님의 선택: ${nameOf(s.matePicks[id])}`);
      }
    } else if (s.role === 'police') {
      if (s.checked) lines.push(`확인 결과: ${nameOf(s.checked.id)}님은 ${s.checked.mafia ? '<b>마피아예요!</b>' : '마피아가 아니에요'}`);
      else if (night) lines.push('마피아인지 확인할 사람을 고르세요 (한 번만)');
    } else if (s.role === 'doctor') {
      if (night) lines.push('마피아에게서 살릴 사람을 고르세요');
      else if (s.savedSomeone) lines.push('내가 살렸어요!');
    } else if (night) {
      lines.push('의심 가는 사람을 골라 보세요 (아무 일도 안 일어나요)');
    }
    if (night && s.pick && !(s.role === 'police' && s.checked)) lines.push(`내 선택: ${nameOf(s.pick)}`);
    const title = s.role === 'mafia' ? '<div class="liar">마피아</div>' : `<div class="word">${ROLE_NAMES[s.role]}</div>`;
    return `
      <div class="word-card ${ui.holding ? 'revealed' : ''}" data-hold>
        <div class="cover">👆 꾹 누르고 있으면<br>내 역할이 보여요</div>
        <div class="inner"><div class="sub">내 역할</div>${title}${lines.map(l => `<div class="sub">${l}</div>`).join('')}</div>
      </div>`;
  }

  function mafiaGrid(ids, selected, type) {
    return `<div class="vote-grid">${ids.map(id => {
      const p = person(id);
      return `<button class="vote-btn ${selected === id ? 'on' : ''}" ${gameAct(type, `data-target="${id}"`)}><span class="dot" style="background:${esc(p.color)}"></span><span class="n">${esc(p.name)}</span></button>`;
    }).join('')}</div>`;
  }

  function mafiaPage(g) {
    const me = g.me;
    const head = `<div class="phase-head"><div class="step">${g.round}/${g.rounds}판 · 마피아 ${g.mafiaCount}명 · 경찰 1명${g.hasDoctor ? ' · 의사 1명' : ''}</div>`;
    const watching = me && !me.inRound ? '<section class="card center"><p class="big-text">이번 판은 구경해요</p><p class="hint">다음 판부터 함께할 수 있어요.</p></section>' : '';
    const card = me && me.inRound ? mafiaCard(g) : watching;

    if (g.phase === 'night') {
      const picking = me && me.inRound;
      return `
        ${head}<h2>밤이 되었어요 🌙</h2></div>
        ${timer(g.deadline)}
        ${card}
        ${picking
          ? `${mafiaGrid(g.participants.filter(id => id !== meId()), me.secret.pick, 'pick')}
            <p class="hint" style="text-align:center">모두 한 명씩 골라요. 무엇을 고르는지는 카드를 꾹 눌러 확인하세요.</p>`
          : (me ? '' : '<section class="card center"><p class="big-text">모두 폰에서 한 명을 고르는 중이에요</p></section>')}
        <div class="progress">${g.nightDone}/${g.nightTotal}명 선택 완료</div>
        ${hostBtn('밤 끝내기', gameAct('endNight'), 'ghost')}`;
    }

    if (g.phase === 'morning') {
      const banner = g.killed
        ? `<div class="banner">아침이 밝았어요<small>${esc(person(g.killed).name)}님이 마피아에게 당했어요. 이제 말하지 말고 구경해 주세요</small></div>`
        : `<div class="banner blue">아침이 밝았어요<small>${g.saved ? '의사가 마피아에게서 한 명을 살렸어요!' : '아무도 당하지 않았어요'}</small></div>`;
      return `
        ${banner}
        ${me && me.dead ? '<section class="card center"><p class="big-text">당신은 당했어요</p><p class="hint">토론 동안 말하지 말고 구경해 주세요. 투표도 못 해요.</p></section>' : ''}
        ${card}
        ${hostBtn('토론 시작', gameAct('startTalk'))}
        ${waitingHost('방장이 토론을 시작해요.')}`;
    }

    if (g.phase === 'talk') {
      return `
        ${head}<h2>마피아는 누구일까?</h2></div>
        ${timer(g.deadline)}
        ${card}
        <section class="card">
          <div class="label">남은 사람</div>
          <div class="players">${g.alive.map(id => pchip(id)).join('')}</div>
          <p class="hint">말로 토론하세요. 시간이 끝나면 투표해요. 마피아를 한 명이라도 쫓아내면 시민 승리!</p>
        </section>
        ${hostBtn('바로 투표', gameAct('startVote'), 'big')}`;
    }

    if (g.phase === 'vote') {
      const canVote = me && me.inRound && !me.dead;
      return `
        ${head}<h2>쫓아낼 사람을 고르세요</h2></div>
        ${timer(g.deadline)}
        ${canVote
          ? `${mafiaGrid(g.alive.filter(id => id !== meId()), me.vote, 'vote')}
            <p class="hint" style="text-align:center">${me.vote ? '마감 전까지는 다시 고를 수 있어요.' : '마피아라고 생각하는 사람을 눌러주세요.'}</p>`
          : `<section class="card center"><div class="players" style="justify-content:center">${g.alive.map(id => pchip(id)).join('')}</div>${me ? '<p class="hint">이번 투표는 구경해요.</p>' : ''}</section>`}
        <div class="progress">${g.votedCount}/${g.voterCount}명 투표 완료</div>
        ${hostBtn('투표 마감', gameAct('closeVote'), 'big')}`;
    }

    if (g.phase === 'result') return mafiaResult(g);
    return finalBlock(g, '하룻밤 마피아 한 번 더');
  }

  function mafiaResult(g) {
    const citizensWon = g.winner === 'citizens';
    const reason = g.executed
      ? `${esc(person(g.executed).name)}님은 ${wasRole(g.roles[g.executed])}`
      : '아무도 쫓겨나지 않았어요';
    const byRole = role => g.participants.filter(id => g.roles[id] === role);
    const pickOf = role => {
      const ids = byRole(role).filter(id => g.picks[id]);
      return ids.length ? ids.map(id => pchip(g.picks[id])).join('') : '<span class="muted">고르지 않음</span>';
    };
    const max = Math.max(1, ...(g.tally || []).map(t => t.votes));
    const votersFor = id => Object.keys(g.votes).filter(v => g.votes[v] === id);
    return `
      <div class="banner ${citizensWon ? 'blue' : ''}">${citizensWon ? '시민 승리!' : '마피아 승리!'}<small>${reason}</small></div>
      <section class="card">
        <dl class="kv">
          <dt>마피아</dt><dd>${byRole('mafia').map(id => pchip(id)).join('')}</dd>
          <dt>경찰</dt><dd>${byRole('police').map(id => pchip(id)).join('')}</dd>
          ${g.hasDoctor ? `<dt>의사</dt><dd>${byRole('doctor').map(id => pchip(id)).join('')}</dd>` : ''}
        </dl>
      </section>
      <section class="card">
        <div class="label">지난밤</div>
        <dl class="kv">
          <dt>마피아가 고름</dt><dd>${pickOf('mafia')}</dd>
          <dt>경찰이 확인</dt><dd>${pickOf('police')}</dd>
          ${g.hasDoctor ? `<dt>의사가 살림</dt><dd>${pickOf('doctor')}</dd>` : ''}
        </dl>
      </section>
      ${g.tally ? `<section class="card">
        <div class="label">투표 결과</div>
        <div class="tally">${g.tally.map(t => {
          const p = person(t.id);
          const who = votersFor(t.id);
          return `<div class="tally-row" title="${who.length ? names(who) : ''}">
            <span class="who"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</span>
            <span class="bar"><i style="width:${(t.votes / max) * 100}%"></i></span>
            <span class="n">${t.votes}</span>
          </div>`;
        }).join('')}</div>
      </section>` : ''}
      <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking, g.points)}</section>
      ${isHost() ? `<div class="actions"><button class="btn primary big" ${gameAct('next')}>${g.lastRound ? '최종 결과 보기' : '다음 판'}</button></div>` : waitingHost()}`;
  }

  // ------------------------------------------------------------ balance

  function balancePage(g) {
    if (g.phase === 'final') return finalBlock(g, '밸런스 게임 한 번 더');
    const q = g.question;
    const head = `<div class="phase-head"><div class="step">${g.index + 1}/${g.total}번째 질문 · ${esc(q.category)}</div>`;

    if (g.phase === 'answer') {
      const me = g.me;
      const side = s => {
        const on = me && me.choice === s;
        const dim = me && me.choice && !on;
        return `<button class="side ${s.toLowerCase()} ${on ? 'on' : ''} ${dim ? 'dim' : ''}" ${me ? gameAct('choose', `data-side="${s}"`) : 'disabled'}>${esc(s === 'A' ? q.a : q.b)}</button>`;
      };
      let step = '';
      if (me && !me.choice) step = '<p class="hint" style="text-align:center">둘 중 하나를 골라주세요</p>';
      if (me && me.choice && !me.predict) {
        step = `<section class="card center">
          <p class="big-text">다수는 어느 쪽을 골랐을까?</p>
          <div class="predict-row" style="width:100%">
            <button class="btn a big" ${gameAct('predict', 'data-side="A"')}>${esc(q.a)}</button>
            <button class="btn b big" ${gameAct('predict', 'data-side="B"')}>${esc(q.b)}</button>
          </div>
          <p class="hint">맞히면 1점! 반반이면 모두 1점이에요.</p>
        </section>`;
      }
      if (me && me.predict) step = `<div class="waiting">✅ 제출 완료! 다수 예측: "${esc(me.predict === 'A' ? q.a : q.b)}" · 다른 사람을 기다리는 중</div>`;

      return `
        ${head}<h2>당신의 선택은?</h2></div>
        ${timer(g.deadline)}
        <div class="vs">${side('A')}${side('B')}<div class="vs-badge">VS</div></div>
        ${step}
        <div class="progress">${g.answeredCount}/${g.playerCount}명 제출</div>
        ${hostBtn('바로 공개', gameAct('reveal'), 'big')}`;
    }

    // result
    const r = g.result;
    const total = r.aCount + r.bCount || 1;
    const bar = (s, count, text, ids) => `
      <div class="bar-row">
        <div class="bar-label"><span class="q">${esc(text)}${r.majority === s ? '<span class="tag">다수</span>' : ''}</span><span>${count}명 · ${Math.round((count / total) * 100)}%</span></div>
        <div class="bar ${s.toLowerCase()}"><i style="width:${(count / total) * 100}%"></i></div>
        ${ids && ids.length ? `<div class="players">${ids.map(id => pchip(id)).join('')}</div>` : ''}
      </div>`;
    let lonely = '';
    if (r.lonely) {
      const sideText = r.lonely.side === 'A' ? q.a : q.b;
      lonely = r.lonely.id
        ? `<section class="card center"><p class="big-text">🙋 ${esc(person(r.lonely.id).name)}님 혼자만<br>"${esc(sideText)}"</p></section>`
        : `<section class="card center"><p class="big-text">🙋 혼자만 "${esc(sideText)}"를 고른 사람이 있어요!</p></section>`;
    }
    let mine = '';
    if (g.me) {
      if (!g.me.answered) mine = '<div class="waiting">이번 질문은 제출하지 않았어요</div>';
      else mine = `<div class="waiting">${g.me.scored ? '🎯 예측 성공! +1점' : '😅 예측 실패'}</div>`;
    }
    return `
      ${head}<h2>${r.majority === 'tie' ? '정확히 반반!' : '결과 공개'}</h2></div>
      <section class="card"><div class="bars">${bar('A', r.aCount, q.a, r.a)}${bar('B', r.bCount, q.b, r.b)}</div></section>
      ${lonely}
      ${mine}
      <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking)}</section>
      ${hostBtn(g.lastQuestion ? '최종 결과 보기' : '다음 질문', gameAct('next'))}
      ${waitingHost()}`;
  }

  // ------------------------------------------------------------ chosung

  function rankChip(id, label) {
    const p = person(id);
    return `<span class="pchip"><b class="rank-no">${label}</b><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}</span>`;
  }

  function chosungCard(g) {
    const letters = [...g.chosung].map(ch => (ch === ' ' ? '<span class="gap"></span>' : `<span class="cho">${esc(ch)}</span>`)).join('');
    return `
      <section class="chosung-card">
        <div class="cho-row">${letters}</div>
        ${g.hint ? `<div class="hint-chip">힌트: "${esc(g.hint)}"(으)로 시작해요</div>` : ''}
      </section>`;
  }

  function chosungPage(g) {
    if (g.phase === 'final') return finalBlock(g, '초성 배틀 한 번 더');
    const head = `<div class="phase-head"><div class="step">${g.index + 1}/${g.total}번째 문제</div><h2>주제: ${esc(g.category)}</h2></div>`;

    if (g.phase === 'question') {
      const solvers = g.solvers.map((id, i) => rankChip(id, `${i + 1}등`)).join('');
      const mine = g.me && g.me.solved
        ? `<div class="banner blue">정답! ${g.me.rank}등<small>다른 사람이 맞히길 기다리는 중</small></div>`
        : '';
      return `
        ${head}
        ${chosungCard(g)}
        ${timer(g.deadline)}
        ${mine}
        <section class="card center">
          <div class="label">정답자 ${g.solvers.length}/${g.playerCount}명</div>
          ${solvers ? `<div class="players" style="justify-content:center">${solvers}</div>` : '<p class="hint">아직 아무도 못 맞혔어요</p>'}
        </section>
        ${hostBtn('정답 공개', gameAct('reveal'), 'ghost')}`;
    }

    // reveal
    const aliases = g.aliases.length ? `<small>${g.aliases.map(esc).join(', ')}도 정답</small>` : '';
    const solvers = g.solvers.length
      ? g.solvers.map((id, i) => `<div class="line">${rankChip(id, `${i + 1}등`)}<span class="plus">+${g.points[id]}</span></div>`).join('')
      : '<p class="hint">아무도 못 맞혔어요</p>';
    const near = g.near.filter(e => !e.solved);
    const nearBlock = near.length ? `
      <section class="card">
        <div class="label">아쉬운 답 (초성은 맞았어요)</div>
        ${near.map(e => `
          <div class="line">
            ${pchip(e.id)}<span class="quote">"${esc(e.text)}"</span>
            ${e.accepted ? '<span class="plus">인정 +1</span>' : ''}
            ${isHost() ? `<button class="btn small ${e.accepted ? 'ghost' : ''}" ${gameAct('accept', `data-index="${e.index}"`)}>${e.accepted ? '인정 취소' : '인정'}</button>` : ''}
          </div>`).join('')}
        ${isHost() ? '<p class="hint">주제에 맞는 답이면 [인정]을 눌러 1점을 주세요.</p>' : ''}
      </section>` : '';
    const wrongBlock = g.wrong.length ? `
      <section class="card">
        <div class="label">오답 모음</div>
        ${g.wrong.map(e => `<div class="line"><span class="quote">"${esc(e.text)}"</span><span class="muted">${esc(person(e.id).name)}</span></div>`).join('')}
      </section>` : '';
    return `
      ${head}
      <div class="banner">정답: ${esc(g.answer)}${aliases}</div>
      <section class="card"><div class="label">정답자</div>${solvers}</section>
      ${nearBlock}
      ${wrongBlock}
      <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking, g.points)}</section>
      ${hostBtn(g.lastQuestion ? '최종 결과 보기' : '다음 문제', gameAct('next'))}
      ${waitingHost()}`;
  }

  // ------------------------------------------------------------ alkkagi

  // 큰 화면(TV)과, 두는 중에 들어와 기다리는 사람이 보는 화면. 두는 사람은 판(/alkkagi/r/코드)에 있다.
  function alkkagiPage(g) {
    const { winner } = g.match;
    const all = g.match.stones.length / 2;
    const at = side => g.seats.filter(s => s.side === side);
    const nameAt = side => esc(person(at(side)[0].id).name);
    const won = side => (EN ? `${g.team ? ['Black', 'White'][side] : nameAt(side)} wins!` : `${g.team ? `${side ? '흰' : '검은'} 돌이` : `${nameAt(side)}님이`} 이겼어요!`);
    const title = winner === null ? tr(`${esc(person(g.up).name)}님 차례`, `${esc(person(g.up).name)}’s turn`) : winner === 'draw' ? tr('무승부!', 'Draw!') : won(winner);
    const row = side => `
        <div class="line">
          ${at(side).map(s => pchip(s.id, s.away === null ? '' : 'off')).join('')}
          <span class="ak-stones ${side ? 'white' : ''}" role="img" aria-label="${tr(`남은 돌 ${g.left[side]}개`, `Stones left: ${g.left[side]}`)}">${Array.from({ length: all }, (_, i) => `<i class="${i < g.left[side] ? '' : 'gone'}"></i>`).join('')}</span>
        </div>`;
    return `
      <div class="phase-head"><div class="step">${winner === null ? tr('두는 중이에요', 'Playing now') : tr('한 판이 끝났어요', 'Round over')}</div><h2>${title}</h2></div>
      <section class="card">${[0, 1].map(row).join('')}</section>
      ${state.me ? `<a class="btn primary big" href="/alkkagi/r/${esc(state.code)}${esc(location.search)}">${tr('판 보기', 'Watch the board')}</a>
      <div class="waiting">${tr('끝나면 대기실에서 같이 골라요', 'Next game: pick it in the lobby')}</div>` : ''}`;
  }

  // ------------------------------------------------------------ 겨루기 (동물 쌓기, 동물 퍼즐 깨기, 풍선 배구)

  // 큰 화면(TV)과, 구경하거나 늦게 온 사람이 보는 점수판. 겨루는 사람은 자기 판(/nap/r/코드, /puzzle/r/코드, /balloon/r/코드)에 있다.
  // 여기서는 뼈대만 그리고, 바뀌는 숫자와 자리는 versusLive가 넣는다 (state와 game:signal 모두). 풍선 배구의 점수는 state로만 온다.
  function versusPage(g) {
    const duel = g.key === 'balloon';
    const rope = g.key === 'puzzle';
    const [step, title] = {
      gather: [tr('곧 대결해요', 'Starting soon'), tr('모이는 중이에요', 'Gathering players')],
      play: duel ? [tr('대결 중이에요', 'Playing now'), tr('먼저 7점이면 이겨요', 'First to 7 wins')] : [tr('남은 시간', 'Time left'), `<span class="vs-clock" data-from="${g.startAt}" data-to="${g.endAt}"></span>`],
      result: [tr('한 판이 끝났어요', 'Round over'), g.result && versusWinner(g, rope || duel)],
    }[g.phase];
    const tag = s => (g.phase !== 'gather' ? `<b>${duel ? g.match.score[s.side] : ''}</b>` : `<b class="vs-tag">${s.ready && s.here ? tr('준비됐어요', 'Ready') : s.here ? tr('준비하는 중', 'Getting ready') : tr('오고 있어요', 'On the way')}</b>`);
    const who = s => `<span class="dot" style="background:${esc(person(s.id).color)}"></span><span class="vs-name">${esc(person(s.id).name)}</span>`;
    return `
      <div class="phase-head"><div class="step">${step}</div><h2>${title}</h2></div>
      <section class="card">${rope || duel ? `
        <div class="vs-pair">${g.seats.map(s => `<div>${who(s)}</div>`).join('')}</div>
        ${rope ? `<div class="vs-rope" style="${g.seats.map((s, i) => `--c${i}:${esc(person(s.id).color)}`).join(';')}"><i></i></div>` : ''}
        <div class="vs-pair sums">${g.seats.map(s => `<div data-seat="${s.id}">${tag(s)}</div>`).join('')}</div>` : `
        <ol class="vs-list" style="--n:${g.seats.length}">${g.seats.map((s, i) => `
          <li data-seat="${s.id}" style="--i:${i}"><span class="pos"></span>${who(s)}<small></small>${tag(s)}</li>`).join('')}
        </ol>`}
      </section>
      ${state.me ? `<div class="waiting">${tr('끝나면 대기실에서 같이 골라요', 'Next game: pick it in the lobby')}</div>` : ''}`;
  }

  function versusWinner(g, two) {
    const first = g.result.places.filter(p => p.place === 1);
    if (first.length === 1) return tr(`${esc(person(first[0].id).name)}님이 ${two ? '이겼어요!' : '1등이에요!'}`, `${esc(person(first[0].id).name)} wins!`);
    return two ? tr('비겼어요!', 'Draw!') : tr('공동 1등이에요!', 'Tied for 1st!');
  }

  function versusLive() {
    const g = state && state.game;
    if (!g || g.phase === 'gather' || g.key === 'balloon' || !root.querySelector('[data-seat]')) return;
    const box = id => root.querySelector(`[data-seat="${id}"]`);
    if (g.key === 'puzzle') {
      const [a, b] = g.seats;
      for (const s of g.seats) box(s.id).querySelector('b').textContent = s.sum;
      const pull = Math.max(-1, Math.min(1, (b.sum - a.sum) / g.limit));
      root.querySelector('.vs-rope').style.setProperty('--at', `${50 + pull * 50}%`);
      return;
    }
    const order = [...g.seats].sort((a, b) => b.score - a.score);
    order.forEach((s, i) => {
      const li = box(s.id);
      const place = 1 + order.filter(x => x.score > s.score).length;
      li.style.setProperty('--i', i);
      li.classList.toggle('first', place === 1 && s.score > 0);
      li.querySelector('.pos').textContent = place;
      li.querySelector('b').textContent = tr(`${s.score.toLocaleString('ko-KR')}점`, s.score.toLocaleString('en-US'));
      li.querySelector('small').textContent = s.out && g.phase === 'play' ? tr('끝', 'Done') : '';
    });
  }

  // ------------------------------------------------------------ telepathy

  function scoreCard(label, score, title, sub) {
    return `
      <section class="card center">
        <div class="label">${label}</div>
        <div class="big-score">${score}<small>점</small></div>
        <p class="big-text">${esc(title)}</p>
        ${sub ? `<p class="hint">${sub}</p>` : ''}
      </section>`;
  }

  function telepathyPage(g) {
    const s = g.summary;
    if (g.phase === 'final') {
      const recap = `
        <section class="card">
          <div class="label">질문별 결과</div>
          ${g.history.map(r => `<div class="recap-row"><span>${r.same ? '💞' : '↔️'}</span><span>${esc(r.a)} vs ${esc(r.b)}</span><span class="${r.same ? 'plus' : 'muted'}">${r.same ? '통함' : '엇갈림'}</span></div>`).join('')}
        </section>`;
      return finalBlock(g, '텔레파시 한 번 더', scoreCard('텔레파시 지수', s.percent, s.label, `${s.total}문제 중 ${s.matches}번 통했어요`) + recap);
    }
    const q = g.question;
    const textOf = side => (side === 'A' ? q.a : side === 'B' ? q.b : '(고르지 않음)');
    const head = `<div class="phase-head"><div class="step">${g.index + 1}/${g.total}번째 질문 · ${esc(q.category)}</div>`;

    if (g.phase === 'answer') {
      const me = g.me;
      const side = sd => {
        const on = me && me.choice === sd;
        const dim = me && me.choice && !on;
        return `<button class="side ${sd.toLowerCase()} ${on ? 'on' : ''} ${dim ? 'dim' : ''}" ${me ? gameAct('choose', `data-side="${sd}"`) : 'disabled'}>${esc(textOf(sd))}</button>`;
      };
      let step;
      if (!me) step = `<section class="card center"><div class="players" style="justify-content:center">${g.pair.map(id => pchip(id)).join('')}</div><p class="hint">두 사람이 고르는 중이에요</p></section>`;
      else if (!me.choice) step = '<p class="hint" style="text-align:center">둘이 같은 쪽을 고르면 통한 거예요!</p>';
      else step = `<div class="waiting">✅ 골랐어요! ${esc(person(me.partnerId).name)}님을 기다리는 중 · 바꾸려면 다시 누르세요</div>`;
      return `
        ${head}<h2>${me ? '당신의 선택은?' : '둘의 선택은?'}</h2></div>
        ${timer(g.deadline)}
        <div class="vs">${side('A')}${side('B')}<div class="vs-badge">VS</div></div>
        ${step}
        <div class="progress">${g.answeredCount}/2명 선택</div>
        ${hostBtn('바로 공개', gameAct('reveal'), 'big')}`;
    }

    // result
    const r = g.result;
    const rows = g.pair.map(id => `<div class="line">${pchip(id)}<span class="quote">"${esc(textOf(r.choices[id]))}"</span></div>`).join('');
    return `
      ${head}<h2>${esc(q.a)} vs ${esc(q.b)}</h2></div>
      <div class="banner ${r.same ? '' : 'blue'}">${r.same ? '통했다! 💞' : '엇갈렸다!'}<small>${r.same ? '둘이 같은 쪽을 골랐어요' : '서로 다른 쪽을 골랐어요'}</small></div>
      <section class="card">${rows}</section>
      <div class="progress">지금까지 ${s.total}문제 중 ${s.matches}번 통했어요</div>
      ${hostBtn(g.lastQuestion ? '최종 결과 보기' : '다음 질문', gameAct('next'))}
      ${waitingHost()}`;
  }

  // ------------------------------------------------------------ weknow

  function weknowPage(g) {
    const s = g.summary;
    if (g.phase === 'final') {
      const extra = s.pair
        ? scoreCard('우리 궁합', s.score, s.label, '서로의 답을 맞힌 비율이에요')
        : scoreCard('우리의 이해도', s.score, s.label, '모두가 주인공의 답을 맞힌 비율이에요');
      return finalBlock(g, '우리 얼마나 알까 한 번 더', extra);
    }
    const subject = person(g.subjectId).name;
    const head = `
      <div class="phase-head">
        <div class="step">${g.index + 1}/${g.total}번째 질문 · 주인공 ${esc(subject)}</div>
        <h2>${esc(g.text)}</h2>
      </div>`;

    if (g.phase === 'answer') {
      const me = g.me;
      let label = `${esc(subject)}님이 고르는 중이에요`;
      if (me && me.isSubject) label = '나에 대한 질문이에요. 솔직하게 골라주세요!';
      else if (me) label = `${esc(subject)}님은 뭐라고 답했을까요?`;
      const options = g.options.map((text, i) => `
        <button class="option-btn ${me && me.pick === i ? 'on' : ''}" ${me ? gameAct('pick', `data-option="${i}"`) : 'disabled'}>${esc(text)}</button>`).join('');
      return `
        ${head}
        ${timer(g.deadline)}
        <p class="hint" style="text-align:center">${label}</p>
        <div class="option-list">${options}</div>
        <div class="progress">${g.subjectAnswered ? '주인공 답변 완료 ✓' : '주인공이 고르는 중...'} · ${g.guessedCount}/${g.guesserCount}명 예측 완료</div>
        ${hostBtn('바로 공개', gameAct('reveal'), 'big')}`;
    }

    // result
    if (g.answer === null) {
      return `
        ${head}
        <section class="card center"><p class="big-text">${esc(subject)}님이 답하지 않았어요</p><p class="hint">이번 문제는 점수 없이 넘어가요.</p></section>
        ${hostBtn(g.lastQuestion ? '최종 결과 보기' : '다음 질문', gameAct('next'))}
        ${waitingHost()}`;
    }
    const pickedBy = i => Object.keys(g.guesses).filter(id => g.guesses[id] === i);
    const options = g.options.map((text, i) => {
      const who = pickedBy(i);
      return `
        <div class="option-btn result ${i === g.answer ? 'correct' : 'dim'}">
          <span>${i === g.answer ? '✅ ' : ''}${esc(text)}</span>
          ${who.length ? `<span class="players">${who.map(id => pchip(id)).join('')}</span>` : ''}
        </div>`;
    }).join('');
    let mine = '';
    if (g.me && !g.me.isSubject) mine = `<div class="waiting">${g.correct.includes(state.me.id) ? '🎯 맞혔어요! +1점' : '😅 아쉬워요'}</div>`;
    return `
      ${head}
      <div class="option-list">${options}</div>
      <div class="progress">${g.correct.length}명이 맞혔어요</div>
      ${mine}
      <section class="card"><div class="label">점수</div>${rankingBlock(g.ranking)}</section>
      ${hostBtn(g.lastQuestion ? '최종 결과 보기' : '다음 질문', gameAct('next'))}
      ${waitingHost()}`;
  }

  // ------------------------------------------------------------ whoami

  function whoamiCard(c, isMe) {
    const p = person(c.id);
    let word;
    if (c.word) word = `<div class="wa-word">${esc(c.word)}</div>`;
    else if (c.hint) {
      word = `<div class="wa-word hidden hint">${esc(c.hint.text)}</div>
        <div class="wa-hint">${esc(c.hint.label)} · ${c.hint.length}글자${isMe && c.hint.next ? `<br><small>내 차례가 지나면 ${esc(c.hint.next)}가 열려요</small>` : ''}</div>`;
    } else word = `<div class="wa-word hidden">${isMe ? '❓❓❓' : '???'}</div>`;
    return `
      <div class="wa-card ${isMe ? 'me' : ''} ${c.rank ? 'solved' : ''}">
        <div class="wa-name"><span class="dot" style="background:${esc(p.color)}"></span>${esc(p.name)}${isMe ? ' (나)' : ''}</div>
        ${word}
        ${c.category ? `<div class="wa-cat">${esc(c.category)}</div>` : ''}
        ${c.rank ? `<div class="wa-rank">${c.rank}등 탈출</div>` : ''}
      </div>`;
  }

  function wrongList(g) {
    if (!g.wrongs.length) return '';
    return `
      <section class="card">
        <div class="label">헛다리 모음</div>
        ${g.wrongs.map(w => `<div class="line"><span class="quote">"${esc(w.text)}"</span><span class="muted">${esc(person(w.id).name)}</span>${w.accepted ? '<span class="wa-ans yes">인정</span>' : ''}${w.canAccept && isHost() && w.id !== meId() ? `<button class="btn small" ${gameAct('accept', `data-index="${w.index}"`)}>인정</button>` : ''}</div>`).join('')}
      </section>`;
  }

  const ANSWER_LABELS = { yes: '예', no: '아니오', maybe: '애매' };
  // 받침이 있으면 '을', 없으면 '를'. 한글이 아니면 둘 다 보여준다.
  const eulReul = word => {
    const code = String(word).charCodeAt(String(word).length - 1);
    if (code < 0xac00 || code > 0xd7a3) return '을(를)';
    return (code - 0xac00) % 28 ? '을' : '를';
  };
  const answerCounts = q => `예 ${q.yes} · 아니오 ${q.no} · 애매 ${q.maybe}`;

  function whoamiLog(g, id, title) {
    const list = (g.logs && g.logs[id]) || [];
    if (!list.length) return '';
    return `
      <section class="card">
        <div class="label">${title}</div>
        ${list.map(q => `<div class="line"><span class="wa-ans ${q.result}">${ANSWER_LABELS[q.result]}</span><span class="quote">${esc(q.text)}</span><span class="muted">${answerCounts(q)}</span></div>`).join('')}
      </section>`;
  }

  // 내 차례: 질문 카드를 고르거나 직접 써서 올린다. 올린 뒤에는 대답이 모이는 것을 보여준다.
  function whoamiAskBlock(g) {
    if (g.asking) {
      return `
        <section class="card wa-asking">
          <div class="label">내 질문</div>
          <div class="wa-q">${esc(g.asking.text)}</div>
          <div class="wa-count">${answerCounts(g.asking)}</div>
        </section>`;
    }
    const cards = (state.catalog.whoami.questions || []).map(q => `<button class="chip" ${gameAct('ask', `data-text="${esc(q)}"`)}>${esc(q)}</button>`).join('');
    return `
      <section class="card">
        <div class="label">질문 고르기 · 옆으로 넘기면 더 있어요</div>
        <div class="chips wa-qchips">${cards}</div>
        <form class="row wa-ask-form" data-act="whoami-ask">
          <input id="wa-ask" maxlength="40" placeholder="질문 직접 쓰기" autocomplete="off">
          <button class="btn" type="submit">묻기</button>
        </form>
      </section>`;
  }

  // 다른 사람 차례: 그 사람의 질문에 예/아니오/애매로 대답한다.
  function whoamiAnswerBlock(g) {
    const q = g.asking;
    const askerName = esc(person(q.by).name);
    const askerCard = g.cards.find(c => c.id === q.by);
    const target = askerCard && askerCard.word ? `<div class="hint">${askerName}님의 단어 <b>${esc(askerCard.word)}</b>${eulReul(askerCard.word)} 보고 대답하세요</div>` : '';
    const buttons = state.me
      ? `<div class="wa-answers">${['yes', 'no', 'maybe'].map(v => `<button class="btn ${q.mine === v ? 'primary' : ''}" ${gameAct('answer', `data-value="${v}"`)}>${ANSWER_LABELS[v]}</button>`).join('')}</div>`
      : '';
    return `
      <section class="card wa-asking">
        <div class="label">${askerName}님의 질문</div>
        <div class="wa-q">${esc(q.text)}</div>
        ${target}
        ${buttons}
        <div class="wa-count">${answerCounts(q)}</div>
      </section>`;
  }

  function whoamiPage(g) {
    const myId = meId();
    const mine = g.cards.find(c => c.id === myId);
    const others = g.cards.filter(c => c.id !== myId);
    const grid = `<div class="wa-grid">${others.map(c => whoamiCard(c, false)).join('')}</div>`;

    if (g.phase === 'final') {
      const loser = g.loser ? `<div class="banner">벌칙 당첨!<small>${esc(person(g.loser).name)}님이 끝까지 못 맞혔어요</small></div>` : '';
      const all = `<section class="card"><div class="label">모두의 단어</div><div class="wa-grid">${g.cards.map(c => whoamiCard(c, c.id === myId)).join('')}</div></section>`;
      return finalBlock(g, '나는 누구게? 한 번 더', loser + all + wrongList(g));
    }

    const turnName = g.current ? person(g.current).name : '';
    const me = g.me;
    let title = `${esc(turnName)}님 차례`;
    if (me && me.isTurn) title = '내 차례! 질문하고 맞혀보세요';
    else if (!g.current) title = '차례를 기다리는 중';
    const step = `남은 사람 ${g.remaining.length}명 · 탈출 ${g.solved.length}명${g.category ? ` · 주제 ${esc(g.category)}` : ''}`;

    let action = '';
    if (me && me.isTurn) {
      // 쉬움 모드면 보기 4개 중에서 고르고, 이미 틀린 보기는 지워진다.
      const tried = new Set(me.tried || []);
      const guessUi = me.options
        ? `<div class="wa-options">${me.options.map(o => `<button type="button" class="btn ${tried.has(o) ? 'tried' : ''}" data-act="whoami-pick" data-text="${esc(o)}" ${tried.has(o) ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>`
        : `<div class="row">
            <input id="wa-guess" maxlength="30" placeholder="내 단어는?" autocomplete="off">
            <button class="btn primary" type="submit">맞히기</button>
          </div>`;
      action = whoamiAskBlock(g) + `
        <form class="card" data-act="whoami-guess">
          <div class="label">${me.options ? '알 것 같으면 보기에서 골라보세요' : '알 것 같으면 맞혀보세요'}</div>
          ${guessUi}
          <button class="btn ghost" type="button" ${gameAct('pass')}>질문만 하고 넘기기</button>
          ${g.penalty === 'skip' ? '<p class="hint">틀리면 다음 차례를 한 번 쉬어요.</p>' : ''}
        </form>`;
    } else if (g.asking) {
      action = whoamiAnswerBlock(g);
    } else if (me && me.rank) {
      action = '<div class="waiting">탈출 성공! 다른 사람들의 질문에 대답해 주세요</div>';
    } else if (g.currentAway) {
      action = `<div class="waiting">${esc(turnName)}님 연결 끊김 · 잠시 기다려요</div>`;
    } else if (me) {
      action = `<div class="waiting">${esc(turnName)}님의 질문을 기다리는 중${me.skipping ? ' · 다음 차례는 쉬어요' : ''}</div>`;
    }

    return `
      <div class="phase-head"><div class="step">${step}</div><h2>${title}</h2></div>
      ${timer(g.deadline)}
      ${mine ? `<div class="wa-mine">${whoamiCard(mine, true)}</div>` : ''}
      ${action}
      ${me && !me.rank ? whoamiLog(g, myId, '내 질문 기록') : ''}
      <section class="card"><div class="label">${state.me ? '다른 사람들의 단어 (본인은 몰라요!)' : '참가자'}</div>${grid}</section>
      ${wrongList(g)}
      ${isHost() && !(me && me.isTurn) ? `<div class="actions"><button class="btn" ${gameAct('pass')}>${esc(turnName)}님 차례 넘기기</button><button class="btn ghost" ${gameAct('end')}>여기서 끝내기</button></div>` : ''}`;
  }

  // 판이 대기실로 돌려보내며 남긴 한 줄 (alkkagi/src/saved.ts, shared/room/link.ts)
  try {
    const note = sessionStorage.getItem('nolgether.note');
    sessionStorage.removeItem('nolgether.note');
    if (note) toast(note);
  } catch { /* 저장 불가 환경 */ }

  render();
})();
