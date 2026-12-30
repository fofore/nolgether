// 화면의 말(한국어, 영어)과 사이트 이름. 어느 화면이나 맨 먼저 이것을 받는다 (놀이의 코드는 shared/lang.js로 읽는다).
// 주소에 ?lang=en 이나 ?lang=ko 를 붙이면 이 탭에서는 그 말로 한다.
// VRMR Games(vrmrgames.com)는 따로 된 사이트이고 놀이들을 여기서 가져간다. 그 사이트의 lang.js는 이 파일의 앞에 window.SITE = { brand, lang, rooms } 한 줄을 더한 것이다.
//   brand 사이트 이름, lang 처음 말, rooms 방 서버의 주소 (놀게더는 사이트와 같은 곳이라 비어 있다)
(() => {
  'use strict';
  const ok = v => (v === 'en' || v === 'ko' ? v : '');
  // 저장이 막힌 브라우저에서도 화면은 열려야 한다
  const read = box => { try { return ok(window[box].getItem('lang')); } catch { return ''; } };
  const vrmr = Boolean(window.SITE);
  const { brand, lang: first, rooms } = window.SITE || { brand: '놀게더', lang: 'ko', rooms: '' };
  const asked = ok(new URLSearchParams(location.search).get('lang'));
  if (asked) try { sessionStorage.setItem('lang', asked); } catch { /* 저장이 막힌 브라우저 */ }
  const lang = asked || read('sessionStorage') || (vrmr && read('localStorage')) || first;
  document.documentElement.lang = lang;
  document.documentElement.classList.toggle('vrmr', vrmr);

  /**
   * HTML에 적어 둔 글을 이 화면의 말과 사이트로 바꾼다. 글 바로 아래에서 부르면 바뀌는 것이 안 보인다.
   * data-en = 글 (속의 다른 요소는 그대로), data-en-label = aria-label, data-en-hint = placeholder, data-brand = 사이트 이름이 들어갈 곳
   */
  function dress(root = document) {
    for (const e of root.querySelectorAll('[data-brand]')) e.textContent = brand;
    if (lang === 'en') {
      for (const e of root.querySelectorAll('[data-en]')) {
        const text = [...e.childNodes].find(n => n.nodeType === 3 && n.data.trim());
        if (text) text.data = e.dataset.en;
        else e.prepend(e.dataset.en);
      }
      for (const e of root.querySelectorAll('[data-en-label]')) e.setAttribute('aria-label', e.dataset.enLabel);
      for (const e of root.querySelectorAll('[data-en-hint]')) e.placeholder = e.dataset.enHint;
    }
    // 창 제목: "알까기 - 놀게더"
    if (root === document) document.title = document.title.replace(/놀게더$/, brand);
  }
  window.LANG = { lang, vrmr, brand, rooms, dress };
})();
