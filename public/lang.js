// 화면의 말(한국어, 영어)과 사이트 이름. 어느 화면이나 맨 먼저 이것을 받는다 (놀이의 코드는 shared/lang.js로 읽는다).
// 놀게더(nolgether.com)는 한국어, VRMR Games(vrmrgames.com)는 영어가 처음이다. 주소에 ?lang=en 이나 ?lang=ko 를 붙이면 이 탭에서는 그 말로 한다.
// 이 컴퓨터에서 VRMR Games를 볼 때: http://vrmrgames.localhost:3000
(() => {
  'use strict';
  const ok = v => (v === 'en' || v === 'ko' ? v : '');
  // 저장이 막힌 브라우저에서도 화면은 열려야 한다
  const read = box => { try { return ok(window[box].getItem('lang')); } catch { return ''; } };
  const vrmr = /^((www\.)?vrmrgames\.com|vrmrgames\.localhost)$/.test(location.hostname);
  const asked = ok(new URLSearchParams(location.search).get('lang'));
  if (asked) try { sessionStorage.setItem('lang', asked); } catch { /* 저장이 막힌 브라우저 */ }
  const lang = asked || read('sessionStorage') || (vrmr ? read('localStorage') || 'en' : 'ko');
  const brand = vrmr ? 'VRMR Games' : '놀게더';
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
    // 놀이마다 적혀 있는 놀게더의 탭 그림도 바꾼다
    if (root === document && vrmr) for (const e of root.querySelectorAll('link[rel=icon][type="image/svg+xml"]')) { e.type = 'image/png'; e.href = '/vrmr/favicon-32.png'; }
  }
  window.LANG = { lang, vrmr, brand, dress };
})();
