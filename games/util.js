'use strict';

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

// 띄어쓰기, 대소문자, 문장부호 차이는 같은 답으로 본다.
// 일부 키보드는 한글을 자모로 나눠 보내므로 NFC로 합친다.
function normalizeAnswer(text) {
  return String(text || '').normalize('NFC').toLowerCase().replace(/[\s.,!?~'"·\-_()]/g, '');
}

// 2명 게임의 결과 점수(0~100)에 붙일 이름
function pairLabel(score) {
  if (score >= 90) return '영혼의 단짝';
  if (score >= 70) return '찰떡 콤비';
  if (score >= 50) return '통하는 사이';
  return '알아가는 중';
}

// 게임 단계 전환. 제한시간이 있으면 끝났을 때 onTimeout 후 모두에게 상태를 다시 보낸다.
function setPhase(game, ctx, phase, ms = 0, onTimeout = null) {
  clearTimeout(game.timer);
  game.timer = null;
  game.phase = phase;
  game.deadline = ms ? Date.now() + ms : null;
  if (ms && onTimeout) {
    game.timer = setTimeout(() => {
      game.timer = null;
      onTimeout();
      ctx.sync();
    }, ms);
  }
}

// 점수표를 순위 목록으로 만든다. 동점은 같은 등수.
function ranking(scores, room) {
  const rows = room.players
    .filter(p => !p.left || scores[p.id])
    .map(p => ({ id: p.id, score: scores[p.id] || 0 }))
    .sort((a, b) => b.score - a.score);
  rows.forEach((row, i) => {
    row.rank = i > 0 && rows[i - 1].score === row.score ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

// counts에서 가장 큰 값을 가진 사람에게 칭호를 준다. 0이면 주지 않는다.
function topOf(counts) {
  const max = Math.max(0, ...Object.values(counts));
  if (max === 0) return [];
  return Object.keys(counts).filter(id => counts[id] === max);
}

// 방장이 직접 쓰는 벌칙 글(이미지 게임, 눈치 게임). 보이지 않는 글자(줄바꿈·제어 문자·방향 바꾸기 문자)는 빼고 20글자까지.
const PENALTY_MAX = 20;
function cleanPenaltyText(raw) {
  if (typeof raw !== 'string') return '';
  const text = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim();
  return [...text].slice(0, PENALTY_MAX).join('').trim();
}

const CHOSUNG = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

// 한글 음절을 초성으로 바꾼다. 한글이 아닌 글자는 그대로 둔다.
function chosungOf(text) {
  return [...text].map(ch => {
    const code = ch.charCodeAt(0);
    return code >= 0xac00 && code <= 0xd7a3 ? CHOSUNG[Math.floor((code - 0xac00) / 588)] : ch;
  }).join('');
}

module.exports = { shuffle, pick, oneOf, normalizeAnswer, pairLabel, setPhase, ranking, topOf, chosungOf, cleanPenaltyText };
