// VRMR Games(vrmrgames.com)의 첫 화면: 게임 진열대, 고르는 단추, 말 바꾸기, 방 번호로 들어가기.
(() => {
  'use strict';
  const { vrmr, lang: first } = window.LANG;

  // ---------------------------------------------------------------- 게임
  // 게임을 올릴 때는 아래에 한 줄 넣는다. 맨 앞 게임이 크게 보인다.
  //   key    자기 화면이 있는 게임: 주소 /key/, 그림 /covers/key.webp (1200x675)와 key-s.webp (600x338)
  //   art    아직 준비 중인 게임: 그림 /vrmr/img/art.webp (800x500)
  //   genres 여러 개, 첫째가 대표 (폰의 카드에는 그것만 보인다)
  //   ways   vr, mr, mobile, pc, single, multi, hand
  const GAMES = [
    { key: 'alkkagi', en: ['Alkkagi', '1–4 players'], ko: ['알까기', '1~4명'], genres: ['board'], ways: ['mr', 'mobile', 'pc', 'single', 'multi', 'hand'] },
    { key: 'puzzle', en: ['Animal Match', '1–2 players'], ko: ['동물 퍼즐 깨기', '1~2명'], genres: ['puzzle'], ways: ['mr', 'mobile', 'pc', 'single', 'multi', 'hand'] },
    { key: 'nap', en: ['Animal Stack', '1–10 players'], ko: ['동물 쌓기', '1~10명'], genres: ['puzzle'], ways: ['mr', 'mobile', 'pc', 'single', 'multi', 'hand'] },
    { art: 'palm-mercenaries', en: ['Palm Mercenaries'], ko: ['손바닥 용병단'], genres: ['adventure', 'strategy'], ways: ['mr', 'single', 'hand'] },
    { art: 'room-roguelike', en: ['Room Roguelike'], ko: ['내 방의 로그라이크'], genres: ['action', 'adventure'], ways: ['mr', 'single'] },
  ];

  const WORDS = {
    en: {
      all: 'All',
      genres: { board: 'Board', strategy: 'Strategy', puzzle: 'Puzzle', escape: 'Escape room', action: 'Action', adventure: 'Adventure', sports: 'Sports', party: 'Party' },
      ways: { vr: 'VR', mr: 'MR', mobile: 'Mobile', pc: 'PC', single: 'Single', multi: 'Multiplayer', hand: 'Hand tracking' },
      hand: 'Hand tracking',
      play: 'Play now',
      soon: 'Coming soon',
      none: 'No game fits all of these yet.',
      wait: name => `${name} games are coming soon.`,
      reset: 'Show all',
      code: 'Room code',
    },
    ko: {
      all: '전체',
      genres: { board: '보드게임', strategy: '전략', puzzle: '퍼즐', escape: '방탈출', action: '액션', adventure: '모험', sports: '스포츠', party: '파티' },
      ways: { vr: 'VR', mr: 'MR', mobile: '모바일', pc: 'PC', single: '싱글', multi: '멀티', hand: '핸드트래킹' },
      hand: '핸드트래킹 가능',
      play: '바로 하기',
      soon: '준비 중',
      none: '모두 맞는 게임은 아직 없어요.',
      wait: name => `${name} 게임은 준비 중이에요.`,
      reset: '모두 보기',
      code: '방 번호',
    },
  };
  // 게임이 있는 장르만 단추로 보인다. 방탈출은 곧 넣을 장르라 게임이 없어도 보인다.
  const GENRES = Object.keys(WORDS.en.genres).filter(k => k === 'escape' || GAMES.some(g => g.genres.includes(k)));
  const WAYS = Object.keys(WORDS.en.ways); // VR·MR도 늘 보인다
  const DEVICES = ['vr', 'mr', 'mobile', 'pc'];
  const HAND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.9L7 15"/></svg>';

  const $ = id => document.getElementById(id);
  const each = (query, fn) => document.querySelectorAll(query).forEach(fn);

  // ---------------------------------------------------------------- 말
  // vrmrgames.com에서는 고른 말을 기억하고, 게임들도 그 말로 연다 (public/lang.js).
  // 놀게더 주소에서 미리 볼 때는(/vrmr/) 놀게더의 말을 건드리지 않게 주소 끝에만 달아 보낸다.
  let lang = vrmr || new URLSearchParams(location.search).has('lang') ? first : 'en';
  const tail = () => (vrmr ? '' : `?lang=${lang}`);

  function remember() {
    if (vrmr) for (const box of ['localStorage', 'sessionStorage']) try { window[box].setItem('lang', lang); } catch { /* 저장이 막힌 브라우저 */ }
    history.replaceState(null, '', location.pathname + tail() + location.hash);
  }

  each('[data-ko]', el => { el.dataset.was = el.innerHTML; });
  function speak() {
    document.documentElement.lang = lang;
    each('[data-ko]', el => { el.innerHTML = lang === 'ko' ? el.dataset.ko : el.dataset.was; });
    each('[data-lang]', el => el.setAttribute('aria-pressed', String(el.dataset.lang === lang)));
    $('code').placeholder = WORDS[lang].code;
    $('code').setAttribute('aria-label', WORDS[lang].code);
    drawChips();
    drawShelf();
  }

  // ---------------------------------------------------------------- 고르는 단추와 진열대
  const genres = new Set();
  const ways = new Set();

  function drawChips() {
    const t = WORDS[lang];
    const chip = (key, name, cls = '') => `<button type="button" class="chip ${cls}" data-key="${key}">${name}</button>`;
    $('genre').innerHTML = chip('', t.all) + GENRES.map(k => chip(k, t.genres[k])).join('');
    $('ways').innerHTML = WAYS.map(k => chip(k, t.ways[k], 'way')).join('');
  }

  function card(g, big) {
    const t = WORDS[lang];
    const [name, players] = g[lang];
    const [kind, ...others] = g.genres.map(k => t.genres[k]);
    const image = g.key
      ? `<img src="/covers/${g.key}-s.webp" srcset="/covers/${g.key}-s.webp 600w, /covers/${g.key}.webp 1200w" sizes="${big ? '(max-width:1000px) 96vw, 50vw' : '(max-width:760px) 48vw, (max-width:1000px) 32vw, 25vw'}" alt="">`
      : `<img src="/vrmr/img/${g.art}.webp" alt="" loading="lazy">`;
    const about = players
      ? `<span class="kind">${kind}<span class="wide">${others.map(k => `·${k}`).join('')}</span> · </span>${players}`
      : `${kind}${others.map(k => `<span class="roomy"> · ${k}</span>`).join('')}`;
    const inner = `
      <div class="pic">${image}<span class="pill">${g.key ? DEVICES.filter(k => g.ways.includes(k)).map(k => t.ways[k]).join(' · ') : t.soon}</span></div>
      <div class="txt">
        <div>
          <h3>${name}</h3>
          <small>${about}</small>
          ${g.ways.includes('hand') ? `<small class="hand">${HAND}${t.hand}</small>` : ''}
        </div>
        ${big ? `<span class="go">${t.play}</span>` : ''}
      </div>`;
    const cls = `tile${big ? ' big' : ''}`;
    return g.key ? `<a class="${cls}" href="/${g.key}/${tail()}">${inner}</a>` : `<div class="${cls} soon">${inner}</div>`;
  }

  // 장르는 고른 것 가운데 하나라도 맞으면, 방식은 고른 것이 모두 맞아야 나온다.
  function drawShelf() {
    const t = WORDS[lang];
    const picked = [...genres].map(k => t.genres[k]).concat([...ways].map(k => t.ways[k]));
    const found = GAMES.filter(g => (!genres.size || g.genres.some(k => genres.has(k))) && [...ways].every(k => g.ways.includes(k)));
    $('shelf').innerHTML = found.length
      ? found.map((g, i) => card(g, !picked.length && i === 0)).join('')
      : `<div class="none"><p>${picked.length === 1 ? t.wait(picked[0]) : t.none}</p><button type="button" class="go" id="reset">${t.reset}</button></div>`;
    each('#genre .chip', el => el.setAttribute('aria-pressed', String(el.dataset.key ? genres.has(el.dataset.key) : !genres.size)));
    each('#ways .chip', el => el.setAttribute('aria-pressed', String(ways.has(el.dataset.key))));
  }

  const flip = (set, key) => { if (!set.delete(key)) set.add(key); };
  $('genre').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    if (chip.dataset.key) flip(genres, chip.dataset.key);
    else genres.clear();
    drawShelf();
  });
  $('ways').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    flip(ways, chip.dataset.key);
    drawShelf();
  });
  $('shelf').addEventListener('click', e => {
    if (!e.target.closest('#reset')) return;
    genres.clear();
    ways.clear();
    drawShelf();
  });
  each('[data-lang]', el => el.addEventListener('click', () => {
    lang = el.dataset.lang;
    remember();
    speak();
  }));

  // ---------------------------------------------------------------- 방 번호로 들어가기 (대기실은 public/app.js)
  $('join').addEventListener('submit', e => {
    e.preventDefault();
    const code = $('code').value.trim();
    if (/^\d{4}$/.test(code)) location.assign(`/r/${code}${tail()}`);
  });
  // 아직 나가지 않은 방이 있으면 그 번호를 적어 둔다
  try { $('code').value = localStorage.getItem('nolgether.room') || ''; } catch { /* 저장이 막힌 브라우저 */ }

  speak();

  // 대기실에서 내보내지며 남긴 한 줄 (public/app.js)
  try {
    const note = sessionStorage.getItem('nolgether.note');
    sessionStorage.removeItem('nolgether.note');
    if (note) {
      const el = document.createElement('p');
      el.className = 'note';
      el.setAttribute('role', 'status');
      el.textContent = note;
      document.body.append(el);
      setTimeout(() => el.remove(), 4000);
    }
  } catch { /* 저장이 막힌 브라우저 */ }
})();
